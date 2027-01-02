# @solidjs/web

## 2.0.7

### Patch Changes

- 1151069: A client-rendered root no longer throws `Cannot get child id from owner without an id` when it renders while another root's `hydrate()` waits for modules, or when its update is still queued as a hydration pass starts (#5858).
- 2d1ae78: `clientOnly` keeps the server-rendered layout when its module resolves during hydration before a lazy page chunk: the unused fast-path read no longer marks the enclosing pass stale and replays it over the claimed DOM (#5592).
- fe60578: Tear down `renderToStream` when the first render pass throws so pending `<Loading>` boundaries cannot crash the server after the caller catches the error.
- f790b0b: Frames: a server component's root-level stylesheets (registered with `useHead` or as a module's CSS before its first flush) are now inserted into the head when the component mounts from a frame stream, such as on client navigation, and the root content waits for them before it shows, as a `<Loading>` segment's content already does (#5282).
- 4151b59: Hydrating a page with a pending `<Loading>` or `lazy()` boundary no longer copies every inserted list to look for server nodes to keep. It now copies one only where such a node exists.
- f5f413e: fix: stream resolved content from nested Loading boundaries and visible fallbacks
- e71dffc: fix(signals): keep a new selection's content together while it waits for a re-asked list beside an optimistic update (#5651)
- 5699300: A large object passed to a server component slot is no longer read in full to compare it when nothing replaced it.
- 768682a: A server component slot argument that builds a new object per read (`row={{ id: r.id }}`) no longer halts the page. It is compared by its contents, so an unchanged object is sent once instead of on every commit, and an object that changes in the response's last flush now arrives with its data.
- ffd5493: Preserve the server-rendered selection of spread options with synchronous dynamic or numeric text children.
- 21e727f: `renderToStream` disposes its root once. Awaiting a stream and then piping it, or a consumer that failed after the render ended, disposed it again; by then the pooled root could belong to another request's render, which lost its content or failed with "Cannot get child id from owner without an id" (#5805).
- 7f2adf9: Preserve textarea default content when an SSR spread supplies an undefined value.
- Updated dependencies [1151069]
- Updated dependencies [7b675b6]
- Updated dependencies [6cae1f5]
- Updated dependencies [5e60521]
- Updated dependencies [2e15576]
- Updated dependencies [21b3c46]
- Updated dependencies [9f98d75]
- Updated dependencies [f5f413e]
- Updated dependencies [99117bb]
- Updated dependencies [7aaf2da]
- Updated dependencies [c1a54a6]
- Updated dependencies [b58aa5c]
  - solid-js@2.0.7

## 2.0.6

### Patch Changes

- b9091d3: Cancel a root's deferred render when it is disposed before its module preload lands. The root rendered anyway once the module arrived and stayed live with no way to dispose it, and its wait kept hydration open.
- 7b1137d: Keep replaying pre-hydration events for mounted roots after an earlier event's unclaimed element is removed.
- 195d110: Initialize the hydration shell ledger when an in-render bootstrap follows a standalone hydration script.
- 011d6ee: Fail a streamed fragment whose content rejects after the shell with a falsy reason (`reject()`, `null`, `0`, `""`, `false`, `NaN`) the way an `Error` does: the `<Loading>` fallback stays until the client renders the enclosing `<Errored>` fallback, a bare `<Loading>{read()}</Loading>` child no longer leaves the response open, and hydration draws a server-drawn error fallback once.
- 0e792f7: Fix dev hydration ending in a pending streamed boundary's cleanup (the boundary is removed before its fragment arrives): `clientOnly` stayed on its fallback, `onHydrationEnd` callbacks registered after it were lost, and a parked container trace backlog or a Fast Refresh swap deferred to hydration's end threw `REACTIVE_WRITE_IN_OWNED_SCOPE`.
- f614c7a: Delegated events no longer treat a form control named `host` as a shadow root host: the walk stops at a detached form instead of looping (#5365), and `e.target` is no longer retargeted to that control.
- ff37cc0: fix(web): claim the live node when a streamed swap replaces a gathered fallback during the root preload wait
- b280f4d: Treat a lone static falsy JSX spread as empty when mounting a DOM element.
- fa884d4: In dev, `hydrate()` warns at hydration end when the page has server-rendered elements but nothing was hydratable: no hydration keys in the markup and no key ever asked for by the client. That is what a build without `solid({ ssr: true })` produces, and it used to fail silently.
- 9c6d07c: Apply a hydrated `<select value>` once its options arrive when the server rendered the select with no options.
- 408c353: Keep a pending `<Loading>` boundary's server nodes when something beside it re-renders before it resumes. Since 2.0.5 the shared insert tracks those nodes, and a client update next to a boundary still waiting on its module (in dev, the devtools toolbar did this on load) removed them. The boundary then hydrated detached nodes, so its text bindings wrote a second copy (`Clicks: 00`) and dev warned "Hydration structure mismatch". The claim pass now marks the region's unclaimed server nodes, text included, and a client pass keeps them in place while a boundary still waits, so its resume claims them and a failed preload still replaces them (#5166). A sibling boundary's text-only output also survives the other boundary's resume now.
- ef969a3: Embedded renders (`onHead`) now deliver the `useHead` title as a literal `<title data-dh="title">` tag instead of an inline retitle script, so the served HTML carries the real title for crawlers and link previews. A host that also writes its own `<title>` should route that title through `useHead`, or place the `onHead` string ahead of its own tag.
- 9e93444: `pipe()` now tears the render down when a Node writable emits `close` before the render finishes. A destroyed Node writable does not throw on `write`, so a client that disconnected used to leave the render running to the end unless the host passed a `signal`. `SSR_STREAM_ABANDONED` is now an `info` finding: it is still recorded for devtools and metrics, but a client disconnecting no longer prints a console warning in dev.
- 21e6722: fix(web): stop adding the entry `Link: rel=preload` response header (#5417)

  The header added in 2.0.5 (#5230) only helped where a CDN turns response `Link` headers into 103 Early Hints, and `as=script` made Chrome compile the entry on the main thread on every load (about 2 ms on a small app). Apps that want Early Hints can set their own `Link` header; values the app or host sets are still kept.

- be3ef37: Link the server-function documentation from the declarations for `GET`, `live`, and `broadcast` and from the bundled Solid guides.
- 2633c18: Avoid repeatedly walking earlier subtrees when a value being serialized during SSR contains a reference back to its root.
- 447c46b: Avoid a second serialization walk when a payload refers back to its root and needs no replacements.
- b96b723: `renderToStream` writes a document's closing `</body></html>` last, after the content, scripts and `onCompleteAll` writes that stream after the shell. They were written after `</html>`, outside the document.
- Updated dependencies [011d6ee]
- Updated dependencies [0e792f7]
- Updated dependencies [378d72d]
- Updated dependencies [1fe82f3]
- Updated dependencies [58d1888]
- Updated dependencies [7b670a1]
- Updated dependencies [29691e3]
- Updated dependencies [efa85a1]
- Updated dependencies [be3ef37]
- Updated dependencies [f0e4738]
  - solid-js@2.0.6

## 2.0.5

### Patch Changes

- caba92a: A server render under a request event now adds the client entry's assets to the response as a `Link` header: the entry script and its static imports as `rel=preload; as=script; crossorigin`, and their stylesheets as `rel=preload; as=style`. Hosts and CDNs that build `103 Early Hints` from `Link` headers, such as Cloudflare, can then start those downloads before the page arrives. Scripts use `preload` rather than `modulepreload` because Cloudflare and Chrome document only `preload` and `preconnect` for Early Hints. It covers the static build manifest only, so dev renders add nothing, and `noScripts` renders hint only stylesheets.

  `createSSRResponse` now appends the response stub's `Link` values to a `Link` header in `responseInit` instead of replacing it, as it already does for `Server-Timing`.

- 91260dc: During `renderToStream`, an `<Errored>` whose `<Loading>` fails before the shell is sent now draws its error fallback in the shell even when the `<Loading>` is not all of its content: markup between them (`<Errored><section><Loading>`), a sibling beside the `<Loading>`, or another `<Loading>` inside the `<Errored>`. The fallback replaces the `<Errored>`'s whole content, as a client render shows it, and the error is serialized at the `<Errored>`, so the hydrating client adopts that markup without asking again and recovers when the content's inputs change (#4287). The server error hook hears `fallback`. Before, the shell kept the content with the failed `<Loading>`'s position empty (`<b></b>` for `<Errored><b><Loading>`), and the fallback appeared only once the client hydrated, or never without JavaScript. The same applies to the awaited form (`await renderToStream(...)`).

  The fallback is drawn only when it is ready as it renders; the shell never waits for it. A fallback with an async or client-only hole, or one that throws with no `<Errored>` above it, leaves the shell as before: the client renders the failure, and the hook hears `client`. So does an `<Errored>` whose markup has no place of its own in the shell: one that put no element and no `<Loading>` placeholder into the page (text alone, or nothing), or that was itself never inserted. A fallback that throws inside an outer `<Errored>` is that boundary's failure, drawn in the shell the same way. When the hook maps the error to another value, a fallback that reads the error is rendered again with that value; if that second render throws or is not ready, nothing is drawn, although the hook has already heard `fallback`. Whatever the replaced content still had pending goes with it. A `<Loading>` still pending inside it streams nothing, and its head tags (`useHead`) never reach the document head, whether they come from a settled `<Loading>` or from the content itself. A later failure inside the replaced content is still reported to the hook as `client`. After the shell has been sent, a nested `<Loading>` failure still streams an empty fragment and the client renders the failure, as before.

- 5a729a9: Frames: two server component calls with different arguments no longer share a frame address, so one mount can no longer show another call's markup (#5284). The argument digest now quotes strings, tells numbers from strings, names `URL` / `URLSearchParams` and other class instances by their own string form, and hashes with FNV-1a.
- 97d54b0: Frames: a server component whose async read rejects before the first flush, with no server `<Loading>` or `<Errored>` around it, now answers the frame's `:error` record instead of a bare `:complete` (#5283). `serverComponentResponse` now resolves its `Response` at the shell, as `createSSRResponse` does, so that failure also marks the response `no-store`. It returns `Promise<Response>` (experimental API); responses made through `frameTransformResult` are unaffected.
- 7de4595: Frames: in production, sibling mounts of one server component (and `<For>` rows) get their own `data-fid` site again instead of all sharing the first one (#5281).
- cbc14c8: A `GET` server function called with a file among its arguments (with `enableRichArguments`) now throws a clear error before sending, instead of putting `[object FormData]` in the url and failing with a 400. A `GET` call whose codec-encoded arguments are too long for a url and go over POST now sends the encoding it already made instead of encoding the arguments a second time, so a one-shot argument such as an async iterator arrives with all its chunks.
- e77da6f: Adopting server-emitted head resources during hydration no longer walks the whole document once per resource. The lookup checks `<head>` first and only reaches `<body>` (stream-emitted boundary links) when the head has no match, so a page with many preload links hydrates faster. Which element is adopted is unchanged.
- 185a5c2: Keep hydration open while a root waits on its module preload. Another root finishing first ended hydration for the page: `onHydrationEnd` fired and early input on the waiting root was lost before it claimed anything. A root that starts in the same tick after another root finished now also cancels that root's queued cleanup, which marked the page done and cleared the new root's registry. The same holds for a root started from an `onHydrationEnd` callback.
- 6e6963b: Guard the global `_$HY` when `runHydrationEvents` clears the hydration event queue, so a client render after a hydration with no delegated events does not throw once `_$HY` is removed.
- 8fa0476: Replace stale server-rendered Loading boundary content if its module preload fails and the client renders the boundary again.
- cf3006c: Keep a `<Loading>` fallback on the page when its content fails after the shell is sent and no server `<Errored>` drew a fallback at that position (for example `<Errored><b><Loading>…</Loading></b></Errored>`). The server used to swap in a blank there until the client hydrated. Now the fallback stays until the client renders the `<Errored>` fallback over it.
- 185a5c2: Keep a pending `<Loading>` boundary's server-rendered elements in the document when a sibling boundary in the same insert resumes first. They were removed at the sibling's resume and re-inserted at their own. A boundary whose server output is text only is not covered yet.
- 623a4f6: Send `live` and `broadcast` requests with `cache: "no-store"`. A live answer is never cacheable, and without it Firefox held a second tab's request to the same address for about 20 seconds while the first tab's connection was open.
- cc3575f: Set `rel="stylesheet"` before removing `as` when a warmed stylesheet preload link goes live, so the link is never a `rel="preload"` without `as`.
- 4752ff1: A JSX spread that drops `checked`, `value` or `selected` clears it once and then leaves it alone, so a later unrelated prop change in the same spread no longer clears a checkbox, radio, typed text or chosen option the user set since.
- d92fc73: Remove class tokens such as `constructor` and `toString` when their class map conditions become false, including on spread elements and `Dynamic` tags.
- 8fa0476: Share the hydration node collection logic used for live children and captured marker regions.
- b72a531: Fix DOM rendering when an omitted optional `ref` prop is forwarded through a local `const` alias.
- 6e69108: Keep module scripts registered with `useHead` in the server-rendered HTML when a modulepreload link for the same URL was registered first.
- c787ec8: `renderToStream` now inserts the content of a root hole as written. It was passed to `String.prototype.replace` as a replacement string, so `` $` ``, `$&`, `$'` and `$$` in rendered text were expanded instead of output (#5275).
- 0df6d19: Fix server rendering of spread props on audio and video elements so `defaultMuted` controls the initial `muted` attribute.
- Updated dependencies [a3df43a]
- Updated dependencies [91260dc]
- Updated dependencies [00fba00]
- Updated dependencies [7898398]
- Updated dependencies [a50909b]
- Updated dependencies [185a5c2]
- Updated dependencies [0b703b4]
- Updated dependencies [14f48f4]
- Updated dependencies [a50909b]
- Updated dependencies [be566af]
- Updated dependencies [1465dfd]
  - solid-js@2.0.5

## 2.0.4

### Patch Changes

- c66e1cc: The JSX types for MathML attributes whose values are the strings `"true"` and `"false"` (`displaystyle`, `stretchy`, `largeop`, `movablelimits`, `symmetric`, `fence`, `separator`, `accent`, `accentunder`) now accept those strings and reject `{true}`, the bare attribute and `""`, which write an empty value that MathML ignores, as well as `boolean`-typed values. `{false}` still removes the attribute.
- 21822b2: An empty `revalidate` declaration (`[]` or `""`) is now sent as `X-Revalidate: ,` instead of an empty header value, which intermediaries such as CDNs drop, turning "revalidate nothing" into "revalidate everything".
- 0791152: Navigating a frame to an address whose server render throws now shows the error in the nearest `<Errored>` and drops `isPending`, instead of keeping the previous content up while pending forever: the server sends that response's `:error` and `:complete` as one batch, and the landing now rejects on it.
- 6d3cdef: The dev-mode hydration tag check reads the template's full tag name, so a correctly claimed custom element (a tag with a hyphen) no longer warns `Hydration tag mismatch`.
- f353760: Ship the MIT `LICENSE` file in the fixed-group package roots (`solid-js`, `@solidjs/web`, and the same-release `@solidjs/universal` / `@solidjs/diagnostics`) so npm tarballs include the license text for third-party notice generators (#5106).
- 898af32: `Portal`'s `mount` prop now accepts a `ShadowRoot` as well as an `Element`, matching what the runtime already supports.
- c075f02: A `<select value>` set in the same turn after an unset (`null` or `undefined`) value now keeps the new selection instead of being cleared by the earlier unset write.
- e847ed1: A server function that returns a `ReadableStream` resolves on the client to that `ReadableStream` (`getReader()`, `pipeTo()`, `tee()`), not to a plain async iterable. The top-level abort wrapper applies only to other async iterables, such as an async generator's result. To cancel the call behind a returned stream, call it through `invoke(fn, { signal })` and abort the signal; `cancel()` on the stream stops reading but does not abort the call, the same as for a stream nested in an object.
- b7d939f: Ship the MIT `LICENSE` file in every published package (#5106).
- e2e6ffd: SSR now marks a conditionally rendered `<option>` (a signal-driven `<Show>`, `&&` or ternary) `selected` inside a bound `<select value>`.
- ef08c1e: A prop whose expression is a ternary over an async source (`n={ans() == null ? -1 : ans().length}`) now reads the value on screen from an event handler while the source re-asks, instead of throwing `NotReadyError`. Called with no owner (an event handler, an effect callback), the compiled `memo` helper returns its function instead of creating a memo, so an effect callback that reads such a prop no longer reports `PRIMITIVE_IN_EFFECT_CALLBACK` in dev. A template created with no owner therefore has no condition memo: its conditional rebuilds the branch each time the condition's sources change, not only when the condition flips.
- Updated dependencies [fcaa051]
- Updated dependencies [a406a5d]
- Updated dependencies [8bfca0d]
- Updated dependencies [f353760]
- Updated dependencies [b7d939f]
- Updated dependencies [430314c]
- Updated dependencies [fc0dac0]
  - solid-js@2.0.4

## 2.0.3

### Patch Changes

- Updated dependencies [511db1b]
  - solid-js@2.0.3

## 2.0.2

### Patch Changes

- 323d00c: A route handler's or middleware's own `Response` no longer carries the request's trace in `Server-Timing` when a shared cache may store it (#5050). This is the rule documents (#4938) and `GET` server-function reads (#3985) already follow. The response's own `Cache-Control` / `CDN-Cache-Control` decides, then the response stub's, and only `GET` and `HEAD` answers count.
- b884d6e: Events fired inside a shadow root before hydration finishes are now replayed to their handlers. The server bootstrap records the original target while the event is in flight, because after dispatch the target is the shadow host and `composedPath()` is empty (#5023).
- Updated dependencies [f895c91]
- Updated dependencies [cd201ce]
  - solid-js@2.0.2

## 2.0.1

### Patch Changes

- b9475d7: A delegated handler runs again when the same Event object is dispatched a second time (#5011).
- 8a129c9: Fix `hydrate(document)` hanging when the head holds only registry-inserted tags. The #3081 prelude move appended each leading `data-dh` tag to the end of the head; with no authored head children the run never ended and rotated the head forever. It now walks a snapshot of the head's children.
- 73262e5: Smaller client bundles: code only lanes, guesses and store projections use no longer ships in apps that import none of them, and a delegated root is read off its container's owners instead of a second counter (the compiled hello world drops 88 B brotli).
- e9ce67f: A `<Portal>` rendered inside another `<Portal>` now mounts after its parent's content, as in 1.x, so a portal opened from inside another one stacks on top of it (#4963).
- Updated dependencies [e57fc3f]
- Updated dependencies [ebd1c65]
  - solid-js@2.0.1

## 2.0.0

### Major Changes

- 2645436: Update to R3 based signals
- a4c833d: Update to new package layout, signals implementation, compiler

### Minor Changes

- 89a0531: Absorb the 0.50 expressions snapshot into this repo: lift compilers as `@solidjs/babel-plugin` and `@solidjs/compiler`, dump runtimes into `@solidjs/web` / `h` / `html` / `universal`. Origin: ryansolid/dom-expressions@e97e4290 (0.50.0-next.44).
- 475744c: Add `invoke(fn, options, ...args)` — the per-call server function invocator (#3057). Applies one call with invocation-scoped options: `signal` (aborting rejects the call and cancels the request; ends a live source's iteration across reconnects), `keepalive`, and `priority`. Longer-lived concerns are refused with a redirect to their home (`prepareRequest`, `withMeta`/`GET`, the data layer via `signal`) — never a `RequestInit` passthrough. Dispatch rides a registered-symbol invocation channel (`SERVER_FUNCTION_INVOKE`) that wrappers forward like declaration metadata, so `invoke` composes through `GET`, `live`, and integration wrappers that adapt it. On the server the call runs in-process: `signal` rejects the caller, transport hints are no-ops.
- 9b4dd76: Add the `@solidjs/web/serialization` subpath exposing the runtime's Seroval serialization primitives: `createSerializer`, `DEFAULT_WEB_PLUGINS`, and `resolveSerializerPlugins` for the shared web plugin configuration, plus the isomorphic JSON codec (`serializeJSON` / `createJSONDeserializer`) for RPC-style transports such as server functions. The entry is opt-in — browser bundles only include it when imported, like `@solidjs/web/storage`. The seroval dependency floor moves to `~1.5.4` (1.5.3 and earlier carry a security issue; the codec also relies on `depthLimit` support).
- 89a0531: Collapse the expressions dump: drop the rxcore seam, flatten runtimes into package `src/`, delete `babel-preset-solid`, and publish compiler natives as `@solidjs/compiler-*`.
- 8d249c7: Patch-mode list hydration: claim + register only. The list driver claims each
  server row positionally through the row's own `_hk` key (a row-scoped
  explicit-id owner makes the compiled template's getNextElement resolve it),
  and patchDriver skips the initial force-apply while hydrating — server HTML
  stays the truth until the first transition. All driver-side `each` reads and
  the probe are id-isolated (throwaway/private explicit-id owners), so lazily
  minted prop-getter memos can no longer shift the ambient hydration id chain
  on either the engage or decline path.
- 8d249c7: Patch-mode list driver: keyed `<For>` over a store array is offered to the
  runtime's row-ops driver (create/bind at op-apply, LIS moves, node removal —
  no mapArray, no per-row owners, no DOM-side reconcile). `For` carries `$ll`
  metadata on a lazy classic accessor so unaware renderers and declined lists
  (non-store subject, impure rows proven by a bind-time owner probe, fallback
  or index usage) fall through to today's mapArray path unchanged. Array
  identity swaps keep keyed semantics by raw-identity matching. Adds
  `ownerIsBlank` (signals) for the purity probe and `driveList` (web, rxcore
  seam) for the runtime.
- 8d249c7: Close two list-driver coverage gaps found by the JFB store scenario: setter-
  channel structural mutation (push/splice/index assignment/permutation) now
  emits identity-keyed row ops at the fold — a driven list stays DOM-correct
  for stores mutated without reconcile — and empty-initial lists engage
  TENTATIVELY, deferring the purity probe to the first created row, with a
  late decline handing the region to the classic mapArray path through the
  runtime's re-entry thunk
- 8d249c7: Shallow store lists through the compiled driver: slot patches graduate from
  prototype to channel semantics (key-aligned value-replaced slots only —
  structure rides row ops — queued at effect phase under the registration
  owner), and the list driver collects a shallow row's compiled bodies at bind
  (rows are raw; nothing to register on) and dispatches them from the array's
  slot channel, rebasing indices with structural ops. Adds storeIsShallow;
  kind-changing subject swaps (shallow <-> deep) hand off to classic.

### Patch Changes

- 366c0eb: `renderToStream().pipe()` no longer throws `buffer.flush is not a function` when the render is abandoned from inside its first write (#4745). With a shell of 16384 characters or more, a pre-flush redirect in `createSSRResponse`, a sink whose `write` throws or a `signal` aborted from inside that write left `pipe` flushing a buffer that had no `flush`, and the unhandled rejection ended the process under Node's default handling.
- 2c9fdd9: A streamed boundary that fails on the server can leave nested reads still pending. The server abandons those reads, and their records used to settle as `undefined`, which the client's fresh render of the failed fragment would then adopt as the server's answer. The server now unregisters abandoned records, so those reads compute on the client. The fresh render also spends an id on each element's hydration key, as the server did, so its reads line up with the server's records by id.
- ee73e05: Treat adapter-provided empty POST streams as zero-argument server function calls while continuing to refuse non-empty or invalidly tagged bodies.
- 5ab6c61: Add the `selectedcontent` HTML element to the JSX intrinsic element types.
- bacfb34: Add `serializeErrorStacks` to the serialization codec options (and `createSerializer`): error-stack disclosure defaulted to `NODE_ENV === "development"`, which describes the process rather than the artifact — a production build run with `NODE_ENV=development` shipped stacks to the wire, including application-code stacks for errors marked with `markSafeError`. Deployments can now pin `codec: { serializeErrorStacks: false }` regardless of the ambient variable (#3152)
- 32996e8: Add the server function runtime ABI as `@solidjs/web/server-functions` and the response helpers on the core entry.

  The `server-functions` subpath resolves per environment like the main entry: the browser condition gets the fetch transport (`createServerReference(id)` producing the client callable with the `url`/`GET`/`withOptions` surface, `configureServerFunctionsClient` for the endpoint and codec), while node/worker/deno get registration (`registerServerReference`, `registerServerFunction`, `getServerFunction`), the SSR in-process callable (`createServerReference(reference)`), and the web-standard `handleServerFunctionRequest(request, options) => Response` handler with `createEvent`/`provideEvent`/`transformResult`/`handleNoJS` hooks for integrations. Compiled `"use server"` output (@solidjs/vite-plugin) targets this module as its runtime. Event scoping defaults to the AsyncLocalStorage that `@solidjs/web/storage`'s `provideRequestEvent` parks on `globalThis[RequestContext]` — now a registered symbol so the separately bundled entries agree.

  The response helpers (`redirect`, `reload`, `respond`, plus `ResponseEnvelope`/`isResponseEnvelope`) export from the core `@solidjs/web` entry — both client and server builds, one import site regardless of usage. They construct plain `Response` objects carrying the protocol signals (`Location`, `X-Revalidate`, statuses); client-only actions return them and the integration interprets the Response in memory, while server functions return (or throw) the same objects and the HTTP handler forwards their metadata. `respond(value, init)` — `json()` from SolidStart/Solid Router, renamed for what it actually does: pair a value with the response metadata a naked return can't express. Progressive enhancement stays invisible: the carried response holds a plain JSON body so consumers without the client runtime (no-JS form posts, direct HTTP) get real JSON, while integrations read `value` with no reparse. Envelope detection uses a registered-symbol brand so identity survives the separately bundled entries.

- 977b176: Thread the document wire id down as the adopted frame's claim scope. The identity split binds the frame to the call ADDRESS (function id + args hash), but the document producer stamps `_hk` hydration keys and region fids under the bare wire id — so every adopted claim on an args-bearing call (e.g. a note list keyed by search text) derived a `:hash`-suffixed prefix, missed the registry, and re-rendered fresh clones whose inserts moved the server-rendered `{$frame}` regions into a discarded detached tree: streamed content flashed and went blank. `claimScope` is the runtime's existing seam for exactly this (nested region frames already thread the root's scope down); adoptBoundary now passes the wire id through it.
- 2a38f8a: Adopt @dom-expressions/runtime 0.50.0-next.32, which absorbs the router-agnostic wire protocols from Solid Router. Through the `server-functions` entries this adds: the flash cookie protocol (`FLASH_COOKIE`/`hasFlashCookie`/`clearFlashCookie` on both entries; `encodeFlashCookie`/`decodeFlashCookie` and the `FlashSubmission` shape on the server entry), `foldSetCookies` for replaying a mutation's `Set-Cookie` deltas onto request headers, `REVALIDATE_HEADER` as a named export next to the response helpers that write it, and `createNoJSHandler` — which `handleServerFunctionRequest` now applies to browser form posts by default, so form posts made without the client runtime redirect back with the outcome flashed instead of answering with a serialized payload (configure or disable via `handleNoJS`). Also fixes a thrown bodyless `Response` being nulled before reaching `handleNoJS`, which silently dropped the redirect target.
- f9a1e63: Frames: hydration claims are now gated to the adoption attach
  (`ctx.adopted`) — a stream-driven re-call of an adopted occurrence renders
  for real instead of claiming, so content the re-call displaces (moved-out
  `{$frame}` region ranges) is re-placed rather than silently dropped
  (dom-expressions#547).
- 70d0da6: frames: keep an adopted boundary's slot range reactive. The claim scope wrapped insert's accessor, so the binding's first read ran inside `runWithOwner`'s untracked window — reactive only by accident, via the re-read of whatever accessor that first read returned. A `<Loading>` answering a still-pending streamed fragment returns fallback NODES instead, leaving the effect with no dependency at all and the range permanently inert: the boundary's own resume still claimed the swapped-in server markup, so the region looked right, but nothing downstream ever re-rendered it (in the notes example, every navigation out of a late-settling note changed the URL and nothing else). The claim now wraps the insert CALL, so the first evaluation is the render effect's own compute — still under the producer's hydration keys, but tracked.
- 3d8a8a9: Point JSDoc `@description` links at the 2.0 reference docs (v2.solidjs.com), document `isPending`, point the console footer, diagnostics guide and cheatsheet links at the `next` branch, and replace the stale `onMount` advice in the server-side client-only API error.
- 59dd11f: Docs prep for the 2.0 reference auto-generation pass: backfill JSDoc examples on previously-undocumented public APIs (`getObserver`, `isDisposed`, `createRenderEffect`, `onCleanup`, `createErrorBoundary`, `createLoadingBoundary`, `createRevealOrder`, `flatten`, `enableExternalSource`, `NotReadyError`, `NoHydration`, `Hydration`, `isServer`, `isDev`); normalize inline JSDoc code fences to `@example` tags on the JSX components (`<For>`, `<Repeat>`, `<Switch>`, `<Errored>`, `<Reveal>`, `dynamic`, `<Dynamic>`); and tag cross-package wiring / compiler-emitted exports with `@internal` so the doc generator can hide them from the user-facing surface (`getContext`, `setContext`, `createOwner`, `getNextChildId`, `peekNextChildId`, `enforceLoadingBoundary`, `sharedConfig`, `enableHydration`, `NoHydrateContext`, `$DEVCOMP`, `$PROXY`, `$REFRESH`, `$TRACK`, `$TARGET`, `$DELETED`, `ssr*` helpers, `escape`, `resolveSSRNode`, `mergeProps`, `ssrHandleError`, `ssrRunInScope`). Also extends the `equals` field JSDoc on `SignalOptions` / `MemoOptions` to mention `isEqual` as the default.
- 34c65b8: CSR: async reads without a `Loading` ancestor no longer throw. The root mount now participates in transitions — when uncaught async surfaces during initial render, the root DOM attach is withheld until all pending settles and then attaches atomically. On the no-async happy path, `render()` still attaches synchronously before returning (via an internal tail `flush()`).

  **New `schedule` option on effects**

  `@solidjs/signals` exposes a new `schedule?: boolean` option on `EffectOptions`. When `true`, the initial effect callback is enqueued through the effect queue (the same path user effects already take) instead of running synchronously at creation. This lets the initial run participate in transitions — if any source bails during the compute phase, the callback is held until the transition settles.

  ```ts
  createRenderEffect(
    () => source(),
    v => {
      /* runs after flush, deferred by any pending transition */
    },
    { schedule: true }
  );
  ```

  `@solidjs/web`'s `render()` uses this option internally for its top-level insert, which is what enables permissive top-level async in CSR.

  **Dev diagnostic**

  `ASYNC_OUTSIDE_LOADING_BOUNDARY` is now a non-halting `console.warn` (severity downgraded from `error` to `warn`). With deferred-mount the runtime is correct; the diagnostic is an informative FYI rather than a correctness failure. The warning only fires during the synchronous body of `render()` / `hydrate()` — post-mount transitions (including lazy route changes) run under their own transitions with the guard off and do not emit this warning.

  Placing a `Loading` boundary remains the right tool when you want explicit fallback UI or partial progressive mount.

  **Known limitation: multi-phase async**

  Multi-phase async flows — for example, a `lazy()` component whose resolved body reads a second pending async memo — may still reveal partial DOM between waves. This is because the scheduler currently nulls `activeTransition` before running the completing flush's restored queues; a new transition started by recomputes during that phase does not re-stash already-restored callbacks. Single-wave nested async (including static siblings alongside a pending descendant) commits atomically. The multi-phase case is tracked as a follow-up; the recommended workaround today is to place a `Loading` boundary around multi-phase async subtrees.

- ce17c29: Type the anchor's scroll opt-out as `noscroll`, not `noScroll` (solidjs/solid-router#605). The client-navigation contract on plain `<a>` elements is spelled lowercase — `link`, `state`, `replace`, `preload` — like every other HTML attribute in these types (`novalidate`, `autofocus`, `crossorigin`), and the router documents and reads the lowercase form (`a.hasAttribute("noscroll")`); `noScroll` was the one camelCase outlier, so the spelling the router README shows was a type error. Runtime is unchanged: `setAttribute` and the HTML parser already lowercase the name, so existing `<a noScroll>` markup keeps working and only needs the spelling updated to type-check.
- 32163a9: A stylesheet released while it is still loading no longer hangs a gate that warmed it again inside the removal grace. The release schedules the element's removal 100 ms later; a mount in between (a `useHead` stylesheet under `<Loading>`) warmed the same registry entry and waited on that element's load, and the removal took the element out before it loaded. A removed link fires neither load nor error, so the boundary stayed on its fallback. The removal now settles a pending load the way an error does, and the gate warms the sheet again on a new element and waits on that one.
- bb51da6: `AssetManifest` admits a manifest that sets `_base` (#4502). It was `Record<string, Entry> & { _base?: string }`, and since `_base` also falls under the string index signature it had to be an entry too, so a manifest literal with `_base: "/"` did not type-check. The index signature now carries entries, metadata strings (`_base`, and any an integration stamps, such as the vite plugin's `_entry`) and `undefined`, so a read by key is an entry once narrowed (`typeof entry === "object"`). The server renderer narrows the same way: a metadata key enumerated while registering entry assets, or asked for by `resolveAssets`, is skipped instead of throwing.
- b160a5f: New `asyncArg` helper on `@solidjs/web/frames` (both faces): the type-level statement of the DR-2 value-tier contract at the slot border. What you pass is what ships — the promise / async iterable itself rides the data channel — but the client's prop read settles, so `Slot<P>` deliberately types the fill's props as the settled values. `asyncArg<T>(value: PromiseLike<T> | AsyncIterable<T>): T` is the identity that lets a server component pass an async value through a slot typed with its settled shape without widening `Slot`'s parameter type (which would leak async unions into every client fill's contextual typing).
- 2a0da2f: fix(web): refuse an async memo that resolves to an element (#4242)

  On the server, an async memo (or async iterable source) whose value is rendered output — JSX, a component's result, a `<Loading>`/`<Errored>` boundary — can no longer reach the hydration serializer. A boundary's output failed in seroval, so its record never resolved and the hydrating client waited on the memo forever (streamed, the boundary reverted to its fallback); a template object crossed as data, duplicating the markup, and streamed the client could not insert it (`UNRECOGNIZED_INSERT_VALUE`). The memo now rejects where its value lands, with the new diagnostic `ASYNC_MEMO_ELEMENT` (recorded on the observe channel; the dev message says what to do instead, other tiers carry the code), and its boundary contains the error like any render error: the nearest `<Errored>` renders its fallback and the client hydrates it; with none, the `<Loading>` fragment rejects and the client renders the subtree. Return data from the async memo and render the JSX from it. Ordinary data is never refused (only plain objects in the SSR template shape, boundary outputs and fragment arrays holding them count as rendered output), and content that never hydrates (`<NoHydration>`) is untouched.

  Also, a fragment failing while a boundary registered under an undefined key (one created inside an async memo's continuation) is pending no longer fails the whole request in `renderToStream`.

- 311cc4e: DR-2 value tier, client half: async values passed whole as slot args (promises, async iterables) suspend at the consumption read. The slot-props proxy routes an async-valued prop through a lazily created async memo under the occurrence's owner, so the read follows the normal async path — it suspends into the covering loading boundary and settles when the server's data chunk lands. Applies on both the live-props and static-args paths. (The shell gate this leans on — a fresh mount's covering `<Loading>` holding until the frame's first apply — shipped separately; here it's what gives a t=0 fill's pending async arg read its covering boundary.)
- 3cffd86: Async-mode renders (`await renderToStream(...)`) now produce the same bytes for the same data, whatever order the async sources settle in (#4028). Once the thenable is taken, hydration writes and the pending-promise stub batch are held until the serializer flush and handed to seroval sorted by hydration key, so reference ids and resolution chunks no longer follow settle order. A body-digest ETag now matches across renders whose only difference was API latency. Streaming consumers (`pipe` / `pipeTo` / `readable`) and custom serializers/sinks are unchanged.
- fd36d37: `attribution.enable(opts)` now returns the release of the hold it takes (idempotent, like `subscribe`), and options combine across holds by the most demanding request per key (the log prints while any holder wants it, a check runs while any holder wants it at the most sensitive threshold asked for, `historyLimit` is the largest), so a hold adds to what the engine does and never takes away what another asked for — a track enabled with `log: false` beside a console session leaves its log alone, in either order — instead of every call rebuilding the options from defaults. `disable()` is the full teardown whatever holds are outstanding (the console's reset), so re-enabling to reopen a window and calling `disable()` once cannot strand a hold. `enablePerformanceTracks` releases through the token. Dev builds create a component's `console.createTask` task only for components rendered while an attribution engine is installed — the stack capture per call roughly doubled dev mount for a session with nothing enabled; the tracks enabled at bootstrap still see every component's site.
- fd36d37: Attribution engine: shared-consumer foundation
  - `attribution.enable(opts)` is a hold on the engine and returns its release (idempotent, like `subscribe`). The engine is one per page and shared by every consumer (a profiler track, an APM adapter, a diagnostics capture); it stays installed while any hold remains, and the last release uninstalls and clears everything. Options combine across holds by the most demanding request per key — the log prints while any holder wants it, a check runs while any holder wants it at the most sensitive threshold asked for, `historyLimit` is the largest — so a hold adds to what the engine does and never takes away what another asked for, whatever order the holds were taken in; releasing a hold withdraws its requests. A hold taken while already enabled opens a fresh window over the ring buffers and folds without disturbing live tracking state or other consumers' subscriptions. `disable()` is the full teardown whatever holds are outstanding (the console's and a test harness's reset) — a consumer sharing the page releases its own hold instead.
  - New `AttributionOptions.checks` (default `true`). `false` turns off all five cost checks — `hotRuns`, `hotTime`, `wideDeps`, `unstableMemos`, `wideWrites` — at once, so a records-only consumer pays for none of their bookkeeping. Hold/long-hold/waterfall tracking are unaffected.
  - `isSilentHold` and `isLongHold` are exported from `@solidjs/signals/attribution` (inert in prod), so consumers apply the engine's own hold verdicts instead of thresholds of their own.
  - `InteractionEvent.at` is now the browser event's own `timeStamp` when `@solidjs/web` dispatches the handler (guarded against epoch-clock stamps), so it equals `PerformanceEventTiming.startTime` for the same interaction — a direct join to INP. New `InteractionEvent.inputDelayMs` reports event creation → handler entry; `handlerMs` is now entry → return, and `settledMs` continues to measure from `at`.

- fd36d37: Attribution engine: timeline records, and a `flushStart` hook

  Five new listener-gated records on `attribution.subscribe`: `create` (a computation's creation run — the mount flame), `effect` (an effect callback, timed and joined to its compute run), `flush` (one scheduler drain: runs, creations, whether it parked a transition, the interaction it served), `flight` (an async flight from origin to landing or abandonment, with the async node's owner path) and `fallback` (a loading boundary's fallback from show to hide). None is built, logged or folded unless something is subscribed to its type, so the console/agent readers pay nothing for records only a timeline wants. `OBSERVE.subjectOf` answers for the node-bearing ones.

  Core: a `flushStart` hook beside `flushEnd` (one drain, never nested), and `effectRunStart` now fires in observe builds like its `effectRunEnd` twin, so writes inside effect callbacks carry their `effect` origin in observe too, not only in dev. The observe core grows by 67 bytes minified; prod is byte-identical.

  The engine's effect-frame → node map is now filled by the first write inside a callback rather than by every callback (every reader resolves it through a write's origin, and most effect callbacks never write), which removes a WeakMap write per effect callback from the enabled engine's hot path.

  `@solidjs/web/performance-tracks` paints the new records: creation runs and effect callbacks on the `Effects`/`Memos` tracks, drains on the `Propagation` track (one wave per drain), flights and fallbacks on a new `Async` track.

- 7c14e23: Attribution: write provenance — who performed a change.

  Every root `ChangeRecord` now carries `origin`: the imperative frame that made the write. `interaction` (a user event — type, described target such as `button#next "Next →"`, and dispatch time), `effect` (the callback's name), `action` (the generator's name), `async` (the landing's node), or `external` (timers, sockets, promise callbacks — including writes after an `await` rather than a `yield` inside an action, the documented transaction escape). Frames nested under an interaction carry it: an action a click started (every step, including post-`yield` resumptions), an effect whose run a click's write caused, an async flight a click's write launched. Why-chains print the origin after the write; `RerunEvent.interaction` and `HoldEvent.interaction` expose the interaction a run or hold traces back to, and `SILENT_HOLD` now opens with what the user did and measures the wait from the event, not from the first parked flush.

  `@solidjs/web` declares the interaction around its two dispatch sites — delegated events (`onClick`, `onInput`, `onKeyDown`, pointer events: every INP-relevant type) and runtime-attached direct handlers (spreads, non-literal handler expressions) — via the new `DEV.attribution.withInteraction(ref, fn)`, which custom renderers and test harnesses can call themselves. New core dev hooks `effectRunStart`/`effectRunEnd` (replacing `effectRun`) and `actionStepStart`/`actionStepEnd`; all sites fold out of prod, verified byte-identical against the size scenarios.

- 8d249c7: External-audit fixes on the patch-list driver surface: family (projection/optimistic) arrays now decline the driver — their structural changes emit no row/slot ops and the proxy identity is stable, so an engaged list would freeze on optimistic or projection structure (classic mapArray handles them correctly, including on identity-swap handoff). Shallow slot-patch registration is now multi-consumer — two driven lists over one shallow array previously overwrote each other's channel. Adds `storeHasFamily` (with server stub) and regression tests for both.
- 3878001: The shared frame host passes `delegateEvents` to `createFrameHost` as the new `delegate` option — behavior-claim event arming flows through platform glue instead of a core-entry global, keeping dom-expressions' tree-shaken client subsets free of the event system.
- 515ff56: Server-component mounts pass their raw client props to the frame runtime for behavior-claim resolution: ref/on\* positions on server-rendered elements (compiled under the `serverComponents` option) resolve by prop name through the mounted frame's live props at dispatch and materialize time.
- 1226381: Bind `GET()` grants to the function identity they were declared about (#3237). The grant — GET/HEAD dispatch plus the CSRF origin-gate exemption — was keyed by id alone, so `register -> register -> GET(oldReference)` handed the NEW function cross-site GET execution on the strength of a declaration the old one signed. The grant now records the declared function, and a single `declaresRead(id)` check governs both dispatch and the 405 `Allow` advertisement; a stale or unverifiable declaration fails closed (GET refused, POST + origin gate required). A declaration or `withMeta({ method })` write that would change an existing grant's binding throws in dev and fails closed in prod, never silently rebinds.
- ecb68a1: Binding slots: the fill runs once per occurrence, untracked, under the occurrence's owner — as a component body and a template-slot fill do. State created in the fill lives as long as the occurrence; a top-level read is a one-time read (dev: `STRICT_READ_UNTRACKED`, naming the fill); getters are the reactive form. Handlers and refs are read once when an element binds and go through `assign`, so events delegate, tuples bind and interactions wrap as in client JSX. On the server an array at a handler position is a dev finding (reason `tuple`) instead of being flattened; only `ref` merges arrays. Template-slot fills are untracked on every render path and carry the same labelled warning.

  Breaking: `AttributeSlot` is renamed `BindingSlot`, with no alias, and its return is constrained (`SlotOutput<J>` / `SlotError<M>`, both exported) so an array, DOM node, function, async value or `$`-prefixed key is a type error on both sides. The diagnostic code `ATTRIBUTE_SLOT_POSITION` is renamed `BINDING_SLOT_POSITION`. The fill-shape finding also names async values.

- d4b10b5: Binding slots: a slot property placed as a child (`<strong>{list.remaining}</strong> items left`) is a text position. The server emits a comment pair around it, `<!--_s:t=<occurrence>:<key>-->…<!--/_s:t-->`, with the escaped t=0 value inside on the document face and nothing on the stream face; the client writes the text between the markers from the occurrence's render effect, and a refetch's morph keeps the client's text. Strings and numbers render; nullish and booleans render empty, as a client insert renders them. Any other value is a new client dev finding (`BINDING_SLOT_POSITION`, reason `text-shape`) and clears. The content of `<textarea>`, `<title>`, `<style>` and `<script>` is not a text position (a comment is literal text there); bind `value=` or a style property instead.

  Breaking: a slot property as a child used to render nothing and raise the `text` finding; it now renders and binds, and the `text` reason is retired.

- 7009adf: Bound the request body cap by the bytes actually received: a conforming Content-Length under the limit no longer skips the counting read, so an under-declared body cannot stream past `bodySizeLimit` into the decoder, and the abort/teardown coupling for abandoned uploads now covers declared-length POSTs too (#3236).
- 51392f3: Bound what a server-function call may send (#3115). The argument payload is buffered and decoded before dispatch, so its cost was paid before application code could decline it: a 32 MB body was accepted and decoded, and a modest argument list forced a range error out of any function when spread into the call. `bodySizeLimit` (default 1 MiB, matching the neighbours' server-action ceilings) now refuses an oversized POST body or `?args=` encoding with 413 before any decoding — a declared Content-Length is checked up front, a chunked body is buffered under the cap — and `maxArguments` (default 1000) refuses an oversized argument list with 400. Both are configurable through `configureServerFunctionsServer` and per-handler options; `Infinity` removes a bound. The decode depth cap also now holds whichever body format the caller selects (#3119): the plain-JSON format walked into a bare `JSON.parse` with no ceiling, where the framed codec enforced 64 levels — the same ceiling now applies to both, and a non-array argument encoding in either body format answers 400 instead of surfacing as the function's own failure.
- 5bef430: Move `createErrorBoundary`, `createLoadingBoundary` and `createRevealOrder` types to `solid-js/internal`; they remain runtime exports of `solid-js` but are no longer part of its public types (#3709)
- f5ad065: `broadcast(fn)` now shares data sources too. When a broadcast returns an async iterable of values (a generator of data), callers with the same arguments share one source: the first caller's runs, later callers' answers are closed unread, and each codec record is serialized once and written to every viewer. A viewer that joins later gets the latest value, then the shared stream. Before, a data broadcast was served per connection, exactly like `live`.
- 3c47d06: A broadcast live read with a plain form query (`?room=a`, no `?args=`) is now keyed by that query, so viewers of different queries no longer share one source.
- 90d1a51: A viewer that joins a running `broadcast` is sent each live range once, as it shows now. Its snapshot used to carry the frame as it first rendered and then every changed hole whole again, so a late joiner downloaded a big live table twice (about 600 ms to join a 2,000-row table, now about 120 ms).
- a40b6cd: `broadcast(fn)`: a live server function whose answer is the same for every viewer. It implies `live` (and so `GET`); at the live address every caller with the same arguments shares one server render, and each viewer is a tap on it. A viewer that joins later gets the frame as it stands, then the shared batches; the render ends with its last viewer. The outer body still runs per call (auth, redirects), and the shared render runs under its own request event, so per-viewer state such as the router's query cache never reaches it.
- cded919: Bump dom-expressions to next.22. Beyond the server-functions runtime, the bundles pick up a deduplicated `DOMElements` set (~1 KB minified for consumers that retain it) and hydration-time insert/event behaviors moved behind a runtime slot installed by `hydrate()`, so client-only bundles tree-shake them.
- adbdab3: Bump dom-expressions and babel-plugin-jsx-dom-expressions to 0.50.0-next.12.

  This picks up root-owned delegated event targeting: `render()` and `hydrate()` own delegated listeners for their root containers while compiler-emitted `delegateEvents([...])` declares only the delegated event names needed by compiled JSX.

- 153e80f: Bump dom-expressions and babel-plugin-jsx-dom-expressions to 0.50.0-next.13.

  This picks up the following runtime/compiler updates:
  - **Slot-owned node tagging** (resolves solidjs/solid#2030, solidjs/solid#2357): a single DOM node referenced from multiple JSX slots, or wrapped into a new slot's value between renders, no longer crashes `replaceChild` with "new child contains the parent" or vanishes during sibling-slot cleanup. Each runtime insertion now tags the inserted node with a per-slot symbol; destructive operations are gated on parent-and-tag ownership so foreign refs and migrated nodes are left alone. DOM renderer only.
  - **Init-throw scope cleanup**: when a user's render function (or anything inside `render()` / `hydrate()` init) throws, the partial render scope is now disposed instead of being orphaned, preventing leaked effects and stale subscriptions after a failed mount.
  - **Event-listener helper rename**: the compiler-emitted runtime helper that was previously `addEventListener` is now `addEvent`, avoiding the name collision with the native `EventTarget.addEventListener`. Compiler output reflects the new name automatically; runtime/userland code that imported `addEventListener` from `@solidjs/web` should switch to `addEvent`.
  - **JSX namespace cleanup**: previously tolerated `class:foo` and `style:foo` namespace syntax no longer gets special handling — both fall through to literal HTML attributes. Use `class={{ ... }}` for class toggles and `style={{ ... }}` for style properties.
  - **Static JSX marker**: the `/*@once*/` marker is removed from Solid's public JSX model. The compiler still recognizes a renamed `/*@static*/` marker for low-level cases (e.g. compiler internals), but Solid 2.0 guidance is to use normal reactive JSX, `defaultValue` / `defaultChecked` for DOM initial state, and `untrack` for intentional one-time JavaScript reads — not a marker-based replacement.

- 9b4dd76: Bump dom-expressions to next.21 with the streamed fragment comment-scan fix and the reusable serializer/JSON-codec module backing the new `serialization` entry
- 685d597: Bump dom-expressions to 0.50.0-next.30. Picks up the hydration fix for streamed `<Loading>` fallbacks (#2936): a pending boundary's placeholder scaffolding (`<template id="pl-X">` and its `<!--pl-X-->` end comment) is now excluded from hydration claim arrays, so a reactive text hole in the fallback adopts the server-rendered node and updates replace it in place instead of appending debris.
- 5e46732: In the dev build, a live `GET()` grant now survives an SSR program reload that re-evaluates the server module without the module that declared the read: a router's `query()`-declared reads no longer answer 405 until the next document render (#3564). The carried grant is provisional and dispatch-only — the origin gate stays on for that id, so a cross-site GET still answers 403 — until the live binding re-declares `GET()`; a `GET()` on a reference from the earlier evaluation grants nothing and no longer throws. Production builds are unchanged and still revoke the grant on every rebind (#3129).
- 2eb6e00: Cancelling a server function or frames stream partway through a chunk now ends it cleanly instead of failing as a malformed stream.
  - Chunk headers must be exactly `;0x` plus 8 hex digits plus `;`, and payloads must be valid UTF-8.
  - A stream that fails to decode is cancelled instead of being left unread.
  - The reader frees the memory from a large chunk once it is read.

- 617d195: Element claims fire after an element's initial attributes are applied, and the attributes whose writes re-claim are consumer-declared (#3923).

  A claim consumer (a router's link-state layer) is told about each `a[href]` / `form[action]` once per mount — with its dynamic `href`, `target`, `rel`, … already applied — instead of at creation before the binding effect's first run. Compiled output claims a static element at creation, an element with bindings at the tail of its binding effect's first run (under the owner captured at creation, since a held mount lands ownerless), and `spread` claims an `a`/`form` it applies after the first application (so `dynamic("a")` anchors are covered too). Writes before the mount claim never re-claim.

  Public API:
  - `registerElementClaim(handler, options?)` takes an options bag: `{ attributes?: readonly string[] }` names the attributes whose compiler-owned writes (`setAttribute`, `setAttributeNS`, `setProperty`, the spread's property path) re-claim an already claimed element — plain names; `prop:href` and `xlink:href` map to `href`. The write sites consult the union of every registered consumer's set. Default stays `["href", "action"]`, so existing consumers keep today's behaviour. New exported type `ElementClaimOptions`.
  - `claimElement(node, owner?)` (compiler-emitted primitive, `@internal`) takes the optional reactive owner the handlers run under.

  Without a registered consumer every hook folds away: the three every-page size scenarios (`app: CSR`, `app: compiled CSR`, `app: compiled hydrating`) are byte-identical.

- 54506e0: Clarify invoke's wrapper contract: declaration wrappers (GET, live) forward the invocation channel mechanically (1:1 call mapping); wrappers that share calls (deduping caches, multicast channels) opt in deliberately or decline, and invoke's error now directs callers to the underlying reference or the wrapper's own idioms.
- 3ce08e9: A string `class` value no longer stores a property on the element when it is rendered on the client. `className()` cleared its applied-classes snapshot with `node._$classes = undefined` before every string write, which added an own property to each element the first time its class was set, even though only an object `class` value ever fills that snapshot. It now clears the snapshot only when one exists. Mounting 1,000 table rows with six string class bindings each allocates about 118 KB less (1,793 KB to 1,675 KB), and a uibench tree render is 5 to 10% faster. Behavior is unchanged. The hydrating path still seeds the snapshot as before.
- ef2b02c: Internal cleanup with no behavior change: inline four single-use helpers (`hasContext`/`isUndefined`, `markCovered`, `shallowWithSymbols`), delete two dead ones (`isNextProxy`, `ownEnumerableKeysPlain`), and collapse `spread()`'s nullish-source handling into one accessor closure. A few dozen bytes off the app scenarios.
- d826cd3: The client error hook — `configureClientErrors({ onError })` from `solid-js`, and `render`/`hydrate`'s `onError` option in `@solidjs/web`: the prod-tier seam through which an app, or an error monitor, hears the one failure nothing else can see — an `<Errored>` / `createErrorBoundary` collected it and renders its fallback. The twin of the server's `configureServerErrors`. An uncaught error is not this hook's: the halt (`REACTIVITY_HALTED`) hands its cause to the platform's `reportError`, the channel every monitor already listens on.

  Once per error object (a `reset()` re-collecting the same failure says nothing new; a primitive is reported per sight); `ownerPath` carries the component labels where the runtime keeps owner names; no return — the client has no wire to map for; a throwing hook is reported and ignored. A root's own hook wins over the ambient one for failures under it.

  Pay-for-use: the hook machinery (`core/error-hooks.ts`) is retained by `createErrorBoundary` or the app's own `configureClientErrors` import; a root's hook is parked on the root owner under the registered `ROOT_ERROR_HOOK` symbol (defined in the scheduler), so `render` retains nothing for an app that passes none. Core floor unchanged; apps with a boundary +~200 B.

  **The server surface consolidates on the same name.** `onError` on `renderToStream`/`renderToString` and on `handleServerFunctionRequest` _is_ the server error hook (`(error, context) => wire | void`); `onServerError` is removed. A one-argument `onError` written for the old shape keeps working and now hears every handled failure — filter on `context.handling === "failed"` for the request-failing ones alone. New `handling: "serialize"` for a hydration value that would not serialize (what seroval's `onError` reported, for a render that passed one). With no hook anywhere, a failure that fails the request still reaches `console.error`.

- 8c8b591: Emit early preload hints for `clientOnly` modules. The bundler's module-URL
  pass (the same one that annotates `lazy()`) now also annotates
  `clientOnly(() => import("x"))` calls, and the server half resolves the
  module's client assets through the manifest seam lazy uses, emitting plain
  link hints (`modulepreload` for js, stylesheet links for css) so the browser
  fetch starts on HTML arrival instead of when the client bundle evaluates the
  `clientOnly()` call. Deliberately not filed into the hydration asset map:
  the module is not required for hydration — the fallback is what hydrates —
  so mapping it would make the "preloaded before hydration" contract lie.
  Without an injected module URL (untransformed code) or an asset manifest,
  behavior is unchanged.
- edb3e36: Fix hydrated `clientOnly` desyncing DOM bookkeeping for following siblings. The client half's post-settle swap was armed with `onSettled`, which registers a tracked effect — an id-consuming owner the server half (whose only owner is the fallback mirror memo) never mints. Every sibling created after a hydrated `clientOnly` therefore derived its hydration id one slot past the server's, its template claim missed the registry, and `insert` tracked a never-inserted phantom node: the sibling's first post-hydration re-render reconciled against the phantom and inserted the new content beside the orphaned server node instead of replacing it (first surfaced as duplicated nodes after an HMR hot-swap of a component following a `clientOnly`). The swap is now armed through `sharedConfig.onHydrationEnd` — the ownerless "all hydration complete" channel — so `clientOnly` consumes exactly one child id on both sides.
- 56918c6: Close a serialized async iterator once the response that carries it is abandoned. When a `renderToStream` consumer cancels the readable or a `pipe` sink throws, the render is disposed, but the tapped iterator handed to the serializer kept delegating `next()` to the source, so an iterable memo, an async memo that resolves to an iterable, and a generator projection kept pulling (or never ran their `finally`) for as long as the source lived. The tapped iterator now answers `done` and calls the source's `return()` once its computation is disposed, and the projection pump closes its source when it stops for disposal. The render's wind-down also closes the serializer, which returns every async iterator it is still pulling — including a source whose pending `next()` never settles, which the disposed check on the next pull could never reach.
- fd36d37: `sourceNames.bindings`: compiled binding effects are named by what they write. An attribute effect gets `<tag>.<attribute>` as written (`span.textContent`, `div.class:active`, `div.style:color`; a template's merged effect lists all of its bindings), a hole's insert is named for the parent it fills (`div.children`), and a spread passes its tag so the runtime labels its attribute effect `div.spread` and its children insert `div.children`. The names travel as a trailing options argument on `effect`/`insert` (`{ name }`) and a trailing string on `spread`; `@solidjs/web`'s `effect`, `insert`, and `spread` accept them and put them on the render effect nodes, where the dev and observe tiers show them in owner paths, attribution chains, and the Propagation track — a binding effect reads `span.textContent ← count` instead of `effect ← count`. Production ignores the names; output with the option off is unchanged. DOM output only; `sourceNames: true` turns it on with `components`.
- fd36d37: Rename the compilers' `componentNames` option to `sourceNames`, now `boolean | { components?: boolean }`. `sourceNames: true` (or `{ components: true }`) is what `componentNames: true` was — the tag as written in source as `createComponent`'s third argument, on DOM and SSR output. The option is now the home for every kind of source name the compilers can carry into output for the dev and observe runtimes to label the reactive graph with (binding effects and primitives follow); the object form picks kinds. `@solidjs/compiler` rejects `componentNames` as an unknown option, so a stale `@solidjs/vite-plugin` fails loudly rather than compiling without labels.
- 02e0ebf: Enforce the `Location`/`X-Revalidate` bounds at the transport edge (#3158). `redirect()` and the revalidate helpers refuse over-long values, but a hand-built `Response` reached the wire unchecked — a ~1 MB `Location` became a ~1 MB redirect header, to die at the proxy after the mutation committed. The bound is now a property of the transport, one check where the composed headers leave for every producer; the helpers' authoring-time throws remain the legible fast path. Refused, never trimmed: a cut target is a different address, a dropped revalidate key is a silently stale cache.
- ec52360: Contain flight-data collector errors per source: a throwing collector no longer fails the mutation response (the client received an error for a mutation that succeeded) or drop the other sources' slices — the failing source is simply omitted and logged.
- f3accb3: Container tier at the slot border (DR-2 case 3): projections passed as slot args to server components cross as bounded async traces — one snapshot, then PatchOp batches — and materialize on the client as live read-only projections. Server: the projection trace registry (`getProjectionTrace`) with a multi-consumer shared pump (one source iterator drives an append-only patch log; hydration resume and every slot crossing replay from their own cursor, snapshots captured only at stable pull boundaries). Client: `materializeContainerTrace` — a projection fed by the trace under its own root; the container reference is available synchronously, reads into it suspend until the snapshot (the fill's own `<Loading>` covers them), patch batches apply granularly, the trace's end latches the last state. The frames client installs the materializer, revives document-face `{ $tr, $ta }` marker literals at arg-read, and classifies containers FIRST and trap-safe (a pending projection's property probe throws not-ready): the slot props proxy returns the store instead of async-probing it, and the record-dedupe compare identity-tests containers through the host's `isContainer` hook.
- 61bb177: `createOwner` leaves solid-js's public types: it is typed only through `solid-js/internal`, like the boundary primitives behind `Errored`, `Loading` and `Reveal` (#3709). It stays a runtime export for the renderers. Solid 1.x had no `createOwner`, and application code that used it in an RC should host a scope with `createRoot()` (its `dispose` argument can be passed around as a plain function) and re-enter one with `runWithOwner()`. A detached `owner.dispose` keeps throwing, since it is a method and not part of the public API (#4444).
- 8923ac6: Shrink CSR bundles by moving the hydration-phase coordination seams (`sharedConfig.isHydrationInProgress` / `sharedConfig.onHydrationEnd`) out of the `sharedConfig` object literal and into `enableHydration()`, matching the null-slot pattern every other hydration hook already follows. Declaring them in the literal retained their bodies and the hydration-phase bookkeeping they close over (`_pendingBoundaries`, `_hydrationDone`, the callback list) in every client bundle; installed by `enableHydration()` they shake out of pure-CSR builds (≈100 B brotli on the CSR size scenario, ≈80 B on the minimal-app floor). Both fields were already typed optional and documented as cross-package internal wiring; consumers treat absence as "not hydrating" — the refresh runtime already optional-chains, and `clientOnly` now falls back to a bare `queueMicrotask`, which is byte-for-byte the behavior `onHydrationEnd` itself had outside hydration.
- 1212095: Serializing a value that holds a cycle no longer copies the parts of it that have nothing to replace. An object an async memo answered with and a store also held stayed one object in the hydration data only when the store had no cycle; with one, the client got two copies (#4846).
- 86cf504: `data-*` attributes type-check in props objects (`ComponentProps<"div">`, `JSX.HTMLAttributes<T>`), not only in JSX: a template-literal index signature on `ElementAttributes` (#4082).
- a14c138: Dedupe the requested single-flight source ids to a first-seen-order set at entry, so a repeated id runs its collector once and echoes once in the response header instead of multiplying work by the caller-controlled list length (#3251)
- cdf4542: fix(web): only a server function call made inside an action gets the default revalidation (#4913)

  A non-GET call made while an action body runs (a core `action`, or a router `formAction`) is a mutation: it asks for single-flight collection, and its response reaches the flight consumers even with nothing folded, so a router revalidates every query. A call made anywhere else, such as a query's fetcher, no longer does, which stops the refetch loop that started in rc.22. Explicit `X-Revalidate` keys and redirects still reach the consumers wherever the call was made.

- 8506dbf: fix(web): a `deferStream` source that rejects on the server hydrates as a rejection, so `reset()` refetches it on the client (#4747)
- bd38a8f: Delegated events no longer keep an unmounted component alive through `currentTarget`. Event delegation simulated `currentTarget` with a getter created for each event, and V8 can keep the first such getter in the shape every event of that type shares, along with the event, its target and the component around it. `currentTarget` is now set as a plain value when a delegated handler runs.
- 6d2bdeb: Move delegated event handlers off the `$$<type>` element key Solid 1 uses.

  Solid 1 delegates from `document` and fires any `$$click`/`$$input`/… it finds while walking up from the target, so a 1.x runtime on the same page — an older embedded widget, a devtools panel built on 1.x — ran every delegated handler in a 2.x app a second time. Compiled output and the runtime now stamp `_$$<type>` / `_$$<type>Data` instead; neither version can see the other's handlers, in either nesting direction.

  The key, the `_$SOLID_EVENT_OWNER` mark, and the walk rules are documented in `client.ts` as the delegated-event wire contract shared by every Solid copy on a page. Anything reading `el.$$click` directly must switch to `el._$$click`.

- 76e9094: Delegated dispatch removes its `currentTarget` and `target` overrides from the native event when its walk ends. Native listeners that run later in the same dispatch, such as ones on `document`, `window` or an element above the render root, read their own `currentTarget` again instead of the last node Solid visited.
- 17b0bda: Deprecate `<Dynamic>` in favor of `dynamic()`

  `<Dynamic component={…}>` is the same primitive as `dynamic()` with a worse shape: the tag travels in the props bag, so every instance merges `component` in at the call site, `omit`s it back out inside, and builds a fresh `dynamic()` factory (with its memo) because a JSX wrapper has nowhere to hoist one. Polymorphic-component libraries end up omitting `as`, handing the tag to `<Dynamic>`, which merges it back in under `component` to omit it again. `dynamic()` has none of that for one extra line:

  ```tsx
  // before
  <Dynamic component={multiline() ? RichTextEditor : "input"} value={value()} />;

  // after — hoist per component instance, or per module for a constant tag
  const Field = dynamic(() => (multiline() ? RichTextEditor : "input"));
  <Field value={value()} />;
  ```

  `Dynamic` and `DynamicProps` are marked `@deprecated` (editors strike them through; no runtime warning). They remain available in 2.0 — the RCs are past public API removals — but new code should use `dynamic()`. The migration guide and control-flow RFC are updated accordingly.

- bd22ac8: Rename the three legacy client dev artifacts to the `<entry>.dev.{js,cjs}` convention every other dev build already uses: `solid-js/dist/dev.*` → `dist/solid.dev.*`, `@solidjs/web/dist/dev.*` → `dist/web.dev.*`, `@solidjs/universal/dist/dev.*` → `dist/universal.dev.*`. With server dev builds now shipping as `dist/server.dev.*`, a bare `dev.js` no longer says which entry it is the dev build of. The `exports` maps are updated; only code deep-importing `dist/dev.js` directly (bypassing `exports`) is affected.
- 721eb06: Performance tracks no longer run the attribution cost checks by default (#3739). `enablePerformanceTracks()` — which `@solidjs/vite-plugin` calls in every `vite dev` session — now takes a records-only engine hold, so the six cost checks (`hotRuns`, `hotTime`, `wideDeps`, `unstableMemos`, `fanOut`, `wastedRecompute`) are opt-in again. To turn them back on, pass `enablePerformanceTracks({ attribution: { checks: true } })` (or `performanceTracks: { attribution: { checks: true } }` in the vite plugin), or take your own `attribution.enable()` hold. In dev builds, the `insert` child-resolution effect (which must track each row's resolved child, e.g. every `<Show>` row of a `<For>`) is also exempt from `WIDE_SCOPE_DEPS`; `HUGE_FAN_IN` still covers it.
- 711b557: Move the #3338 diagnostics out of prod bytes. The `lazy()` "not preloaded" explanation and the document-root preload-failure framing are dev-only; prod keeps terse messages and, at a document root, hands the preload failure itself to `reportError` (no wrapper `Error`). The `haltReactivity` `reportError` hand-off is compacted.
- 7599885: Dev diagnostic `UNSCOPED_HOLE_ALLOCATED_IDS`: an unscoped hole that took hydration ids at a position the other side does not share (#3567 follow-up)

  The one hydration-key gap left after #3599 is a bare identifier bound to a function — `const renderHead = () => props.header; <div>{renderHead}</div>`. The compiler sees a value and scopes nothing; both runtimes unwrap the function, but not at the same point (the client's `insert` at the statement, the server's `ssr()` inside the walk after every scoped sibling reserved its slot), so the keys of the hole's content and of the holes after it permute. `JSX.Element` excludes functions in 2.0, so type-checked code cannot write this hole; by ruling it is **not** scoped (no production cost for a shape the types reject). Instead the dev builds detect the permutation and raise `UNSCOPED_HOLE_ALLOCATED_IDS` (`warn`, kind `render`, once per site) on both server render and client hydrate. The server reports structurally — the counter's next id when the hole was registered (`data.registered`) differs from the one it was evaluated at (`data.before`, `data.after` after it ran); the client, which always builds in place, reports when the content it built inside an unscoped function hole moved the counter and missed a server-rendered key. A function hole with nothing scoped after it lands on the same ids on both sides and stays silent (a boundary's zero-arity `fallback={() => <F />}` thunk built by the consuming hole is that shape). `data.name` is the function; the message names the fix: call the function at the hole (`{renderHead()}`) or pass the built value. Scoped holes, memo and component accessors, `children()`, `<For>` rows and the runtime's own children inserts never raise it.

  Plumbing: a dev-only `sharedConfig.devPeekNextContextId()` on both `solid-js` facades (the next child id of the current owner, read without consuming — on the server without materializing a pending hole slot), installed under the dev gate so the prod and observe artifacts of `solid-js` and `@solidjs/web` are byte-identical to before.

- da50a36: Warn in dev when a scripted server function call is answered with 304 Not Modified (#3101). The scripted transport sends no conditional headers, so a hand-rolled 304 resolves the call to `undefined` rather than "unchanged" — the warning points at GET-declared reads with ETag/Cache-Control, where the browser owns the conditional exchange and replays its cached answer.
- 6717d35: Diagnostic code consolidation. Codes are public API (the Sentry fingerprint roots); three renames.
  - `WIDE_WRITE` is folded into `HUGE_FAN_OUT` — one code, one threshold story. The core's always-on check warns at 2000 subscribers; the attribution engine's `fanOut` threshold (default 250, was `wideWrites`) warns earlier while it is enabled and reports through the same emitter, so `data.count` is the subscriber count and, from the engine, `data.write` says which write reached it (`"write"`, `"refresh"`, `"async"`). One WeakMap dedupes both reporters (re-warn after another 500). `AttributionOptions.wideWrites` → `fanOut`.
  - `SERVER_FN_ERROR_SANITIZED` and `SSR_ERROR_SANITIZED` are one code, `SERVER_ERROR_SANITIZED` — the same fact from two roads. `data.source` is `"server-function"` (severity `error`, from `@solidjs/web/server-functions`) or `"ssr"` (severity `info`, from the SSR `<Errored>`/rejection path); `data.error` is the original and `data.wire` the replacement on both.
  - `ASYNC_WATERFALL` is client-only again: the server's boundary-passes verdict is its own code, `SSR_BOUNDARY_WATERFALL` (kind `ssr`; `info` for two sequential waits, `warn` for three or more; `data: { boundary, passes, sequentialMs }`). `data.side` is gone with it.

- 6c8c956: Diagnostics console addressability: compiled JSX binding effects (attribute, class, style, property, spread, insert) are tagged in dev with the element they write, and a console diagnostic about such an effect prints that element as a second argument — hover highlights it on the page, click jumps to it in the Elements panel. Why-chains (`DEV.attribution.enable()` logging) print as collapsed console groups, one headline per run with the causes inside. The once-per-code footer now pairs the installed skill path with the file's stable GitHub URL, anchored to the code's section.
- 4a99c84: `effect` and `insert` take `loc` beside `name` in their options, and `spread` a trailing `loc` after its tag — the source site the compiler emits under `sourceNames` `locations` — so a diagnostic about a compiled binding reports `at src/App.tsx:14:7` and carries `event.loc`. Dev and observe builds keep it on the node; production ignores it.
- 56c309c: Direct server-function calls no longer report thrown `Response` or `ResponseEnvelope` values as `server-function/thrown` failures, matching HTTP dispatch. Callers still receive the response or the envelope's value. A response that reaches a boundary or the render root is still reported by the renderer.
- 83aa07c: Dev warnings, diagnostic guide links and JSDoc links point at docs.solidjs.com, which now serves the Solid 2.0 docs. v2.solidjs.com redirects there, so links in earlier releases keep working.
- c08e974: Document the per-handler `wrapInvocation` option as entry-only (#3240). Ruled: entry-only semantics are kept — the option wraps exactly the invocation the request addressed, and nested direct server-function calls made by the dispatched body are not re-wrapped by it; hop-by-hop policy belongs to the configured (ambient) hook, which wraps every direct call. TSDoc only, no runtime behavior change; the boundary is now pinned by a regression test.
- 9e6c867: Document the `createEvent(request)` contract: the request is a standards-shaped `Request` and nothing more. Body-size enforcement may hand a rebuilt `Request`, so host-specific fields on the inbound object are not carried; hosts surface platform handles on the event from their own request.
- 3bcce84: Document-face live holes (Stage 4): `inServerComponentScope` gates live-hole arming and the iterable-memo pump to server-component render barriers on the document face, and the frames client pumps the `sc:live` channel record — one module-level reader broadcasting hole/attr ops to every adopted boundary (geometry routes; a log replay catches up boundaries that adopt after ops arrived, and call-driven streams supersede document ops).
- 663031d: Fix the document live channel (`sc:live`) crossing as an async iterator instead of a ReadableStream. The hydration serializer's channel guard (#3468) treated every async iterable as a source to wrap, and Node's `ReadableStream` is one — so the frame sink's hole/attr op channel reached the client in a shape its pump (`getReader`) never reads, and a server component streaming into the initial document froze at its first value (the chat welcome stopped after its first paragraph). A `ReadableStream` now keeps its type through the guard: a stream over the source's chunks whose failure crosses sanitized, like a rejection.
- dd163c5: Apply document-face `slot` ops from the `sc:live` channel (DR-2 case 1 at t=0): a re-emitted occurrence record updates the adopted occurrence's live props in place. Slot ops are store-keyed rather than geometry-routed — two boundaries can share an occurrence name — so they carry the producing frame's id and only the owning boundary applies them.
- 8fec5a3: Document the supported document-shell hydration pattern on hydrate(): when the server renders a full document but the client hydrates only the app subtree, wrap the shell in NoHydration and re-enter with Hydration around the app so both sides share a hydration id namespace (#3000). The pattern is now pinned by server/client test pairs.
- 5dd2949: Update dom-expressions to 0.50.0-next.15 under the new `@dom-expressions` npm scope (`@dom-expressions/runtime`, `@dom-expressions/babel-plugin-jsx`, `@dom-expressions/hyperscript`, `@dom-expressions/tagged-jsx`). Includes the upstream fix where awaited `renderToStream` now waits out blocked root holes (#2779) and the server `mergeProps` sourcing fix (#2815). `@solidjs/html`'s runtime shim follows the upstream SLD → Tagged JSX rename (`createTaggedJSXRuntime` / `TaggedJSXInstance`).
- a497d4b: Remove `state`, `noscroll`, `replace`, and `preload` from core anchor JSX types. They are not standard `<a>` attributes; a routing integration declares them by augmenting `AnchorHTMLAttributes`. `link` stays — it is the shared explicit-links opt-in, and the SSR claim bag already copies that name. Media and webview `preload` attributes are unchanged. Types only.
- 96b615d: Remove the internal `scriptNonce`/`styleNonce` exports from the server build. They stayed exported after #4016 only because `@solidjs/vite-plugin` ≤ 3.0.0-next.49 imported them. 3.0.0-next.50 projects the nonce itself (solidjs/solid-vite-plugin#409). Apps must use `@solidjs/vite-plugin` 3.0.0-next.50 or later with this release.
- 1d3ec5d: `dynamic`'s source type admits `AsyncIterable<T>` — the answer of a `live` server component reference. Type-only: `dynamic` is a memo and already pumped the iterable.
- 1d3ec5d: `dynamic`: a live server component's reconnect after its source switched arguments keeps the mounted instance at the standing address. The binding equals-gate read "the address that is not the delivered one" as incoming, but the memo holds its first (kept) resolution forever, so the reconnect's re-yield of the standing binding swung the frame back to the document's address and the reconnect's render landed where nothing was bound. The gate now reads its arguments as `(prev, next)` and delivers `next`'s address when it is not the one showing.

  Signals: the lane landing in `asyncWrite` now calls a user `equals` comparator as `(prev, next)`, the order every other commit path uses (it passed `(next, prev)`).

- 4afc662: Move `dynamicComponent` into `solid-js`. `@solidjs/web` keeps `dynamic` and re-exports `dynamicComponent`.
- d8d8c95: Reshape `createDynamic` into a `dynamic` factory.

  `createDynamic(source, props): JSX.Element` is replaced by `dynamic(source): Component<P>` — a `lazy`-style factory returning a stable component whose identity is driven by a reactive (and optionally async) source. `source` may return `null | undefined | false` to render nothing, so `() => cond() && Comp` works directly.

  ```tsx
  const Active = dynamic(() => (isEditing() ? Editor : Viewer));
  return <Active value={value()} />;
  ```

  The `<Dynamic component={...}>` JSX wrapper is unchanged at the call site; it now delegates to `dynamic` internally. Direct callers of `createDynamic(source, props)` should use `<Dynamic>` or `createComponent(dynamic(source), props)`.

- e999401: Fix a remounted `dynamic` server-component site rendering the first resolution's content instead of the latest call's (the away/back navigation regression on the identity split). `dynamic`'s kept-resolution path returns `prev` — a binding whose `.address` is frozen at the first resolution — and delivers fresh addresses only to currently-mounted sites, so a site that unmounts and later remounts initialized its address accessor from the stale binding: the fresh mount bound the first call's resident store (the SSR payload, in the document-adoption shape) while the remount's refetched response warmed a store nothing was bound to. The latest resolved address is now tracked at the `dynamic()` level and new mounts initialize from it; live-delivery into mounted sites is unchanged.
- 1af28a1: Call `runHydrationEvents()` after `dynamic()` spreads props onto a string tag, so events the hydration script queued for a `<Dynamic>` element are replayed instead of being dropped until `_$HY.done`.
- 365f37d: Fix a hydration key miss on a `dynamic()` / `<Dynamic>` element whose prop getter mints a hydration id (a conditional expression over a signal compiles to a condition memo) and whose children include an element (#3741). The client's runtime `spread` inserted `children` before running its attribute effect, while the server's `ssrElement` read attributes first, so the memo and the child element took each other's ids and the child was rebuilt instead of claimed. `spread` now applies attributes before inserting children — the order a compiled element already uses — and `ssrElement` reads a `children` prop after every attribute regardless of key order. Observable on the client: a `ref` on a `dynamic()` element now runs before its children are inserted, as it does on a compiled element.
- d2a36f5: `dynamic(source, { static })` and `isStatic(o, key)`

  `dynamic()` pays for a factory memo plus a per-instance memo so the source can
  change. A great many call sites never change: a runtime `styled()` that always
  renders `"li"`, and — the case this exists for — a polymorphic component whose
  `as` arrived as a literal. The compiler encodes `as="button"` at a call site as
  a data property and `as={isLink() ? "a" : "button"}` as a getter, so which one
  the caller wrote is readable at runtime.

  `isStatic(o, key)` reads it: one descriptor lookup, no read of the value,
  nothing tracked, looking through `merge()`/`omit()` views to the leaf that owns
  the key. Data property or absent-from-a-fixed-key-set is static; a getter, a
  store key, or a memo-backed `merge()` source is not.

  `dynamic(source, { static: true })` then says the source cannot change: it is
  called once, untracked, at `dynamic()` time, and each instance renders the
  result with no computation of its own — a tag goes to the compiled element path
  (create or claim, spread), a component is called directly. No owner is created
  on either side, so hydration ids stay aligned between server and client. A
  static source may not return a promise.

  ```tsx
  function Polymorphic(props) {
    const Tag = dynamic(() => props.as, { static: isStatic(props, "as") });
    return <Tag {...omit(props, "as")} />;
  }
  ```

  `as` stays public and reactive; the literal case stops paying for it. Note the
  two paths produce DIFFERENT hydration ids (the memo path's element sits one
  owner deeper), which is fine because `isStatic` reads the same descriptors on
  both sides — but it is why the classification must be per instance rather than
  per component.

- c452850: `dynamic()` / `Dynamic` with a tag-name source honor an `xmlns` prop when creating the element (#3386)

  The compiler resolves a tag's namespace from its parent at build time; the `dynamic()` runtime path creates the element before it has a parent, so a tag that exists in both HTML and SVG (`a`, `script`, `style`, `title`) was always created as an HTML element — `<svg><Link href=…/></svg>` with `Link = dynamic(() => "a")` produced an HTML anchor inside the SVG tree. The instance can now say which one it means with the same attribute compiled JSX uses for the same purpose: `<Link xmlns="http://www.w3.org/2000/svg" href=…/>`. Like `is`, `xmlns` is read once, untracked, at creation (the DOM can't re-namespace a node) and then applied as an ordinary attribute, so a client-rendered element carries the same attribute the server serializes. Without `xmlns` the namespace is still inferred from the tag name. Hydration is unaffected: it claims the parser-namespaced node.

  Types: `xmlns` is now accepted on the four tags that exist in both HTML and SVG (`a`, `script`, `style`, `title`) in addition to the SVG/MathML attribute sets that already had it — those are the only tags where the attribute changes what gets created, and the compiler has honored `<a xmlns=…>` on them all along. Unambiguous HTML tags (`div`, `span`, …) still reject it. `dynamic()`'s tag-name components inherit it through their intrinsic attribute types. Also syncs `@solidjs/h`'s generated JSX types.

- 7302320: A server function called with one argument whose encoding has no bytes (`''`, an empty `URLSearchParams`, `Blob`, `ArrayBuffer` or `Uint8Array`) receives that value when the host passes the request on with no body, as Node adapters do for `Content-Length: 0` (#4939). The format tag says one argument was sent, so the server decodes it from the empty body. Before, the call ran with no arguments: `echo('')` ran as `echo(undefined)`. An untagged empty POST is still a zero-argument call.
- 2f18c56: Deliver a server-function encode failure as a failure, not an empty success (#3117). When the codec could not encode a result, the head was already committed — status spent, no error tag possible — and the body simply stopped; a truncated body decodes to `undefined`, the same answer a void function gives, so a mutation that ran and committed its side effects was indistinguishable from one that returned nothing, and a data layer might retry it. The failure now travels in band: a terminal error-trailer frame (a `!`-prefixed payload on the existing chunk framing, unambiguous because codec frames always open with `{`) that the decoder throws — as the call's failure when it is the first frame, and into every still-pending async value when a later value's encoding fails mid-stream, with the delivered head keeping its data. The trailer is sanitized like any thrown error (generic in production, cause preserved in dev via `Server function result could not be encoded: …`). Version skew degrades safely: an old client reading a trailer fails the call with a decode error rather than resolving `undefined`.
- fbe5bef: Encrypt the no-JS flash cookie (#3239). The flash carries the submitted form input — whatever the user typed — so its payload is now AES-GCM encrypted under a key derived (domain-separated) from the deployment secret: `configureServerFunctionsServer({ secret })`, falling back to the `globalThis.__SOLID_SECRET__` value the Solid bundler plugin injects into server builds. With no secret configured the outcome is withheld rather than sent in the clear (the post still redirects; dev builds warn once). Decryption failure — a tampered cookie, a rotated secret — reads as "no flash". The cookie now also carries `SameSite=Lax` and `Max-Age=60`, and `encodeFlashCookie`/`decodeFlashCookie` are async.
- 292bdc5: Enforce provideEvent's exactly-once contract on direct SSR calls too: the invocation count #3172 added to HTTP dispatch now guards both legs through a shared `provideEventOnce` seam, so a hook that double-invokes or skips the callback fails loudly during a render instead of silently double-committing a mutation or answering `undefined`, while synchronous direct calls keep returning their value synchronously (#3246).
- c7c0ffb: `provideEvent`'s invocation contract is enforced at HTTP dispatch (#3172). A hook that invoked the callback twice double-committed a mutation under a 200, and one that never invoked it answered a void success without running the function. A second invocation is now refused before the function body runs again, and both violations fail the request with a sanitized 500 (the hook is named in development), re-checked after the hook returns so a swallowed refusal cannot answer 200.
- 53280e7: The error hooks and `SSR_RENDER_ERROR_CONTAINED` tell where an error was thrown apart from where it was met.

  `ownerPath` on `ClientErrorContext` and `ServerErrorContext` is now where the error was **thrown**: the labels root-first up the owner chain of the computation that threw — the component that broke — falling back to the boundary's chain when the throw crossed nothing the runtime could name. A new `boundaryPath` is where it was **met**: the same labels up the chain of the `<Errored>` that rendered its fallback (client and server) or the `<Loading>` that shipped the rejection (server, `handling: "client"`). Before, `ownerPath` was the boundary's on both sides, so every component under one boundary grouped into one path. On the client the engine's status wrapper already named the thrower (`StatusError.source`); on the server the owner scopes stamp it as the error escapes. The `SSR_RENDER_ERROR_CONTAINED` finding follows: `ownerPath` locates the throw, `data.boundary` / `data.boundaryPath` the boundary.

- f5cf675: An `<Errored>` around a `<Loading>` whose async read fails during a streamed render now shows its fallback in the server HTML outside server components too, and the client adopts it. Before, the boundary's HTML was empty until hydration (neither the loading nor the error fallback), and the hydrating client rendered the failed boundary from scratch: it asked again and showed the loading fallback. Now, when the `<Loading>` is all of the `<Errored>`'s content, the server draws the error fallback in its place (in the shell, or in the streamed fragment after the shell) and serializes the error at the `<Errored>`, so a client that hydrates after the failure arrived claims that markup and adopts its data without asking again, and recovers when the content's inputs change, as for any hydrated failure (#4273). A client that hydrated before the failure arrived renders it once, with nothing of the server's swap left beside it. With markup between the two boundaries the server still leaves the position blank and the client renders the failure (#4287).
- 542ff6f: An `<Errored>` whose fallback reads async data, around a `<Loading>` that fails after the shell, now streams its fallback once that data is ready, and a client hydrating after it arrived claims it. Before, the failure landed while the fallback's read was still pending, so the server had no markup for it. On its own, the boundary swapped to a blank and the client rendered the failure itself, asking for the failed read again. Inside an outer `<Loading>` still pending, the outer fragment arrived with the Errored region blank, and the client hydrated against the blank with warnings and showed nothing there. Now the failure waits for the fallback, as a swap to a fallback waits for the fallback to be ready: the loading placeholder stays until the finished fallback replaces it (carried by the outer fragment when that is still pending), and the error is serialized with it (#4306).
- a964f03: A 2xx the client transport cannot recognize now fails the call instead of resolving as `undefined` (#3173, revisiting #3087). A captive portal, WAF interstitial, or misrouted SPA index answering 200 with HTML was indistinguishable from a void result; the transport now requires a success response to carry the runtime's body-format tag (stamped on every encoded response, void included) or the verbatim-passthrough marker, and rejects anything else with the status and content-type named. Genuine void results and raw passthroughs are unaffected; the header alone is judge, never the body.
- 6c7f186: A reactive spread that evaluates to a falsy value (`{...(cond() && { k: 1 })}`) contributes no props, as `{}` does, on components and elements, on the client and the server (#4937). Since rc.9 it threw `Cannot use 'in' operator … in false` and halted reactivity: function sources were only checked for nullish values.
- 0043643: Document two boundaries of the client `fetch` option's contract: a retrying wrapper may re-send a request that got no response but must never replay one whose response ended (mid-body death may have executed a mutation; live-source reconnection is the runtime's job), and the call-to-request mapping is delivery detail, not contract.
- c85b610: Stream-mounted slot fills now dispose at occurrence unmount (the lifecycle matrix's cleanup gap). A fill invoked from a stream microtask used to render under the boundary's owner, so its `onCleanup` and effects survived a later response dropping the occurrence and only died at boundary dispose — a leak for keyed churn in long sessions. Those fills now render under a per-occurrence owner tied to the frame's occurrence-level cleanup: a response that drops the occurrence (or a morph that destroys its range) disposes the fill's reactive scope right there, and a re-invocation supersedes the previous scope before rendering.

  Live-render invocations — a reveal boundary's content render, the t=0 adoption sync — deliberately keep their ambient owner. The covering render already owns their lifetime, and tying them to frame cleanups is actively wrong: the frame's zombie heuristic reads "mounted nodes without a parent" as a destroyed mount, but a pending fill's nodes are legitimately detached while its covering boundary shows the fallback — disposing there would kill the live pending effect and reveal the segment over a hole.

- 2f7dc84: First mounts of a multi-node insert skip `reconcileArrays`' diff setup (spa-navigation mounts ~3%). The once-per-pass focus read from #4261 still applies, so a focused node arriving from another list keeps its focus.
- a14c18b: A 304 from a server function no longer stamps a body-format header onto the cache update, so a browser replaying a cached GET still decodes the stored value.
- 38e2e72: Make the document boundary's record drain re-drainable and wire the adopt-time record-race seam (#2968). `adoptBoundary` previously absorbed `_$HY.r` slot/region records exactly once, synchronously at adoption — so a record whose data script ran after adoption was never delivered, and the frames client misclassified the invoked slot as argless content (halting the reactive system on the first props read). The drain now applies each key once but can run again, and the frame receives `recordsPending` (parser still running, or fragments still pending) plus `drainRecords`, letting a recordless occurrence wait one macrotask and classify with the record present.
- 3dbf12b: Fix the document-face slot-fill hydration misses (the chat welcome/status shape): adopted fills now claim the settled server markup instead of key-missing and re-rendering. Three defects, one per layer. `@solidjs/web`: the lazy async-read memos in `slotArgsProxy` minted a hydration child id the document producer never allocated (shifting every subsequent key in the occurrence namespace) and treated record-revived settled promises as pending — they are now `transparent` and fast-adopt the serializer's settle stamps. `solid-js` boundary: a SUPERSEDED fragment (settled `_fr` whose markup never shipped because an outer boundary converged first) was hydrated "straight through", claiming keys the document never emitted — the boundary now detects the unswapped placeholder, hydrates the showing fallback, and resumes with fresh client DOM. `solid-js` containers: `materializeContainerTrace` gains a synchronous path for the raw-stream trace wire shape, so a snapshot the document already delivered reads as ready DURING the synchronous claim walk instead of suspending a settled boundary into a phantom fallback.
- af97611: A `<Loading>` inside a server component now reveals on document SSR (#2978). A deferred fragment whose producer ran on the SERVER has no client boundary to ever register as its claimant, so a `$df` settling after hydration completed was held forever by the held-swap policy (#2964) — fallback frozen on screen — while the frames classification gate (#2968) deferred on the very `fr.pending()` answer that hold kept true: a deadlock between two individually-correct policies. The fragment ledger now exposes the claimant contract (`_$HY.fr.claim`/`release`, the same one Loading boundaries use internally), and the frames document adoption — which owns the markup it adopts wholesale — goes on record as the claimant for every `pl-*` placeholder in its region: at adopt time, again for content revealed into the region later (an outer fragment's payload can carry a nested pending one), retiring its claims when the frame disposes. The secondary defect is fixed in the ledger itself: content whose placeholder range was removed (a refetch morphed over the region before the document delivered) can never swap, so it no longer keeps `fr.pending()` reading "in flight" for the rest of the page's life.
- 80970b7: Drain hydration records when a fragment reveals into an adopted server-component region. A slot invoked inside a server `<Loading>` ships its `sc:slot:` record with the deferred fragment — about the async's own delay after the boundary adopted, long after the adopt-time drain ran. That record was then stranded: the classification gate's only other re-drain arms on `_$HY.fr.pending()`, and the very reveal that delivers the record is what flips it false (a revealed fragment is no longer pending). The occurrence stayed recordless, so the next full sync — a refetch's stream apply — classified the region's render prop as a direct-insert value and evaluated it as a zero-arg accessor, whose props read halted the reactive system.
- 372005f: The client runtime restores the native submission value for checkbox and radio inputs by removing the `value` attribute when `value` or `defaultValue` is nullish. Checked inputs then submit `"on"`. Explicit empty values are preserved, and text inputs and textareas still clear to `""`.
- 0932c89: Amortize ChunkReader buffer growth: the framed-stream reader reallocated and copied everything received so far on every network read, making one frame O(reads²) — ~200× the CPU for a payload delivered at slow-client read sizes, on both the server (argument decode) and client (response decode) legs. Growth now appends in place, compacts drained frames, and reallocates at ≥2× only when outgrown (#3154)
- 67bf03d: Handle primitive class values consistently between static, dynamic, and array forms (#3189). Dynamic numeric class values now stringify like the compiler's static template output on both client and server, and standalone booleans inside class arrays are ignored per clsx-style composition instead of emitting a literal "true" class.
- 829f981: Fix `class` object values rejecting `undefined` at the type level. `ClassValue`'s record form was `Record<string, boolean>`, so `class={{ active: props.active }}` with an optional prop did not type-check, which 1.x `classList` allowed. The runtime already treats `undefined` as off.
- a360ad0: Fix SSR hanging when a derived async computation reads a bare `ssrSource: "client"` hole inside `<Loading>`. `createMemo(async …)`, `createProjection`, and `dynamic({ deferStream: true })` whose compute throws the client-hole NotReady now classify FINAL — the boundary hands the subtree off to the client exactly as a direct read does — instead of subscribing a retry to a source that never settles and leaving the response open. A client hole that surfaces before the shell has flushed now takes the same fallback + `$$f` route as one found at discovery, rather than rejecting the fragment over an empty region.
- 8710b78: Type the shared JSON codec options resolver so packed CommonJS declarations remain valid for strict Node16 consumers.
- 817b4d1: Bound the composed redirect and revalidate response headers (#3131, the
  #3093 class). A 20K-character redirect target or a few hundred
  revalidation keys produced a header past receivers' limits — undici's
  16 KiB default, nginx's one-page proxy buffer for the whole header block —
  so the response died at the socket (HPE_HEADER_OVERFLOW) after the
  mutation committed. Truncation is not an option for these values the way
  it was for #3093's error label: a trimmed target is a different address
  and a trimmed key list is a silently stale cache. So `redirect()` and the
  `revalidate` option now refuse past 4096 characters with a legible error
  naming the remedy (carry the state server-side; split the invalidation or
  use coarser keys). The bound sits in the producing helpers, which run
  inside the function body, so both the returned and thrown spellings land
  on the ordinary error path — what leaves dispatch is the error shape,
  attributable and parseable. A raw `Response` built by hand with an
  oversized `Location` remains the author's own; only the helpers are
  bounded.
- 929642b: Trust only a conforming (digit-string) Content-Length in the bodySizeLimit guard: a negative declaration (`-1`) satisfied neither the over-limit check nor the undeclared-body buffer path and streamed the body into the decoder uncapped; non-conforming declarations now route through the bounded buffer (#3153)
- ecfee20: Two cookie fixes. The no-JS flash cookie now degrades instead of vanishing
  when an outcome exceeds the browser's 4 KB cookie ceiling (#3137): past it
  the whole Set-Cookie was silently discarded — no error anywhere, and the
  page after the redirect looked like nothing was submitted, inviting the
  retry that writes twice. The encoder drops the input echo first, then
  bounds the value itself (a string keeps the longest prefix that fits,
  structured results reduce to the outcome flag), and the submission arrives
  with `truncated` set so integrations can say "succeeded, result too large
  to display". And `serializeCookie` now refuses in dev the shapes every
  browser silently rejects on arrival (#3138): `__Host-`/`__Secure-` prefix
  requirements and `SameSite=None`/`Partitioned` without `Secure` — each one
  attribute away from a cookie that never comes back, with login-shaped
  consequences. The validation compiles out of production builds. CHIPS
  `partitioned` is also supported now, so partitioned third-party cookies no
  longer require hand-building the header string.
- bfc320c: Let the `csrf.origin` allowlist admit a cross-origin caller, and answer it with CORS (#3538). `configureServerFunctionsServer({ csrf: { origin } })` accepted a string, a list or a matcher, but the handler refused `Sec-Fetch-Site: cross-site` (and `same-site`) before consulting it, so an explicitly listed origin was refused by every current browser and WebView — a client-only build in a Capacitor WebView could not call server functions on another host at all. Now a cross-site request carrying a browser-set `Origin` is decided by the matcher: refused when none is configured (today's default) or when it does not answer `true`; `none` stays refused. An admitted cross-origin caller gets `Access-Control-Allow-Origin` echoing its exact `Origin` (with `Vary: Origin`), the protocol's response headers exposed, and the `OPTIONS` preflight answered for the transport's methods and headers — on every response, the labelled unknown-id 404 included. `Access-Control-Allow-Credentials: true` is sent only with the new `csrf.allowCredentials` option, so listing an origin never silently turns on cookie sharing. The same-origin path is byte-identical to before, with one exception: once a matcher is configured, every `GET`-declared read carries `Vary: Origin` — the read stays ungated and `Allow-Origin` appears only for a listed origin, but a declared read is cacheable and its answer now depends on who asked, so a shared cache must not serve a same-origin page's header-less variant to the listed origin. Without a matcher, reads carry no `Vary`, as before. The client's `endpoint` option now documents an absolute URL, with `csrf.origin` as the server-side allowlist that makes it work.
- 285a717: Defuse the promise the decoder's abort sweep is about to reject (#3267). A `PromiseConstructor` node whose ref id collides with an already-assigned id (or is malformed) throws mid-registration, leaving a `{p, s, f}` deferred in the decoder's refs whose promise `ownDecodedPromises` never claimed — the deferred is not itself a Promise. The end-of-stream sweep then rejected that promise with no owner, and under Node's default policy one unauthenticated POST with a crafted argument body ended the process after the request was already refused 400. The sweep now takes ownership of `.p` before rejecting it, covering every promise it touches regardless of how the entry reached refs.
- 30f9387: Direct (SSR-time) server-function calls now run under a per-call shallow copy of the render's `locals` instead of sharing the object: concurrent calls no longer overwrite each other's (and the render's) per-request context. Reads still inherit everything middleware set, and nested objects stay shared by reference; `event.response` remains deliberately shared (#3156)
- 7d559bf: Eager JSX evaluated during hydration whose template claim misses (e.g. stored in a variable behind an initially false `<Show>` — the server allocated its hydration ids but never rendered it) now materializes its dynamic inserts like a client render, so revealing the detached subtree later produces fully initialized DOM (#3163). Text-node adoption during hydration is restricted to nodes actually being claimed (connected or under a claim root).
- ad1ecc5: `dynamic`: a kept resolution's address delivery no longer trips the dev owned-scope write guard when the source is a memo that already settled the server-component call (`todos = createMemo(() => getTodos())`, `dynamic(() => todos())`, `refresh(todos)` in an action — the multi-flight shape; the hydrated document's first refetch takes the same path). The delivery then runs inside `dynamic`'s own compute rather than a promise microtask; the per-site address signal is now created with `ownedWrite`, since nothing in that compute reads it back. Before, dev builds threw `REACTIVE_WRITE_IN_OWNED_SCOPE` into the nearest error boundary on the first refetch.
- 8f26066: Preserve statically selected options when a dynamic `multiple` expression on `<select>` is initially truthy (#3179). The template parses under single-select rules before the binding effect runs, so the first truthy `multiple` write now restores selectedness from the options' defaults, matching the static attribute. Later toggles keep the live selection state, exactly like toggling the attribute on static markup.
- 3af4696: fix(web): an async `dynamic()` instance serializes its landing and the client adopts it (#3666)

  `dynamic()` no longer opts its memo out of hydration serialization. The per-instance value memo is an ordinary async memo: when the source introduced async (returned a thenable during SSR) its landing is serialized under the instance's id and the client memo adopts the record during hydration instead of re-running the source and waiting on it — the pending beat that committed the enclosing `<Loading>` to a fallback the server never rendered, then missed the SSR'd nodes. A server component lands as a flight reference (`_$SC.r(id, address)` now resolves to the call's binding, so a wrapped `query()` or `async` arrow around a server reference hydrates the same as a direct call), a tag name as its string, and a sync source lands nothing — unchanged.

  A source that resolves to a client component _function_ cannot serialize and is now refused on the server at the point the memo would serialize it — new diagnostic `DYNAMIC_ASYNC_COMPONENT` (recorded on the observe channel; the memo rejects into the nearest `<Errored>` / `onError` in every tier). Move the async upstream (`createAsync`/`createMemo` read synchronously by the source) or use `lazy()`.

  Wire shape: each async `dynamic()` instance now writes one hydration record, and every `dynamic()` instance allocates one more hydration owner id (keys under a `dynamic()` element shift by one slot).

- 76cb1aa: Fix `dynamic()` and `lazy()` gating the SSR shell flush instead of suspending into their boundary

  Both registered their source promise as a renderer-blocking promise, so the document's first flush waited on it. An enclosing `<Loading>` never rendered its fallback and a slow source stalled the entire document — a 500ms server component pushed the shell from 27ms to 527ms with nothing streamed, and an un-preloaded `lazy()` held the shell for the full module load.

  The pending read now simply suspends, letting the nearest boundary own it and stream the content in behind its placeholder. Where there is no boundary to defer to the read becomes a root hole and the renderer blocks the shell on it as before, so a bare `dynamic()` or `lazy()` still resolves inline. Near-instant sources and preloaded modules continue to inline with no fallback flash.

  For `lazy()` this does not affect asset ordering: `assetsPending` gates the render memo separately, so a fragment still cannot flush before its styles and module map are registered.

  Also adds an internal `serialize: false` option to the server `createMemo`, which keeps a value out of the hydration payload while the subtree still hydrates normally (unlike `NoHydrateContext`, which opts the subtree out entirely and suppresses the id allocation needed for client parity). It carries the contract that the client recomputes the value. This lets the server `dynamic()` drop its hand-rolled promise tracking and mirror the client's two-memo shape, since its resolved value is a component function that must never cross the wire.

- 3c357fb: Create ambiguous SVG tags (`a`, `script`, `style`, `title`) in the SVG namespace when Dynamic renders them inside SVG content during client rendering (#3187). Dynamic intrinsic elements now materialize lazily inside the insert() that renders them, where the live insertion parent provides the namespace hint — matching how the parser resolves these tags in static templates and server-rendered markup (children of `foreignObject` stay HTML).
- 8f11ea7: Guard failure channels under an Error carrier's non-enumerable own data slots (#3268). The #3235 guard walked Error carriers with `Object.keys`, but seroval encodes an Error's own properties through `getOwnPropertyNames` — so a rejected promise or erroring stream parked on a non-enumerable slot (`cause` is non-enumerable by spec since ES2022, and the ordinary place a wrapped driver error carries its context) was encoded without ever being walked: its failure reason rode the wire verbatim on a committed 200, and the rejection had no owner. The guard now descends an Error's own string-keyed data slots, enumerable or not. Hidden accessors remain the codec's read (47995412's pinned ruling): the walk still does not invoke what the author hid.
- d0ca3a4: The no-JS flash cookie now records the UNBOUND function base as the submission's `url` — the request's pathname (`<endpoint>/<id>`), never the query. A `.with()`-bound form's action url carries its bound arguments in `?args=…`, and integrations match submissions against the action's unbound base (the router's `s.url === fn.base`): a flash url wearing the binding stored, decoded, and then matched nothing on the post-redirect render. The seed now matches the scripted submission shape exactly — the base as `url`, bound arguments prepended to `input` (which the argument parser's `?args` prepend already provided).
- cf22713: Single-flight mutations that revalidate a server component answer with a frame stream again, and single-flight delivery is one shared path (#3638).

  The fold keys flight data by source — `{ [source]: slice }`, the unnamed collector's slice under `"true"` — but `frameTransformFlightResult` scanned only the top level of `data` for components, framed nothing, and the handler fell back to the plain codec, which cannot encode a function (`Server function result could not be encoded … "function"`). Every single-flight mutation revalidating a server component (the router's `createFlightDataCollector` with server-component routes) failed. The transform now scans each source's slice, frames component-valued entries as regions addressed by their call (a bare function entry is addressed by its key), and keeps the source keys in the serialized envelope.

  Two more halves of the same protocol drift are fixed alongside: the frames client delivered the whole keyed envelope to the unnamed consumer only, and the frame policy stamped a bare `X-Single-Flight: true` that won the header merge and dropped named sources. Delivery is now one implementation in `@solidjs/web/server-functions` (`deliverFlightData`, internal) that both the plain client and the frames client call — each registered consumer receives its own slice, in registration order, with identical metadata handling — and the fold owns the single-flight header on every body shape.

  `ServerComponentHandlerOptions.consumer` and `.codec` (`@experimental`) are removed: they existed for a bundling condition (two copies of the server-function client) that the frames build rules out by construction.

- dc7b5c2: Fix hydration id drift from allocation-capable prop getters in flow controls (#2976)

  A compiled conditional prop (`when={a ? x : b ? y : null}`) allocates a
  condition memo every time the getter is evaluated, under whichever node is
  reading. The server flow controls compensated for the client's internal memo
  slots with bare id burns, but evaluated the getters themselves under a
  different internal node than their client twins — so the getter's allocation
  landed in a different owner's id space on each runtime and drifted every
  hydration id assigned after it (unclaimed nodes, dead bindings).

  The server twins now evaluate each such getter inside a real node at the
  same child slot as the client: Show reads `when` through a mirrored
  conditionValue memo, Switch evaluates each Match's `when` inside per-match
  conditionValue memos under a mirrored switchFunc memo, and mapArray/repeat
  give the row id space its own owner at slot 0 with the memo at slot 1 so
  `each`/`count`/`from` getters evaluate where the client's computed node
  evaluates them (previously the allocation also shifted the row id base).
  Dynamic and boundary fallback getters were audited and already aligned. The
  compiler output is unchanged. Adds parity-harness scenarios for Show
  (dynamic + static), Switch, For, and Loading fallback ternaries.

- 919a081: Frames: gather hydration-claim registries without descending into nested regions

  `claimRender` built each occurrence's registry with `querySelectorAll("*[_hk]")` over its existing nodes, which descends into nested `<dx-frame>` regions — content that belongs to nested occurrences running their own claims. On a deeply nested adopted tree (an HN comment thread) every level re-collected its entire subtree, making registry gathering O(nodes × depth). The registry is now gathered by a walk that treats region elements as opaque, so the total work across all claims is linear in the tree.

- fc6cbaf: Fix the packaged frames client shipping without its transport half. `frames/dist/client.js` bundled a PRIVATE copy of the server-function client; because the frames entry never calls that copy's readers, rollup concluded the `configureServerFunctionsClient({ responseHandler: ... })` write inside `installServerComponents` was unobservable and tree-shook the entire call out of the artifact — published beta.23/24 could adopt document boundaries but never installed the frame-stream transport (t=0 intercept, refetch morphs, fresh boundaries all dead). The private copy was a correctness hazard even without the shake: its module-scoped config would never be seen by the compiled reference proxies, which call through `@solidjs/web/server-functions`. The frames client now imports `@solidjs/web/server-functions/client` and keeps it external, so the dist configures the same built instance the proxies resolve to, and a build-time assertion (`assertFramesClientTransport` in rollup.config.js) fails the frames build if the transport wiring ever drops out of the emitted chunk again.
- 469733e: Fix aborting a document that renders a live server component crashing Node: the document's `sc:live` channel now marks itself closed when the abort cancels it, so the render's own end (and any late hole op) no longer closes or writes the cancelled stream, which escaped as an unhandled `ERR_INVALID_STATE` rejection.
- 43039c8: Server-component boundary identity is now the call's intrinsic `(function, arguments)` address — per-args, exactly like the router's query cache, so a cached component always mounts the boundary showing the call it was cached for. Same-args refetches still resolve the identical component and morph in place (no remount through `dynamic`'s equals-gate); a source switching arguments swaps boundaries, re-materialized instantly from the frame host's retained state. This fixes hover preloads for other arguments morphing mounted content, and intermittently blank or stale pages when navigating back and forth between two routes inside the query cache's freshness window.
- 78523bf: Fix `X-Frame-Stream: ""` on single-flight server-component responses: the frames server artifacts (`@solidjs/web/frames/server`, all three tiers) bundled their own copy of the server-function runtime, so the invocation the handler recorded was never the one `frameTransformFlightResult` read — every POST server-component call with a flight source registered answered with an empty frame id and the client rendered nothing (#3641). The frames server build now resolves the server-function runtime and its wire layer to `@solidjs/web/server-functions/server` and the SSR runtime to `@solidjs/web` (externals, one instance per app by construction), which also fixes `<select value>` inside a server component streaming unresolved: compiled output armed the select-value gate through `@solidjs/web`, and the bundled renderer copy never saw it. `frames/dist/server.js` drops from ~155 KB to ~44 KB. `ChunkReader`, `createChunk`, `frameAddress` and `serializeStream` are now re-exported from `@solidjs/web/server-functions/server` (internal transport building blocks the frames artifact imports).
- e654a59: Fix the frames types build: `types:copy-frames` expected compiled declarations at `frames/types/` that no step ever generated, breaking `pnpm types` (and CI builds). Frames declarations now compile via a dedicated `frames/tsconfig.build.json` (mirroring the storage submodule), and the published `types/frames` facades get their bundled `@dom-expressions/runtime` specifiers rewritten to relative paths so they resolve against the runtime d.ts files shipped alongside them.
- 144801e: Fix frames types build on fresh installs: map bare `@solidjs/web` in `frames/tsconfig.build.json` paths (alongside the existing server-functions/client mapping). The insert-dedup change imports `insert` from `@solidjs/web`, which fails under NodeNext without the package self-link that only local `link` checkouts have.
- af4cfc8: Two server-function grant fixes (#3129, #3128). A `GET()` declaration now
  dies with the binding it was made about: `registerServerFunction` revokes
  the id's declared method when it rebinds the id to a different function,
  so a mutation registered onto a once-declared id (an id collision, a
  module re-evaluated in a live process after an edit dropped the wrapper)
  no longer inherits GET dispatch and the origin-gate exemption — a function
  that still declares GET re-runs `GET()` right after re-registering, which
  re-arms the grant exactly when it is still meant. And the single-flight
  request header is now honored on POST only, the server half of the
  client's own rule: folding on a GET would put a second body — an envelope
  carrying data computed from that caller's request — at a cacheable url
  under whatever public Cache-Control the author wrote, with nothing naming
  the variance, one curl away from a shared-cache poisoning.
- cbf47d5: `getRequestEvent()` no longer returns another request's event. When the request store came back empty (a sync-only `async_hooks` polyfill after an `await`, a callback the store does not follow), it fell back to the module-global `sharedConfig.context.event`, which belongs to whichever render started or finished last, so under concurrent requests one request could read another's headers, cookies, and locals, and a direct server-function call could run under the other request's event. The fallback now resolves through the caller's owner to its own render's context (where an integration such as Solid Start writes the event), so a render pass the runtime drives keeps its event; a read that no render can be attributed to (async user code after an `await` with no store, code outside any render) returns `undefined` with the existing warning.
- 8187065: Fix unnecessary sibling re-rendering when Show/conditional children update by wrapping insert accessor in a transparent memo, with reactive accessor detection to skip redundant memoization
- e9ae1d2: Reuse text nodes for dynamic text in multi slots. `normalize` now leaves string/number values raw (the compute phase stays free of DOM writes and allocations, so transition forks cannot leak state before commit) and `insertExpression` materializes them at commit — adopting the positional text node with a `.data` write and allocating only when no text node is there. Previously every changed text value beside an element sibling allocated a replacement node and swapped it in, roughly halving update throughput on dbmon-style workloads. Hydration claiming still adopts the server's live text node, and a failed claim keeps the phantom-render semantics the old fresh-node allocation triggered.
- 51f971b: Server-component boundaries that settle after the shell flush now mount (#2964). A boundary waiting on a pending streamed fragment registers as its claimant (`_$HY.fk`), so the fragment swap proceeds — or is held and replayed at registration — even after global hydration completes, instead of being discarded. The frames claim scope now also engages when a slot's server content is a pending fragment placeholder with no hydratable elements (a plain-text `Loading` fallback), so the deferred fragment resumes with hydration rather than falling through to a fresh client mount.
- 137e5ec: Adopt server-component boundaries that arrive after the shell flush. A boundary was looked up in a one-time `[data-fid]` snapshot of `document.body`, and a miss immediately mounted a fresh client frame. That decision is unrecoverable, and it was wrong for every server component whose source settles after the shell flush: the producer emits the resolver script (`$R[n](…, self._$SC.r(id))`) ahead of the markup, so the placeholder mounts while the boundary element is still in flight — on a live feed the shell flushes with a few hundred bytes of body, and the markup follows after `</html>` inside the reveal template. The server's markup then landed owned by nothing, visible but inert, while the stream drove an element outside the page: the boundary never updated again, so every navigation into it fetched correctly and changed nothing, and route changes left the orphan behind, stacking the old route's DOM under the new one.

  A miss while the document is still streaming now means "not yet" rather than "never": the boundary suspends — the enclosing `<Loading>` goes on showing the server's fallback, which is what the page is already displaying — and adopts the element when the reveal delivers it. Reveals are picked up from `_$HY.fe`, which the streaming layer already calls on every swap, wrapped rather than overwritten so other consumers keep working; when the producer passes the revealed fragment's parent, the rescan is scoped to what just arrived. Client-only boots are unchanged (no `_$HY`, or the document is done → mount fresh), and the index now skips nested region ids, which keeps it at a handful of entries instead of one per region.

- b6a90f9: Fix `deferStream` being a silent no-op inside a code-split `lazy()` component (#3299). A module load is code, not data: the shell's "no new async discovered during the sync render" rule cannot be evaluated for a segment whose code has not run, so the shell now waits for the chunk even under a `<Loading>` (the boundary still owns the data the loaded code discovers — plain async streams behind the fallback as before, and a `deferStream` read inside the chunk holds the shell exactly like one in an eagerly imported component). Only the first render that reaches an un-preloaded chunk pays; a lazy mounted by a post-shell fragment streams as before.

  Also closes a gap in the flush loop where a shell blocker registered while a boundary resumed during the drain — after the awaited set had settled but before the flush attempt snapshotted it — was never re-awaited.

  `dynamic()` keeps streaming its source by default (a source is data of unknown cost) and gains a `deferStream` option to opt into holding the shell on it, with the same meaning as `createMemo`'s.

- 7f9bd7a: `lazy()`'s `preload()` and `moduleUrl`, and `getTraceContext()` outside a request scope, resolve the caller's own render instead of the global SSR context

  Both read the module-global `sharedConfig.context`, which is whichever render started or finished last. A `preload()` or `moduleUrl` read made outside the component's own render pass (a route data function, code after an `await`) registered its modulepreload/stylesheet hints into, and resolved its URL through the manifest of, whatever render held the global, possibly another concurrent request's page. An unscoped `getTraceContext()` read the same way could return another render's trace. Both now resolve the render through the caller's owner, walking to the render root the renderer claimed. A call no render can be attributed to hints nowhere, and `moduleUrl` returns the raw specifier and `getTraceContext()` returns `undefined`. The component's own render still registers its assets when it mounts. A render's `"render"` observe record settles under the render's root owner, so its listener still reads that render's trace.

- be7bcd2: The bare server-function address no longer decides its answer shape by the
  absence of a header (#3139). The no-JS redirect convention (303, outcome
  in the flash cookie) engaged on shape alone — form content type, no format
  tag — which a page script's `fetch(url, { body: new URLSearchParams(...) })`
  also matches: the script followed the 303 to the referrer's HTML, read
  `response.ok === true`, and its answer disappeared into a cookie it would
  never look at. Dispatch now reads the browser's own word for the caller
  kind: `Sec-Fetch-Mode: navigate` (or no fetch metadata, for older
  browsers) keeps the convention, while a script's form-shaped post is
  refused 400 before dispatch — before the mutation runs — pointing at the
  data address and the format tag, the two spellings that work. Tagged
  direct-HTTP callers keep the plain response as documented.
- 6164667: Fix a lone reactive spread crashing when its source is `null` or `undefined` (#3297). `<input {...props()} />` compiles to `spread(el, props)` with the accessor passed through, so an absent optional props object threw inside `spread()` (and `ssrElement` on the server) and halted the app's updates. A nullish source is now an empty spread: attributes applied by the previous value are removed and reactivity continues.
- a5d15f6: Fix Portal mount timing so earlier sibling refs can be used as Portal targets.
- 2c0a336: Rewrite `Portal` mounting: pass the real mount element to `insert` with the new `host` option instead of a `Proxy` wrapper, and run the insert in an owner-parented root that is disposed on mount change or Portal disposal. Fixes portal content accumulating on keyed swaps (#2757), `NO_OWNER_EFFECT` leaks from scheduled portal effects (#2758), and event retargeting for nodes inserted through replace paths.
- 51a1a49: Server errors reach their own request's `onError`, never another request's. The server error hook picked the per-request hook off the module-global `sharedConfig.context`, which is whichever render touched it last, and a finished `renderToString` context stays there. So a failure that landed later from async work went to another in-flight or finished request's `onError`. That request's handler got the error with all its details, and its return became the wire value this request's client received. The affected paths are a `<Loading>` boundary failing from its resume loop (`failed` pre-shell, `client` post-shell), a streamed hydration value that won't serialize, a server function dispatched over HTTP without a handler `onError` (its thrown tail and result-graph channels), and an in-process server-function call during SSR that rejects late or is made after an `await`.

  `reportServerError` no longer reads the global context. Every caller passes the hook of the render or request the failure belongs to. Boundaries pass the `errorPolicy` of the context they were created under, and the renderer passes its own `onError`. An HTTP-dispatched server function uses its handler's hook. An in-process call uses the hook of the render serving the request it was made under, which the render files against its request event when it starts. A failure no render or request owns reaches the ambient `configureServerErrors` hook alone.

- a8d56dc: `RequestEventLocals` reaches the public types through a real (non-type-only) re-export: the types build rewrites the copied `client.d.ts`'s `export type { RequestEventLocals }` to a plain re-export (failing loudly if upstream drifts), so `declare module "@solidjs/web"` augmentation identity never depends on TypeScript's `export type` alias handling. Acceptance type tests now cover augmentation from a `.ts` module that imports nothing from the package and from a module-form `.d.ts`, and RFC 12 documents the two sharp edges reproduced while investigating: a `declare module` block in a global _script_ file (a `.d.ts` with no top-level import/export) is an ambient module declaration that replaces the package's types wholesale rather than augmenting them, and a `foo.d.ts` sharing a sibling `foo.ts`'s basename is treated as compiled output and silently dropped from the program.
- 08b4d1c: Never mutate an application-held Response: the server-function handler takes ownership of the dispatched Response with a copy before any transport stamp lands, and `commitEventResponse` folds cookies/gap-fill headers onto a rebuilt Response instead of writing in place — a module-level cached Response no longer accumulates every caller's Set-Cookie (one user's session cookie served to the next) (#3155)
- 43570f8: Reapply a select's bound value when its options arrive after the value was written.
- c9b4f2a: SSR `<select value>` resolution now handles empty-string bound values (#3013 follow-up). Empty attribute values serialize as bare attributes (`<select value>`, `<option value>`), which the flush-time pass didn't recognize — a bound `''` never marked the `value=""` placeholder option `selected`, so the pre-hydration page showed the first option while app state said `''`. The pass now reads the bare form as the empty string on both the select and its options, matching React's SSR output for the single-select placeholder pattern.
- be9a07a: Server `dynamic()` now supports Promise sources (#2779). A Promise component/tag source previously fell through the sync function/string checks and rendered nothing. It now follows `lazy()`'s SSR contract: block async renderers and throw `NotReadyError` from a sync memo until the promise lands, so the streaming engine captures the position as a retry hole. Requires `@dom-expressions/runtime` 0.50.0-next.15, where awaited `renderToStream` waits out blocked root holes.
- 848d25a: Type the server entry against the client `solid-js` declarations it actually resolves, type the client `HydrationScript` stub as a JSX component, and point published `@solidjs/web` types at the same JSX module `jsx-runtime` uses so router `Action`s type-check as form `action`s.
- 93adc02: Three transport-correctness fixes on the server-function HTTP surface. A
  POST whose body-format tag names no decoding this runtime has — an unknown
  tag, a duplicated format header comma-joined by `Headers`, an untagged
  non-form body — is refused 400 before dispatch instead of calling the
  function with a substituted `undefined` argument that let the mutation
  commit and answer 200 (#3130). The transport's defaulted
  `Cache-Control: no-store` is no longer written onto a 304, which is a
  cache UPDATE rather than a stored response — the default was instructing
  caches to evict the very entry the conditional request had just confirmed
  (#3134). And `redirect()` percent-encodes non-ASCII code points in its
  target before the value touches the latin1 `Location` header: targets
  above U+00FF used to throw (masked as a sanitized 500) and latin1-range
  characters rode as raw bytes a client decoded to U+FFFD, redirecting
  `/café` to `/caf%EF%BF%BD` (#3135). ASCII passes through untouched, so
  already-encoded targets are not double-encoded.
- e220cfa: Stop buffering aborted or refused server-function uploads and answer broken request bodies cleanly.
- 19fa8b0: Fix two server-function transport encoding issues:
  - Bound the error response header value (#3093). The header is a classification label — the structured error travels in the body — so long thrown messages (nine-fold inflated by percent-encoding for non-latin1 text) no longer blow past receiver header limits and turn the application error into an unreadable response.
  - Support null-body statuses (204, 205, 304) (#3095). `respond(undefined, { status: 204 })` and raw null-body `Response`s now answer with a real bodiless response at the declared status instead of a `TypeError` from the `Response` constructor that dispatch sanitized into a phantom generic error at 200. A value-carrying result on a null-body status is reported as a legible authoring error naming the status, in every build.

- 1a95943: Server-function failure is now signaled by the protocol's error tag alone, and thrown errors answer a real 500 (#3097). The client no longer treats `status >= 500` as failure on responses the runtime encoded — `respond(value, { status: 500 })` resolves with its value like any other returned value, and only a thrown outcome rejects. A peer's own 5xx (proxy, load balancer) carries no body-format header and is still refused before decoding. On the server, a plain thrown error now answers 500 instead of 200-with-tag, so intermediaries — CDN metrics, load-balancer health, log alerts — see what the tag tells the client; thrown envelopes keep the author's status as before.
- 5be07a8: Forward an author's 3xx status consistently (#3096). The scripted redirect mask now covers exactly the statuses fetch follows (301, 302, 303, 307, 308) — a 304, the natural answer for a conditional read, forwards untouched for every caller. Returned envelopes keep their status for unscripted callers (the returned path used to hardcode 200 where the thrown path forwarded it), and the no-JS form convention honors a returned redirect envelope's Location the way it already honored a thrown one.
- a1a68a7: Default server-function error-stack serialization from the compiled development variant
- 2922dbb: Add regression coverage for SSR Show hydration placement so Show content hydrates before its following sibling once the dom-expressions runtime fix is published.
- 495db9c: Remove a sole text child of `0` or `NaN` when that hole is replaced with an element, an array, or other content. Those values stay tracked as the raw primitive, and the old truthiness checks skipped cleanup, so the text node was left in place and zeros accumulated on later toggles.
- 1ad0be0: Fix SSR `class` and `style` objects rendering a leading separator when their first entry is skipped (`class=" on"`, `style=";top:1px"`). `ssrClassName` and `ssrStyle` added the separator by loop index; it now depends on what was already written.
- 5b31076: `ssrElement` no longer emits `style=""` / `class=""` for nullish values; they are omitted like every other attribute, matching the client. Skipped props also leave no stray whitespace in the opening tag (#3382).
- 7d985b6: Fix SSR XSS: strings yielded by flow-control memos rendered unescaped

  `<Show when={s}>{s}</Show>`, `<For>{v => v}</For>`, `<Dynamic component={() => s} />`,
  `<Switch>/<Match>`, boundary fallbacks and any component that returns a string through a
  memo rendered that string raw on the server. The server flow controls return memos for
  hydration-id alignment; `escape()` passed functions through by identity, and the resolver
  appended whatever they later produced without escaping.

  One rule now: `escape(x)` at a hole covers everything reachable from `x` — strings, array
  items, and what a function yields when the resolver calls it (a deferred-escape wrapper).
  Finished `{ t }` nodes pass through. `Loading` escapes its content the way it already
  escaped its fallback. The compilers stop wrapping fragment / mixed component children in
  `_$escape` (they are values; escaping them too double-escaped through
  `<Comp>{props.children}</Comp>`), and a single-expression fragment at a hole keeps the
  hole's wrap. Live-hole tags ride the wrapper and `$slot` survives the array copy, so
  frames behave as before.

- 1365d31: Render input `defaultValue`/`defaultChecked` and option `defaultSelected` supplied through SSR spreads as `value`, `checked` and `selected`. Within prop sources, a default takes precedence over the bound value in the initial HTML. Named attributes compiled after the spread retain precedence.
- 3b4db21: Fix an rc.7 SSR hydration regression: a self-closing element that spreads props containing `children` (`<a {...props} />` in a wrapper component) read the compiled `children` getter twice on the server, building the child element twice and consuming a hydration id the client never allocates. Every element after the first such spread then hydrated against the wrong node and the client halted. `ssrElement` again reads each spread key at most once and never reads `children` when JSX children are present; the textarea `value`/`defaultValue`-as-content behaviour from #3286 is preserved.
- f41c6a4: Fix `renderToStream` hanging or throwing `TypeError: Cannot read properties of undefined (reading 'emit')` when an async read that rejects is the direct child of `<Loading>` (#3569).
  - `solid-js`: a bare child's throw (`<Loading>{data()}</Loading>`, or a component whose return is the read) now routes through the boundary's error handler exactly like a template hole's does — the fragment rejects and the client re-renders the subtree (`handling: "client"`), instead of escalating to a request failure pre-flush.
  - `@solidjs/web`: a render failure (`failRender`) now completes the consumer — the awaited promise resolves with the HTML produced so far, `pipe()` ends its sink, `pipeTo()`/`readable` close the writable — and the serializer's completion no longer assembles a shell on the disposed render.

- 8963843: Fix SSR stream never closing when a fragment rejects terminally while async work in its subtree is still pending (#3165). Pending promises written to the hydration serializer now join an abandonment ledger keyed by hydration id; a fragment settling with an error releases everything under its key — descendant registry fragments settle so `flushEnd` can drain, and abandoned serialized deferreds resolve so seroval's completion fires. Independent live boundaries keep gating the response as before.
- 98d35b9: Fix computed keys in compiled SSR `style` objects (builds without `serverComponents`). A computed key's name got no `;`, so `style={{ color: "red", [k]: v }}` rendered `color:redtop:1px` and the browser dropped both declarations. Hydration keeps the server's inline style, so they stayed dropped. A nullish first value also no longer leaves a leading `;`. Both compilers now pass a multi-entry object to a new `ssrStyleProperties(name, value, …)` helper, which writes the separator only between the entries it writes; a single entry keeps `ssrStyleProperty`.
- 084e621: SSR emits the `<!--!$-->` text separator only between items that resolve to text. Adjacent memos and components that yield elements — every `Dynamic`, `Show`, or wrapper-library instance in a list — no longer carry a separator and a comment node each. Text that becomes adjacent through a nested array or a dropped nullish item is now separated, so it hydrates into distinct text nodes (#3383).
- b64071c: Render textarea values supplied through SSR spreads as text content rather than invalid HTML attributes.
- bbff5e0: Direct `value`/`checked` (and other stateful DOM property) bindings no longer overwrite pre-hydration user input during the hydration claim pass (#3182). Hydratable compiled output now routes locked DOM properties through `setProperty`, which skips writes on hydrating nodes and carries the `<select value>` microtask and input/textarea nullish special cases.
- 43c537a: Emit `@solidjs/web/storage` types at the advertised path (#2873)

  The storage tsbuild used `rootDir: ".."`, so declarations landed at
  `storage/types/storage/src/index.d.ts` while package.json advertised
  `storage/types/index.d.ts`, breaking consumers of `@solidjs/web/storage`
  (e.g. solid-start). The build now resolves `@solidjs/web` against the built
  declarations and emits directly to `storage/types/index.d.ts`.

- c21b0a4: Reactive style bindings (`style()` and `setStyleProperty()`) no longer overwrite server-rendered inline styles during the initial hydration pass, consistent with class and attribute bindings (#3180). The first subsequent reactive update applies the client value.
- 8e148a8: `isPending` holds through a server component's args switch (#2977). An args change on a live site resolves its call at response-HEADER time — the identity split keeps the instance and rebinds the frame to the new address — but the header is not an answer: for exactly as long as the server held the shell on its own unboundaried async, the site read "settled" while the boundary still showed the PREVIOUS call's content, tearing the driving source's pending state against the screen ("count is 1" beside count-0's markup). The shell gate is now re-armable: an address switch re-pends the site until the new address's first apply — its shell content, a server-rendered `<Loading>` fallback (boundaried pends drop `isPending` as readily as a client fallback: the answer is on screen), or its error record (the pending state must never outlive the response). Async-holds-latest keeps the old content in place while the gate pends, and a warm store still answers instantly — arm-then-rebind is self-correcting, since a warm registration's synchronous seed releases the gate before any reader sees it.

  Both faces: the call-driven mount re-pends through its existing gate chain, and the t=0 adopted mount — whose return value is the raw SSR'd element that hydration claims in place, leaving no reader in the render graph to see an armed gate — gets a dedicated pending-observer effect that holds the delivering transition (the notes-search shape: adopted sidebar, then a search param changes the call).

- 8c48a2e: Fix whole-document hydration dying when `useHead` coexists with shell-authored `<head>` children (#3081). A charset/base registration is spliced as a prelude immediately after the `<head>` open tag — a deliberate byte-placement constraint — landing it ahead of every head child the shell authored itself. The compiled head traversal is positional (raw `firstChild`/`nextSibling` chains in production), so the prepended tag shifted every read by one and hydration for the whole document died on a null read. `hydrate()` now moves the registry-inserted leading run (`data-dh` without the `data-dhf` in-place-rewrite stash) to the end of head before any claiming: the parser already consumed the byte-placement guarantees, the moved metas are inert in an unrendered element, and the walk sees exactly the shell's authored children. The in-place rewritten static `<title>` keeps its stash, its position, and its claim.
- fd8b3df: Fix `hydrate()` halting with `TypeError: Cannot read properties of null (reading '_config')` when a `useHead({ tag: "link", props: { rel: "stylesheet", href } })` sheet is still loading as hydration reaches it (the default with an async entry script), including on a late streamed boundary resume. The `waitAsset` gate memo is created without an owner, and the hydrating `createMemo` tried to peek a hydration id from that null owner; the gate is now `transparent`, so hydration never sees it. `useHead` also no longer gates stylesheets while hydrating: that content is already visible, and a pending read inside a boundary's claim window made the boundary render fresh DOM beside the server's.

  A streamed `<Loading>` boundary whose fragment swap the server holds on a stylesheet (`$dfs`) now resumes when the swap lands, not when its `_fr` record settles. Resuming on the settle claimed against a document that did not have the content yet, then the delayed swap inserted a second copy.

- b3586e8: Validate document-shell templates in the document context (#3259). The `validate` pass round-trips templates through a body-context fragment parse, which strips `<html>`/`<head>`/`<body>` wrappers no matter how well-formed the markup — so once #3099 made validate failures compile errors, a root component owning the document shell failed to compile in plain client mode, and merely importing it (the jsdom component-test configuration) was fatal. Shell-rooted templates now parse as a document and the shell element is compared back — the analogue of the synthetic `<table>` wrap for table partials, in both the Babel plugin and the native compiler. Genuine restructuring (an implied `<head>`, flow content in `<head>`, a `<p>` split in `<body>`) still errors. Since `<template>` parsing flattens shells, actually client-creating one now throws a descriptive dev-mode error from `template()` pointing at `hydrate()` — the failure moved from every import to the one broken act.
- 8d34af1: Answer the labelled version-skew 404 before the CSRF origin gate (#3136).
  A removed id is no longer in METHODS, so it could not be recognised as a
  declared read and the gate fired on it: every caller without origin proof
  — a CDN revalidating a GET-declared read, an uptime monitor, a
  server-to-server client (Node's fetch sends none of the headers the gate
  reads) — got a bare 403 instead of the `X-Server-Function-Unknown` 404,
  so a deploy that removed a function read as an auth/WAF failure in the
  edge logs and the #3110 recovery signal was invisible. Nothing is
  registered at an unknown id, so the gate had nothing there to protect,
  and the ids were never secret — the compiler ships them in the client
  bundle. The hoisted lookup is a side-effect-free Map read, the labelled
  404 no longer carries the CSRF `Vary` (its answer does not depend on
  origin proof, so it must not fragment shared-cache entries on it), and
  the meaningless-path 404 stays bare and stays gated. Diagnosed, measured,
  and drafted by @frenzzy.
- f21e060: Flash falsy no-JS outcomes (`0`, `false`, `""`, `null`) instead of silently dropping them: the flash decode and the no-JS handler now decide structurally (result presence, `Response` shape) rather than by truthiness, and dispatch no longer erodes a returned `null` to `undefined` on its way to the handler; an `undefined` outcome keeps its current no-cookie behavior pending ruling (#3248)
- ded39d2: The flash cookie key is now derived with PBKDF2 instead of a single SHA-256 hash.
  - Guessing a weak `secret` from a captured cookie is now 100,000 times more expensive.
  - Set `secret` to a high-entropy value of 32 bytes or more. The option docs show how to generate one.
  - Flash cookies in flight when you deploy read as no flash, the same as a secret rotation.

- a429b44: Server-function flight consumers now receive every mutation response that carries integration metadata — the redirect carrier or `X-Revalidate` keys (`redirect()`, `reload()`, `respond(value, { revalidate })`) — whether or not the server folded data alongside it. Metadata is envelope-level (it names what the mutation did to every cache on the page), so it reaches each registered consumer with `data` set to `undefined` where no slice was collected for that source, and the call resolves with the plain value. An integration that subscribes a consumer therefore owns redirects and revalidation without wrapping the call, and a redirect the server could collect no data for (a cross-origin target, no collector registered) navigates instead of landing on the caller as a raw `Response`. Reads (GET or `read: true`) keep the whole-response passthrough; `FlightDataConsumer`'s `data` parameter is typed `D | undefined` accordingly.

  `revalidate` gains a reserved all-keys spelling: `REVALIDATE_ALL` (`"*"`), the host-independent way to declare that every cache entry went stale, distinct from omitting `revalidate` (the host's default — Solid Router revalidates everything after an action, a router without that convention reloads only what it owns) and from an empty list (nothing). The helpers refuse `"*"` beside named keys; `ServerFunctionOutcome.revalidateKeys` delivers it to collectors as declared.

- 62745f6: Shrink the compiled and hand-written floors: the dependent walks, dependency clearing, status writes, effect-run queueing, flatten's thunk walk and the delegated-event parent hop share their code (no behavior change).
- 4fba79d: Fold render/hydrate policy into the runtime implementations, drop the duplicate `mergeProps` re-export, keep JSX type sources in `packages/web/jsx/`, and colocate the SSR package entry at `src/index.server.ts`.
- 40b05e1: One reveal owner for streamed document fragments (DR-4): the hydration
  runtime now keeps a fragment ledger — declarations are the serializer's
  `<id>_fr` records, settlement is seroval's status marks, reveals are the
  inline script's `_$HY.v` marks — published as `_$HY.fr` ({ pending,
  subscribe }). The frames client's document adoption reads "may a boundary
  still arrive" and learns of reveals from the ledger instead of scanning the
  page for `pl-*` templates and monkey-patching `_$HY.fe`. The ledger also
  detects truncation (#2958): a declaration still unsettled when the parser
  finishes is marked rejected with a truncation error, releasing its boundary
  through the normal rejection path instead of hanging on the fallback
  forever, and letting document-adoption waiters give up and mount fresh.
- b57eb2e: Streamed fragments gated on their stylesheets now reveal under a nonce-based CSP, and no longer stay on the fallback when a sheet loads before its fragment's template is parsed (#3747). The gated links carry `data-dfc` instead of inline `onload`/`onerror` handlers, which a strict `script-src` blocks; a capture-phase listener installed by the stream's fragment helpers, from a script that carries the nonce, counts them down. The content template is now written ahead of its links: a cached sheet could fire `load` before the parser reached the template, and `$dfr` dropped the reveal.
- 1d3ec5d: Live server components reconnect conditionally (frame face). Every frame chunk carries a server-minted digest (`html`: skeleton digest plus a `holes` map; `fragment`/`hole`/`attr`: their own), the mount keeps a ledger of applied content (`Frame.have()`), and the `live` loop asks the frames handler per connect (`responseHandler.resume`) so a reconnect sends the address's version ordinal as `Last-Event-ID` and the ledger as `X-Frame-Have`. A frame render given that list (`FrameStreamOptions.resume.have`, read by `frameTransformResult` at the live address) skips the root when the skeleton matches and emits only the settled holes and attrs whose digest differs — never a fragment or a fallback reveal over content the client names. `FrameChunk` gains `hole` and `attr` members; `FRAME_HAVE_HEADER` / `FRAME_HAVE_BUDGET` are exported from the frames client and server entries.
- 06c7717: A server component that throws during its synchronous render is no longer cacheable. `respond(View, { headers })` puts those headers on the frame response, and the response is a 200 whose body carries the error, so an author's `cache-control: public, max-age` stored the failure. When the render fails before the head is built, the frame response sends `Cache-Control: no-store` and drops the CDN-targeted fields that would override it at a CDN (`CDN-Cache-Control`, `<CDN>-CDN-Cache-Control`, `Surrogate-Control`). The status stays 200 and the body still carries the error record. A render that succeeds keeps the author's headers, and so does a returned `{ error }` value: the author chose that value and the headers that travel with it. A failure that lands after a suspended shell has already left can no longer change the head.

  `@solidjs/web/frames/server` no longer exports `renderServerComponent`, `renderToFrameStream`, `serverComponentResponse` or `createFrameSink`. They were internal building blocks: a server component reaches the client by being returned from a server function (directly or wrapped in `respond()`), and the transform hooks (`frameTransformResult`, `frameTransformFlightResult`, `frameTransformDirectResult`) render and frame it. The entry is experimental, and the hooks and document-shell exports are unchanged.

- 1d3ec5d: Frame renders tear down when their reader is gone. `serverComponentResponse`'s body `cancel()` and the request's abort (`frameTransformResult` / `frameTransformFlightResult` pass `event.request.signal`) now dispose the render through `renderToStream`'s disconnect path — previously `cancel()` only dropped writes and the render ran on until its sources happened to end. `renderToStream` gains a `signal?: AbortSignal` option for this (the `SSR_STREAM_ABANDONED` finding reports it as `data.reason: "signal"`); `renderToFrameStream`, `renderServerComponent` and `serverComponentResponse` accept it through their options. A frame flight response stops at the frame in progress and skips the rest. In `solid-js`, the server pump over an async iterable in frame scope closes its source from the compute's disposal — `return()` now, not at the source's next yield — so a standing source (a change feed, a subscription) does not hold what it subscribed to until an event nobody would see.
- 3c1d512: frames: A1b + A4 (S-ref) — a slot record's `{$ref}`s settle at the host's write, through the response's own data table (`FrameHostOptions.resolve(ref, frameId, version, current)`); an undelivered key is a pending read the response's `data` chunk settles and its `complete`/`error` rejects (L1 — a value that never comes is an error, not a silence); a fresh mount waits for the record to settle, a mounted occurrence's prop pends and holds its value. Codec data tables are per response (keyed by frame id and version). Deleted: `ServerComponentHandlerOptions.onStream`, `STAGED_DATA` and the staged tables, `FrameHost.resolve`, `FrameHostOptions.isContainer`/`FrameHost.isContainer`, `Frame.rebase`, the frame's record dedupe (`#refArgsUnchanged`, `#slotResolvedRefs`) — a re-sent record's equality is the fill's per-prop memo's — and the frame's error/root value latches (applied state keyed by record identity). `FrameHost.preview`/`Frame.preview` lose their `resolve` parameter and stay: the compute-half preview is what stages a refetch's args with the transaction that read it.
- 3c1d512: frames: a reveal applies its range (frames-rulings 2.3, A3). A revealed segment's content is applied against the store as it is revealed — its fills mount and the segments whose placeholders it carries reveal inside it, in the same flush and before a reconstructed boundary commits the content — so the frame's flush no longer retries over its segments, and a segment nested in content a pending fill holds no longer waits for a chunk that never comes. The readiness/retry model's second ledger (`#revealed` / `#fallbackShown`) is gone: a reveal's applied state is the content record it applied, a fallback's the gate it materialized, by identity, in the one applied map; whether a segment is shown is the DOM's to say. `Frame.isRevealed(segment)` is removed.
- 3c1d512: frames: A4 (S-record) — the document face declares a slot record at its marker: `_$HY.r["sc:slot:<fid>:<occurrence>"]` is a pending promise written with the occurrence's markup and settled with the args by the record's data script (the shape a fragment's `<key>_fr` takes), so the adopting client awaits a record that trails its range's reveal through the value's own `.then` instead of polling the registry (C2 (a2) flips). Output shape: ≈ +32–38 B per document slot record (the resolver helpers are shared with the page's fragment declarations); a sync render (`renderToString`) writes the settled value as before. Deleted: the #2968 `setTimeout` re-drain poll and `FrameOptions.recordsPending` / `FrameOptions.drainRecords`.
- 3c1d512: Frames A5′ — a deferred fragment's placeholder inside a server component's element is the frame's content by rendering, not by adoption (frames-rulings 3.3, ruled 2026-10-06).

  **`solid-js`:** the document fragment ledger's `fragmentPolicy` lets a post-done swap proceed when the fragment is owned — its `pl-*` template is in the document and the integration's ownership predicate `_$HY.fa(placeholder)` says so — beside the existing claimant case; no hold, no replay for owned fragments. `_$HY.fr.claim` / `_$HY.fr.release` are removed from the published ledger (`_$HY.fr` is `{ pending, subscribe }`); `_$HY.fa(placeholder): boolean` is the new integration hook. `fragmentPending` now reads a revealed fragment from its swap record (`_$HY.v`) before its `_fr` stamp: the producer emits the swap script and then the `_fr` settle in the same batch, so a `_$HY.fr.pending()` read inside the reveal notification saw the revealing fragment as still pending — a page's last reveal never read as exhaustion and a waiter released on exhaustion waited forever.

  **`@solidjs/web` (frames client):** installs `_$HY.fa` once (`pl.closest("[data-fid]")`, minus elements of a boundary disposed in place — C14); deletes `claimRegionFragments`, the per-adoption claim set, the cascade's claim half and the release loop (the dev-only rejection report over the region's `pl-*` templates stays, 0 prod bytes); `documentBoundary` pends on the intercept's one arrival answer (`awaitBoundary`) and `boundaryWaiters` is deleted (G9). A post-done swap into server-component markup no client has adopted yet now lands at once; the adoption that follows finds it in place and reads its declared records synchronously.

- 3c1d512: frames: a frame's error is an errored async value (frames-rulings 3.3, A7). `FrameHost.landing(address)` rejects with the error record at the response's `:error` write, so the mount's content node throws to the nearest client `<Errored>` — the covering `<Loading>` no longer releases over an empty `<solid-frame>`. An error after the landing (a later yield failing, a cut-off stream, a refetch's response erroring) errors the node the same way; with no client `<Errored>` the core halts, as for any uncaught async error. The `<Errored>`'s `reset` re-asks: an errored landing is not a landing for a fresh consumer, and the re-read opens a new flight for the same address — the handler records the call behind every address it handles or the document answered (`callFor`, `@internal`), and the client re-invokes it through the server-function registry's RPC seam, whose client half now carries `createServerReference(id)`. A response for an address whose mounts show an error writes through instead of being staged. `frame.error` still records the error.
- 9d89df7: frames: the address is an async source (S-flush) — a mount's covering `<Loading>` pends on the bound address's first flush through `FrameHost.landing(address)` (content or error), per bound address, so a switch is a new question and the superseded address's late writes release nothing (contract C17 a, c); the store is one response's — a version bump or rebind replaces it wholesale, root included (C6 a1, b2; C7 c); a called occurrence (`prop#n`) found without its record waits for it instead of being evaluated argless (C18); the document face's reveal cascade syncs the adopting frame — a reveal is an apply (C2 b, C4 d).
- 7233451: frames: the assets tier (frames savings pass C5) — the head mirror a segment's `assets` record drives (the stylesheet gate, module and typed preloads, inline styles) leaves the eager frames client for the lazy chunk `@solidjs/web/frames/assets`, loaded through the tier mechanism. A segment whose assets record carries stylesheets or inline styles is not ready while the tier is not resident: the server's fallback stays on screen and the reveal happens at max(tier load, stylesheet load) — no segment reveals unstyled. Once the tier is resident only stylesheets gate; inline styles, modules and preloads apply at the record's arrival, and a segment with none of these never waits on the tier. New export path `@solidjs/web/frames/assets` (`@experimental`); `InstallOptions.tiers` loaders resolve `TierModule` (a module with or without `install()`).
- ad1ecc5: Server components: attribute slots are rebuilt as one slot per data context, bound per position; the spread shape and behavior claims are gone. A slot renders one of two things — markup, placed as `<props.x />`, or **attribute values**: a called slot's result is a plain object the server template reads by property at positions (`class={row.rowClass}`, `hidden={row.removed}`, `checked={row.done}`, `onInput={row.toggle}`, `ref={row.el}`). Each read marks the element (`_s:class="row#0001:rowClass"`, `_s:on:input="row#0001:toggle"`, `_s:class="list:allDone=completed"` for a class-name read) and the client binds exactly those positions: it runs the fill once per occurrence, writes the values that change per position, dispatches events to the current handler, fires `ref` once, and a morph skips the positions a fill owns. One call is one occurrence, grouped by data context, consumable across many elements; a call repeated within a render (a component prop getter re-evaluated per read) is one occurrence and one record — by `$key` when given, by structural args otherwise, so `$key` is optional and names an entity for state that must follow it across responses. On the document face the fill runs at t=0 so values are in the HTML before JavaScript and hydration binds the same nodes; on the stream face reads yield stand-ins and the record carries the args.

  The rule, in one sentence: a slot property is a JSX attribute value, whole, and nothing else. A stand-in that is stringified, used in an expression (`Symbol.toPrimitive`; reason `coerced`), placed as text, or reached inside template quotes renders **nothing on either face** and reports `ATTRIBUTE_SLOT_POSITION` (dev), so a misuse shows on the first render rather than the first refetch. A stand-in passed in another slot's argument — at the top or nested in plain objects and arrays (`{ nested: { x: row.done } }`, `[row.done]`; a `Map`, `Set` or class instance is not walked) — is not data the server has: the arg carries `undefined` at that path on both faces (the record, and the document face's t=0 fill reads the same), with a finding (reason `arg`, `data.path` when nested). A cyclic arg crosses the border as a cycle (three walks used to overflow the stack on it; the border walk `toBorderForm` — every document-face serialization — is copy-on-write with no per-node bookkeeping on ordinary data, measured at or below its previous cost, and falls back to a memoized clone once a cycle is met past depth 16, with replacements reused so a shared generator is seated once). A value reachable at two arg paths crosses as one (one seat for one generator, the identity the input had); a stand-in shared between two paths is reported once, at its first. On the runtime spread path, a stand-in at a `prop:*` key is a finding (reason `prop`; the compiled form drops `prop:*` as SSR always has). Fill output keys are the fill's, save an explicit reserved set (`$`-prefixed, digit-leading, `length`, `slice`, `t`/`h`/`p`, `then`, `constructor`/`toString`/`valueOf`/`toJSON`): a key that shadows an `Array.prototype` method (`filter`, `at`, `map`) binds as data on both faces. The frame client reports the otherwise-silent failures — an element whose markers can never bind because no fill resolves for the prop, or a called occurrence's args record never arrived (reason `orphan`, `data.why` `fill`/`record`, once per occurrence), and a fill that is not a function or returns a DOM node or a non-object where data was read (reason `fill-shape`). Handler positions get one listener per element and event, dispatching to the current fill's handlers; a rebind that releases a key clears the attribute it wrote; an occurrence's end detaches the listeners it attached, so a kept un-keyed element carries one listener (not one per occurrence that bound it, firing twice) and a dropped occurrence's handler never runs through its disposed fill. On the document face `claims` is armed on a render context derived from the page's for the component's subtree, so the page's elements after a server component keep the pre-slot spread walk. Named `ref`/`on*` on a spread element (`<button {...rest} onClick={row.go} />`) bind like every other handler position: `ssrElement` takes the compiled claim map as an optional seventh argument (a thunk keyed by source index, read only under an armed render context) and reads it — and the spread's own handler keys — through `ssrClaim`'s logic (arrays of refs, merged duplicates, handler tuples, the `server-local` finding). A handler position settles in source order, as the client's `spread`/`merge()` do: the last source that _has_ the key — a spread or a named attribute at its position, whatever the value, `undefined` included — owns it, and a nullish owner binds nothing (`<b {...rest} onClick={cond ? row.go : undefined}>` binds nothing on both sides when `cond` is false); refs merge whatever their order; one marker per position (see the compiler changeset). A merged array ref (`ref={[a, b]} ref={c}`) binds every entry on the template path too. The lazy-asset resolution cache is created on the root render context, so a `lazy()` under a derived context (a Loading boundary, a server-owned frame) and one outside it share one cache — one resolver call per module per request. Under the `serverComponents` compiler option a dynamic `class`/`style` on an intrinsic element compiles to `ssrElementAttribute`, so `class={undefined}` writes nothing where template quotes wrote `class=""` (nullish is "not set", as for every other attribute). `@solidjs/web` now ships `skills/server-components/SKILL.md` (the package's `files`) with the rule, the fill idiom and the diagnostic's reasons.

  Surface added: `AttributeSlot<P, J>` from `@solidjs/web/frames` — `(props: P & { $key? }) => J`, `props` optional when `P` is empty; the `_s:*` markers, `SLOT_VALUE`/`slotValue`/`isSlotValue`, `SLOT_MARKER`, `SLOT_FACE_*` from `@solidjs/web`'s server entry as the runtime surface; the `ATTRIBUTE_SLOT_POSITION` diagnostic code (reasons `spread`, `stringified`, `coerced`, `inline`, `text`, `markup`, `server-local`, `reserved-key`, `arg`, `prop`; client: `orphan`, `fill-shape`). Removed: the `_bnd` behavior-claim marker, `CLAIM_PROP`, `BEHAVIOR_CLAIM_DROPPED` (a server-local function at a handler position is now `ATTRIBUTE_SLOT_POSITION`), the frame `props` option and `FrameHostOptions.delegate`/`FrameOptions.delegate`. The client frame's binding reads slot values in the render effect's compute phase, so a fill of getters tracks each position's own reads.

- 7233451: frames: the binding-slot tier (`@solidjs/web/frames/bind`, `@experimental`) — the `_s:*` marker parsers, consumer discovery, the morph's owned-position arms, the per-frame consumer sets and the fill's binding leave the eager frames client as a lazy chunk; `assign` leaves with them. A marker met while the tier is absent holds the frame under frames-rulings 3.1 (hydration-done waits; the install's flush binds). The delegated-event replay window is closed by a bare ` _hk` the server stamps on each document-face element with an `_s:on:*` position (4 bytes each, nothing else stamped): the tier marks the element completed at the bind and drains the queue, so a click before or during the hold reaches the bound handler. Data occurrences now mount with the current record.
- 3c1d512: A server `<Loading>` inside a server component that fails after the first flush renders the server's outcome into its fragment instead of a blank (C12 (c), frames-rulings 3.3): the nearest server `<Errored>`'s fallback for the error, at the `<Loading>`'s position (asked through the boundary error handler's new `outcome` mode; a `<Loading>` between passes the question up); with no server `<Errored>` the error escapes the component — the frame's own `:error` on the stream face (an unkeyed `error` chunk), a frame-addressed `{ type: "error", fid, error }` op on the document face's `sc:live` channel (only the owning adopted boundary applies it) — and the position keeps the boundary's own fallback. `_fr` still rejects and the keyed error chunk still rides (the diagnostics). Outside a server component nothing changes (the blank the client twin renders fresh over). `HydrationContext.registerFragment`'s resolver gains a third argument (`escaped?: { frame?: string }`) and the context an internal `frameId`.
- 3c1d512: frames: one server sweep lands as one frame (C13). The sink collects the `hole` / `attr` re-emissions one sweep produces and emits them as one `{ type: "ops", ops: [...] }` chunk on the stream face (one wire line) and one `sc:live` op of the same shape on the document face; a sweep that changes one binding emits that member alone, as before. The client maps the unit to one record map and applies it as one write — one hole pass, one `frame:applied` (the hole pass now announces once per flush, not once per hole). The document op log flattens a unit into its members (last value per hole). Additive wire (`FrameChunk` gains the `ops` member; RFC addendum in `frame-streams-rfc.md`).
- 8092282: fix(frames): a link inside nested slot regions is claimed once per adoption instead of once per enclosing region, and a streaming document whose server components mint no tier writes an empty `sc:tiers` record so the client skips its per-element slot-marker scan
- 3c1d512: An adopted frame occurrence claims its server markup by re-entering hydration the way a streamed `<Loading>` resume does (frames-rulings 3.1 / 3.2, the savings plan's A2 — S-hold's window form).
  - `solid-js`: `hydrateWindow(id, fn, scope?)` is factored out of a streamed boundary's resume and reached as `sharedConfig.hydrateWindow` (`@internal`): the keys under `id` gathered into the registry (the captured `scope` pair when another `hydrate()` root replaced the live one, #2917), hydrating on for the synchronous window, the current owner the claim owner (a render the window forces elsewhere is a client render, #3504), the owner the window's snapshot and live scope when none is open — so a write during a late claim is held and replays once the claim is over, and a late claim no longer re-marks the root's scope. `sharedConfig.claimRoots` (`@internal`) is typed: the claimant declares a range that may be detached around its window. `holdBoundary` stays the registration; the resume path is unchanged in behaviour.
  - `@solidjs/web` (frames): `claimRender` is the window — one `createOwner({ id: prefix })` and the call — instead of a registry of its own gathered by walking the range, a hydrating flag flipped through `sharedConfig`'s setter (which reset hydration-done and re-ran its completion from outside the runtime), and a hand-over of keys from the root registry: `gatherClaims` and `hasPendingFragment` are deleted (the window gathers by the producer prefix and always engages). `adoptBoundary` captures the registry/gather pair it adopts under so a claim made long after — under the frame's hold, at a fragment's reveal — gathers against the root that holds the frame.
  - `@solidjs/web`: `gatherHydratable`'s prefix-scoped gather selects its keys natively (`[_hk^="…"]`) instead of sweeping every `_hk` and filtering in JS — it now runs once per adopted occurrence, not only per late resume.

- 43039c8: The frames client bundle resolves the transport's wire-layer imports (server-function framing, addressing, response headers) to the external `@solidjs/web/server-functions/client` entry instead of bundling private copies — one copy of the framing code in an app, and the transport's flight consumer/codec reads are the shared built instance by construction (the getter-override seam is gone). Shrinks `frames/dist/client.js` by ~2.5 kB minified.
- 1d3ec5d: Frames consume `live`: a server component called through `live(fn)` streams as an event-stream frame response (live headers, heartbeat, dev chaos knob) and the reference's loop owns the connection's lifetime — a body ending with the frame open is a death (backoff, reconnect, one morph, no fallback, no remount), `complete` is a completion, supersession from another response cancels the connection so the loop reconnects, and one live connection is held per address. `getServerFunctionInvocation()` reports `live`; `serverComponentResponse` takes `live`. Without a loop, a frame response ending before a started frame's `complete` is now that frame's error.
- 8163bc3: Send data server functions called during hydration on a page with server components (#4033). The frames client holds a server-function call while the document may still deliver a boundary for it, and a data function never has one. A wait created under a hydration trace cached the trace's never-settling `Promise` stub, so every later call for that function hung; and a call made after the page's last reveal (a hydration-end recompute) was released only by a reveal that never came. Waits made under a trace are no longer kept, and outstanding waits are released when hydration ends as well as on reveals.
- 9d89df7: frames: a `data` chunk is under the store's version guard like every other chunk — a superseded response's late data lands nowhere, never in the table that is now the current response's (contract C5 a, b, e).
- 1bcee91: Server components hydrate their client slot occurrences on demand. The adoption pass mounts none of them; an occurrence mounts when an event lands in it (outermost first, before the event reaches a handler), before any signal or store write applies (every remaining occurrence, against the server's state), or in idle slices after the load event. Hydration stays in progress until the last one has mounted. The write side is an internal pre-write hook in `@solidjs/signals`, tree-shaken from apps without server components.
- 47a217f: Frames: a signal or store write during deferred hydration mounts only the slot occurrences the server recorded as its readers, then applies, instead of mounting every pending occurrence first. The server names plain signals (`<owner id>~<n>`) and plain stores (by their root) in server-component renders and emits `sc:deps` records per frame; writes it cannot vouch for (unnamed, derived, optimistic, projection or wide sources) still mount everything first. Apps without server components keep their sizes and code paths.
- 7233451: frames: drop the three dead `#slotNodes` writes for data occurrences — the only reader (the zombie check) skips data occurrences, so the consumer-element arrays were built and never read
- 9cbdb85: Offer dynamic's previous component to the incoming one so same-function server components hand off the live mount

  When a `dynamic` call site's source resolves to a new server component for the same function under different arguments, the previous value is offered through the `COMPONENT_HANDOFF` contract before the swap: the mounted boundary rebinds to the new call and morphs in place instead of remounting, so client slot state (an expanded sidebar note while typing in search) survives argument changes. Async resolutions transform inside the source promise's own microtask via a transparent thenable — no added resolution hop — and a token guards superseded resolutions from handing off stale content.

- b29ca0a: Adopt the element-based frame seams from `@dom-expressions/runtime`: a server-component boundary is now a client-owned `<dx-frame>` element rather than a branded comment-marker range. `boundaryComponent` uses `createFrameElement` and returns the element (which `insert` places natively in any position, fixing the array/fragment crash class), and `documentBoundary` adopts the SSR'd boundary element via `createFrame(el, { adopt: true })`, located by a single `[data-fid]` attribute query instead of a comment-pair TreeWalk. The occlusion drain, hydration-claim scoping, and stable-component transport policy are unchanged. Requires `@dom-expressions/runtime` with the element seam (`createFrameElement`/`FRAME_ID_ATTR`, `createFrame` adopt option); `createFrameInsertable`/`adoptFrameRange` are gone.
- 9d89df7: frames (dev): a server `<Loading>` fragment inside an adopted server component that rejects on the server is reported — the client shows what the server rendered for that outcome and invents no error state of its own (contract C12 c, client half).
- 9d89df7: Hydration-done counts the frames client's holds (frames-rulings 3.1, ruled): an adopted occurrence the frame has not claimed yet — waiting for its args record or a `{$ref}`'s data — registers as a pending boundary through the same registration a streamed `<Loading>` resume takes (`sharedConfig.holdBoundary`, internal), so `onHydrationEnd` and `isHydrationInProgress()` mean the same thing with or without server components (contract C3 a).
- abe12fc: Frames client: the adopt-time slot walk reads the server's tier announcement for the scan, not only the load — a page whose `sc:tiers` record names other tiers and not `bind` is never scanned for binding-slot markers (`_s:*`), and the bind tier is never loaded for it; an un-announced page keeps detection. `collectSlots` is one TreeWalker pass over comments (and elements only when markers may exist), testing a comment's data by prefix before any regex. Same slots found, in the same order; no public API change. Measured on the HN story page (652 occurrences, 17k comments): `collectSlots` 14.2 → 5.4 ms.
- bcbe7e5: Server components Stage 2 (identity split): `dynamic` now consumes the transport's binding contract — a resolution branded `{ component, address }` whose component matches the mounted instance's keeps the instance and delivers the new address into a per-site live accessor ("same component, new props"), replacing the mount-stealing handoff protocol. The frames client mounts per-function components bound to per-call addresses (`followBinding` drives `frame.rebind`), document adoption binds the call's address from the hydration records, and the transport install drops the `documentComponent` seam — the document placeholder IS the per-function component. Argument changes at a live site, hover preloads, back-navigation re-materialization, and single-flight saves all flow through the one store-keyed-by-address model.
- 7ad2342: A server component consumer that mounts while its frame response is already streaming no longer reports a false `ASYNC_WATERFALL` (#4140). The landing promise the mount awaits now carries the request's start (`OBSERVE.attribution.markFlight`): the server-function client hands its response handler `ctx.startedAt`, the frame host stamps the landing it mints for an open flight, and the mount's wrapper inherits that stamp. A re-ask after an error is still new work. Observe and dev builds only; production output is unchanged.
- 2722022: Frames client, size audit pass: (1) the seroval codec no longer ships in the eager graph — the per-response data tables materialize lazily through the frame host's new `prepareData` hook (`import("@solidjs/web/serialization")` awaited by the transport before the first `data` chunk delivers), so HTML chunks, scalar slot args and document records (self-executing hydration scripts) stay codec-free; the eager frames consumer drops from ~16.8 to ~10.9 kB gz, with the codec loading on demand only when serialized data actually arrives. A new size scenario pins the eager entry at 10.35 KB with the codec external, so a static seroval import creeping back fails CI. (2) The `sc:live` catch-up log compacts on last-value-wins keys (`type:fid:key`) instead of retaining every op for the life of the page — memory is bounded by distinct targets and a late-adopting boundary replays the latest state in one pass instead of the whole history.
- 1d3ec5d: Live server components on the document face (Stage 8 B3)

  Server: a component a `live` server function answers with renders into the document under a live scope — every async source it reads takes its first value into the markup and is closed, so the document completes; nested server components inherit the scope. The scope is judged from the memo's owner, which also fixes an unbranded thenable-resolved stream in server-component scope serializing instead of pumping. New dev-only check `SSR_UNDECLARED_LIVE_SOURCE`: an undeclared async iterable still pumping five seconds into a document render is named (frame-stream renders are never judged).

  Client: the frames intercept is consulted synchronously by `live()` and its answer rides on the iterable (`LIVE_LOCAL`); a hydrating `dynamic()` adopts it as its value at t=0 — no request, no pending beat — and takes over at its hydration scope's release, re-yielding the adopted binding and connecting once at the live address. A boundary the page is still delivering is answered with a promise that lands at its reveal, so a `dynamic(() => call())` over a streaming boundary waits for the document instead of fetching. `dynamic`'s memo treats the same server-component instance (same component and address) as equal, so placeholder and per-address binding never remount.

- 5bc0e5e: Frames: the live-hole and attribute-hole appliers move out of the eager frames client into the lazy `wire` tier (about 280 B brotli off every server-components page). The server announces `wire` whenever a response or document carries a live hole, so the tier loads alongside the first hole update; a hole record that arrives before the tier is resident waits and is applied when it installs. Row ops are still sent only on live responses.
- 4533813: Give invoked slot render props live, signal-backed props: the frames binding registers the runtime's `ctx.onUpdate` so a server morph that changes an occurrence's args updates the mounted component's props reactively instead of re-creating it — client state (expansion, focus) follows the entity across morphs and effects over changed args (e.g. a title flash) fire, matching compiled component semantics.
- 7233451: frames: the live wire moves into a lazy tier (`@solidjs/web/frames/wire`, the sixth chunk). The connection a `live()` loop's response runs under — the open-frame count its end is judged by (a death with frames open vs a completion), the join of a second loop onto an address already live, the supersession cancel, `connection.ended` / `cancel` — the have-list ledger per mount with its encoder, and the resume shape (`Last-Event-ID` + `X-Frame-Have`) load with the chunk. The eager client keeps the arm that awaits the tier's residency before a live response's body is read, so a live connection without the chunk cannot happen; the chunk's import starts at the `live()` call, before its first fetch (preload-at-call, through the new optional `responseHandler.onLive()` hook the sf client fires), and a non-live call never loads it. One accepted degraded case: content applied before the chunk was resident kept no ledger, so that first connect sends no have-list (and no ordinal) and receives a full snapshot.

  Public surface: `Frame.have?()` is removed from the `Frame` interface (the ledger is the tier's `haveOf(frame)`, `@internal`); `encodeHaveList` moves from `frame-transport` into the tier (`@internal`; `decodeHaveList` and the `FRAME_HAVE_*` constants stay); the `@solidjs/web/frames/wire` export path is added; `ServerFunctionsClientConfig.responseHandler` gains the optional `onLive()`; `ServerComponentHandler` gains `onLive()`.

  Pins: `consistency/tier-wire-preload.spec` and `server-functions-live-loop.spec` — the latter drives `live()`'s reconnect loop from the consumer's side (first-connect failure, the fail-fast 4xx set and 408 / 425 / 429 / `Retry-After`, the cursor as `Last-Event-ID`, the `online` wake, `return()` and a caller's signal at every phase, `live(GET(fn))`, the handler's local answers), closing the loop's branch-coverage gap.

  Size: frames eager −965 min / −305 br (10.89 KB); pages −349 / −335 br eager; the `wire.js` chunk 1,922 / 934 (lazy; the live page loads it at its first `live()` call). Caps ratcheted to measured + 10 B.

- 2aa9e86: Frames: the range morph (the reconcile that lands a refetched or navigated root over shown content) moves out of the eager frames client into the lazy `wire` tier, about 790 B brotli off every server-components page. A frame call on a page that shows frames starts the tier's load with its request (so a router's hover preload warms it), and a root landing over shown content waits for the tier; adoption and first materialize never morph and never load it.
- 3c1d512: frames: a plain (non-`live`) server component response ends at a streaming bound. A response whose content reads a standing source — a generator memo, a projection — used to stay open until the source settled, which for a source that never returns was never, with none of `live`'s reconnect semantics. The producer now ends it after `maxYields` emitting sweeps past the first flush (default 64) or `maxDurationMs` after the first flush (default 30 000 ms) — and when the request's `signal` aborts after the first flush — emitting `{ type: "complete", bound: "yields" | "time" }` before the body closes, and tears the render down quietly (sources returned, no abandonment finding). Both are new options on `FrameStreamOptions` (`renderServerComponent`, `renderToFrameStream`, `serverComponentResponse`); a `live` response is never bounded. The client stores `:bound` beside `:complete` and, in dev, warns once per cut-off naming `live()` as the declared way past the bound. `createFrameSink` gains an optional fourth `hooks` argument (`onYield`) and its `end(bound?)` takes the bound. Additive wire; RFC addendum in `frame-streams-rfc.md`.
- f64fcfe: Fix an unbounded request loop when a server component's re-asked flight fails the same way as the error it replaces. The server writes an escaped render failure as its message string, so two flights that fail alike carry equal payloads; a mount's content node told "already surfaced" from "the next flight's error" by the payload and re-asked on every flight instead of surfacing the error. It now keys a surfaced error by the response version that carried it: `reset()`, and a fresh mount over an errored address (e.g. after a hover preload that failed), make one request and the error reaches the nearest `<Errored>` again.
- 1b9ceb6: Frames client: an address switch re-arms the shell gate and rebinds the frame in the pass that sees the new address (the follow's compute), not in an effect's run. Under the hold model a switch delivered while the previous switch's gate still pends lands the binding in the frame that gate holds, and an effect's run is stashed with that frame — behind the very gate the rebind would release, so a second switch mid-flight never bound to the live call. The gate signal takes `ownedWrite` (the re-arm and a warm rebind's release are written from the pass). Both the call-driven mount and the document-adoption face.
- 9c8930c: Frames: a write that carries only slot records mounts or updates the occurrences it names from the frame's last slot walk instead of walking the whole frame again. A document's records arrive one write per occurrence, so eager hydration walked a page of N occurrences N times (401 walks of a 7,948-element frame on a 400-card page, about 1 s at 4x CPU); it now walks once. Any content change drops the cached walk, and an occurrence the walk did not see falls back to the full sync. A flush's content passes (assets, segments, live holes) now walk only the store's non-slot keys instead of enumerating every record on every write, and deferred hydration keeps its walk across record writes, touching only the occurrences a write names.
- e4edd34: Frames: the frame stream now carries versioned batches of keyed records (`{ id, version, r }`), the same writes the client's resident store applies, instead of eleven typed chunks the client translated into records. The server writes records natively: `renderServerComponent`, `renderToFrameStream` and the response helpers pipe these wire messages, so there is one format from the producer to the store. Records written in the same synchronous flush leave as one message per frame (a segment's assets, content and reveal travel together; a sweep stays one batch), with nothing held across a flush. Only `start`, `data` and the single-flight `outcome` keep a `type`, and the document face's live channel carries the same batches. The eager frames client loses its translation step (about 0.2 KB brotli off every server-components page). Experimental wire format: a client and server must come from the same release.
- 203ab1a: Server-component content for a call a boundary is showing now lands with the transition that read it, instead of morphing in when the response arrives. A refetch, or a single-flight region, is staged: the call resolves to a binding naming the staged version, and the mount commits it when that binding reaches it. The slot args go first, under the transition, so a fill deriving optimistic intent over a server arg never reads the old arg. The markup lands at the commit. Single-flight regions show when the integration's cache takes the mutation's slice, so any cache that subscribes to flight data drives it, not just Solid Router.

  An address switch's new content lands at the same commit: the frame re-binds in the run of the effect that follows the address, while the switch gate re-arms in its pass and settles on the new address's first content through a frameless registration on the host — so a second switch mid-flight still binds to the live call, and the morph no longer lands beside siblings the transaction still holds.

  Behaviour change: a response for a showing call that no reader mounts is never shown. Previously it morphed every mount of the address on arrival.

- 7233451: frames: C4 — the regions tier. Nested server-content regions (`{$frame}` slot args resolved to `<solid-frame>` region elements with frames bound over them) leave the eager frames client for the lazy chunk `@solidjs/web/frames/regions` (a new `@experimental` export path), loaded through the tier mechanism: the server announces `regions` where it mints one; a record naming a region met before the tier is resident waits — a fresh mount in the held set (the frame's hold registered under frames-rulings 3.1 on the adopt path, the server interior on screen), a mounted occurrence's new record pending in the store until the install's flush. `InstallOptions.tiers` now types a tier's module as the new exported `TierModule` (its exports are the tier's appliers; `install()` stays optional). Frames eager −1,078 B minified / −237 B brotli; the page scenarios −1,083 B minified; the non-SC scenarios unchanged.
- 7233451: Frames client, residue pass 1 — the D list (dead / incidental code off the eager client; frames residue pass §2 rows 2b, 2c, 2e, 2f, 2g). `documentAddress` is gone: an adopted mount's address comes with its binding (every serialized reference resolves to the call's binding), and a mount with none — the per-function placeholder rendered directly — binds the function id. `slotsFor` keeps one dispose map: a live range binding's `insert` lives under the fill's own owner where there is one, else under an owner registered the same way, so a re-call disposes whichever path the previous invocation took. The zombie heuristic and the `#slotNodes` map it read are gone — the morph relocates ranges among siblings and recreates nothing (DR-5), so "mounted" is the frame's set. `#revealSegment` has one path: a frame created without `FrameOptions.reveal` reveals through a default seam that inserts the content at once (no boundary) — the content is applied as it is revealed, as on the boundary path — and a placeholder missing its closing comment is not revealed (dev error; `#showFallback` already treated it so). `handler.showing` no longer brands the bare per-function component: the reference a reader holds at t=0 is the bootstrap's binding, branded there. The capture arm (`contentHTML` + the last-unmount capture) stays: `lifecycle-matrix/remount` pins it.
- 7233451: `FRAME_HAVE_HEADER` and `FRAME_HAVE_BUDGET` leave the `@solidjs/web/frames` client entry's export list (frames residue pass §2 row 5a). They stay exported from `@solidjs/web/frames/server`, where the header is read; the client sends the have-list itself through the handler's `resume` and nothing consumed the names off the client entry. Removed public surface, `@experimental`.
- 7233451: The lean re-ask (frames residue pass §3.3). The server-function client hands its response handler the call it dispatched as a thunk — `ctx.retry` on `responseHandler.handle`, `info.retry` on `responseHandler.intercept` — the same reference, arguments, declared shape and per-call options, so a `GET`-declared read stays a GET by construction. The frames client's re-ask for an errored boundary's `reset` (frames-rulings 3.3) is that thunk: `callFor(address).retry()`. Gone with it: the frames client's `reask` installer and its reads of the RPC slot and the metadata brand, and `createServerReference(id)` on the client half of the server-function RPC slot (`getServerFunctionRPC()`, `@internal`), which nothing reads any more. `callFor` (`@internal`) now returns the recorded call with its `retry`. The `responseHandler` type in `ServerFunctionsClientConfig` documents the existing `intercept` seam alongside `handle`, both carrying `retry`.
- 7233451: Frames client: every slot fill is placed by `insert` — the fill's output has the core's lifecycle (created under the fill's owner, claimed in place under hydration through `insertExpression`'s claim pass, disposed with the owner) instead of a frame-side copy of it. The Solid binding's static path (`normalizeSlotContent`, `isReactiveContent`, the in-place `settle` test) and the frame runtime's own range writer (`#replaceRange`) are gone; a static fill is one `insert` of a non-function value (no effect created), a reactive one binds the range as before. `createFrame` / `createFrameElement`: the frame element IS the range — the never-used comment-marker range mode of the runtime is removed. **`Slot` (`FrameOptions.slots`, `@experimental`) changes shape:** a callback owns its range — it places or binds its output before `ctx.range.end` over `ctx.existing` — and its return value is no longer read (before: returned nodes were placed by the frame; `undefined` claimed). A slot range missing its end marker (`FRAME_MARKER_CORRUPTED`) is left as the server rendered it instead of being filled at the parent's end.
- 7233451: frames: residue 4 — a pending `{$ref}` read is owned by the decode table. A slot record's `{$ref}` to a key its response has not delivered yet is answered by that response's `createJSONDataTable` with a promise the table owns (marked `s = 0`, carrying `c`, the callbacks run when it settles), settled by the key's `data` chunk through the table's own `apply` and rejected by `close(error)` when the response ends (L1 — a value that never comes is an error where it is read, not a silence); a version bump drops the superseded table and its reads. The frames host keeps only the `record.pending` count (a fresh mount waits for its record, the covering `<Loading>` pends on the landing alone) and one fan-out helper; `pendingRef` / `settleWait` / the per-store waits are gone. `FrameHostOptions.closeData(frameId, version, error?)` (new, `@experimental`) tells the integration a response ended; the shared host closes that response's table. The transport awaits `prepareData` before a `slot` chunk whose args carry a `{$ref}`, as it does before a `data` chunk, so `resolve` always has a table. Frames eager client −505 min / −174 br (34,272 / 11,367 → 33,767 / 11,193); the lazy decode chunk +420 / +161.
- 10b3f55: Frames client: a live-hole apply no longer searches the frame for its marker on every write. Each hole's target is cached between applies and reused while it is still the frame's and still matches; otherwise the search runs as before.
- 6c95f60: **Experimental — `@solidjs/web/frames`: server components.** Shipping as
  an experimental preview alongside Solid 2.0: the subpath, its API, and the
  underlying wire format are NOT covered by 2.0's stability guarantees and
  may change between prereleases. Expect a separate stabilization
  announcement.

  There is deliberately no new component API. A server component is a
  function returned from a server function, and `dynamic` is how you use it:

  ```tsx
  const getStory = /* "use server" fn returning (props) => JSX */;

  function StoryPage(props) {
    const Story = dynamic(() => getStory(props.storyId));
    return (
      <Story comment={(p) => <CollapsibleComment cid={p.cid}>{p.children}</CollapsibleComment>}>
        <ShareBar />
      </Story>
    );
  }
  ```

  Server content streams as HTML and morphs in place across refetches —
  client components inside it (and their state: focus, inputs, toggles)
  survive navigation. Nothing ships twice: no serialized component trees, no
  hydration data for server content, and at t = 0 the server-rendered
  document is adopted (zero requests at boot; wrappers claim their
  server-rendered DOM by hydration key). Content the client didn't render at
  SSR (e.g. collapsed threads) ships once as data and mounts later with zero
  network.

  Surface:
  - client: `installServerComponents()` (call once in the client entry),
    `getFrameHost`, and the frame/transport primitives routers build on
    (`applyFrameResponse`, `FRAME_APPLIED_EVENT`, `adoptFrameRange`,
    `createServerComponentHandler`). Server-component anchors/forms
    participate in the element-claim contract, so router link state works on
    server content unchanged.
  - server (`@solidjs/web/frames/server`): `frameTransformResult` /
    `frameTransformDirectResult` — install on the server-function handler
    and document SSR respectively — plus `renderServerComponent`,
    `renderToFrameStream`, `serverComponentResponse`, `createFrameSink`, and
    the document-shell pieces (`ServerComponentPlugin`,
    `SERVER_COMPONENT_BOOTSTRAP`).

  See `examples/hackernews` (and its SSR-SPA twin, the measured comparison)
  and dom-expressions' `docs/server-components.md`.

- ad1ecc5: Frames: a refetch of a server-component call that a boundary is already showing now settles when its response has applied, not at the response header. The header is not an answer for a showing call — until the new content lands the boundary still shows the previous render — so `isPending(source)` stays true through the refetch and a `yield refresh(source)` inside an action holds its transaction (and any optimistic write in it) until the refetched slot args are on screen, matching what a single-flight mutation already does. Cold mounts and switches to an address nothing shows keep header-time resolution.
- 43039c8: Wire the frames single-flight protocol through `@solidjs/web/frames`: the server entry re-exports `frameTransformFlightResult` (install as `transformFlightResult` on the server-function handler — a mutation whose invalidated payload includes markup answers with regions + envelope in one frame-stream response), and single-flight delivery on the client reads the shared server-functions client instance by construction, since the frames bundle resolves the transport's wire-layer imports to that external entry.
- 3c7631a: ABANDONED_FLIGHTS no longer fires for a frames slot arg that every re-shipped record re-reads while it is still pending (#3852). Dev builds mark the per-key slot-arg memo with an internal option that the check skips; the memo's flights are still recorded and still counted in `feedback()`.
- Hand slot claims over from the enclosing hydration registry. `hydrate()`'s page-wide sweep gathers every `_hk` node including client slot roots inside server component frames, but adoption only ever claims them through its scoped registry — the root registry's copies survived to the end of hydration and every page load warned about "unclaimed" nodes that were claimed and live. The claim scope now removes its keys from the enclosing registry when it takes ownership of a range.
- 8b20c1a: Export a `Slot<P>` type from `@solidjs/web/frames` for typing server-component client positions.

  A server component describes its client positions as props the server renders where client-owned markup belongs. Typing those by hand meant restating the client component's shape and adding `$key` to it, which pushed apps toward wrapper types per component. `Slot<P>` takes the client component's own props and adds the optional `$key`, so the hole is described with the same type that fills it:

  ```ts
  type ToggleSlot = Slot<ComponentProps<typeof Toggle>>;
  ```

  The type is exported from both halves of the subpath — server components are authored in universal code, so it has to resolve under the browser condition too. It is type-only, so nothing crosses into the client bundle.

- 7233451: Frames: the server-announced tier mechanism (frames savings pass §2, Phase B — the seam alone; no tier is cut yet, every capability stays eager).

  The server learns at render time which frames-client capabilities a response or a document needs — it mints each feature — and announces their names so the client can start the tier's import in parallel with the content instead of at first use: on a frame stream, the `X-Frame-Tiers` response header (the tiers the sync render pass minted) and, for a tier first needed after the head left, an in-band `tiers` member on the next chunk out (`FrameChunk.tiers`, additive); on a document, the `_$HY.r["sc:tiers"]` hydration record (cumulative, re-written at each new mint) plus a `<link rel="modulepreload">` per tier whose chunk URL the integration gave (`frameTransformDirectResult(value, { id, args, tierUrls })` — the server does not know the client's chunks; absent, the record alone carries the name). The sink's `needs(tier)` runs at the mint sites: a binding-slot position read (`bind`), a nested server-content region (`regions`), an assets chunk (`assets`), a traced container in a slot arg (`trace`), a `live` response (`wire`). A sync `renderToString` document announces nothing (no shared render slot); the client detects.

  The client (`@solidjs/web/frames`): `installServerComponents(host?, { tiers })` takes the tier → loader map (`() => import(...)`, the module exporting `install()`), reads the document's record and starts each named load; `applyFrameResponse` reads the header before the body and `chunk.tiers` at each chunk, and a `data` chunk awaits the tiers it names before it decodes (its node tree needs them). A fresh mount whose tier is not resident — a data occurrence's `bind`, a region-carrying record's `regions` — waits like a recordless called occurrence: on the adopt path that wait is one more reason in the frame's registered hold (frames-rulings 3.1 — the event-replay window stays open, hydration-done waits), on the stream path the record stays pending in the store; the readiness check itself starts the load when nothing announced it (detection is the fallback), and the install flushes every live frame so the held occurrence mounts with the record it was held on. A name with no loader is resident (eager), which is every name today.

  Measured before written (edited dist copies, `scripts/size`): frames eager client +473 B min / +145 B br (≤ +150 budget; the plan's ≈ +100 estimate, ×2.5 pre-estimate ≈ +250); pages +478 min; every non-server-component scenario 0 B. Frames server dist +793 B min; `@solidjs/web`'s own server entry 0 B.

- 7233451: frames: the trace tier's update-site wait. A MOUNTED occurrence's new slot record whose args carry a `{ $tr }` container-trace marker while the trace tier is absent (a live slot op minting the page's first trace after the shell, a refetch adding a projection arg) now stays pending in the store: the live binding keeps the args it shows, the tier load starts, and the install's flush applies the record as an args change with the marker materialized. Before, `#syncSlots` guarded only the fresh mount (`needsTrace`) and the regions tier at the update site (`needsRegions`), so such a record was pushed into the live binding raw — the marker read as the value. Mirrors the regions tier's update-site wait.
- 7233451: frames: the container-trace materializer is the frames client's traces tier — `@solidjs/web/frames/trace`, loaded through the server-announced tier mechanism (`prepareTier("trace")`), so the store engine leaves every server-component page that never meets a trace (page base −6.6 KB brotli, page live −6.7 KB; frames eager −83 B). `solid-js/internal/container-trace` is a new `solid-js` entry carrying `materializeContainerTrace(marker, claiming?)` (the store engine reached through `@solidjs/signals`, the hydration dispatch `withStoreHydration` and the patch protocol read back from `solid-js`); the materializer leaves `solid-js`'s main and `solid-js/internal` entries. The eager frames client keeps the trigger: the loader entry, the held-set predicate (an adopt-time record whose args carry a `{ $tr }` marker while the tier is absent is held under frames-rulings 3.1 — its server interior on screen, hydration-done waits — and mounts with the record it was held on, a replacement applying as an args change), and the `claiming` hint (`FrameHostOptions.revive(value, claiming?)`), which keys the materializer's parked backlog on the claim again: a fresh mount reads the fold of its whole backlog at once.
- 1f3b5b4: fix(frames): a frame rendered off the live address marks only the holes that can change within its response (the document face's gate), so synchronous holes ship without `lh` markers, `data-lha` addresses or hole digests; the live address keeps every marker for its reconnect have-list
- ecdfc3a: An awaited `renderToStream(...)` result now freezes the request's response head at completion — the render commits `event.response` right before its final dispose — so `httpStatus`/`httpHeader` declarations survive into `createSSRResponse(html, event)`, which sees the already-committed stub and passes it through. Previously the thenable disposed the render owner before resolving, while the head was still open, so every scope-tied declaration's cleanup retracted it: a page calling `httpStatus(404)` rendered through `await renderToStream(...)` came back as a 200 and its `httpHeader` writes vanished. The piped forms are unchanged (they already froze at shell flush), and so are the retraction semantics themselves — a scope disposed mid-render, such as an errored boundary that recovered, still retracts its declarations. Integrations no longer need to commit the stub from `onCompleteAll` to work around this.
- 2c9fdd9: A boundary whose server render failed is rendered fresh on the client while adopting the server's records. Inside that render, a `<Dynamic>` tag now creates its element instead of throwing a hydration mismatch, and a `<Portal>` mounts. Hydration also completes when the adopted error has no client boundary to catch it.
- fc5d079: Name the contract a `GET()` declaration signs, and add the opt-out of its trade (#3114). The origin gate is skipped for GET-declared reads by design — same-origin policy already keeps a cross-site caller from reading the response, and the gate's `Vary` fragments the shared-cache entries the helper exists to enable — which makes declaring GET a safety assertion, not only a transport choice: the function becomes executable from any origin, with caller-chosen arguments, carrying the user's ambient cookies. That contract is now stated on `GET()`'s documentation on both entries (declare GET only for reads that are safe in the RFC 9110 §9.2.1 sense), and `csrf: { protectDeclaredReads: true }` lets a deployment that does not rely on shared caches apply the origin gate to its reads as well. Both halves are pinned by tests: the default skip, and the opt-in gate.
- 5cee0f7: Guard enumerable failure channels carried on Error results: the result-encoding guard walk now descends Error-prototyped carriers (which seroval encodes with their own properties) so a rejecting promise, erroring stream, or throwing iterable assigned onto a returned Error is sanitized and torn down like any other channel, while the carrier keeps its prototype, message, and own data (#3235).
- 1d2d1e5: Fix a deep-but-legal server function result being reported as a failed call (#3160). `guardFailures` walked the result recursively, so ~10k+ nesting overflowed the stack and the `RangeError` escaped into dispatch's catch as a phantom function error — a successful, committed call answered with a generic 500. The container walk now carries an explicit stack (the `isJSONSafe` precedent), and any residual synchronous throw on the codec road is renamed to an encode error before rethrow so misattribution cannot recur from another cause.
- 2320bc9: Channels behind a plain-object getter or used as a Map key are now guarded (#3176). The failure-guard walk previously skipped both while the codec pumped them anyway, so a rejecting promise behind either rode the wire with its raw message, streams reached that way were never torn down at disconnect, and the getter shape could take the whole process down as an unhandled rejection (the fast-JSON probe minted an extra, unobserved promise per read). Getters are now invoked exactly once and materialized as data properties, Map keys are walked like values, the JSON-safe probe reads through descriptors so it never invokes an accessor, and a throwing getter fails the call as a sanitized 500 instead of an encode-time in-band failure.
- c927463: fix(web): `useHead` tags of content behind a boundary's fallback are withdrawn while the fallback shows (an `<Errored>` keeps its content alive for `reset()`, so the error page kept the failed page's title) and come back when the content reveals (#4873)
- 4ba1731: A controlled input no longer loses typed text when its signal write is held (an async derivation of it is pending) and another binding in the same template re-runs, such as a sibling `isPending` class flipping: a stateful DOM prop (`value`, `checked`, …) in a grouped effect or a spread skips an unchanged write while the effect is a stale reader of an open hold, and the hold's landing writes the bound value (#4872). Outside a hold every run still writes (#2016, #4186).
- ccd9948: Smaller floor bundles: the optional engines (lanes, verdicts, boundaries, stores, affects, external sources) install their scheduler hooks as module variables, so an app that never loads them no longer retains their paths in `recompute`, `read` and the settle step; client-only `render` no longer retains hydration text adoption, and the delegated dispatcher drops dead guards. The JSX hello world goes from 10.35 KB to 9.75 KB brotli.
- 0271a9d: Hoist SolidStart's remaining web-protocol pieces into `@solidjs/web`: `clientOnly`, the response primitives `httpStatus`/`httpHeader`, and the renamed `getServerFunctionInvocation` through the server-functions bridge.
  - **`clientOnly(() => import("./Comp"), { lazy? })`** (named export, both builds) wraps a dynamically imported component so it renders only in the browser: the server renders `props.fallback` and never starts the import, the client shows the fallback until load + mount and then swaps the real component in. Unlike `lazy()`, it avoids Suspense entirely and never server-renders the wrapped component, so it participates in no hydration asset manifest and its code is guaranteed to never run on the server; the mount gate keeps hydration mismatch-free. `{ lazy: true }` defers the import to the component's first render.
  - **`httpStatus(code, text?)` / `httpHeader(name, value, { append? })`** declare response status and headers during SSR for the lifetime of the calling reactive scope, writing to the request event's `response` head (core's `ResponseStub` shape, exposed by the integration via module augmentation — no framework event required). They're scope-tied _declarations_, not mutations — "while this reactive scope is live, the response has this status/header" (Solid reserves `set*` verbs for event-time mutation): call them bare in component/reactive-scope bodies like `createSignal`/`onCleanup`, including behind an `if`, and they un-declare on scope disposal. Retraction semantics fix two SolidStart reference bugs: writes snapshot the prior value at write time and restore it on disposal — a 404 page whose inner boundary recovers stays a 404 instead of being stomped back to 200, and header retraction is an exact revert instead of the reference's broken comma-splitting (split `", "`, join `","`). Both writes and retractions are no-ops once the integration marks the response head `committed` (head derived/sent — `response.committed`, not a flag on the event). On the client the primitives are no-ops. Core ships the functions only — no `<HttpStatusCode>`/`<HttpHeader>` JSX components; Start may provide component wrappers for compatibility, but the primitives are the API.
  - **`getServerFunctionInvocation`** (and its `ServerFunctionInvocation` type) re-export through `@solidjs/web/server-functions`, replacing `getServerFunctionMeta` — the rename resolves the near-collision with `getServerFunctionMetadata(fn)` (static declaration metadata) versus this accessor's info about the call in flight. Clean rename, no back-compat alias.

  Requires the next `@dom-expressions/runtime` release (the `ResponseStub`/`committed` response-head contract and the invocation rename land there).

- 549f482: Trim per-node work on the hydration claim path. `gatherHydratable` asks once whether the root contains frame regions and tests containment against that list, instead of walking every keyed node's ancestor chain with `closest("[data-fid]")`; `insert()` builds a parent's claim array in one indexed pass over `childNodes` that drops separators as it copies, instead of an iterator spread followed by a compacting pass; and `clearSnapshots` assigns `undefined` to the extension's `_snapshotValue` rather than `delete`-ing it, which pushed every hydrated source's extension object into dictionary mode.
- e5a4c8e: fix(web): `hydrate()` started mid-parse waits for the end of the shell (#3971)

  An `async` client entry can run while the browser is still parsing the server shell. `hydrate()` then gathered only the `_hk` nodes parsed so far, created fresh client nodes for the rest, and left the server copies parsed afterwards in the document, dead (no listeners, no bindings).

  A render that emits `<HydrationScript />` now ends its shell with a small marker script, after its records, and its bootstrap declares the ledger the marker writes to. When `hydrate()` starts before that marker has run and the parser is still working, it parks until the marker runs (or `DOMContentLoaded`, if none comes), then hydrates against the complete shell. Streamed fragments arrive after the shell and are claimed as before, so streaming still hydrates before the stream ends. No API change. A host-placed bootstrap (`generateHydrationScript()`: hand-built documents, islands hosts such as Astro that await each island's children themselves) declares no ledger and never parks; renders without `<HydrationScript />` and `noScripts` renders are byte-identical.

- e0e4224: A client hydrating mid-stream no longer asks again for an async read whose server answer was an error, nor flashes back to the `<Loading>` fallback after the failure showed (#4287, #4306). The content of a hydrated failure (a hydrated `<Errored>`'s content run, or a rejected fragment's fresh render over the `<Errored>` fallback the server drew) reads a shell memo a cycle after its error landed, and a later tracked read retries an errored async node; the serialized-value latch took that rerun for a client write and computed. Inside such a content run the rerun now re-serves the server's answer and arms nothing. A rejected fragment with no outcome streams an empty template (it was a lone space), so the nodes its swap lists are the server's outcome alone.
- 3154ed6: A signal written from `onSettled` or `createEffect` during hydration no longer strands the DOM it reveals (#3504). Two halves: a root created while hydrating marks the hydration snapshot scope itself, so a write during the root pass is held until the pass completes and then replays — previously the scope was marked lazily by the first hydration-aware primitive, so a `<Show>` condition created before that sat outside it and the write cascaded mid-claim. And a streamed boundary's resume window now claims only the subtree under that boundary: a write from the resumed content that reaches a signal above it (a route's `onSettled` adding a toast to a provider) re-renders that already-hydrated region as a client render — fresh nodes, live inserts — instead of claiming against the server registry, missing with a "Hydration key miss" warning, and rendering detached.
- e44b2e4: Hydration: a `<Loading>` around `lazy()` whose module is still loading when hydration starts no longer moves its server-rendered nodes once the module lands. The boundary claims those nodes on its late resume, but the enclosing insert had tracked its region as empty, so it re-inserted them, which moved connected nodes and blurred a focused input. While hydration is in progress, an insert whose region is untracked now leaves the incoming nodes in place when every one of them is already a child of its parent. Once hydration completes, inserts behave as before. Fixes #3749.
- 01e80a6: The hydration bootstrap marks every promise the inline payload files under `_$HY.r` as handled when it lands, so a serialized async read that rejected under an `<Errored>` (which already rendered its fallback) no longer raises `unhandledrejection` in the browser. A consumer reading the record still receives the rejection.
- d5fbfa3: Ignore inherited properties in client-side style objects and JSX spreads, including special children and ref positions, to match SSR output.
- 3740fde: Include the cookie API declaration files in the published package for both ESM and CommonJS consumers.
- fe1eb68: The route the document arrived on, declared by the router with the call it already uses. `NavigationRef.initial` on `OBSERVE.attribution.withOrigin`: a router wraps the work that establishes its initial match (building its context) instead of a location write, on both sides. On the client the attribution engine opens the frame at the time origin (`at` defaults to `0`, the document's own navigation start; a router mounted late passes its own), takes no `from`, and settles it `committed` with `writes: 0` when the frame closes, so the first `"navigation"` record (`NavigationEvent.initial: true`) names the route the page loaded as — the pageload's route pattern, which every navigation but the first already had. It is a declaration, not a timing: kept out of `feedback().navigations`. On the server, where there is no engine, the server entry's `withOrigin` files the ref on the render, and the request's `"render"` record carries it as `RenderEvent.route` (`{ name, to, params }`, read from the ref when the render settles) — the name a consumer gives the request (`http.route`) where the URL would scatter one page across as many names as it has parameters. New type `RenderRoute` from `@solidjs/web`.

  `NavigationRef.interaction`: a router that awaits between the request and the write (guards or loaders resolved in its core before it publishes the location) captures `OBSERVE.attribution.currentOrigin()` in the request and hands it back on the ref, and the write it publishes later joins the click as if it had been synchronous. Declared beats ambient: the key's presence is the declaration, and an interaction on the stack at write time is used only when the key is absent.

  `formatOrigin` renders the initial declaration `initial navigation to /users/:id (/users/42)`. Prod artifacts byte-identical; the observe tier's client artifacts byte-identical.

- fda29a4: An insert decides whether its inner effect's first run is inline (the first render) or scheduled into the effect phase (any later render) from a flag, not from the previous computed value. A hole that was an element's only child normalizes to `undefined` while it renders nothing, which read as "never ran": content arriving there later — a `<Show>` flipping to a branch whose reads are held by an action — ran its inner effect inline, mid-compute, and mounted ahead of the hold (an enabled, empty input before the commit, against D-23). Multi-slot holes, whose normalized value is always an array, already scheduled correctly; single-child holes now match.
- be82cf3: Observe: one interaction frame per event, not per listener. `InteractionRef` takes an optional `event`; frames with the same `event` re-enter one interaction record, which stays joinable for the event's dispatch and is recorded at the next task. The web runtime keys its frames by the DOM event, and `@solidjs/web` exports `dispatchAsInteraction(e, fn)` so a listener outside the runtime (a router's `document` click handler) joins the frame of the same event — `fn()` in production builds. One anchor click is now one interaction record carrying both the `onClick` work and the navigation (#3754).
- fb4e637: `sharedConfig` and `$DEVCOMP` are no longer part of `solid-js`'s public types; they are typed from `solid-js/internal` (not public API, no semver guarantee). Their runtime exports from `solid-js` are unchanged. Libraries that import `sharedConfig` from `solid-js` must switch to `solid-js/internal`. Under `skipLibCheck: false`, `solid-js`'s declarations now type-check clean (they re-exported both names after stripping them, #3709). The `REACTIVITY_HALTED` message now points to `<Errored>` only.
- b298154: Move the runtimes' seams off the `solid-js` surface and behind `solid-js/internal`

  `merge()`/`omit()` returning lazy views (#3454) gave `spread()` and
  `ssrElement()` a protocol for reading props leaf by leaf instead of trapping
  through the proxy per key. Because `@solidjs/web` and `@solidjs/universal`
  depend on `solid-js` alone — never on `@solidjs/signals` directly, so an app
  holds exactly one reactive engine — every piece of that protocol went out
  through `solid-js`'s main export: eleven names, `mergeSources` before them in
  #3325, on the public surface with no marking. None of it is API.

  The protocol (`viewOf`, `mergeView`/`omitView`, `MergeView`/`OmitView`,
  `sourceKeys`/`sourceHas`/`sourceGet`, `hasStaticKeys`, `resolvedTable`, the
  `SOURCE_*` kinds, `SourceKind`) now lives on a `solid-js/internal` subpath,
  along with the server-scope seams that were already `@internal` in JSDoc and
  consumed only by `@solidjs/web` (`ssrHandleError`, `ssrScope`,
  `runInServerComponentScope`, `inServerComponentScope`, `creationStamp`,
  `getProjectionTrace`, `materializeContainerTrace`). The names stay exported
  from the main entries at runtime, so the subpath shares one module state and
  the single-engine guarantee is untouched; `stripInternal` keeps them out of
  the generated declarations, so TypeScript no longer offers or types them.
  `internal-surface.spec.ts` pins the boundary in both directions.

  Also dropped from the entries: `storeIsShallow`, `storeHasFamily`,
  `storeHasOptimisticFamily` (leftovers of the gutted patch channel),
  `storePath` and `$REFRESH` (referenced only by `@solidjs/signals`'s own
  internals), and `NoHydrateContext` (`@internal`, used only by `solid-js`'s
  server code). Nothing in the repo consumed them.

  No runtime behavior change. `merge`, `omit`, and the rest of the reactive
  surface are unaffected.

- 803d269: feat(web): dev warns `INVALID_HTML_NESTING` when hydration claims an element the browser's HTML parser moved out of its parent (invalid nesting across a component boundary: `<div>` in `<p>`, `<a>` in `<a>`, `<tr>` straight in `<table>`); the key-miss warning for a `<form>` names a form nested in a form (#4875)
- 4404f9f: Make `isPending(fn)` perform the read it checks, so pending indicators subscribe naturally and ownerful async reads participate in Loading/SSR readiness.
- 8d249c7: The list driver's identity matching unwraps store proxies on both sides — draft-authored permutations store row proxies verbatim, and matching them against raw records rebuilt every surviving row (caught by the JFB keyed-reorder identity gate).
- ad1ecc5: JSX typings: `$key?: string | number` is declared on intrinsic elements (`JSX.CustomAttributes`), the entity identity the frame morph matches keyed server elements by. Both compilers already handled it (SSR → `_key`, DOM strips it); TypeScript rejected it.
- 6bb51c9: Keep `-0` off the server-function JSON fast path. `JSON.stringify(-0)` is `"0"`, so a signed zero admitted by `isJSONSafe` rode the fast path and arrived as `+0` — a silent sign flip on the exact guard that already refuses `NaN` and the infinities for the same reason. `-0` now answers "not JSON-safe" and rides the codec, which spells it exactly, on both legs (argument lists and results).
- 2f6d8cc: Label the unknown-id 404 so version skew is recoverable (#3110). A call whose well-formed address is not registered in the answering deployment — a tab holding the previous build's ids across a deploy, or a genuinely removed function — now answers with an `X-Server-Function-Unknown` header, and the client stamps `unknownFunction: true` (plus a directed message) on the rejection. Integrations can act on it — typically by reloading the document onto the current build — instead of surfacing a generic failed call. A 404 for a path the address scheme gives no meaning to stays unlabelled.
- 70d0da6: frames: keep waiting for a document boundary whose element is still held by a deferred fragment. `_$HY.done` stopped meaning "the page is complete" once post-done swaps became held-until-claimed (#2964) — a boundary rendering in that window mounted a fresh frame, orphaning the markup the replay then delivered, and left the id unclaimed so every later call resolved back to the document placeholder instead of fetching (a server-component region that never updates again). An unresolved `pl-*` placeholder now keeps the answer "not yet"; a reveal that exhausts the page's deferred fragments releases the waiter to mount fresh.
- 56ca647: `lazy()` and `clientOnly()` accept an `{ export }` option to select a named export of the resolved module (defaults to `default`). The export name is a call-site literal available in both bundles, so lazy hydration still resolves the component synchronously from the preloaded module — wrappers that pick an export at runtime inside the import thunk remain unsupported and now fail loudly in dev. `lazy()`'s bundler-injected `moduleUrl` moves to the third argument to make room, matching `clientOnly()`.
- fe3ab92: Make a failed lazy() hydration observable instead of a silently dead page (#3338):
  - The client's "was not preloaded before hydration" error no longer says to add a Loading boundary — none is required for root-level `lazy()`. It now names the actual cause: the server serialized no client entry for the module (check the server log for "Asset manifest returned no client assets for module"), or the hydration id namespaces are misaligned.
  - An uncaught error that halts the reactive system is handed to `reportError` where the platform provides it, so it reaches `window.onerror` / error monitoring. Creation-time throws (a lazy miss during the hydration render) are converted to status by ancestor recomputes and never reached the top; console.error was their only trace.
  - `hydrate()`'s "module preload failed → fall back to client render" path no longer runs for a document root, where a client render is impossible (the shell cannot be created) and died deep in the walk with an unrelated "Hydration Mismatch" as an unhandled rejection. It now reports an explicit error carrying the preload failure as its cause.

- 122797e: A direct server-function call no longer copies every plain object and array in its result. The carrier walk that binds deferred bodies to the call's request scope now builds a container's shallow-rebuilt shell only when a value inside it is bound or a cycle reaches it. Before, it built one for every container up front and discarded it when nothing changed. A call returning 1,000 plain rows walks in 0.56 ms instead of 0.91 ms.
- 551ef0d: An awaited `renderToStream()` that re-pulls root holes — as happens when a `lazy()` component's first load is shared across concurrent renders — now restores the render's `sharedConfig.context` first, the same restore the streamed path already performs in `doShell`. Without it the resumed render body runs under whichever concurrent render set the global last, so an async memo created there records into (and adopts from) another render's slot store and concurrent requests can read each other's values (#4595).
- eb31c86: Fix the reactivity bugs in Milo's `lean.test.ts` repros (21 of 25; the other four stay pinned as open questions or as rulings not built yet):
  - Sync glitches: a stale CHECK no longer stops the next flush's marking (S0). A memo that reads its own child sees the updated value (S1). A queued child moves with its owner and no longer runs before the owner that disposes it (S3). Height adjustment no longer requeues an owner that reads its child (S2). A pass's owned write to a signal it just read is a missed wake (S4, F-10).
  - A tick that nets back to its starting value (D-8) no longer asks async readers a new question. A pass that read only committed values asks the committed question again, which is a quiet re-ask (F-9, K1/K1b). `refresh()` no longer launders a held new question (K4).
  - `latest()` keeps showing a held error, or a held first answer, while the next question is in flight (D-22, D-41; T2, K3).
  - A write lands while an `<Errored>` shows its fallback over a pending read (F-3, F-12; E1).
  - A hold's commit lands each async node on the answer to its own question, and a user effect waits for the end of the hold: a run owed for a superseded pass is dropped (F-1, F-2; T1).

  Size offsets: `solid-js` exports `createRoot`, `createSignal` and `createRenderEffect` as live bindings that `enableHydration()` reassigns, instead of wrappers that spread their arguments into the hydrated or core function. A client-only app calls the core function directly.

- b1646a5: update signals
- 7742b28: `live` calls move to a live address, `<endpoint>/live/<id>`, answered in event-stream framing.

  A `live` loop is a third caller kind receiving a third answer shape, so it gets a third path beside `/data/<id>` (caches key on the url, and a read carries no transport header). The server frames what it answers there as server-sent events — `text/event-stream`, `Cache-Control: no-store`, `X-Accel-Buffering: no`, one codec payload per `data:` event, a comment heartbeat every 20s — so buffering middleboxes pass live responses through. Each value-shaped yield carries a digest of its JSON form as the event's `id:`; the loop echoes the last one back as `Last-Event-ID` on reconnect, and a reconnect whose position equals the first yield's digest gets that yield skipped (fewer yields than before on a digest-equal reconnect — flagged). A cursor source reads the header off the request. Streamed answers at the data address are byte-identical to before.

  A client and server versioned apart miss each other on live calls until both are current. Development builds warn once when a page holds more than five live connections and the document came over HTTP/1.1.

- 0e0c043: Write one `data-lha` address on an element whose attribute was still pending inside a `<Loading>` in a live server component (#4032). When the in-tag hole escalated, the attribute capture was dropped but the address it had spliced into the tag stayed, and the boundary's resume minted a second one in front of it. The stale address rode every later attr op for the element, so the first op moved the element off its bound address and every op after it was dropped. The address now goes with the dropped capture.
- 54456c9: A live server component's attribute whose value is still pending at the top of the render (no `<Loading>` around it) no longer writes the live-hole comment markers inside the tag or the attribute value (`<div<!--lh:1--> style="…"<!--lh:/1-->>`), which broke the element. The element keeps its attribute address, and the binding registers once the tag's pending values resolve, so later values update the attribute as an `attr` op.
- 7742b28: Dev chaos-reconnect knob for `live`: `configureServerFunctionsServer({ chaosReconnectEvery: ms })` ends every live response N ms after it opens, the way a dying connection ends it (the body breaks off with the stream still open), so the client loop's reconnect path — backoff, `Last-Event-ID`, the digest-equal skip, `onstatus` — runs continuously without a network to break. Applies to every event-stream response the live address answers; inert outside the dev build.
- 0a49dd8: Live holes: on a live response, a sweep that changed some rows of a `<For>` sends just those rows (replace, append, truncate by index), and the frames client morphs only their ranges. A client whose range doesn't show what the rows were taken against resumes its live connection, which sends the hole whole.
- 6232d18: A server component's markup hole that contains an element with a dynamic attribute is no longer sent twice. The first render writes a `data-lha` address on such an element and the sweep's re-evaluation does not, so the unchanged hole compared as changed and its markup shipped again as a `hole` record on the document's live channel. The baseline now ignores those addresses, as it already ignored the `lh` comment markers. The markup that ships is unchanged.
- 347f242: New dev check `SSR_LIVE_HOLE_LATCHED` (#4023): a live markup hole that shipped its markers and then stopped updating, because re-running it would create reactive scopes (most often a compiler condition memo for `{m.usage && …}`), is now named on the console, located by its component, instead of going quiet. Behavior is unchanged; hoisting the property into a local keeps the hole live.
- c5da908: A live hole whose content calls a slot keeps updating. Before, the first re-run that called a slot latched the hole (`SSR_LIVE_HOLE_LATCHED`, cause "records"). Now each occurrence's identity belongs to its hole: it is its position there, or its `$key`. Calls outside any hole keep the ids they had. A re-run sends a record only for a new occurrence or for args that changed. On the client, the hole's morph resolves slot ranges against the frame's displaced-range index, the same way the root morph does. An occurrence that survives keeps its range, its interior and its mounted component, even when it moves into another hole. New occurrences mount and the ones that are gone dispose. Under deferred hydration, an occurrence that is not mounted yet claims its markup with the record that markup was rendered from, then takes the newer one. A live attribute that calls a slot still latches, and so does a re-run that creates owners.
- b972757: Live holes keep updating when their markup creates reactive scopes (a nested `<For>`, a compiler condition memo such as `{m.usage && …}`, a component). Each re-render runs in a throwaway scope disposed once its markup is out; only a scope still waiting on async work closes the hole (#4023).
- 09e2d3b: Server support for live markup holes (Stage 3): `creationStamp()` exposes an owner-creation counter the live-holes engine uses as an impurity gate, boundary output accessors (`Loading`, error boundaries) tag `$lhSkip` so boundary machinery is never treated as a re-runnable hole, and the async-iterable memo pump acquires the response-window hold (`ctx.hold()`) so iterable-fed holes stream every value before the response closes.
- 9f64ca9: `live(fn)` now implies `GET`: a live source is a read by contract, so the declaration grants GET dispatch on the server and connects over the GET transport on the client. `live(GET(fn))` keeps working and is equivalent. The client's POST-at-the-live-address path is gone, which trims live pages by ~144 B minified.
- fe4bfa0: Type the client `live()` reference truthfully: calling it returns the reconnecting iterable itself, synchronously — not a `Promise` of one. The declaration previously routed through `ServerFunction`, whose call signature promises `Promise<T>`; the mismatch was masked by the dangling declaration references this release also fixes. Isomorphic consumers are unaffected: they `await` the call, and awaiting the client's plain iterable is identity.
- 7742b28: `live` claims the whole response and its post-hydration takeover fires per hydration scope.
  - A live connection now lives as long as its response: an answer holding nested promises or async iterables (`{ meta, progress: gen }`) keeps the connection open until every one has settled. A body ending with deferreds still open is a death — the loop reconnects and re-yields the whole answer, fresh; one whose deferreds all settled is a completion. Nothing is added to the wire: the decoder counts what the codec's own close records leave open (`createJSONDeserializer`'s returned function gains an `open()` accessor beside `abort()`). Deferreds a reconnected-from death left open stay pending until the iteration ends for good, then fail.
  - In process, `live()` brands the answer that is the source — the top-level iterable, or a function-valued answer (a component) as a whole. Sources nested in a value answer are not branded: they are bounded and end on their own, and a document render pumps them to their end as it does any streamed answer (their sharing between the serializer and a reading memo is the SSR fix in the companion changeset).
  - The hydration takeover gate is keyed per snapshot scope: a live node in the shell reconnects when the root pass ends, a live node under a boundary when that boundary hydrates — no live node waits on another boundary or on page-wide hydration end. A later hydration pass (islands) arms its own gate.
  - The takeover run tells the live answer the value the page was served with (`Symbol.for("solid.LiveResumeFrom")`), which the loop names as its first connection's `Last-Event-ID`; a takeover that finds the same value on the server yields nothing.

- 02f87fe: live() reconnects through the 4xx statuses that say "retry" and honors Retry-After (#3100). The reconnect loop treated the whole 4xx band as a definite rejection, so a rate limiter's 429 — or a gateway's 408 — permanently closed a healthy stream. 408 (RFC 9110 §15.5.9), 425 (RFC 8470) and 429 (RFC 6585 §4) now reconnect like a 5xx, as does any failure whose response carries Retry-After — the peer inviting the retry in as many words. A named Retry-After wait (seconds or HTTP-date, stamped on the error as `retryAfter` in seconds for policy layers) replaces the exponential backoff guess for that attempt, capped at 60s so a misconfigured header cannot end the stream in all but name.
- 7742b28: live: a consumer ending a live iteration (`return()` — e.g. a memo re-invoking with new arguments) now COMPLETES the nested streams still open in its answer and leaves nested promises pending, instead of failing them with the transport's own AbortError. A child memo still reading a nested stream saw that error as an uncaught failure and halted the page on a route change. Ending by error (a 4xx, the caller's signal) still fails what is nested.
- c50abb6: A `dynamic` mount of a live server component that switches arguments and comes back to its first call (a windowed view scrolling back to the slice the page was served with) shows that call again. The equals gate compared the incoming binding with the one the memo holds, which is the first resolution's, so the way back read as "nothing changed" and the mount stayed on the other address.

  A live connection cancelled before its body's `start` arrived now reads as a death, and the loop reconnects. A remount replaying a warm store gives up on a row-op record by cancelling the new connection so the resume re-sends the hole whole; with nothing open yet, the end read as a completion and the mount was left with no live connection.

- ec4483d: Live `For` rows whose markup kept its structure now travel as text and attribute edits that the client writes in place, instead of html it parses and morphs; any other change still ships the row whole. A dev server also ships a hash of each patched row's element tree, so a row the browser's parser restructured is reported and resynced instead of written. A live `<Repeat>`'s rows now take the same path; before, its hole was re-sent whole on every change.
- 7742b28: `live`: an iteration stamped with the value it resumes from (hydration's takeover of a server-rendered value) now yields that value first, before it connects. The server's digest-equal skip means the wire may carry no first emission, and the node that re-ran its compute for the takeover had no other way to land — left pending, it held every write of the tick that released it (the identity minted at `onSettled`, for one) until the source changed. Landing the adopted value is equality-quiet for a memo and a no-op reconcile for a projection; `Last-Event-ID` and the wire skip are unchanged.
- 8e2590e: Hydrating a `<Loading>` whose `lazy()` module lands after hydration starts no longer moves its server-rendered nodes when the boundary has a sibling in the same fragment (#4049). A sibling before the boundary used to swap the boundary's static and lazy children (A/C/B instead of A/B/C), and a sibling after it detached and re-attached the boundary's content, restarting CSS animations and blurring a focused input. The late claim now leaves server nodes in place when they already sit in the region, in order, around the nodes the insert was tracking.
- 5230666: Fix hydration ids drifting after a reactive lone spread (#3105). A lone spread now passes its accessor straight to `spread()` on the client — no `mergeProps`, no memo, no hydration id — matching the server's existing pass-through fast path. The runtime resolves a function props source inside its own tracking scopes.
- 6b6b4da: Server-rendered `<link rel="modulepreload">` hints for modules outside the entry's static import closure (lazy and route chunks, and modules registered later through `registerAsset("module")`, streamed hints included) now carry `fetchpriority="low"`, so they yield bandwidth to the modules hydration waits on. The entry's static imports and modulepreload links written through the head API keep their default priority. `renderToString` and `renderToStream` take `lowPriorityPreloads: false` to turn the hint off. In an rc.15 app (Tailwind, five entry imports, four route chunks) patched the same way, Chrome under Lighthouse's devtools throttling hydrated about 310 ms sooner with an unchanged first paint.
- 4f67697: **Breaking:** only `on` followed by an uppercase letter (`onClick`, `onPointerDown`) is an event handler. Lowercase `on*` names (`onclick`, `onmouseover`) are plain attributes everywhere:
  - Both compilers compile `onclick={expr}` like any other attribute (`setAttribute`, reactive when `expr` is dynamic) instead of binding a delegated or native event, and SSR renders it as an escaped attribute instead of dropping it. A leftover 1.x `on:click={fn}` is likewise a plain namespaced attribute (it previously compiled to `addEventListener(":click", fn)`).
  - `@solidjs/web` `spread`/`assign` set lowercase `on*` keys as attributes, the server spread walk renders them, and `useHead` applies lowercase `on*` attributes (camelCase handler names stay skipped). `ssrAttribute` escapes a function value instead of interpolating its source raw.
  - `@solidjs/html` and `@solidjs/h` elements wrap a function passed to a lowercase `on*` in a getter like any other attribute; only `onXxx` and `ref` are exempt.
  - `@solidjs/html` components follow `@solidjs/h`'s rule: every zero-argument function prop, `onXxx` handlers and `ref` included, is a getter, so a component handler must declare its event argument (`onClick=${e => …}`).
  - New dev-only check `LOWERCASE_EVENT_ATTRIBUTE` (added to the `DiagnosticCode` union): warns once per attribute name when a function is set on a lowercase `on*` (or `on:`) attribute, naming the camelCase handler to use.

- b1b0667: A node that moves into a hole with no marker (a sole child, or the last child) no longer keeps the `$$SLOT` tag of the hole it came from. The markerless hole now retags it with its parent, so a later removal from that hole takes the node out of the DOM instead of skipping it as another slot's. Untagged nodes in markerless holes stay untagged, so lists like a `<For>` under `<tbody>` take the same path as before.
- 899c2c4: `merge()` and `omit()` are always lazy views, and props consumers read their leaves

  `omit(props, ...keys)` returns a live view of `props` for every input — a plain object included — instead of copying it with a `getOwnPropertyDescriptor` + `defineProperty` per prop. A predicate form hides keys by rule without enumerating first: `omit(props, k => k[0] === "$")`. `merge()` no longer builds an eager copy when its sources are plain objects: under `Proxy` it always returns an O(1) view over the flattened sources (a single non-function source is returned as is).

  The two compose flat. An `omit()` over a `merge()` carries one filtered view per flattened merge source, a `merge()` over an `omit()` takes the view record as a leaf, and nested omits fold their filters into one record. A component chain of `merge(defaults) → omit(consumed) → merge(statics) → omit("as")` — the shape headless-UI libraries render every element through — collapses to leaf views over the original objects, each with its accumulated filter, with no proxy layer left between the outermost spread and the author's props. `merge()` keeps the omitted keys hidden by construction (#3014) rather than by treating the omit as opaque. Construction cost drops 3–7× at depth 1–7; the SSR polymorphic-chain bench (#3448) runs ~2.4× faster.

  Reads stay cheap: a view over plain objects resolves a key → owning-leaf table once, on first read, and every `get`/`has`/descriptor is one lookup after that. `spread()` (DOM and universal) and `ssrElement()` read the leaves directly — never through the proxies' traps — and walk that table when there is one, so an effect rerun costs one read per key, as it did over the copy. Both proxies use a class target and one shared handler (no per-instance closures).

  A view over a store asks the store nothing but the read. Each source's kind (plain object, omit record, proxy, memo) is decided once, when the view is built, and carried beside it — every brand check on a Proxy is a trap (`instanceof` is a `getPrototypeOf` trap, as expensive as a store read), and store detection goes through `$TARGET`, a symbol the store's `get` trap answers on its fast path, never its generic tracked-read path. `merge(defaults, store)` constructs ~30% faster than the copy did and reads ~15% faster; `omit(store)` reads at parity.

  The views tell the truth: `Object.getOwnPropertyDescriptor(view, key)` reports a data descriptor only when the key is a data property of a plain leaf (the compiler's encoding of a static prop) and an accessor for a getter, a store key, or a memo source. Together with the new internal `hasStaticKeys()`, `spread()` now skips the children effect for static children behind `omit`/`merge` layers (#3388 through views).

  Behavior changes:
  - Writes to a `merge()` or `omit()` result are no-ops (they already were for the proxy forms). A caller that needs its own object copies it (`{ ...merged }`), and the copy carries no sources (#3384). `@solidjs/html` now collects its own props and spreads into one `merge()` at the end instead of assigning onto the result.
  - A data property on a source is read live through the view rather than snapshotted at `merge()`/`omit()` time.
  - Key order of a merged view is the merged order — every key at the position of the last source that carries it — matching `ssrElement`'s array form.
  - Sources are treated as own-keyed; a key added to a plain source after merging is not seen (the copy did not see it either).
  - Enumerating a view through its traps (`for…in`, `Object.keys`, `{ ...view }`) costs a trap per key, as any proxy does; the internal consumers avoid it. Environments without `Proxy` keep the copy paths.

  Internal helpers for consumers, exported from `solid-js`: `viewOf(o)`, `mergeView(o)`, `omitView(o)`, `sourceKeys(entry, kind)`, `sourceHas(entry, kind, key)`, `sourceGet(entry, kind, key)`, `hasStaticKeys(o)`, `resolvedTable(o)`, the `SOURCE_*` kinds.

- 7182195: Migrate the dumped DOM runtime from JavaScript plus colocated `.d.ts` files to TypeScript sources, so published types come from `tsc`.
- 2f01f23: Module-level "use server" exports now register by value: the server build registers each export's evaluated terminal initializer whole, so server-side wrappers compose onto every call path — `export const getUser = withValidation(schema, fn)` applies the wrapper to HTTP dispatch and in-process SSR calls alike, and patterns like `withDelay(fn, 400)` work for server mocks. The client build always emits bare references, so wrappers, schemas, and helpers stay server-only by construction. The compiler never inspects the initializer's shape; `registerServerReference` now throws at module eval when handed a non-function, turning stray non-function exports into loud boot errors instead of dead references. Anonymous default expressions (`export default withDelay(...)`, `export default async () => ...`) get a synthesized binding and register too — previously they were silently dropped from both builds. Supersedes the unreleased wrapped-export compile error.
- 8fbadfd: Frames morph: when a text hole empties, the reconcile drops the stale text node instead of relocating the next element in front of it, so the elements after an emptied text hole stay put instead of being re-inserted.
- e1bf2af: Frames morph skips an identical subtree with one native `isEqualNode` compare instead of walking it.
- 5601848: The focused node keeps focus when the runtime moves it, where the browser has `Element.moveBefore()` (#3997). List reconciliation moves the node that holds `document.activeElement` with `moveBefore()`, so a focused row survives a reorder, and a move into a list that updates before the one it leaves. While focus is in the list, the reconcile's `replaceChild` path inserts instead, leaving the old row in place until the pass places it. Focus is read once per pass, and not at all without `moveBefore()` or with focus on the body; every other node keeps plain `insertBefore()`, so reorders cost the same as before. Browsers without `moveBefore()` behave as before, with no focus restore. Array inserts into an empty slot now go through the same reconcile.
- 653dd41: Multi-source single-flight: named flight-data sources alongside the unnamed hook

  The single-flight channel assumed exactly one data-owning integration — one
  `collectFlightData` hook on the server, one `subscribeFlightData` consumer on
  the client, later registrations displacing earlier ones. An app running two
  caches (a router's route data and a query library's client) had no way to
  refresh both from one mutation response: whichever library registered last
  silently won.

  The channel now multiplexes named sources over the same round trip:
  - `registerFlightDataSource(id, hook)` (server) registers a collector
    additively next to the unnamed `collectFlightData` slot, which remains the
    data-owning integration's (a router's).
  - `subscribeFlightData(id, consumer)` (client) subscribes a consumer to its
    source's slice; the bare legacy signature keeps meaning the unnamed source.
  - The request-leg `X-Single-Flight` header now carries the subscribed source
    ids, so the server only runs collectors the client can consume; the
    response leg echoes the ids actually folded, making the payload shape
    self-describing. With named sources in play, `data` is the keyed envelope
    `{ [source]: slice, ... }` and each slice is delivered to its consumer,
    awaited, before the mutation's promise resolves.

  Fully wire-compatible in every cross-version pairing: a lone unnamed
  registration still sends and echoes the literal `true` with the raw payload
  shape, byte-identical to the previous protocol, and unrecognized opt-in
  values from hand-tagged requests still reach the unnamed hook. Existing
  integrations (Solid Router, TanStack Solid Start) keep working unchanged; the
  keyed envelope only materializes when a named source registers on both ends.

- 3173a14: A server component factory mounted more than once keeps an independent hydrated client slot at each site. The first site still uses the function id; each later site gets its own frame scope so hydration keys, slot records, and adoption do not collide.
- e43e22f: Server components: a client fill nested in server content that another fill places (a region) now sees the context that enclosing fill provides, on the server render, at hydration (eager or deferred, including an inner occurrence mounting first) and for occurrences a stream or live hole adds later. On the server, a fill called while an enclosing occurrence's args evaluate renders when the region is placed, under the placing owner; the region's usage flip runs after the fill's output has resolved, so content placed inside a provider (whose children resolve in the walk) ships as markup instead of an occluded record. On the client, a nested fill mounts under the owner that read the region, waits while the region is unplaced, and mounts afresh at the next placement after one is disposed. A fill's two claim windows now share one claim owner, so a fill rooted at a context provider claims its server markup instead of rendering a detached copy.
- 5d75ed8: A nested server region keeps its own stream version, so a same-argument refetch no longer makes the next argument's region look stale.
- 8d17083: Server function response streaming now demand-gates and tears down every async-iterable or ReadableStream source in the result graph, not just a top-level one (#3125). A stream nested inside the result (`{ items: rows(), total }`) no longer produces unbounded ahead of a slow consumer, and a cancelled or aborted request closes it — `iterator.return()` runs, so generator `finally` blocks release their resources instead of leaking per abandoned request. The demand gate is shared across concurrently pumped sources (a consumer read wakes all parked pulls; each steps once and re-parks).
- dadeeeb: Add NoHydration/Hydration components, expose moduleUrl on lazy, fix mapArray hydration ID mismatch, update dependencies

  **NoHydration / Hydration components** — Moved from dom-expressions into solid-js using the owner-tree context API. `NoHydration` suppresses hydration keys and signal serialization for its children. `Hydration` re-enables hydration within a `NoHydration` zone with an `id` prop matching the client's `hydrate({ renderId })`. On the client, `NoHydration` skips rendering during hydration; `Hydration` is a passthrough. Lazy components inside `NoHydration` register CSS but not JS modules, enabling code-split islands without a compiler.

  **lazy().moduleUrl** — Exposed `moduleUrl` as a read-only property on lazy component wrappers (both client and server) to support Islands architectures and advanced asset discovery.

  **mapArray hydration ID fix** — Server-side `mapArray` was constructing owner IDs by decimal string concatenation (`"prefix" + 10 = "prefix10"`), while the client uses base-36 encoding (`"prefixa"`). Refactored to use parent/child `createOwner()` pattern matching the client, ensuring ID parity for lists with 10+ items.

  **Dependency updates** — `@solidjs/signals` ^0.11.3 (fixes strictRead in computations), `dom-expressions` 0.41.0-next.11 (resolveAssets base path prefixing, removed NoHydration/Hydration stubs), `babel-plugin-jsx-dom-expressions` 0.41.0-next.11 (SSR conditional memo alignment).

  **Test fixes** — Updated strict read warning message assertion, fixed SSR streaming test manifests to use relative paths (matching real Vite output), removed stale TODO, added comprehensive test suites for NoHydration/Hydration, mapArray base-36 IDs, ternary conditional ID parity, and Show fallback hydration toggling.

- 3c47d06: A no-JS form post answered by `respond(value, { headers })`, returned or thrown, now keeps the envelope's `Set-Cookie` headers on the redirect.
- 235173e: Prune the observability surface: `OBSERVE.attribution.install`, the `AttributionHooks` type, `DEV.setConsoleFooter`, the `TraceSlot` and `OriginRef` aliases, `PerformanceTracksOptions.group`, and the untested `solid-js/refresh` runtime modes (`esm`, `webpack5`, `rspack-esm`) are gone — `@solidjs/compiler`'s `transformRefresh({ bundler })` accepts only `"vite" | "standard"` to match. `ownerPath()` is now `OBSERVE.ownerPath(subject)` and `diagnosticGuideUrl()` is `DEV.guideUrl(code)`; `why()` also accepts a scope name. Engine record types (`RerunEvent`, `HoldEvent`, …) live on `solid-js/attribution` only, and `InteractionRef`/`NavigationRef` on the main entries only. `@solidjs/diagnostics` types its record tables off the runtimes' own catalogue (`RecordEvent<K>`), adds the `recovery` table, and bumps the artifact `formatVersion` to 8.
- b8ac688: `renderToStream`: a serialized source that rejects before the shell completes no longer exits the process. Before the shell, `trackSerialized`'s race waits in the stub batch, and seroval subscribes to it only when the batch is flushed. While another fragment is still pending, that flush comes a macrotask later. A source rejecting in between rejected the race with no handler attached, so Node reported an unhandled rejection. Examples are an async memo that throws right away, or a router `query` whose guard refuses the request. The race is now observed where it is created, and seroval still receives the rejection when it subscribes.

  The fragment promise `registerFragment` parks in the same batch (`<key>_fr`) had the same exposure: a `<Loading>` whose content throws on a retry pass while the shell is still held — on a pending root hole, or a no-progress timer — rejects its `_fr` promise before anything has subscribed to it, and the process exited the same way. An `<Errored>` outside the boundary does not help pre-shell (the fragment channel owns the error once registered). That promise is now owned where it is created as well; the rejection still reaches the client, and the server error hook still hears it once.

- 0bf5758: Observe tier: `OBSERVE.include(owner)` and a body viewer's `"call"` record.
  - `OBSERVE.include(owner)` re-admits an owner subtree under an excluded one; `isExcluded` answers by the nearest marked ancestor, so an observer that renders the app inside its own shell (`<DevToolbar><App /></DevToolbar>`) can hide its chrome and still see the app. One mark per owner — a later `exclude`/`include` on the same owner replaces it — and a mark belongs at the owner's creation (the engine caches each node's verdict on first read).
  - `OBSERVE.records.subscribe(type, listener, { bodies?: boolean })` — a listener that reads the live handles an emitter pays per record to take asks for them; `OBSERVE.records.observed(type, "bodies")` is that emitter's second gate, true only while such a listener of the type is installed (`RecordSubscribeOptions` exported from `@solidjs/signals` and `solid-js`). Accepted for any type; meaningful today for `"call"`.
  - The `"call"` record's bodies are taken only under that opt-in — a plain listener (an APM adapter, the performance tracks) gets no `live.request` and the transport's own `live.response`, as before. With it, `live.request` is the request as dispatched (final url and `RequestInit`, `prepareRequest` applied), built into a `Request` of the listener's own — with the body only when it is a `string`, `URLSearchParams`, `FormData`, `Blob`, `ArrayBuffer` or a view of one, and without it for a `ReadableStream` or an async iterable (a streaming upload); `live.response` is an unread `clone()` taken before the transport's decode. The clone is not taken for an event-stream response, is cancelled at settle for a deferred result (a generator's stream — the branch would buffer every chunk for nobody), and falls back to the transport's object when `clone()` refuses (an already-read response a configured `fetch` handed over); the request is absent when the address is relative and there is no `location` to resolve it against, and when the `Request` constructor rejects what the configured `fetch` accepted — nothing taken for the record can fail the call. `CallEvent.name` carries the reference's metadata name (the compiler's dev-only seed, or an explicit label, which survives to production).

- 3ae9e92: `OBSERVE.records` — one records channel on both platforms (observe/dev tiers); frame records from both ends; the client `"call"` record; `observeServerFunctionCalls` removed
  - **`@solidjs/signals`**: `OBSERVE.records` — `subscribe(type, listener)`, `observed(type)`, `emit(type, event, live)` — the channel every runtime record rides, created once per process and registered on `globalThis` under `Symbol.for("@solidjs/signals/observe/records")` so a second copy of the core (a bundled server build instrumented through `--import`) and wire layers bundled without a framework import reach the same listener sets. Listeners are snapshotted per emit; a throwing listener is reported and the rest run. Types: `Records`, `RecordTypes` (extends `HostRecordTypes`; both declared empty, for the runtimes to augment — one augmenter per interface), `RecordType`, `RecordEvent`, `RecordLive`, `RecordListener`. Folds out of prod. New **`OBSERVE.attribution.currentOrigin()`** (and the `currentOrigin` hook on `AttributionHooks`): the provenance a root write performed now would be stamped with — the interaction whose handler is running, the navigation/effect/action frame open, or inside a recompute the origin of the change that caused it — as the engine's own `ChangeOrigin` object, `undefined` when external or with no engine; for a runtime stamping a record of its own. The installed hooks are also registered on `globalThis` under `Symbol.for("@solidjs/signals/observe/attribution")`, the same reach-without-an-import the channel has.
  - **`solid-js`**: the `"boundary"` record moves from `OBSERVE.server.records` to `OBSERVE.records` (augmenting the core's `RecordTypes`). `OBSERVE.server` keeps only the `trace` slot; `ServerRecords` is gone.
  - **`@solidjs/web`**: the `"invocation"` and `"frame"` records move to `OBSERVE.records` (augmenting `HostRecordTypes` through `solid-js`). New **`"call"` record** (`CallEvent`, `CallLive`, `CallListener`): one per server-function call made from the browser, at the caller's settle — `{ id, at, durationMs, method: "GET" | "POST", outcome, status?, origin?, deferred? }` with `{ args, response?, result? | error? }` beside it; joins the server's `"invocation"` by `id`, and — through `origin`, the engine's own interaction/navigation object read at dispatch via `currentOrigin()` — the attribution engine's `InteractionEvent` / `NavigationEvent` / `HoldEvent` by identity, so an observer files the call under the click that made it without a time join. The **`"frame"` record now has a client half**: `FrameEvent` is `FrameProducedEvent | FrameAppliedEvent`, discriminated by `side`, same census on both; the client half (`applyFrameResponse`, one per stream in a response) adds `address` (the `as` remap) and `outcome: "truncated"` for a body that ended before `complete`, with `live.response`. Server census fix: `regions` counts `html` chunks addressed to a child frame id (the former count read a chunk type that does not exist), and `shellMs` is set by the stream's own shell only. The emitters and their wrappers fold out of the prod client artifacts behind the observe literal (prod `applyFrameResponse` and the server-function dispatch are the pre-existing functions, no extra frame or promise hop). The server-functions and frames **client** entries gain `observe` and `development` builds and export conditions (`server-functions/dist/client.{observe,dev}.js`, `frames/dist/client.observe.js`); the server-functions client is now built with its flags replaced in every tier (before, `_SOLID_DEV_` there was an unreplaced truthy string).
  - **Removed**: `observeServerFunctionCalls` and the `ServerFunctionCall` / `ServerFunctionRequestCall` / `ServerFunctionResponseCall` types, from both server-function entries. Subscribe to `OBSERVE.records` `"call"` (client) or `"invocation"` (server) instead.
  - **`@solidjs/diagnostics`** (format v6): `artifact.server` is replaced by `artifact.records: { boundary, invocation, frame, call }` — always present, captured on both platforms including the browser bridge; types `BoundaryRecord`, `InvocationRecord`, `FrameRecord` (`FrameProducedRecord | FrameAppliedRecord`), `CallRecord` (with `origin?: ChangeOrigin`), `ArtifactRecords` replace the `Server*Record` / `ArtifactServer` names. JSONL: one line per record with `type` naming its table; the meta line's `boundaryCount`/`invocationCount`/`frameCount` become `recordCounts: { boundary, invocation, frame, call }`.

- 644eaf3: New **`"request"` record** on `OBSERVE.records` (`CallRequestEvent`, `CallRequestListener`; augmenting `HostRecordTypes` through `solid-js` beside `"call"`): one per server-function request the browser **sent**, delivered at the send — after argument serialization and `prepareRequest`, immediately before the transport's `fetch` receives the request — so a network panel can show a call that is still in flight, or one that never settles, which the `"call"` record (delivered at settle) cannot. `{ side: "client", id, name?, at, method: "GET" | "POST", origin? }`: `id`, `name`, `method` and `origin` as on the call's `CallEvent`; `at` is `performance.now()` at the send (not the call's dispatch — `CallEvent.at` is when the call was made, and the gap is what building the request cost); `side` is the client's today, the server half (the request arrived, ahead of its `"invocation"`) additive later, the way `"frame"` has two halves.
  - **`CallLive` is one object across a call's records** — documented and pinned: the `live` handed to the `"request"` listener is, by identity, the `live` handed to the `"call"` listener at settle, filled in as the call proceeds (`args` from the start, `request` at the send, `response` and `result`/`error` at settle — on every settle, whether or not a `"call"` record goes out, so a `"request"` listener alone reads the outcome off the object it holds). An in-process consumer joins a call's request to its settle by identity — the way `origin` joins a record to the interaction's — with no id-plus-time join and no sequence number. It is one mutable object and one `Request` shared by both records: treat it as read-only, and read the request's body through `live.request.clone()` so the other record's listener still can.
  - **Gated per call, delivered per emission**: every gate is read once at the call's start — the observation exists when either `"call"` or `"request"` is observed; a `"request"` record is built only if `observed("request")` and a `"call"` record only if `observed("call")` were true then (explicit now — a `"request"` listener alone gets no settle record). Each record is delivered to the listeners installed when it fires, so a listener subscribing mid-call can receive a `"request"` and never that call's `"call"`, or a `"call"` without its `"request"`. `bodies` on a `"request"` subscription governs `live.request` alone: the request is reconstructed when `observed("call", "bodies") || observed("request", "bodies")`, set on `live` before the `"request"` record is delivered; the response clone stays the `"call"` listener's opt-in. `at` is read before the reconstruction, so its cost is not in the send's timestamp.
  - **What emits nothing**: a call that failed before its request was built (argument serialization or `prepareRequest` threw) emits no `"request"` — nothing was handed to `fetch` — only its `"call"` settle; a call whose fetch never settles emits `"request"` only; a call an integration answered locally (`intercept`) emits neither. A `fetch` that throws synchronously still emits `"request"` ("left" means handed to `fetch`). A deferred/streaming result emits `"request"` at the send and `"call"` at handoff, as today. A throwing `"request"` listener is reported and cannot break the call; listeners run synchronously before the send, so a slow one delays the fetch — hand work off to a microtask.
  - Production artifacts are byte-identical: everything lives behind `IS_OBSERVE`. Not in the diagnostics capture's `RECORD_TYPES` (capture artifacts keep settled summaries only); no performance-tracks change.

- 1807f7f: Observe tier: split dev-only checks from production-legal observability wiring.

  **Breaking (pre-release):** `DEV.diagnostics` moved to a new `OBSERVE` export
  — `OBSERVE.diagnostics.{subscribe,capture,emit}`, `OBSERVE.subjectOf(event)`.
  `DEV` keeps the devtools surface (`hooks`, `getChildren`/`getSignals`/
  `getParent`/`getSources`/`getObservers`) and gains the console face
  (`DEV.report`, `DEV.setConsoleFooter` — formerly
  `DEV.diagnostics.setConsoleFooter`). Both are exported from `@solidjs/signals`
  and `solid-js` (client and server).

  **Breaking (pre-release):** the attribution engine is its own entry.
  `DEV.attribution.enable()` and friends are now
  `import { attribution } from "solid-js/attribution"` (or
  `@solidjs/signals/attribution`) — `enable/disable/subscribe/history/why/
subscriptions/costs/waterfalls/holds/feedback/markFlight/format/formatOrigin`,
  plus the record types (`RerunEvent`, `ChangeRecord`, `ChangeOrigin`,
  `HoldEvent`, …) which were previously unexported. The runtime keeps only the
  core's side as `OBSERVE.attribution`: `install(hooks)`/`installed` (the hook
  slot an engine — built-in or a devtools' own — installs into) and
  `withInteraction(ref, fn)` (the frame the web runtime opens around every event
  dispatch; `fn()` when no engine is installed). A build that never imports the
  engine never ships it: the observe tier costs ~1.3 KB brotli over prod on the
  CSR scenario, the engine 9.7 KB more when enabled. The import is legal in
  every tier — prod resolves an inert engine with the same surface.
  `@solidjs/diagnostics` requires `OBSERVE` and imports the engine itself; it now
  works against observe builds.

  **New build tier.** Every package with wiring ships `<entry>.observe.{js,cjs}`
  beside its prod and dev artifacts, selected by a new `observe` export condition
  (listed after `development`, so dev still wins when both are set): signals
  `dist/observe/` + `dist/node.observe.cjs` (each with an `attribution` entry
  beside `index`; the flat dev/CJS builds are code-split so both entries share
  one module instance), solid-js `solid.observe.*` and
  `server.observe.*`, web `web.observe.*`, universal `universal.observe.*`.
  Observe builds keep attribution hook sites, owner labels (`_name`, flow-control
  memo names, component roots), graph edge counters and the diagnostics channel;
  they fold out strict-read checks, invariants, forbidden-scope guards, devtools
  brands and all console output. Entries without wiring (frames, server-functions,
  storage, h, html, element) fall through to prod under `observe`. Signals gates
  on `__OBSERVE__` (dev implies observe; asserted at init), solid-js/web/universal
  on the `"_SOLID_OBSERVE_"` literal. Default prod artifacts are unchanged apart
  from the new `OBSERVE = undefined` export; `_name` is reserved from property
  mangling so the cross-package label survives in the observe tree.
  `OBSERVE.diagnostics.emit` accepts an explicit `ownerPath` for hosts whose
  owners are not signals' owners (the SSR runtime).

- 328580f: `omit()` over a `merge()` is one record that holds the merge's record, not one leaf view per merge source

  An omit over a merge used to flatten at construction: one `OmitView` plus one combined hidden-key list per flattened leaf, and the next `merge()` copied those entries into its own arrays. On a component chain of defaults + omit + spread (Kobalte-shaped: `merge(omit(merge(omit(props))))`, four layers) that was ~19 records and as many list copies per element — the largest allocation of the render. The omit now holds the `MergeView` record itself (a new source kind, `SOURCE_MERGE`) and is one record however many leaves the merge has; a later `merge()` carries it as one entry, and a later `omit()` folds into it. Nothing is read through a proxy trap along the way: the entry helpers (`sourceKeys`/`sourceHas`/`sourceGet`, `hasStaticKeys`, descriptors, the resolved table) recurse into the record by function call.
  - Reads through the nesting are one walk per read (a nested entry answers presence and value together), and a nested record counts no reads of its own toward the table threshold — the view that was asked decides for the whole tree, and its table is collected in one pass over the leaves rather than one table per layer.
  - New `@internal` `sourceOwners(source, keys, owners)`: every key of a props source — a plain object, a store, or a merge/omit view — appended in merged order with the object that owns it, in one pass, later sources moving a key to the end. `ssrElement` collects any spread that is not plain objects only (a view, a store, the array form with one among them) this way, so each attribute is one direct read of its owner — no `in` walk per key through the layers, no key list per leaf, no table, and no per-entry classification (`pushEntry` is gone).
  - An omit's `$SOURCES` never answers anything now (previously its filtered leaf views); consumers reach the record through `viewOf` and walk it as one filtered entry.

  Measured against `next` (interleaved, min of N, quiet machine): the tier-1 polymorphic-chain SSR harness allocates 12% less per row (14.6 → 12.8 KB) and is 2–6% faster across the interpreter, Sparkplug, Maglev and TurboFan tiers; the props-chain microbench builds 6–65% faster and builds+consumes 7–31% faster by depth and tier; the omit/merge micro-suite is flat or better in every shape. On the yak-bench SSR lanes with every yak piece on Solid primitives: +7% geomean, +20–36% on the component-composition cases (`polymorphic-chain`, `tabs`, `multifile-composition`), which brings those to parity with yak's hand-rolled runtime.

- 384a631: One records channel: the attribution engine's records (`rerun`, `create`, `effect`, `flush`, `flight`, `fallback`, `interaction`, `hold`, `navigation`, `graph`) are `RecordTypes` entries delivered on `OBSERVE.records.subscribe(type, (event, live) => …)`, with the live node beside each record. Removed `attribution.subscribe` (both overloads), `OBSERVE.subjectOf`, the `AttributionRecords`/`AttributionRecordType` types, and the `isSilentHold`/`isLongHold` helpers — `HoldEvent` now carries `silent` and `long`, computed at settle. `attribution.history()`, `waterfalls()`, `holds()`, `navigations()` and `interactions()` collapse into `attribution.history(type)`. `DiagnosticListener` receives the subject as its second argument. The channel allocates nothing per emit (copy-on-write listener lists), and a `RerunEvent` is built only while a listener, a fold or the log wants it. Record listeners belong to the channel and are no longer dropped by `attribution.disable()`.
- 8d249c7: Optimistic family arrays are drivable by the patch-mode list driver, completing the family channel: structural optimism (push/splice/reorder/replace in optimistic drafts) emits identity-diffed row ops at lane timing from the override channel — visible in flight, bypassing the transition stash like optimistic record patches — and reverts emit an identity RESYNC the driver resolves against the live post-revert view. The driver binds optimistic lists from the optimistic view (classic reads the same view through the proxy), and the identity-swap matcher is shared between swaps and resyncs. Equivalence matrix extended with async optimistic scenarios (mounted → in-flight → settled, revert and land, element-level and parent-key structural writes).
- 57e3178: Prevent an abandoned sanitized promise in a server-function result from causing an unhandled rejection when another value fails to encode.
- ff2ecf1: Own every promise the server-function decoder mints. A rejected promise decoded out of a peer's payload — a rejection frame arriving mid-stream, or an atomic rejected-promise node settling synchronously during decode — had no owner when the consumer never read (or abandoned) the slot, and escaped as an unhandled rejection that ends a Node consumer under its default policy. The decoder now attaches a noop rejection handler at mint time, mirroring the encode side's `guardedPromise` ownership (#3216); real consumers still observe the rejection unchanged.
- c0bc9ba: Adopt a `transformFlightResult` Response via the ownership seam (`ownResponse`) before stamping the mutation's cookies and accumulated headers onto it, so a Response the integration retains (a memoized shell) never accumulates one caller's session cookies and serves them to the next (#3234, completing #3155)
- 8d249c7: Patch channel is pay-for-use: the list driver and `patchDriver` moved out of the always-retained web runtime into `patch-driver.ts`, arming the insert seam lazily from `rowProof`/`patchDriver` (which only compiled patch-mode output imports); the store's emitters ride hooks installed at first registration (`patch-hooks.ts`) instead of static imports. Apps without patch-mode output retain only a ~100 B insert hook; the store write-path seams cost ~490 B on the store floor. Before this, every client app carried the full driver (~2.4 KB brotli).
- 8d249c7: Second re-audit hardening of the patch channel: adoption seams demote accessor-bearing adoptees to tracked effects in development, with a loud diagnostic (production emits directly — per-adoption accessor scans cost ~12% of dbmon's tick, and getter-bearing adoptees on patched records are a development-caught shape); setter-returned root replacements and chained-store swaps emit their patches and row ops at fold commit; the list driver's ops application builds every new row before any destructive step (a throwing row factory leaves DOM and bookkeeping atomically unchanged); patch errors route to the nearest computed ancestor so `Errored.reset()` can recompute it (reset also skips non-computed sources), and unhandled patch errors halt like unhandled effect errors; key equality is SameValueZero and occurrence-aware everywhere keys compare — NaN keys stay retained and duplicate keys adopt per occurrence on both channels; same-batch duplicate patch emissions coalesce (one application per batch, effect parity).
- 8d249c7: Third re-audit hardening of the patch channel: same-batch coalescing updates the queued entry in place (latest `next` wins — adoption replaces the captured object, so dropping later emissions applied stale state) and the drain clears the channel stamps (no batch retention on quiet records); the adoption remainder window builds from the misalignment point so prefix-consumed rows are never re-offered to duplicate keys; optimistic tentative matching gains SameValueZero + occurrence-aware parity with the plain channel; a failed row-ops application forces an identity resync on the next update (the store committed the failed topology while DOM kept the old one — positional ops would mis-index) and suppresses slot ticks until the baseline is restored; a throwing row factory also severs its own partial registrations.
- 8d249c7: Fifth-round hardening of the patch channel: no-op adoptions (A→B→A in one batch) clear the adopted flag so later setter row ops never freeze a driven list; transition merges retarget the moved entries' coalescing stamps (post-merge emissions coalesce instead of double-applying at commit); multi-consumer patch dispatch snapshots the registration list (a callback unbinding a sibling no longer skips consumers); the list driver's initial construction severs partial registrations on throw like update-time builds (one failed initial render no longer elevates patchCount globally); a failed apply actively resyncs from the next slot tick instead of waiting for a structural update; and identity swaps register the new subject's channels before applying so a throwing swap stays recoverable.
- 8d249c7: Patch-channel contract hardening from the stage-2 re-audit: ordinary `patchDriver` registrations unbind with their owner (entries no longer leak past unmount); merged transitions move their held-patch stash so no patch strands; the optimistic drain shares the normal drain's per-entry error isolation and boundary routing; accessor-bearing records are excluded at admission (scan-before-trust) and records that acquire accessors demote their patches to tracked effect fallbacks; writable projection arrays emit setter row ops at their fold-commit visibility moment; row-ops/slot registrations resolve chained backings to the ultimate owner; duplicate keys match occurrence-aware instead of first-wins; the production dev-token typo (`_DX_DEV_`) is fixed; `patchDriver: true` normalizes identically in Babel and the native loader, the option is typed in `TransformOptions`, and a `dom-patch` parity tier ratchets patch-mode output across both compilers (currently byte-identical on all fixtures).
- 8d249c7: Patch-channel semantics completion: a throwing patch now routes through its
  registering owner's queue chain to the enclosing error boundary (render-
  effect parity; sibling isolation preserved, unhandled errors still rethrow),
  and the dual-driver effect fallback splits phases with the same compiled
  body — a next===prev read pass tracks in compute, the force apply writes in
  the effect phase where transitions and batching expect DOM writes
- 8d249c7: Patch-mode lists now implement the identity semantics the view declares instead of the reconcile key's. Deep lists are unaffected (adoption preserves proxy identity, so key ops and reference semantics coincide). Shallow reference-keyed lists rebuild rows whose records were replaced — matching classic `mapArray` exactly, where the driver previously patched them in place (a default-on compiler mode must never change observable DOM identity). `For` forwards its `keyed` prop on the list metadata; explicit `keyed={fn}` lists decline the driver until the accessor-row binding contract lands.
- 8d249c7: Patch-channel arming is two-tier so the default-on cost stays proportional: `patchDriver` no longer retains the list driver (only `rowProof` — the compiled marker of a patch-mode list — arms the insert seam), and the store emitters split into value hooks (armed by `registerPatch`) and row hooks (armed by list registrations), so non-list patch templates never retain row binding, LIS, or reconcile's diff builders. Flip-preview size scenarios pin both tiers.
- e040dae: Server `serialize` checks its own render's closed state instead of the global context, so a `renderToString` finishing during another request's stream no longer drops that stream's later hydration records
- 8d249c7: Patch-mode lists retain per-row unbind handles: a record the app keeps beyond its row's life no longer holds a live patch registration updating detached DOM — registrations are severed on row removal, contract-leave handoffs, and list disposal. Dev builds also warn when a stamped row's build attaches computations or cleanups to the shared list owner (owned work in handler/attribute value position is unsupported in patch-mode rows).
- 86ac6da: Frames (document adoption): gather an adopted boundary's hydration keys once per adoption, not once per occurrence. Each adopted occurrence's claim window used to select `[_hk^="<prefix>"]` over the whole hydration root — 37 ms on a 652-occurrence comment thread, more than the rest of its hydration. The boundary now indexes the `_hk` nodes under its element once (bucketed by occurrence prefix) and serves every window — the occurrence's and a streamed `<Loading>`'s resume inside it — from that index; a fragment revealed into the element later extends the index for the revealed parent, so late (post-done) claims still find their nodes. The page-level gather and the streamed boundary's resume path are unchanged.
- da6ed76: SSR: fold the text-separator entry wrappers back into `tryResolveString` and `resolveSSRNode`. #3394 split each walker into an entry function that reset the separator state and a recursive body; the bodies are too large for V8 to inline, so every template hole paid an extra call. The recursion now passes a `nested` flag instead — one function each, same output — recovering the ~2% SSR throughput that split cost on element-heavy pages (up to 7% where holes are dense).
- fd36d37: Fold the source-name plumbing out of the production artifacts: `createStore`'s declared name is recorded in an observe-only branch of the public entry (no extra parameter on the store constructor), the web `spread` labels ride a module-level `spreadName` that `effect` and `insert` read while the spread body runs (no options argument at the call sites), and the boundary node names gate the call or set `_name` after it. The minified prod bundles are structurally identical to `next` (identifier-normalised diff empty); the observe-tier caps are ratcheted for the performance-tracks records with an audit note.
- fd36d37: `@solidjs/web/performance-tracks`: Solid's records on the Chrome Performance panel

  `enablePerformanceTracks(options?)` paints the attribution engine's records — re-runs (`Effects`/`Memos`, coloured by self time, `warning` for a provably wasted run), interactions (input delay, handler, settle by outcome), holds (`warning` for a silent hold, `error` for a long one — the engine's own verdicts), navigations (named by route) — and the web runtime's server-function `call` and `frame` records (`Server`) as custom tracks in the group `Solid`, through the panel's extensibility API. Every span is emitted retroactively from the record's own `performance.now()` stamps; labels come from the shared formatters (`formatOrigin`, `formatRerun`, `ownerPath`), so the timeline agrees with the diagnostics artifact by construction. Dev builds emit `performance.measure` entries with `detail.devtools` (why-chain tooltips, cause/deps/blocker properties; entries cleared in batches); observe builds emit `console.timeStamp` spans with a `0.05ms` floor and scrub value previews and non-button element text. Prod builds fold the module to a no-op. Options: `attribution` (the engine hold's options, `log: false` by default — asking for no console log, which quiets it only while no other holder wants it), `minMs`, `rich`, `group`, `scrub`. Returns the release of this adapter's hold — the engine's and its own.

  `solid-js` now exports `ownerPath` (already public on `@solidjs/signals`) — the root-first owner labels of a subject — on both the client and server entries, so in-process consumers of the records (this adapter) can label a re-run by its component path without importing signals directly.

- fd36d37: Performance tracks: findings as markers, JSX-site stacks, richer properties
  - Every `DiagnosticEvent` delivered while `enablePerformanceTracks()` is on becomes a marker on the Performance panel's Timings track (`SILENT_HOLD — <App> › <Search>`), coloured by severity; at `warn` or worse it is annotated as a performance issue (`detail.devtools.performanceIssue`) for the Insights sidebar, linking the repair guide's section for the code. Under the scrub only the code, kind and owner travel.
  - In dev, the component wrapper stores a `console.createTask(label)` task on the component record (`_component.task`) for components rendered while an attribution engine is installed (a session with nothing enabled pays nothing), and every span and marker is emitted inside the nearest component's task, so the entry's stack in the panel points at the JSX site that rendered the component.
  - Rich mode adds `Owner path` (the unfolded runtime path), `Node id` and the root write's `Origin` to every node span.
  - `solid-js` exports `diagnosticGuideUrl(code)` — the repair guide URL the console footer already prints.

- ed13427: `@solidjs/web/performance-tracks`: track-entry labels now start at the nearest component the developer wrote (`<Search> › results`) instead of the full folded owner path (`<Document> › body › <App> › <Router> › … › <Search> › results`), which the Performance panel elided in the middle — losing exactly the segment that says which component the node belongs to. Solid's own flow and platform components (`<Show>`, `<For>`, `<Repeat>`, `<Switch>`, `<Match>`, `<Errored>`, `<Loading>`, `<Reveal>`, `<Portal>`, `<Dynamic>`) are not anchors, so a node under `<Card> › <Show>` still labels `<Card> › <Show> › effect`. The same cut applies to `Effects`/`Memos`/`Propagation` spans, `Async` flights and fallbacks, Timings markers for findings (`SILENT_HOLD — <Search>`) and the `Server` track's `solid-boundary` spans; wherever the label is shorter than the path, the full runtime owner path is the span's `Owner path` property. Presentation only: the records the engine delivers are unchanged.
- fd36d37: `@solidjs/web/performance-tracks`: a `Propagation` track (replacing `Scheduler`)

  Nothing re-renders in Solid, so React's component flame has no counterpart here; the picture a Solid developer wants is the graph a write travelled. The `Propagation` track paints each scheduler drain as a wave named by the writes that started it and what they reached (`count 0 → 1 — click on button#next · 5 runs, 1 unchanged`), and every run inside it — compute runs, creation runs, effect callbacks — at its own time, labelled by what made it run (`<TodoRow> › effect ← doubled`). The panel stacks the runs beneath their wave by time, so a wide flat wave is a coarse signal everyone depends on, a deep one a chain of memos, and a `warning` node with nothing after it the equality cutoff at work; a wave that mostly re-ran unchanged nodes is itself a `warning`. The wave span ignores `minMs`, so a fan-out of runs too small to paint still reads as its count.

  Node labels fold framework structure into what the developer wrote: a flow control's own nodes (`<Show>`'s `condition value` / `condition` / `value`, a boundary's `children` / `boundary` / `value`, `<Switch>`'s `conditions`, `<Reveal>`'s `reveal order`) present as the tag, and a `primitive.local` name (the store convention, and what the compiler will emit for a composed primitive's internals) as the primitive — with the runtime's name kept in the span's `Node` property. Presentation only: the records are what the engine delivered.

  Engine: `ChangeRecord` carries `nodeId` (the written signal's, or the changed memo's — the same id space as `RerunEvent.nodeId`), so a derived cause joins the run that produced it and repeated writes to one signal join each other after the record has left the process. `@solidjs/signals`' boundary nodes and `<Switch>`'s condition-builder memo are now named in observe builds (`children`, `boundary`, `value`, `reveal order`, `conditions`) where they read as anonymous `computed`s in owner paths before.

- fd36d37: `@solidjs/web/performance-tracks`: one instance per page — a second `enablePerformanceTracks()` joins the running one and returns its own release (HMR re-evaluation no longer paints every span twice or strands a hold); the `./performance-tracks` export resolves to the inert artifact under the `node`/`worker`/`deno` conditions so an SSR pass takes no engine hold and emits nothing; host `performance`/`console` calls are guarded so a throw drops the entry instead of propagating into the engine's record loop; `rich: false` falls back to `performance.measure` where `console.timeStamp` is missing; rich mode clears only the User Timing names it owns outright, leaving an app measure that shares a label alone. Engine: fallbacks staged on a transaction are held weakly, so a transaction dropped without settling releases them.
- 757d1eb: Performance tracks: server spans in the browser panel (Stage 5)

  Dev and observe servers now write the request's timed work as `Server-Timing` metrics beside the trace entries: `solid-invocation;dur;desc="<id>"` on a server-function response, and `solid-shell;dur` plus one `solid-boundary;dur;desc="<owner path>"` per boundary that waited and settled before the shell on a document. Dev builds always write them; observe builds only while something on the server is subscribed to the `invocation` / `boundary` records (no wire change without an observer); prod builds carry no code. `desc` values are sanitized to printable ASCII (a non-ASCII header value throws from `Headers.append`, which used to be able to hang a response whose first write carried it).

  `@solidjs/web/performance-tracks` reads the metrics back: a `call` record's response headers become `<id> · server` spans beneath the call, placed against the resource's `responseStart` (via `PerformanceObserver` for late-arriving entries, centred in the call when none arrives within 30 s), and the document's `PerformanceNavigationTiming.serverTiming` paints `shell · server` / `boundary … · server` when the tracks enable.

- 8a44c9e: Pin hydration id parity for a conditional expression in a forwarded JSX prop (#3033). On rc.1 the prop getter's compiler-minted condition memo consumed a flat sibling id slot at read time, and the two sides read the getter at different walk points (server: open-tag attribute serialization, before children; client: attribute effect, after claiming them), so the forwarded keyed child failed its claim. On next the forwarded child keys compose under the memo's own id scope, which both sides agree on regardless of read order — a parity-harness scenario now guards this. Also documents why the `_$memo` runtime binding must NOT be transparent: the ssr generate wraps whole hole bodies in it, making its id slot the retry-stable scope deferred holes re-run under.
- f675c66: fix(web): a server function mutation with nothing folded and no metadata still reaches every flight consumer, so a router revalidates after a direct call or a core `action` (#4883)
- b656418: A direct server-function call no longer enters the request scope or copies property descriptors for each plain object and array in its result. The walk that binds deferred bodies now skips `bindDeferredBody`'s scoped promise probe for a plain object or array that has no own iterator or `Symbol.toStringTag` hook, reads each slot's descriptor on its own, and allocates a frame only for a container whose slots hold an object. Descriptors are still snapshotted before any authored code can run. A call returning 1,000 plain rows walks in 0.11 ms instead of 0.55 ms.
- 4a1d997: Portal no longer crashes SSR — portals are client-only islands (#2876)

  The server renders nothing for a `<Portal>`: children are never evaluated, no
  async starts, and nothing is serialized. Throwing (as earlier betas did) was
  caught by ancestor `Errored` boundaries and baked the error fallback into the
  streamed HTML for trees that render fine client-side.

  Both sides advance the parent's child-id counter by exactly one slot — the
  client scopes the portal's internals under a dedicated owner and the server
  consumes the matching id — so hydration ids for siblings after a portal stay
  aligned.

  On the client, the portal's content memo and effects are gated with
  `ssrSource: "client"`, so under hydration the children render fresh in the
  settle flush — no evaluation during the hydration walk, no effect-type
  switching (the 1.x timing hack). Async discovered inside a portal after
  settle forwards through already-initialized ancestor boundaries as ordinary
  pending status, so nothing regresses to a fallback; the portal simply attaches
  when its content is ready.

- 5a05b21: A disposed `Portal` no longer stays reachable through a live node of the same shape: every portal node shares one `_$host` getter that reads the slot's accessor from the node (#4852).
- 246a491: `insert` no longer carries the portal host tagging in a bundle that renders no `<Portal>`: Portal installs it on first use. A hand-written `insert(..., { host })` outside Portal now needs `installHostTagging()` first.
- 06e45e8: Fix `Portal` stranding one empty text node in its mount target per unmount: the cleanup removed the nodes in `[startMarker, endMarker)` but never `endMarker` itself, which the same effect run had appended. Toggling a Portal (the modal open/close pattern) accumulated one node per cycle, unbounded — invisible to `innerHTML` checks but breaking `:empty` selectors and `childNodes` counts on the mount target. The removal range is now inclusive of `endMarker`.
- 90fcbd0: Update `@dom-expressions/runtime` to 0.50.0-next.33. The server function handler now pre-digests the single-flight outcome before invoking `collectFlightData` — `targetUrl` (the URL the client will show after the mutation, origin-checked), `revalidateKeys` (the outcome's `X-Revalidate` keys, split), and `foldedHeaders` (request headers with the mutation's `Set-Cookie` effects applied) arrive on the outcome, so integrations only supply the data strategy. Raw body-carrying `Response` values skip collection entirely. Adds `decodeResponsePayload` beside `decodeResponse` for splitting the single-flight envelope on manually opted-in calls.
- 32b4294: Fail renderToStream when the default serializer reports a synchronous error before the first flush, matching asynchronous failures. No HTML is sent, onCompleteAll is skipped, and createSSRResponse returns 500 when consuming the stream. An error an `<Errored>` contained does not fail the render when it cannot be serialized: its record and the rejection of its source, deferStream or streamed, are sent as a plain Error with its message, the fallback stays, and the error hook hears the failure once. A rejection nothing contained still fails the render.
- ace227e: Canonicalize resource identity qualifiers instead of comparing raw prop values, so two declarations of one request dedupe to one `<link>` on both sides of hydration.

  `false` now means absent, matching both attribute writers: `crossorigin={cond && "anonymous"}` no longer emits a second, byte-identical link when the condition is false.

  `crossorigin` is compared by its CORS state rather than its spelling. It is a CORS settings attribute with three states — absent is No CORS, `use-credentials` (ASCII case-insensitive) is Use Credentials, and every other present value including `""`, a bare attribute and an invalid one is Anonymous — so the same font is no longer preloaded once per spelling, and the client adopts the server's link instead of mounting a second one for a request the browser already has.

  Qualifier values are length-prefixed, so a value containing the identity delimiters can no longer collide with a different qualifier set and silently suppress another resource (`type: "a:media=b"` and `type: "a", media: "b"` were one identity).

  Client-side adoption of a mount-once head resource now matches a server-emitted element on the full request identity rather than the href alone: two preloads sharing an href still differ if their destination, CORS mode, type, media or source set differ. The document client, the standalone frame client and the server all apply the same rules.

- 5f688a6: GET-encoded server function calls no longer send the `X-Server-Function-Instance` header (#3406). A `<link rel="preload" as="fetch">` is reused only by a fetch that matches it exactly, headers included, so the per-call header made browsers fetch every preloaded read twice. A read's identity is now its url alone; the instance id keeps riding the POST transport, where it still names the call to the handler's hooks as `context.instance` (null for reads, as for no-JS callers). `prepareRequest` validation adapts: on a GET call the method the transport set stands sentinel for a returned init that dropped the original.
- c2d4571: A synchronous `prepareRequest` hook no longer defers the server-function request by a microtask, so reads adopted during hydration stay inside the hydration trace instead of refetching from the browser (#3959). An async hook is still awaited.
- b73635b: Keep bound handler tuples reusable across non-delegated events by leaving the user-provided tuple unchanged when installing a listener.
- 8d249c7: Projection (non-optimistic) family arrays are drivable by the patch-mode list driver: their recomputes walk reconcile, whose row/slot emissions were never family-gated and ride the transition-stamped apply queue. The blanket family decline narrows to optimistic families only (`storeHasOptimisticFamily`), whose user writes ride node overrides and emit no structural ops. Fixes chained-backing patch registration: a projection wrapper's backing is another store's proxy, so `registerPatch`/`patchableRaw` now resolve through the chain to the ultimate owner target — patches registered on wrapped projection rows previously never fired (value transitions fold on the source). Equivalence matrix extended with 13 projection scenarios including recompute-driven structure and retention topology.
- e900893: Protect server-function requests from cross-site calls by default.
- 1f9d41a: Public hydration API, so data libraries (Solid Router, TanStack Solid Query / Router) no longer reach into `sharedConfig` from `solid-js/internal`:
  - `isHydrating()` (`solid-js`): whether the running code is claiming server-rendered DOM — the root pass of `hydrate()`, or code under a streamed boundary while that boundary resumes. `false` on the server. Not reactive.
  - `isHydratable()` (`solid-js`): whether the calling owner sits where hydration applies — `false` under `<NoHydration>`, `true` again inside a nested `<Hydration>`, `false` with no owner; on the server it also requires the owner to belong to a render in progress. The client `<Hydration>` stays a passthrough: a client `<NoHydration>` zone renders only outside hydration, so there the answer stays `false`.
  - `getHydrationWriter()` (`@solidjs/web`, server): the caller's render's keyed server-to-client channel, found through the owner, else through the request scope when exactly one render is open for the request; `undefined` outside a render and on the client. `write(key, value, { deferStream })` — the first write of a key wins, a key counts as written only once serialized, a write after the render closed returns `false`, and a promise under `renderToString` throws. Writes are not gated on `<NoHydration>`: the library decides with `isHydratable()`.
  - `takeHydrationValue(key)` (`@solidjs/web`, client): reads and removes the value written under `key`, as a `HydrationValue` — `resolved`, `rejected`, or `pending` with the streaming promise. `undefined` on the server. Tests can seed `globalThis._$HY = { r: { key: value } }`.
  - New types `HydrationWriter` and `HydrationValue` (`@solidjs/web`).

- 595b9e9: RC API-freeze pass over the web surface (rides the matching `@dom-expressions/runtime` pass):
  - **`@solidjs/web/server-functions/rich-args`** ships. `enableRichArguments()` installs the codec's write half (~5 KB gz) as the client transport's `serializeArgs`, replacing the plain-JSON default that throws a directed message on Dates, Maps, Sets, typed arrays, and cycles. Importing the entry is the opt-in at the module-graph level — the serializer ships only when the app asks for it — and it externalizes against the shared `server-functions/client` instance, so the config write lands where the compiled reference proxies read.
  - **`renderToStringAsync` is gone** (server entry and browser mock). It was `renderToStream().then()` in a trench coat; `renderToStream` is now a real `PromiseLike<string>`, so `await renderToStream(code, options)` is the replacement — same options, resolves to the fully settled HTML.
  - **Server-function error sanitization keys on the build variant, not `NODE_ENV`.** The server-functions server entry now builds twice: the copy behind the `development` export condition (what Vite dev resolves) keeps full error fidelity, and every default resolution — production bundles, plain node, deep imports with no bundler signal — gets the sanitizing copy, failing safe. `markSafeError`/`isSafeError`/`SAFE_ERROR` export from the core entry next to the response helpers for intentional client-facing errors.
  - **`@solidjs/web/serialization` is marked integration-facing** — exempt from the 2.0 stability guarantee, per-export — and is now the single home of `createJSONDataTable` (the `/frames` duplicate re-export is removed).
  - **Every `/frames` export carries `@experimental` JSDoc** plus a banner per entry file, matching the changeset-level experimental framing.
  - **The browser mock matches the runtime signatures** (`onHead`, resolver-form `manifest`, `ssrClassName`/`ssrStyleProperty`/`ssrGroup`, `createRequestEvent`'s generic, `createSSRResponse` over `RequestEvent`), with a type-level test so drift can't recur, and compiler-output-only exports and wire plumbing are marked `@internal`.

- b7b17ab: Make `extractBody` own the stream it decodes: the body is read where it lies, never from an internal clone. An unread tee branch queues the whole payload in memory for the life of the read and defeats backpressure and cancellation — the same ownership defect fixed for the upload leg in `bufferBodyWithin` (#3217–#3219). `decodeResponse` keeps its documented contract (an integration's response stays readable) by cloning at its own entry — a branch that is then read in full; the client transport decodes the response it owns directly, and the server's argument road reuses its one deliberate clone (kept so `event.request` stays readable) for the empty-body inspection instead of teeing again. This is the clone half of #3244 only; connection teardown on completion is deliberately not included.
- a71e42e: Rebuild the buffered server-function request from its url, method, headers and signal instead of through the `Request` copy constructor, so a host adapter's lazy request (Nitro via srvx) no longer fails every POST with 400 "Malformed server function arguments"; only a failed upload read answers 400 now, a failure to put the bytes back surfaces as its own error.
- 218fe4a: The DOM list reconciler no longer throws `NotFoundError` when user code moved a list node past the end of its list and the same update removes or replaces that node. The append step used the node after the list as its anchor even after the pass had taken it out of the parent; it now falls back to the marker, or the end of the parent.
- dfb1812: The DOM list reconciler does less work for common small edits. A node moved from one end of a list to the other takes one DOM move, a list whose nodes did not change returns before reading the parent, and the window map is an index stamp on the new nodes instead of a `Map`. On the Octane board js-framework's reorder operations take about 20% less time and a text hole beside sibling nodes updates about 13% faster. Bundles with the web runtime are 33 bytes smaller minified.
- b38d592: List reconciliation moves every connected node with `Element.moveBefore()` where the browser has it, not only the node holding focus, and no longer uses `replaceChild()` there. Moved rows stay connected, so focus and other node state survive any reorder, and a reorder places nodes instead of detaching and reattaching them: dbmon's 1,000-row sort drops from ~2.0 ms to ~0.75 ms, and shuffles and reverses get 3–7% faster. The per-pass `document.activeElement` read is gone. New nodes and browsers without `moveBefore()` keep `insertBefore()` as before.
- 8e2446f: The keyed reconciler is back on the slot-ownership design from May: the common-prefix and common-suffix walks match by identity, with no per-node liveness check. #574 — a node dropped after a replace plus an end-swap — is fixed at its cause instead: the suffix walk is bounded to the open range, so it can no longer reach back into entries the pass already consumed. The append branch anchors on a node the slot still owns, so a node user code moved away cannot make an insert throw. In the map branch, an old node that is no longer ours is consumed rather than "replaced" by an insert at the region's end, so the changed window lands in list order around a moved-away node. A node moved away that sits in the unchanged prefix or suffix stays where it was moved, as it did before the #574 patch. A 1000-row swap drops from about 30 to 25 µs; long reorders and memo-wall's one-change update 10–50%.
- da59aea: Recover from `REACTIVITY_HALTED` in dev workflows. A halt is global to the runtime instance, so one uncaught error used to permanently brick HMR (hot swaps are signal writes, which a halted scheduler drops) and playground-style embedders (a fresh `render()` never mounts because its queued effects can never flush) until a full page reload. Now the refresh runtime revives scheduling before patching a hot update, and `render()` resets the halt in dev before mounting. `resetErrorHalt` is re-exported from `solid-js` (no-op on the server) so dev tooling can do the same. Production behavior is unchanged: a halt remains a hard crash.
- 006a115: Carry masked redirects in a dedicated header and retire the RC transition shims. Scripted callers now receive redirects as `X-Server-Function-Redirect: <status> <url>` with the target resolved server-side against the request URL (#3102) — `Location` never rides a masked 200, so an authored `Location` on a forwarding status (a 201's created-at) stays data, and integrations compare origins on a real URL instead of guessing navigation strategy from the author's spelling (#3107). `decodeRedirectHeaderValue` is exported for readers. Removed the transitional instance-header scripted fallback at the bare address and its forced no-store (#3094): the answer shape is now a function of the URL alone, with the data address as the only scripted path.
- e637272: Navigation targets now carry an http(s) scheme floor on both legs of the redirect header (#3175). `maskRedirect` resolves targets with `new URL(target, requestUrl)` where an absolute scheme wins over the base, so `throw redirect(next)` with user data emitted `javascript:alert(document.cookie)` as the header's "resolved absolute target" — same-origin script execution in any integration that navigates to the decoded value. The transport now refuses non-http(s) schemes on `X-Server-Function-Redirect` and `Location` with a sanitized 500 (relative targets and cross-origin http(s) still flow — the same-origin-vs-allowlist policy is a separate, pending decision), and `decodeRedirectHeaderValue` enforces the resolved-absolute-http(s) contract it documents, so a hostile peer cannot re-open the class against `location.href = decoded.url` integrations.
- 74a11e3: Reduce collision-safe client event listener bookkeeping while preserving handler identity and removal options
- 9c917ea: A ref callback that reads a sync memo on a row mounted while an async memo is in flight no longer leaves that update held forever (#4767). Refs run in the attribute effect's commit half with no owner; a memo born into the hold has only a staged value, and an ownerless read of it threw `NotReadyError` (A19 exception 1), which errored the effect mid-hold so the transaction never landed. `runRefCallback` now marks the read, and `serve` returns the staged value only when the ref's creating pass was born into that memo's hold (F-7); production `ref()` always goes through `runRefCallback` so the mark is present outside dev too.
- 7230c08: A ref callback (`ref={el => …}`) now runs the way a render effect's callback runs at creation (#4761). It is untracked and runs in the context of the pass that creates the element, so its reads see what that pass is building. Before, it ran with no owner, so its reads were outside reads that saw the screen before the pass committed. A non-keyed `<Show>`/`<Match>` branch that an optimistic write had hidden could not come back: its ref read the narrowed accessor, got the old falsy condition, and threw a stale read that halted the app.

  A ref still owns nothing. In dev, creating a memo, effect or root inside it throws `PRIMITIVE_IN_EFFECT_CALLBACK`, and `onCleanup` inside it throws `CLEANUP_IN_FORBIDDEN_SCOPE`. Set those up in the factory that returns the ref, which runs in the component body. Writes, `refresh`, action calls and `onFlush` stay allowed in a ref, as in an effect callback.

- 7f8ab2d: A server function reference can declare its own client send with `withMeta(fn, { fetch: (address, init, next) => ... })`. The transport uses it for that function's requests, with the configured send (the app's `fetch`, or the global) as `next`, so an integration that answers some calls itself (a prerendered build's static artifacts) no longer competes with the app's `configureServerFunctionsClient({ fetch })`. Exported type `ServerFunctionsSend`.
- 0b9d69a: Fix post-`createEvent` refusals silently dropping the event's response stub (#3159). The scripted-form 400, malformed-arguments 400, and maxArguments 400 returned directly instead of through `commitEventResponse`, so a `Set-Cookie` an integration wrote in `createEvent` (a rotated session, a fresh CSRF token) never reached the browser on exactly the requests where something already went wrong. Every exit past `createEvent` now folds and commits the stub, which also arms the stub's late-write instrumentation on refusals.
- ed6b605: Throw a clear configuration error for invalid `wrapInvocation` values (#3238). A value other than a function or `undefined` — `null`, `false`, an options bag in the wrong slot — used to fail in the quietest available direction: falsy values silently took per-invocation policy (auth, logging) off the call, truthy non-functions threw a bare "not a function" mid-dispatch. The hook is now validated at the point it is resolved for an invocation, on both roads (HTTP dispatch and direct SSR calls), with an error naming `wrapInvocation` and the received type; `undefined` stays the one spelling of absence.
- 6c9f8f4: Refuse an unrecognized `X-Server-Function-Format` tag before the decode switch runs. The content-type sniffing branches (there for untagged form posts) matched regardless of the tag, so a body tagged with a format this build has no case for — version skew from a newer peer, or a duplicated header that `Headers.get` joins into one unknown value — was silently reinterpreted as a form and the function ran on an argument it was never sent. Such bodies now answer 400 before dispatch, with a development message naming version skew; untagged bodies keep the sniffing, and an untagged empty body stays a zero-argument call (#3214).
- 3393fb6: Refuse to flash when no storable cookie exists for a no-JS outcome (#3249). The degrade ladder (#3137) bounds the input echo and the result but never looked at `url` — pathname + search of a request the caller chose — so a long enough form action pushed the fully-degraded payload past the ~4 KB cookie ceiling and the encoder emitted a cookie the browser discards whole, with `truncated: true` inside asserting a degradation that never stored. `encodeFlashCookie` now returns `null` when even the degraded payload cannot fit, and the no-JS handler falls back to the plain redirect — never an oversized cookie, never a url truncated to a prefix that would attach the outcome to a submission it does not identify. Cookie naming, attributes, and refusal/redirect statuses are untouched (#3239, #3250 pending).
- 3f36f77: Server components: binding slots are removed. Client components in slots replace them: place a client component through a `Slot` (`<props.x />`) where the server's markup needs client behavior, or a form `action` for a mutation. Removed with them: the `BindingSlot`, `SlotOutput` and `SlotError` types, the lazy `@solidjs/web/frames/bind` entry and its `"bind"` tier, the `_s:*` position markers and the compiled `ssrClaim` hole, the effect of the `serverComponents` compiler option (`@solidjs/compiler` and `@solidjs/babel-plugin` still accept it, so existing build configs keep working, and ignore it), and the `BINDING_SLOT_POSITION` diagnostic code (`@solidjs/signals`' `DiagnosticCode`, `solid-js`'s `diagnostics.json`). Ordinary slots, their `slot:<id>` ranges and records, and `$key` are unchanged.
- f22d6e7: Remove replaced non-delegated event listener objects with their original capture option.
- a39415c: **Breaking:** all runtime packages are ESM only and declare `engines.node >= 22.12`.

  Every `.cjs` artifact, every `require` branch in the exports maps, and the `types-cjs/` declaration mirrors are gone. Node 22.12+ loads ESM through `require()` natively, so a CommonJS host resolves the same files through the same export conditions it always did (`browser`, `node`, `development`, `observe`, …) — there is one module graph per tier rather than two to keep in step. `main` now points at the ESM server entry.

  For consumers:
  - ESM apps, Vite, Vitest, Bun, Deno, workers: no change.
  - CommonJS Node apps: require Node 22.12 or later. `require("solid-js")` keeps working.
  - TypeScript CommonJS projects: use `module: "NodeNext"` (TS 5.8+), which type-checks `require()` of ESM packages; `module: "Node16"` will report TS1479.
  - Jest: needs Node 22.12+ for `require(esm)`; any preset that maps specifiers to `.cjs` paths (as `solid-jest` does for Solid 1.x) has nothing to map to and must be updated.

  `@solidjs/signals` drops its flat `dist/node*.cjs` builds; its ESM entries (`dist/prod/`, `dist/observe/`, `dist/dev.js`) are the only ones. `@solidjs/babel-plugin` and `@solidjs/compiler` (build-time tooling loaded by Babel/Node) are unchanged.

- 6fec663: Remove `on:` namespace event typings and document ref callbacks for native listener options.
- d601119: Remove the experimental patch channel and patch-mode list driver (always opt-in, never default). Graph-native regions own value delivery and the unified-For design owns list structure, so the channel's parallel delivery machinery is retired: `patch.ts`/`patch-driver.ts` deleted, the compiler-contract exports (`registerPatch`/`registerRowOps`/`registerSlotPatch`/`patchableRaw`, `patchDriver`/`rowProof`/`driveList`) removed, the `patchDriver` compiler option dropped from both compilers, the insert `$ll` seam stripped, and the write-side channel struct dieted to the single written-keys bound (`t.wk`) the core fold/notify paths actually use. Store-family app bundles reclaim up to ~900 B brotli; every measured tier shrinks.
- c66130d: Remove the `X-Server-Function-Instance` header from the server-function wire protocol. Since #3094 it decided nothing: the answer shape is the address (`/data/` for the scripted transport, bare for plain HTTP), no-JS gating is the address plus a form post, and #3416 had already dropped it from GET reads so preloads could match. What remained was a per-call id the handler copied into `context.instance` for `transformResult` / `transformFlightResult`, which nothing consumed; cross-wire correlation is the trace context's job (`traceparent`, #3402). Breaking, nominally: `context.instance` is gone from the hook contexts, and `INSTANCE_HEADER` is no longer exported from `@solidjs/web/server-functions/{client,server}`. A legacy header on an incoming request is ignored, as it already was. The `prepareRequest` validation (#3174) now uses the transport's method as its sentinel on every call shape, so a hook returning a fresh `{ headers }` instead of spreading is still refused before dispatch. Client-side `observeServerFunctionCalls` events keep their local `instance` id for pairing a request with its response.
- dd53561: `"render"` record and `AttributionOptions.values` — the two remaining places where the observe surface duplicated a record or scrubbed one after the fact.

  **`"render"` record** (`@solidjs/web`, server). A server render — `renderToString` or `renderToStream` — is now a record on `OBSERVE.records`: `RenderEvent { mode: "string" | "stream", at, shellMs?, durationMs, boundaries, outcome: "complete" | "abandoned" | "error" }`, delivered when the render ends, with `RenderLive { event?: RequestEvent, trace: TraceContext }` beside it. `shellMs` is render start → the shell complete (the stream's shell handed to the sink; the string's document assembled); `boundaries` counts the `<Loading>` boundaries the shell waited on. Types `RenderEvent`, `RenderLive`, `RenderListener` are exported from `@solidjs/web`.

  The response's `Server-Timing` metrics are now strictly projections of records, one gate each (`observed(type) || dev`): `solid-invocation` from the `"invocation"` record, `solid-shell` from the `"render"` record's `shellMs`, `solid-boundary` from each `"boundary"` record the shell waited on — computed from the record objects at head commit, no second push. Wire format unchanged. **Behavior change (observe tier):** `solid-shell` now rides the `"render"` listener, not the `"boundary"` listener; an observe deployment that subscribed to `"boundary"` alone keeps its `solid-boundary` metrics and needs a `"render"` subscription for `solid-shell`. Dev builds still write all three always.

  **`AttributionOptions.values: "full" | "labels" | "none"`** (`@solidjs/signals`, re-exported by `solid-js/attribution`). One engine option governs the user-data fields of the engine's records at the source: `ChangeRecord.prev`/`value`, `HeldWrite.prev`/`value`, `ChangeOrigin.target` (and so `InteractionEvent.target`, `HoldEvent.interaction.target`), and every sentence built from them (`formatRerun`, `formatOrigin`, `SILENT_HOLD`/`LONG_HOLD`, `OPTIMISTIC_REVERTED`). `"full"` is today's dev output; `"labels"` drops value previews and keeps element text only on a `button` or an `a`; `"none"` drops both. **The default is the build tier's: `"full"` in dev builds, `"none"` in observe builds** (folded at build time — the observe engine ships `"none"` only). Across holds the **least permissive** level wins; a holder naming no level asks for the tier's default, so in an observe build it tightens to `"none"` beside anyone, while a single holder passing `"full"` there gets `"full"`; an explicit `"full"` never loosens what another holder demanded. Observe-tier consumers that export records should pass their level explicitly and treat it as their export contract.

  **Removed:** `PerformanceTracksOptions.scrub` and the adapter's scrub helpers. `@solidjs/web/performance-tracks` paints what the engine put on the record: an observe build's tracks inherit `"none"` (tighter than the old scrub — no element text on buttons/links either); the old observe posture is `enablePerformanceTracks({ attribution: { values: "labels" } })`. **Behavior change:** a finding's marker always carries `event.message`.

  Internal: `solid-js`'s server render context seam `_timing` became `_recordBoundary(event: BoundaryEvent)` — the boundary files its record, the web runtime projects the header from it.

- 36db287: `renderToString` now disposes its reactive root synchronously before returning instead of via `setTimeout`, so a synchronous loop of renders no longer retains every graph until the next macrotask (#3385). The request event's response head is committed right before that dispose — the same head-freeze point an awaited `renderToStream` already uses — so `httpStatus`/`httpHeader` declarations still reach `createSSRResponse`. A render that throws leaves the head uncommitted and retracts its declarations as before.
- 88ea86c: Each event replayed after hydration is its own instant, as it would have been live (#4285). `runHydrationEvents` now flushes after every replayed event, so a handler reads the writes of the events before it: two clicks on a counter queued before the client loaded bump it twice, not once.
- 41fdf96: `reportRequestFailure(error, event)` (`@solidjs/web`, server) reports a failure that fails a request outside any render or server function the runtime reports, such as a middleware throw that a framework's request handler catches. The ambient server error hook hears it as `kind: "request"`, `handling: "failed"`, with the request event, once per error object, and its return is ignored. With no hook registered the failure goes to `console.error`, as a render that fails before its shell does. `ServerErrorSite.kind` (`solid-js`) gains `"request"`. On the client the function is a no-op.

  A synchronous throw out of `renderToString`, or out of `renderToStream`'s first pass (and so `renderToFrameStream` and `serverComponentResponse`), is now reported to the server error hook as `kind: "render"`, `handling: "failed"` before it is rethrown, where it previously reached the caller without the hook hearing it. A request handler that catches it and calls `reportRequestFailure` adds nothing; the hook hears it once, as the render's.

- 536dec5: Require a declared commit #0 for `ssrSource: "client"` (#2981). The server cannot run a client source, so the author must say what the pre-compute window renders: `loadingValue` on signal-family sources (`createMemo`, function-form `createSignal`/`createOptimistic`; an explicit `loadingValue: undefined` is a valid declaration — put the undefined in the type and branch on it), `seedLoadingValue: true` on store-family sources (`createProjection`, derived `createStore`/`createOptimisticStore`; the seed is what the window shows). Effects are exempt — nothing renders from them.

  Enforced at the type level (the bare `"client"` overloads are gone) and with a runtime error naming the fix — behind the dev flag on the client (zero production bytes; prod falls back to the previous gate behavior), always-on in the single-build server entry, where the implicit promotion would flush into markup. `Portal`'s internal client-sourced memos now declare `loadingValue: undefined` ("server renders nothing" is their honest commit #0).

- 8cfa272: Require `seroval` and `seroval-plugins` `~1.6.7` (minor-locked, as before). Seroval 1.6 ships bundled declarations with no extensionless relative imports, so the `@solidjs/web` `server-functions`, `serialization` and `frames` type surfaces now type-check under `module: NodeNext` from a CommonJS project without `skipLibCheck` — the packaged-types check covers every public `@solidjs/web` specifier.
- 8e2590e: `respond(value, init)` accepts every value a plain return does (#4060). Its passthrough JSON body — read only by consumers without the client runtime — is now encoded when read instead of when the envelope is built, so a `bigint` no longer throws inside `respond()` and fails both the direct call and the HTTP call. Unscripted HTTP callers get the carried JSON body only when JSON carries the value faithfully; otherwise the value is encoded the same way as a plain return.
- 49bed5c: `respond()` is typed as its value and its envelope is a real `Response`; direct calls unwrap it.
  - **Direct calls unwrap envelopes.** A server function called in-process during SSR that returned `respond(value)` handed its caller the `ResponseEnvelope` itself, while an HTTP caller decoded `value` — and a server component wrapped for its headers (`respond(View, { headers })`) reached the render as an object, so the frames policy never branded it and the hydration serializer failed on the envelope. The direct leg now resolves with the value (a thrown envelope rejects with it) before `transformDirectResult` runs. Of the metadata, `Set-Cookie` is appended to the render's response head; other headers describe the function's own address and the status is the page's, so neither is applied to the document.
  - **The envelope is a `Response`.** `ResponseEnvelope` now extends `Response`, carrying the given response's body, status and headers, so a consumer with no Solid knowledge (a fetch-style API dispatch) answers with it as-is instead of JSON-encoding the wrapper. `new ResponseEnvelope(response, value)` keeps its signature; `response` is the envelope itself, or `undefined` when constructed without one. Solid's own consumers still recognize it with `isResponseEnvelope()`.
  - **The helpers are typed by what they mean to the caller.** `respond<T>()` returns `T`, and `redirect()`/`reload()` are `<T = never>(…): T` — control flow, not values, so they vanish from the returning function's inferred type, while an annotated return or a `Response`-typed request handler supplies `T` (a literal `never` would also mark code after a bare call unreachable). A bare `"use server"` function's own signature is therefore its callers' type, with no wrapper narrowing (`NarrowResponse`) needed. At runtime the helpers are unchanged.

- 687a993: Re-export the HTTP response-head lifecycle and middleware composition from the runtime (lands with the next `@dom-expressions/runtime` bump): `createRequestEvent` builds the canonical stub-backed request event; `createSSRResponse` derives the outgoing `Response` from a render result — committing the stub at shell flush, turning a pre-flush `Location` into a real redirect (`getExpectedRedirectStatus`), and appending a nonce-aware script fallback for post-flush redirects; `composeMiddleware` composes web-standard `(request, next) => Response` middleware inside the request scope. `@solidjs/web/server-functions` gains the `wrapInvocation` seam: a per-invocation wrap around server function execution (HTTP dispatch and direct SSR calls) with the invocation identity established. Documented in RFC 10 and RFC 12.
- ace227e: Support `imagesrcset` and `imagesizes` in typed image preloads, including the standard form without `href`. Candidate URLs inside `imagesrcset` must already be resolved by the integration.

  The responsive pair is image-only. On any other destination the attribute is dropped and the link still ships — an integration that computes `imagesrcset` for every asset keeps its script and style preloads. An empty or non-string value counts as absent for the same reason, so a source set is never emitted as garbage the browser cannot parse. A descriptor whose only source was such a filtered attribute is dropped entirely rather than emitted as a `<link rel="preload">` with nothing to fetch.

  `mountHeadResource` can adopt a source-set link: it has no href, so it matches a server-emitted link on a null href plus the identity qualifiers — the rule the frame client already applied.

  Development builds warn when `imagesrcset` uses a width descriptor without `imagesizes` (the source size falls back to `100vw`, so the preload can miss the image the `<img>` selects), and when a manifest source set carries a relative candidate — candidates are not joined with `_base`, so they resolve against the document URL whichever base the manifest declares. That check walks the source set the way the spec's parser does, so commas inside a candidate URL are not mistaken for candidate separators.

- d2b50e9: Revert #3187's deferred element creation in `Dynamic`. String-component `Dynamic` is once again an element at component creation on the client — `spread` and `ref` callbacks run then, matching the hydration path — instead of a thunk materialized by the consuming `insert()`. The deferral moved ref writes into the render phase of the flush for `<Dynamic>` inside `<Portal>`, where `createTrackedEffect` readers never observed them (#3291: every Kobalte popper rendered unpositioned). The namespace of ambiguous tags (`a`, `script`, `style`, `title`) rendered through `Dynamic` inside SVG content is an accepted limitation, as in 1.x; use a static element for those.
- 777916a: Revert #3615: `hydrate()` no longer defers on `_$HY.p`; the ordering it guarded against does not occur in a correctly assembled document.
- 8d249c7: Patch-mode list admission moves entirely to compile time: driveList engages only for row functions carrying the compiler's `rowProof` stamp (exported from @solidjs/web), and the runtime purity probe is deleted — no speculative execution of user row code, no probeMark/probeGate seams, no ownerIsBlank, no tentative empty-list engagement with late decline. Unstamped rows take the classic mapArray path before any DOM work; `lateClassic` remains only for engaged lists whose subject later leaves the contract (identity swap to a derived array, shallow/deep kind switch).
- c74106f: fix multi insert/removal, ssr wip, async signal render
- 202acdd: New rxcore hook `ssrAsyncValue`, the reactive half of the document face's value tier (DR-2 at t=0): wraps an async slot arg in a full async-aware server memo so the inline fill's read throws `NotReadyError` until the value settles, then reads as the settled value — the SSR engine's hole machinery catches and re-pulls, so the covering boundary holds exactly as it does for any pending server read. `serialize: false` keeps the memo out of the hydration payload (the arg already ships once, through the slot record). The frame sink pre-taps async iterables down to a promise of their first yield, so the hook only ever sees thenables.
- f739ec3: Sanitize a failure that escapes through a server function's result graph.
  `sanitizeServerError` guarded the one road a thrown error takes out of
  dispatch; a rejected promise, an async iterable that throws, or a stream
  that errors reaches the codec as a value to encode instead, and shipped
  its `message` and every own-property to the client verbatim — a driver
  error's failing query, connection string and bound params included —
  under a 200 carrying no error tag, because the head was already
  committed. Those channels are now wrapped before either serializer sees
  them: the response encoder and the frames flight sink, which encodes its
  outcome with a serializer of its own.

  The walk covers plain objects, arrays, `Map` and `Set`. A channel held by
  a class instance or behind an accessor is left alone — rebuilding one and
  invoking the other are not the runtime's to do. `markSafeError` remains
  the escape hatch, an `Error` that is a returned value is untouched, and
  the wire format is unchanged, cycles and shared references included.

- 0a2fcf0: Keep generator bodies, stream pulls, and encoded result getters inside their server-function request event for HTTP dispatch and direct SSR calls.
- 84a94bc: Scope deferred work nested inside plain-object and array carriers to the producing call's request event (#3241, completing #3222). The HTTP road already applied the wrapping in the encoded representation (the guard walk's rebuilt shells); the direct SSR road only looked at the returned value itself, so `return { rows: cursor() }` ran its generator under the render's ambient event — two concurrent direct calls read and wrote each other's `locals`, and the render's own. The direct road now descends plain-object/array carriers and hands the caller a shallow-rebuilt carrier with the bound wrappers in the deferred slots; the user's returned containers are never written into, and results with nothing deferred keep their identity. Set/Map members, class instances, and frozen/non-writable slots are deliberately out of the carrier set (pinned by test): bodies reached through them stay bound to nothing, as before.
- 4eb570e: Avoid retaining the first value-bound select and its form through the shared option-insertion hook.
- 43570f8: Keep every bound value of a multi-select selected when its options arrive later.
- 45ef757: New `@solidjs/web/serialization/decode` entry: the codec's decode half on its own (the web plugin set, `createJSONDeserializer`, `createJSONDataTable`). The frames client and the server-function response path late-load this entry instead of the full serialization module, so the encode machinery ships to a browser only when rich arguments actually serialize — the lazy codec chunk drops from ~13 kB gz to ~6.5. The full `@solidjs/web/serialization` entry is unchanged (it re-exports the decode half).
- b749474: Pin `seroval` and `seroval-plugins` to exactly `1.6.7`: 1.6.8 changed the stream representation in a patch release and grew bundles. Stream detection now requires a real stream — the JSON decoder (server functions, frames) treats a value as a stream only when seroval's `isStream` holds and it has a callable `.on`, so decoded plain data that happens to carry a `__SEROVAL_STREAM__` key stays data. The frames container-trace check, the client container-trace materializer and the render stream's channel guard also recognize seroval's untagged stream class, and the frames border walk tests for an async iterator first.
- 4645cff: Bump `seroval` and `seroval-plugins` to 1.7.0 (faster serialization: about 20–35% on hydration and JSON writes). A serialized write now ends at its first failing value, so later siblings in the same write are no longer sent after one fails; the keyed serializer settles that write instead of waiting for a `done` that seroval no longer sends. The JSON decoder's end-of-body open-stream count handles 1.7's single-consumer streams (from `ReadableStream` values).
- 0f6a978: `seroval` and `seroval-plugins` now depend on `^1.8.0` instead of the exact `1.7.0` pin, so apps can share one seroval copy with other packages on 1.8.
- 61a114c: Server boundary records on `OBSERVE.server.records` (observe/dev tiers)
  - New `"boundary"` record: one per `<Loading>` boundary that waited during a server render, delivered when it settles — `{ id, at, durationMs, heldMs, passes, outcome: "settled" | "fallback" | "client" | "error", streamed, revealGroup?, ownerPath? }`, with the thrown error beside it. `id` pairs it with `SSR_RENDER_ERROR_CONTAINED`; `passes` counts render passes (a sequential chain reads as `3+`); under a `<Reveal>` group the record waits for the group's swap so `heldMs` measures how long finished content was held for its siblings. No clock is read without a listener, and the emitter folds out of prod.
  - The server records channel is `OBSERVE.server.records.subscribe(type, listener)` — the server twin of `OBSERVE.attribution.subscribe(type, …)`. `OBSERVE.server.invocations` (unreleased) is renamed onto it: `subscribe("invocation", …)`. The `InvocationChannel` type is gone; `ServerRecords` is the channel's interface.
  - Types now layer one augmenter per interface: `@solidjs/signals` declares `ServerObserve` empty; `solid-js` augments it with `records: ServerRecords` and `trace: ServerTrace`, declaring both; `@solidjs/web` augments those two through `"solid-js"`. `TraceSlot` in `@solidjs/web` is now an alias of `solid-js`'s `ServerTrace`. (Two augmentations of one re-exported interface through different module aliases merge order-dependently in TypeScript — one set was silently lost.)
  - `@solidjs/signals` exports `ownerPath(subject)` — the root-first component-label walk its diagnostics already make — so a record's `ownerPath` and the finding it pairs with come from the one walk.

- 11beaf4: Context barrier at server-component render roots. A server component renders inline in the document at t=0 but standalone on every refetch and mutation region, so an app-context read that resolved a provider at t=0 would silently break on the next response. `runInServerComponentScope` rebuilds the scope owner's context record so both renders agree by construction: user context is severed (default-less `useContext` throws an error explaining the boundary; defaulted contexts read their default), providers rendered inside the server component work normally, and boundary plumbing (`ErrorContext`, `RevealGroupContext`, `NoHydrateContext`) still crosses — Loading/Errored/reveal coordination between server-component content and enclosing boundaries is intentional. Client slot positions are unaffected: they re-enter the zone owner captured outside the barrier, keeping full app context during document SSR.
- 234cfc9: The server-component half of hydration installs from `@solidjs/web/frames`' `installServerComponents()`, not from `hydrate()`: `sharedConfig.holdBoundary` (the client hold on adopted markup counted as a pending boundary), `sharedConfig.hydrateWindow` (the claim window an adopted occurrence re-enters hydration through), fragment ownership by rendering (the `_$HY.fa` term of the reveal policy) and the ledger's published answer `_$HY.fr` on the solid side; the declared claim roots (`sharedConfig.claimRoots`) and the frame-region exclusion of the root sweep on the DOM runtime's side. A hydrating page without server components carries none of it — −686 B minified / ≈ −205…−243 B brotli on the hydrating apps (this returns the bytes the frames A0 correctness pass added to every hydrating page); a server-component page pays the two installers' glue (≈ +220 B minified).

  Public surface (`@internal`): `enableServerComponentHydration()` on `solid-js` (runtime) and `solid-js/internal` (typed), a no-op on the server entry; `installServerComponentHydration()` on `@solidjs/web`, which installs both halves — the frames client calls it where it installs its reveal hook.

- 8bd7a5b: Bind each server-component site to its own frame when the server minted the sites in a different order than the client mounts them (#4042). Document adoption took sites of one server function by ordinal (`id`, `id~2`, …), so a site behind async setup, rendered after its neighbours on the server but mounted first on the client, adopted a neighbour's element, and its first update landed in the wrong frame. A document frame for a call with arguments now carries the call's argument hash (`data-fa`), and a mount takes the unclaimed site showing its own arguments, falling back to the first unclaimed site when none does. Argless calls render byte-identical markup.
- 80ff52e: Add development server builds — `dist/server.dev.*` for `solid-js` and `@solidjs/web`, and `frames/dist/server.dev.*` — selected by the `development` export condition nested under `node`/`worker`/`deno` (nesting is required: those conditions precede the top-level `development` key, so a top-level entry never matched on a server). Until now SSR had no dev build: the only server artifact was built with `_SOLID_DEV_` stripped, so the server runtime's dev checks (head/preload descriptor validation, `useHead` warnings, the committed-response header guard) never ran outside the test suite.

  The server entries now gate their public dev flags on the same `_SOLID_DEV_` replace as their internals instead of hard-coding them: `solid-js`'s server `DEV` is `@solidjs/signals`' `DEV` object in the dev artifact (so `DEV.diagnostics.subscribe`/`capture` work server-side) and `undefined` in prod; `@solidjs/web`'s server `isDev` is `true` in the dev artifact and `false` in prod.

  Behavior change for dev SSR hosts that pass the `development` condition (Vite dev does by default): a header write after the response has committed now **throws** with the offending header named, where the production artifact continues to `console.error` and drop the write.

  Also runs `replaceDev(false)` on `solid-js`'s production server build so a future `_SOLID_DEV_` gate in `src/server/` cannot constant-fold into the dev branch in production.

- 0d8347a: Server records reach the diagnostics artifact and the dev checks (server-dev-build-plan P4)
  - `@solidjs/diagnostics` artifact format **v5**: `artifact.server: { boundaries, invocations } | null` folds `OBSERVE.server.records` when the scenario runs under the server runtime — `captureArtifact(() => renderToStream(…))` — one row per `<Loading>` boundary that waited and per server-function execution; `null` for client captures and the browser bridge. New exported types `ArtifactServer`, `ServerBoundaryRecord`, `ServerInvocationRecord` (mirrors of the runtime's `BoundaryEvent`/`InvocationEvent`; the package still depends on `@solidjs/signals` alone). JSONL egress adds `boundary` and `invocation` lines and the header counts.
  - `InvocationEvent.boundary`: a direct server-function call made during a `<Loading>` boundary's render pass carries that boundary's hydration id, the `"boundary"` record's `id` — the join between a boundary's wait and the calls under it.
  - Two dev checks derived from the boundary facts in `ssrLoadingBoundary`: `ASYNC_WATERFALL` with `data.side: "server"` (`passes - 1` sequential flights; 2 → `info`, structured only; 3+ → console `warn`) and a new code `SSR_CLIENT_CONTENT_MASKED` (`warn`, `ssr`) for client-only content that surfaced only after a real server wait — the server's work discarded, the fallback shown for the wait. Dev tier only; the boundary clock now runs in dev without a listener.
  - `solid-js`'s server `emitFinding` keeps `info` findings off the console (structured channel only), matching the core.

- 7623ce1: Server diagnostics on `OBSERVE.diagnostics`; `OBSERVE.server` owned by `solid-js`'s server entry

  The server runtime now reports on the same structured channel as the client. **Findings** — facts about a render, present in observe and dev builds — `SSR_RENDER_ERROR_CONTAINED` (a render error a boundary routed; `data.handling` is `fallback`, `client`, or `failed` — the structured face of what `renderToStream`'s `onError` receives, on the process-wide channel), `SSR_SUBTREE_ABANDONED` (a failed fragment's pending descendants discarded), `SSR_STREAM_ABANDONED` (consumer cancelled or sink failed mid-render), `LATE_HEADER_WRITE` (recorded beside the existing dev throw / prod log), `SERVER_FN_ERROR_SANITIZED` (the original error the production wire replaced), and `FRAME_MARKER_CORRUPTED` from the frames client. **Checks** — dev-only guidance — convert every server `console.warn` to a code: `SERVER_WRITE`, `REVEAL_IN_RENDER_TO_STRING`, `LAZY_ASSET_UNMAPPED`, `PRELOAD_DESCRIPTOR_INVALID`, `HEAD_TAG_INVALID`, `BEHAVIOR_CLAIM_DROPPED`, and `UNRECOGNIZED_INSERT_VALUE` (now one code and a `render` kind on both platforms); `ASYNC_OUTSIDE_LOADING_BOUNDARY` on the server records with `data.side: "server"` before it throws. Server components are labelled for `ownerPath` (`createComponent` runs the body under a transparent `<Name>` owner in observe/dev — no hydration id consumed), so `in <App> › <Page>` reads the same on both sides, and the server entry installs the same repair-guide console footer as the client. Prod artifacts carry none of it; `DiagnosticKind` gains `ssr`, `head`, `render`.

  `OBSERVE.server`'s objects (the invocation listener set, the trace-provider slot) are now created by `solid-js`'s server entry, once per process under `Symbol.for("solid-js/observe/server")` on `globalThis`, rather than by `@solidjs/web`'s module init: an observer's `init()` that imports only `solid-js` can subscribe and `provide` before the web runtime has loaded, and a host that bundles the runtime into its server build and instruments through a `--import`ed module finds one listener set and one provider across both copies. The core keeps `server: {}`; the client pays nothing.

- 9ac1481: The server error hook (`configureServerErrors`, a render's `onError`) now hears each error object once per request — once per render when no request is in scope — instead of once per process (#4125). Reusing one `Error` object across requests (a module-level constant, a cached rejection) used to notify only the first request's hook and hand later requests the first request's mapped wire value; each request now gets its own report and its own answer. Within a request the hook hears an error once per `kind`: a direct server-function call that throws during SSR is heard as `server-function`, and the `<Errored>` or `<Loading>` that contains it is heard as `render`, so a render's `onError` alone tells you the render failed. Every road still carries the first mapped value.
- 56858e7: The server error hook — `configureServerErrors({ onError })` from `@solidjs/web`, `onServerError` on `renderToStream`/`renderToString` and on `handleServerFunctionRequest`: the prod-tier seam through which a server integration hears every failure the runtime handles and may say what the client receives instead (sentry-integration-plan C6, #3468 part 3).

  Until now a production build reported only the failure that fails a request (`renderToStream`'s `onError`); an `<Errored>` fallback rendered, a `<Loading>` fragment rejected and re-rendered by the client, and a server-function throw sanitized onto the wire were observe-tier findings only. The hook is called **once per error object, at first sight**, with where the failure was met — `kind: "render"` (`fallback` / `client` / `failed`, with the boundary's hydration id and the component labels when compiled in) or `kind: "server-function"` (`thrown` / `channel`, with `functionId` and `direct` for an in-process call during SSR) — and the request event. Its return is the **wire value**: rendered into the fallback, serialized for hydration, sent as the RPC error; `undefined` keeps the default policy (generic outside dev, fidelity in dev); ignored for `failed`. A direct server-function call that throws during SSR is reported once as the function's failure, and the boundary that contains it reuses the verdict. Two tiers as `wrapInvocation` has: ambient (registered on `globalThis` under `Symbol.for("solid-js/server/errors")`, shared by a bundled build and an `--import`ed module) and per request, the latter winning. A throwing hook is reported and treated as silent. The hook fires in every tier; `onError` keeps its meaning.

  Internals: `solid-js`'s server entry owns the verdict engine (`reportServerError` / `ssrSanitizeError` through `solid-js/internal`, one cache per error object); the SSR context gains `errorPolicy` and `flushed`; the `_fr` rejection reads its verdict at delivery. A rejected async source's own serialized rejection is encoded in the rejection's microtask, ahead of the boundary, and carries the default policy's value — the mapping reaches the boundary's record, which the hydrating client renders from; no tick is added to the error path. `SSR_ERROR_SANITIZED` carries `data.wire`.

- fb35efb: Server-function calls that end in a string no longer turn an earlier `undefined` argument into `null`. `search(1, undefined, "milk")` took the bound form-post path, which moves the leading arguments into `?args=` as JSON, so the function ran with `limit = null` and its default parameter never applied. A trailing string now goes through the codec like any other argument list that JSON cannot carry: with `enableRichArguments()` the function receives `undefined`, and without it the call throws the same "sent as JSON by default" error as `search(1, undefined)`. Bound form actions (`action.with(id)` posting FormData, URLSearchParams or a File) keep the `?args=` shape and still send `undefined` as `null`, which matches the no-JS action url.
- 3e94215: Server functions: arguments never decode `Response` or `Request` values. The handler decodes client → server argument payloads with the configured plugin list minus the `Response`/`Request` plugins, so a call carrying one — top level, nested, or inside a promise or stream — is refused with `400` before the function runs. `enableRichArguments()` rejects such a call before sending. Results and hydration keep the full plugin set.

  Server-function responses now default to `X-Content-Type-Options: nosniff`; a value the function sets itself is kept.

- b883323: Add a `buildId` option to `configureServerFunctionsServer`. A call whose `X-Server-Function-Build` header names another build is answered `409` without running the function, and the client rejects with `error.unknownFunction: true`, the same as for a function the deploy removed. The build integration adds the header through `prepareRequest`, so the client runtime does not grow. This catches skew the unknown-id 404 cannot: a function whose id survived a deploy but whose arguments or result changed shape.
- ab0674c: Adopt `@dom-expressions/runtime` 0.50.0-next.44 and expose server-function call observers.
- 9522945: Scripted server-function calls now go to their own data address, `<endpoint>/data/<id>`, leaving the bare `<endpoint>/<id>` address to plain HTTP (#3094). The two caller kinds get differently shaped answers — codec encodings for the client transport, verbatim responses / form-convention handling for everyone else — and shared caches key on the URL, so a header-driven shape meant one caller kind's cached answer could be replayed to the other (a `GET`-declared function returning a raw `Response` with a public cache policy could serve its codec encoding to a browser navigation, or its raw body to the app's own transport). The answer's shape is now a function of the URL alone. A reference's `.url` and rendered action urls stay on the bare address; reconstructed callables splice the `data` segment in ahead of the id for their own calls. Transitional: the instance header still summons the scripted shape at the bare address so already-loaded tabs survive a server deploy, with those answers forced `no-store`.
- e88e2de: Bridge the settled server-function extension surface through `@solidjs/web/server-functions`: `GET(fn)`, the declaration-metadata channel (`withMeta`, `getServerFunctionMetadata`, `isServerFunction`), and the `prepareRequest` client hook — and drop the legacy per-reference `.GET`/`.withOptions` escape hatches (beta, no compatibility shims).
  - **`GET(fn)`** declares a server function callable over HTTP GET (arguments codec-encoded in the query string, cacheable URLs). Both environment halves export it: the browser build's returns the GET-transport callable, the server build's is identity-flavored (SSR stays in-process) and records the declaration so the handler answers 405 when the request method contradicts it. Function-level `"use server"` directives round-trip the wrapper call, so `export const getUser = GET(async (id) => { "use server"; ... })` needs no compiler support.
  - **`withMeta(fn, meta)`** attaches arbitrary user-declared transport metadata to a reference through the same channel and returns it, shallow-merging later writes; it composes with `GET` in either order. `getServerFunctionMetadata(fn)` reads the merged bag and `isServerFunction(fn)` is the structural guard — both detect by a registered-symbol brand, so they work across the separately bundled client/server entries; routers use them instead of property sniffing.
  - **`prepareRequest(init, { id, meta })`** on `configureServerFunctionsClient` (with the exported `PrepareRequestHook` type) runs before every outgoing server-function fetch — session-dynamic transport policy like OAuth bearer tokens, keyed per-function through `withMeta` declarations rather than id comparisons.
  - References keep the callable, `url`, and now expose `id` on both sides; `.GET` and `.withOptions` are gone — session-dynamic uses go through `prepareRequest`, and single-flight opt-in is already automatic via `subscribeFlightData`.

- 45f6b5f: Three server-function transport guards: the CSRF origin matcher's verdict is now checked strictly (`=== true`) so truthy non-booleans fail closed instead of open (#3169); an async `createEvent` is awaited instead of flowing downstream as a pending Promise that dropped every header the integration wrote while answering 200 (#3170); and a throwing `transformResult` on the thrown path is contained to the same sanitized 500 it produces on the return path instead of escaping the handler (#3171).
- f4e490b: Judge decoded arguments, guarded results and navigation targets by what they
  are rather than by how they are spelled, and never forward a `Content-Length`
  that describes a body the transport replaced.

  Seven defects, five of them introduced by the guards added in #3168, #3170,
  #3175 and #3176. Each fix removes a special case rather than adding one: the
  argument walk stops for no prototype, the guard shell keeps only the flag that
  reaches the wire, the scheme floor asks the URL parser instead of a regex, and
  the event is awaited only when it is genuinely a promise.

  Runtime-composed SSR responses now discard stale body-framing headers, and
  late streaming redirects emit a client script only for relative or HTTP(S)
  targets.

- 258c76a: Harden the server function handler's HTTP layer. The method gate is now an allowlist: POST always dispatches, GET and HEAD dispatch only to `GET`-declared functions, and every other verb answers 405 — previously a HEAD (or PUT/DELETE/PATCH) request bypassed the GET gate entirely and executed any registered function with attacker-chosen query arguments (#3069). HEAD runs the function like GET and strips the body per spec. Responses now default to `Cache-Control: no-store` unless the function set its own cache policy, and GET/HEAD requests to `GET`-declared functions skip the CSRF origin gate so their responses no longer carry the `Vary: Sec-Fetch-Site, Origin, Referer` that fragmented shared-cache entries — declared reads are protected by same-origin policy, and caching becomes opt-in on the wire instead of just in prose (#3071).
- 79b96cf: Address server function calls by path: `<endpoint>/<id>`, with arguments staying in the query.

  The id travelled in `X-Server-Function-Id`, with `?id=` as the fallback for requests the client runtime did not make. Both are gone; it moves into the path — what per-function edge rules, cache policies and `http.route` labels key on — leaving one place in the request that carries it, so a cache in front of the app cannot be made to store one function's response under another's key (#3070). POST addresses move too, and `endpoint` now gates dispatch on both halves: a request whose path does not start with it is not a call.

  `serverFunctionUrl(id, boundArgs?)` and `parseServerFunctionUrl(url)` ship on both entries for integrations composing action urls. A GET call whose url would exceed 2000 characters dispatches over POST instead, marked as a read — a cache miss rather than a 414.

  A read whose query is not an argument encoding hands that query to the function as a lone `URLSearchParams`, the read-side mirror of a no-JS form post decoding to a lone `FormData`, so a `method="get"` submit reaches the function it addresses. Which reading applies is decided by the url alone, never by a header; `args` stays reserved on the query, and a value under it that is not an argument array answers 400.

- fe4bfa0: Fix server function references typing as `any`: the emitted `server-functions` declarations referenced `ServerFunction`/`ServerFunctionMetadata` without importing them (the `export type` blocks only re-export the names), so under `skipLibCheck` every `GET`/`live`/`createServerReference` return type silently collapsed to `any` for consumers.
- 0222d68: With `enableRichArguments()`, a server function can take files and blobs anywhere in its arguments. Calls like `upload(file, { tags })`, `upload({ file })` and `upload(formData, 1)` used to fail before sending. They now send multipart form data, with each file as its own part instead of encoded inside the arguments.
- 1d3ec5d: `serverFunctionUrl` on a `live` reference returns the live address (`<endpoint>/live/<id>[?args=...]`) — the url that reference's own call requests, so a fetch of it is the call: a standing event stream to fetch by hand (`curl -N`), not to preload or prefetch. It used to return the data address, which a live call never requests. The one-shot url is the inner `GET(fn)`'s.

  Frame attr holes: an `attr` re-emission now matches the element to the tag's whole attribute text the way the root morph matches server output — attributes absent from it are removed even when the emission carries no `removed` list (a conditional reconnect's cannot). `data-lha` and a `<details>`/`<dialog>` `open` are kept, as the morph keeps them.

- 537faea: `serverFunctionUrl(fn, ...args)` is now the url a `GET()` reference's own call requests — `<endpoint>/data/<id>[?args=…]`, built the way the transport builds it, so a `<link rel="preload" as="fetch">` of it (or a prefetch, a service-worker warm, a fetch by hand) matches the later call in every cache that keys on the url (#3440). It takes the reference, like the rest of the surface, because only the reference knows the call is a GET and how its arguments encode; it throws with a pointer for a reference on the default transport (a POST is not described by its url — `invoke(fn, { priority: "low" }, ...args)` starts such a call early), for arguments that need the codec, and for a url past the length at which the call falls back to POST.

  The form-post address the function used to build — what a `<form action>` posts to without the runtime, also `fn.url` — is now `serverFunctionActionUrl(fn | id, ...boundArgs)`, with `parseServerFunctionActionUrl(url)` as its inverse (formerly `parseServerFunctionUrl`). The id form remains for the integration that has only an id, reconstructing a callable before the declaring module has loaded. Rendered form actions and `fn.url` are unchanged.

- 82b4e14: Add `fetch` to `configureServerFunctionsClient`: the function the transport sends every server-function request with, typed and called as `(address, init)` — the address relative to the document, as the global one receives it — so an ordinary fetch wrapper drops in, a hand-written one needs no casts, and `parseServerFunctionUrl` reads the id back out for telemetry. `null` restores the global.

  An app-shaped url is what makes it worth a seam: the handler takes a web `Request`, so a route that rewrites into the canonical address dispatches like any other call, and nothing downstream — the router's action-url interception, the plugin's dev middleware, the generated dispatch gate — has to learn a second address format. A wrapper forwards `init` — the call's `signal` rides on it — keeps the call same-origin, and hands back what the peer answered, unread. The seam is the client transport's exit only: a server-side call runs in process and never reaches a fetch.

  Also tidies the `endpoint` documentation on both entries, which the path-addressing change left saying the same thing twice.

- e6d64f6: server-mock types adopt CSPNonce for renderToString/renderToStream, matching the runtime's per-destination nonce split (string or { script, style } with false to leave a destination un-nonced).
- af94f67: Server observe surface: `OBSERVE.server` and the invocation channel

  `OBSERVE` gains a `server` slot — an augmentable `ServerObserve` interface declared empty in `@solidjs/signals` (re-exported by `solid-js`), typed and emitted into by `@solidjs/web`'s server runtime, so server-side observability consumers subscribe on the one `OBSERVE` object they already know from the client. The first channel is `OBSERVE.server.invocations`: `subscribe("invocation", (event, live) => …)` delivers one `{ id, direct, at, durationMs, outcome, deferred? }` record per server-function execution — HTTP dispatch and direct SSR calls alike — when it settles, with the request event, `request`, `args`, and the result or the error as thrown beside it. Observers, not policy: any number of listeners, none able to alter the call; `wrapInvocation` remains the single policy hook.

  `@solidjs/web` now publishes observe-tier server artifacts (`dist/server.observe.js`, `server-functions/dist/server.observe.js`, `frames/dist/server.observe.js`) under the `observe` export condition, alongside the existing dev/prod pairs. The surface and every emit site fold out of the prod artifacts.

- 042b540: Trace context: `getTraceContext()`, W3C `traceparent` on the exchange, and the `OBSERVE.server.trace` provider slot

  The server runtime now reads the W3C Trace Context half of the HTTP exchange once per request — continuing an incoming `traceparent` (with `tracestate`/`baggage` beside it) or originating a trace when none came in — and exposes it through `getTraceContext()` from `@solidjs/web`: `{ traceId, spanId, parentId?, sampled?, state?, baggage?, entries }`, one object per request (direct SSR-time server-function calls included), the render's own for a render outside a request scope, `undefined` outside both and on the client. Application code forwards a trace downstream with `entries.traceparent`. This is core HTTP behavior in every build tier.

  The trace is also handed down to the browser: `entries` are emitted as `Server-Timing` metrics (`traceparent;desc="00-…"`) when the response head commits — `createSSRResponse`, `commitEventResponse` (now also for an event without a response stub, such as the server-function handler's default event), and `commitResponseStub` (which accepts the owning `event` in its options) — and as `<meta name="…" content="…">` tags in the HTML shell head, delivered wherever the head content goes (`</head>` splice, `onHead`). A `Server-Timing` name the application already wrote is respected; `Server-Timing` now folds entry by entry when a stub and a response/`responseInit` both carry one. The browser is told only when something is recording the trace — the incoming `traceparent` was sampled, or a provider answered — never for a trace the runtime originated alone or an unsampled upstream one (what load balancers and meshes stamp on every request), so an app with no APM sees zero wire change.

  In observe/dev builds, `OBSERVE.server.trace.provide(provider)` installs a single global provider whose answer merges over the derivation (fields replace, `entries` merge by name) — how an APM's server SDK contributes its active span and vendor entries (`sentry-trace`/`baggage`) once, with no per-request entry point into the host.

- a61c929: A server component in a document marks its live holes only once the render has served something a later commit can replace: an async iterable it pumps, or a loading value or seed shown ahead of its landing. Until then a hole that resolves synchronously ships without `lh` markers, `data-lha` addresses or a ledger binding, because no channel op can ever address it. On a request/response page that is every hole: the 1,406-comment hackernews thread drops from 948 KB to 787 KB and renders in about half the server time.
- 839c05e: Keep the server-function dispatch registry on `globalThis` so a re-evaluated runtime (Vite's SSR program reload after an edit in dev) shares one registry with the RPC seam: `query()`-declared reads no longer answer 405 after the first HMR update (#3346).
- bed865a: An SSR document a shared cache may store (`Cache-Control` with `public` or `s-maxage`, or a storable `CDN-Cache-Control`) no longer tells the browser the request's trace: no `<meta name="traceparent">` in the shell head and no trace entry in `Server-Timing` (#4938). The cache replays one response to every viewer, so each browser attached its spans to the request that filled the cache, and the per-request meta tag changed the body on every render, which defeated `ETag` revalidation. The decision reads the response head when the shell head is written, so an `httpHeader("Cache-Control", …)` set while the shell renders counts. Server-function reads already worked this way (#3985). `getTraceContext()` is unchanged.
- be845cb: A `GET` (or `HEAD`) server-function response whose `Cache-Control` lets a shared cache store it (`public` or `s-maxage`, unless `no-store` or an unqualified `private` is also set), or whose `CDN-Cache-Control` a CDN may store from, no longer carries the request's trace in `Server-Timing` (`traceparent` and any provider entries), so one request's trace is not replayed to every viewer from the cache (#3985). `POST` responses and documents are unchanged.
- 36039e2: The shell-end marker is spliced in before `</body>` instead of being appended after `</html>` when the shell is a whole document (#4030). Async render mode and a stream with nothing pending now end with `</html>` again; a shell without `</body>` (an embedded render) still gets the marker appended.
- d657df1: Fresh server-component mounts now shell-gate: the mount's covering `<Loading>` stays open until the frame's first content applies, instead of resolving over an empty `<dx-frame>` at response-header time (the empty-frame flash — the lifecycle matrix's shell-gate gap). The frame notifies before it syncs slots, so a t=0 fill's pending async read registers while the boundary queue is still open and the fallback holds seamlessly from fetch through settlement. Only call-driven mounts gate (the transport begins the address's stream before the binding resolves); placeholder mounts with no call in flight — the exhausted late-boundary waiter, client-only boots — still render their empty frame immediately, ready for a future call's stream.

  A frame `error` record also releases the gate, which requires the runtime's error-apply notification (on dom-expressions next, unpublished); until the runtime dependency bumps past it, a failed stream holds the fallback.

- 46db1cf: `renderToStream` waits one task before flushing the shell while fragments are still pending, so a read whose retry chain outruns the microtask drain (a server function over in-memory data, a cache answering on `setImmediate`, I/O that already completed) renders inline instead of shipping its `Loading` fallback, a `<template>` and a reveal that shifts the page. Renders with nothing pending flush exactly as before; genuinely pending I/O pays one task of first-byte latency.
- d31b3c6: Simplify `render` wrappers and give custom universal renderers deferred top-level mount.

  `@solidjs/web`'s `render()` is now a thin wrapper around `dom-expressions`' `render` — it threads `{ insertOptions: { schedule: true } }` through the new `insertOptions` seam (added in `dom-expressions@0.50.0-next.2`), scopes the `ASYNC_OUTSIDE_LOADING_BOUNDARY` dev window, and tail-flushes the queue. No behavioral change for end users; the local `createRoot` / `flatten` / `insert` plumbing that was inlined in the previous commit has moved back into `dom-expressions`.

  `@solidjs/universal` is no longer a pure re-export of `dom-expressions/src/universal.js`. It wraps `createRenderer` so the returned `render(code, element)` does `createRoot` + `insert(..., { schedule: true })` + tail `flush()`. Every custom universal renderer now inherits the same permissive top-level async semantics as `@solidjs/web`, without having to rewrite its own `render`.

- 21a5122: Single-flight always folds the keyed envelope — the raw legacy payload shape is gone with the other RC shims. The unnamed registration's slice rides under its reserved id "true" like any named source, so `{ value, data }` has one shape, not two; the client always delivers `data[source]` to each consumer. The unrecognized-opt-in courtesy (arbitrary truthy header values reaching the unnamed hook) is also removed: only exact source ids run collection.
- 51de4f3: Bridge the single-flight mutation protocol through `@solidjs/web/server-functions`.

  Pulls in dom-expressions' generic single-flight protocol: on the server, `configureServerFunctionsServer({ collectFlightData })` (or the per-handler `collectFlightData` option on `handleServerFunctionRequest`) registers the hook that produces a data payload from a call's outcome — the handler folds it into the response as the standardized `{ value, data }` payload under the `X-Single-Flight` header. On the client, `subscribeFlightData(consumer)` registers the consumer the fetch transport delivers `data` to (with the response as envelope context — redirect location, revalidation keys) before returning `value` to the caller; the registration is universal, exported from both halves of the subpath, since routers are universal code. The flight-data types (`SingleFlightPayload`, `FlightDataConsumer`, `FlightDataContext`, `CollectFlightDataHook`, `ServerFunctionOutcome`) and `SINGLE_FLIGHT_HEADER` ride the copied type surface. Without a hook or consumer, behavior is byte-identical to before.

- 53ef0e6: Single-flight delivery now settles slice entries the server folded while still pending before handing the envelope to the flight-data consumers. A collector may fold values that are still in flight (the router's collector returns its preloads' `query` promises as they stand), and the codec streams those after the response head; since the body decode resolves on the first chunk, the mutation call resolved, and a router action settled (busy state cleared, `onSettled` ran) before the refreshed route data existed. `deliverFlightData`, shared by the plain client and the frames client, now waits for every pending entry (`allSettled`, so a failed read stays with the cache entry it seeds) before running consumers.
- a26ee62: `HydrationScript`, `generateHydrationScript` and `createSSRResponse` now take the same `CSPNonce` as `renderToString`/`renderToStream` (a string or a `{ script, style }` pair) and use its script half, so `event.nonce` can be passed to all of them as is. `scriptNonce` and `styleNonce`, which only existed to do that projection, are now internal: they are no longer documented, and stay exported only for `@solidjs/vite-plugin`'s generated handler until it stops importing them.
- 43b5aaf: The `asyncArg` docs model the correct authored form for slots with args: JSX (`<props.status …/>` — the compiler wraps each prop in a getter, deferring reads to the slot border), never a call, which evaluates its args eagerly in the component body — a top-level read, an error in most cases. Argless slots remain plain prop access.
- ee4963a: A live server component's slot record that a commit changes now leaves in the same write as the holes that commit moved, with every arg current. Before, each arg of the occurrence re-sent the record as it updated, so the first copy went out alone with the other args still at their previous values, ahead of the hole. A client fill reading those args could show a state no commit had: the chat's pending message left the outbox before the thread showed its row.
- 3d8a8a9: Ship the Solid 2.0 primer for coding agents as the `solid-2.0` skill, emit `CHEATSHEET.md` as the `solid-2.0-cheatsheet` skill on build, give every shipped skill the `name`/`description` frontmatter the Agent Skills format requires, and add the `tanstack-intent` keyword so skill registries discover them in `node_modules`.
- b8c4534: Use Solid-native names for internal development markers and experimental frame protocol identifiers.
- 4e730a9: `spread()` reads a `merge()` proxy through its sources instead of through the proxy. A spread mixed with other attributes compiles to `spread(el, merge(statics, () => rest))`; going through the proxy cost merge's `keys()` (a `Set` plus an own-enumerable scan of every source) and then, per key, a right-to-left `in` walk of the sources, on every run. The spread now iterates the flattened sources directly — the union of own string keys, later sources overriding earlier, `children`/`ref` excluded — and enumerates each source through the same single-trap path as `readShallow()`. `omit()` is not a merge and stays opaque: it is enumerated through its own filtering trap. Own keys only, per source: a key an earlier source owns and a later source merely inherits resolves to the earlier source's value (the proxy's `in` walk saw the inherited one) — spread has always applied own properties only. `@solidjs/signals` gains an `@internal` `mergeSources()`. Guarded by the Tier-1 `spread-enumerate` bench (`merge(static, reactive)` row). `readShallow()` re-maps a class array element-wise instead of copy-on-write (−58 B brotli on `web.js`; `className` allocates for an array anyway, measured at parity).
- 7f6332a: `spread()` creates fewer reactive nodes per element (#3388): `ref` folds into the attribute effect and is re-applied only when its identity changes (refs run with no owner, so nothing they create is disposed by the fold); children keep their own owned `insert` — that effect owns the child subtree, and merging it would rebuild the children on every attribute change — but a plain object whose `children` is a data property inserts the value with no effect at all. Three nodes become two when children flow through the spread, one when they don't. `spread` also accepts an array of sources with an optional `skip` predicate — `spread(el, [a, b], skipChildren, skip)` — the union of own keys with later sources winning, only the winning source read, function sources called inline with no memo (and so no hydration id), matching the server `ssrElement` array form.
- e10a4ba: SSR element and props-view fast paths for the per-element hot path. `ssrElement` takes an optional trailing `attrs` — attribute markup the caller already holds (a spread element's trailing attributes, a class a library computed and knows is clean), a string or a thunk called after the sources are walked — appended after the props' attributes in place of a `{ class, style }` source that was built, keyed and precedence-walked on every render; `ssrElementAttribute(key, value)` (compiler primitive) serializes one attribute by the spread walk's rules for such a thunk. Per tag name, `ssrElement` remembers one record — the `<tag` and `</tag>` markup, void, textarea, raw-text — in place of building both strings and testing the name on every element; the attribute-name escape is remembered per name; and every source body is read as `props[prop]` (a plain read or the proxy's trap, which is all the source helper did for these kinds), with only the key list depending on the source's kind. On a button with four props, a skip predicate and a computed class, `ssrElement` runs within 9 ns/element of a hand-written writer that knows its tag and keys (from 22). `merge()` sizes its source arrays up front and its `get` trap walks plain sources directly, reading before the `in` check. A `$PROXY`-marked source is classified by ONE read of a new internal brand, `$RECORD` — a merge or omit view answers its record, a store answers `undefined` on its symbol fast path, a proxy that does not know the key forwards it to a target without it — where `$TARGET` and then each view kind was two to four trap hops per source at every `merge()`, `omit()`, `isStatic` and `ssrElement` (a merge over an omit view: 81 → 50 ns; an omit over a merge: 63 → 36 ns; `ssrElement` on a view: −8%). The private `$SOURCES`/`$OMIT`/`$VIEW` symbols are retired for it; a store-shaped proxy that implements the brand protocol should answer `$RECORD` with `undefined` to keep the read off its generic path. No output changes.
- a732d2b: `ssrElement` serializes the common element shapes without the general resolver's allocations
  - Children that are one string, a number, nothing, or one finished node now join the open and close tags in place. The general path — `resolveSSRNode` into a fresh `{ t, h, p }` result (an object and three arrays), then `ssr()` over a template array — is taken only for arrays and pending nodes, which need it. Output is unchanged; on a text-content-heavy page this was the single largest cost of a spread element.
  - The array-sources form over plain objects, and an omit over a merge, walk the array they were handed: the resolved `sources`/`kinds` lists (and the `fill(SOURCE_OMIT)` list) are built only when entries differ in kind. A plain source in `pushEntry` is classified with one `$PROXY in` check instead of two.

  On yak's element-dense SSR cases (`dyn-translate`, `dyn-fair`, `dyn-inline`) this is +15–21% throughput and −27% bytes allocated per instance, closing the gap to the hand-written writer from 1.76× to 1.46×; `multifile-composition`/`tabs` +3–6%.

- 6262453: The server `ssrElement` joins a compiled dynamic child in place. The compiler emits a spread element's dynamic child as `() => scope(() => expr)`, and `ssrScope` returns a function in both modes, so after `ssrElement`'s one call the child was still a function and every such element fell to `resolveSSRNode` plus `ssr()`'s hole loop. Outside a live-hole render, `ssrElement` now calls the scope's evaluator once more, as `resolveSSRNode` would, and joins a string or number result directly. Other values resolve nested as before, and a suspension becomes the same async hole through a shared `pushSSRAsyncHole`. Server output is byte-identical. On a prod build, `spread-static-tail` renders 7–14% faster (500 rows).
- 40977c9: `ssrElement` accepts an array of prop sources and an optional `skip` predicate: `ssrElement(tag, [a, b, c], children, needsId, skip)`. The array form serializes straight from the sources with the exact output of `ssrElement(tag, merge(a, b, c), ...)` — later sources win per key, attributes land in merged order, only the winning source's getter is read (once), and `skip(key)` drops a key from every source without reading it — so libraries and compilers spreading several sources no longer have to build an intermediate merged object that is walked once and discarded. The array (or a thunk yielding it) is resolved after the hydration key is taken; a function source is a plain thunk called once that creates no memo and consumes no hydration ids. Nullish sources are empty. The single-object form is unchanged.
- 34287d8: SSR render failures reach the client sanitized (#3468): the wire policy the server-function handler has applied since #3113/#3116 now covers every SSR road a failure takes — the error an `<Errored>` serializes for hydration, a rejected async source serialized into the stream, a `<Loading>` fragment's `_fr` rejection, a frame stream's error chunks (the fragment's, a live hole's, the root's). Outside the dev build a plain thrown value is replaced with a generic `Error` (`"Internal Server Error"`); `message`, `cause` and own properties stay on the server. A `"use server"` function called in-process during SSR never touches the RPC wire, so before this the production page load shipped what that wire withholds.
  - **`solid-js`** (server): `<Errored>` sanitizes _before_ rendering its fallback and serializes the same replacement, so fallback markup and the hydration record agree. A fallback printing `err().message` shows the generic message in production, as for a server-function failure. `markSafeError` (`Symbol.for("solid.SafeError")`) passes through with own properties; an Error reached as a _value_ is data and passes as written (#3113's ruling). One replacement per original, however many roads it takes. New finding `SSR_ERROR_SANITIZED` (`info`, observe + dev; `data.error` the original), beside `SSR_RENDER_ERROR_CONTAINED` which carries the failure itself. `ssrSanitizeError` is exposed to the runtimes through `solid-js/internal`. Server findings now carry their `ownerPath` in the **observe** artifact too — the core's walk reads `_parent` under its own build's property mangling and found nothing on a server owner there, so the server entry locates its findings itself.
  - **`@solidjs/web`** (server): the hydration serialize funnel guards every channel it writes (a promise's rejection, an async iterable's thrown step); a fragment's terminal error reaches the `_fr` rejection and a transport sink's error chunk sanitized while the abandonment ledger keeps the original; the frame sink's root error chunk and the live-hole/live-attribute error chunks carry the replacement's message.
  - **`@solidjs/signals`**: the `SSR_ERROR_SANITIZED` code.

  The dev/prod line is the build variant: the `development` server artifacts keep full fidelity; production and observe sanitize.

- 098876d: Fix hydration key mismatches when async holes defer past eager siblings
  (#2801 bug 2). New `ssrScope` (server): reserves one hydration id slot at
  registration and evaluates the hole — including async retries — under the
  reserved id with a zeroed child counter (a virtual scope in the style of
  mapArray's row-owner elision, so no owner allocation on the hot path). On
  the client, `@solidjs/web`'s `effect` wrapper now honors a `scope: true`
  option (set by the dom-expressions `insert` for compiler-tagged hole
  accessors) that makes the outer insert render effect non-transparent, giving
  the same hole its own id scope. Hole content ids gain one nesting level
  identically on both sides, so deferral timing can no longer shift sibling
  hydration keys.
- 22f942d: SSR: a router can mark links in server HTML (#3878). Element claims never fire during SSR, so plain anchors arrived without `aria-current="page"` / `data-active` — late on hydrated pages, never on pages that do not hydrate. Both compilers now give every candidate `<a href>` in SSR output one hole after its attributes, `ssrLinkClaim(attrs)`, where a render's **link handler** writes the anchor's link state and `""` otherwise. A static anchor's hole is one eager call over a hoisted attributes object (no allocation per render); a dynamic anchor's joins the element's attribute group and reuses the raw value its `href` hole evaluated. Anchors the compiler can rule out — a static non-empty `target`, a `download`, a `rel` naming `external`, an author-written `aria-current`, an empty href or a non-HTTP scheme — get no hole at all. The hole creates no owner and takes no hydration id. A spread anchor's link attributes are collected by `ssrElement` from its winning sources (an anchor's trailing link attributes stay a source instead of baked tail markup).

  New server API (`@experimental`): `setLinkClaim(handler)` sets the handler of the render the caller belongs to — found through the owner chain like `getHydrationWriter()`, so concurrent renders never share one — and returns `false` outside a render; `undefined` clears it. The handler, `(attrs) => string`, receives the anchor's link-relevant attributes (`href`, `target`, `rel`, `download`, `link`, `aria-current`, raw values as written) and returns its attribute markup. An author-written `aria-current` always wins. Server components inline in the document render under the page's handler; a server component's own frame stream has none unless its render sets one.

  Trust marker: the first `setLinkClaim` of a render writes the `links` hydration record once (`_$HY.r.links = 1`, with the shell's hydration script on the document face, a data record on a frame stream). `hasServerLinkState()` (client; `false` on the server) reads it non-destructively, so a link consumer can tell "this page's anchors carry the server's link state" from "no handler ran" and trust the HTML at hydration instead of resolving every anchor's URL at claim. Without a handler the HTML and the hydration ids are byte-for-byte what they were.

- c8c5eb1: Server rendering only treats nodes the runtime made as finished markup. `ssr()`, `ssrElement()` and the frames sink now stamp their nodes with the `Symbol.for("solid.ssrNode")` symbol (as `$`, a value no data can hold), and every insert position checks it instead of the object's shape. A plain object with a `t` key (or `t`, `h` and `p`), such as one parsed from JSON, is data: it renders nothing and gets the dev warning UNRECOGNIZED_INSERT_VALUE, like any other plain object. The async-memo landing check (ASYNC_MEMO_ELEMENT) uses the same brand, so such data now serializes like other data instead of being refused. Server only; no client bytes.
- 2656284: `createSSRResponse` no longer hangs when a streamed render ends before its shell flushes (#3719). A render that fails pre-shell (`onError` hears `handling: "failed"`) or is aborted through its `signal` now resolves with a bodyless 500, or a redirect when a `Location` is already on the response stub, and the stub is committed. A render that succeeds with an empty document resolves with an empty 200. The promise still never rejects.
- 9338c00: `createSSRResponse` over a stream result now tears the render down when nobody will read it (#3768). Cancelling the resolved body (the client went away, a HEAD request whose body the host cancels) disposes the render through `renderToStream`'s disconnect path, as cancelling its `readable` does: every async source still being pulled is returned, `onCleanup` runs, and nothing more is written. This emits `SSR_STREAM_ABANDONED` with `data.reason: "consumer"`. A pre-flush `Location` (a bodyless redirect) tears the render down the same way, as the JSDoc already said, but without the finding, because nobody left. Previously both only dropped writes, and the render ran on until its sources happened to end. The render's observe record settles as `"abandoned"` in both cases.
- eabc4c5: A bound `<select value>` marks its matching `<option selected>` while the server renders, not in a pass over the finished html (#4891). The old pass was switched on for the whole process by a module-scope `ssrSelectValues()` call in any module that had a bound select, so every render after it scanned its full html and every streamed fragment, even with no select in it. Both compilers now read the select's value once ahead of its children (`ssrSelect`) and keep it on a transparent owner the select's children render under (`ssrIn`). Each compiled server `<option>` asks `ssrOption` whether it is selected. Options a `<For>`, a component or a later async pass renders inside the select are matched too, and a select whose options stream in after a `<Loading>` inside it is no longer left unmarked. `ssrSelectValues` and `resolveSSRSelectValues` are removed. A multiple select's bound value is matched as the client assigns it, entry by entry from an array, with no comma split. An option whose text content is markup (no `value` attribute) is not matched.
- 7742b28: SSR: one async source, every reader. A generator yields to one reader, so under a server render the serializer pumping a memo's answer `{ meta, progress: gen }` and a memo reading `answer().progress` split the generator's yields between them (the client received half the sequence; the reading memo could miss V1). Every async iterable the runtime reads on the server now goes through a seat on a shared multicast of the source (`shareAsyncIterable`, `solid-js/internal`): one pump, the whole sequence for every seat, a log trimmed to the slowest open seat, the last seat out closes the source. The serializer takes its seat through the border walk (`toBorderForm`, formerly `envelopeContainerTraces`) at `context.serialize` — for iterables nested anywhere in a memo's resolved value on the document face, and for frame slot args — and the frame sink's first-yield tap for document-face slot args uses the same seats, so a server component reading a source it also passes across no longer splits it.
- 7addcc6: Fix two SSR failures when the shell suspends above an `<Errored>` (a lazy memo throwing `NotReadyError`, the router's flash-decode shape). A `<Loading>` below the boundary whose content settled before the shell's suspension did lost its content: the fallback shipped and nothing swapped it, because the fragment inlined into a shell that did not yet hold its placeholder. And a hole that reached a suspension through a returned accessor (`{props.children}` resolving to an `<Errored>` whose subtree is pending — a `lazy()` route with no `<Loading>` between, for one) re-read its expression on every retry, re-creating every component above the boundary — state and pending sources included, so a component owning its pending source never converged. The retry now resumes the accessor that suspended.
- 6f77b1b: Fix the end of a streamed render racing a suspended shell. A `<Loading>` fragment settling while the shell was still suspended (a lazy memo throwing `NotReadyError` above it) could empty the fragment registry before the shell's root holes re-pulled, and the render flushed its serializer then: everything the re-pull serialized was dropped from the hydration data, and the awaited form (`renderToStream(...).then`) completed with an empty document — or, with an `<Errored>` holding the suspended subtree, never completed. The end of the response now waits for pending root holes.
- ad1ecc5: SSR: `ssrElement`'s spread walk keeps its pre-slot shape on the hot path. Attribute-slot handling — a `class`/`style` object, a stand-in at an attribute or behavior key, a slot's return among the sources — moves into helpers reached only for object values and non-literal sources; a string `class`/`style`, a plain attribute and a plain source cost what they did before slots (`spread-static-tail` bench: the two-source forms had regressed 7–28%).
- 537e945: SSR validates dynamic attribute and tag names: a spread key the HTML parser would not read back as one attribute name (whitespace, quotes, `<`, `>`, `/`, `=`, control characters, or empty) is dropped, as the client's `setAttribute` refuses it; other names are written as is (`&` is no longer escaped to `&amp;`, which the parser keeps literally in a name). A `<Dynamic>`/`ssrElement` tag that is not one element name throws, as the client's `createElement` does.
- 8d4a285: A cleanup that throws while a stream is torn down no longer crashes the server (#4029). Aborting `renderToStream`'s `signal` disposes the render inside the `abort` listener, where a throw became an uncaught exception; the teardown now reports it through `onError` as a failed render (`handling: "failed"`) and finishes.
- 5c0d190: `renderToStream` now reports two failures through the server error hook even when the render has no `onError` of its own (#4193). A value the serializer cannot handle reaches the render's hook, else the one set with `configureServerErrors`, as `{ kind: "render", handling: "serialize" }`, and the render settles. Before, it was an unhandled rejection and the render stayed pending forever. With no hook anywhere, the failure goes to `console.error`. An `onCleanup` that throws when the render is disposed after a normal completion is now contained as `abandon()` already did (#4029): it is reported as `{ kind: "render", handling: "failed" }` instead of escaping as an unhandled rejection.
- 5ae39fc: Fail `renderToStream` when an asynchronous value cannot be serialized after its key was handed to the default serializer, if that happens before the first flush (an awaited render, or before the shell went out). The render tears down without calling `onCompleteAll` and nothing is sent (#4647). Synchronous serialization failures and custom serializers keep their existing behavior.
- f06f7b1: Pull a streamed server-function result behind a demand gate (#3118). The
  response stream was built with no `pull` and no queuing strategy, and
  every codec node is enqueued the moment it is parsed, so the producer ran
  as fast as it could resolve whether or not anyone was reading: one slow
  consumer buffered the whole result in server memory, unbounded and
  invisible to application code. The consumer's reads now drive `pull`,
  which releases one source pull at a time, so an unread stream stays near
  the queue size instead of running away.

  Scope: the gate sits on the source the runtime wraps, which is the
  result itself. An async iterable nested inside the result — `{ items:
rows() }` — is pumped by the codec directly and is not yet gated. Ending
  the stream releases a parked pull, so an aborted, cancelled or failed
  stream still closes its source; a consumer that abandons a stream without
  cancelling it now leaves the producer parked rather than running it to
  completion.

- 48f007e: `renderToStream` completes when a nested `<Loading>` settles before its parent fragment fails (#3478). A settled nested fragment parks its markup on the pending parent to be spliced in on resolve; when the parent then rejected, the splice ran over an undefined value, threw out of the fragment's resolver before `<key>_fr` could reject, and the response waited on it forever. The error path now drops the parked children — the client re-renders the whole subtree off the outer rejection — and the failure is reported once.
- ccfc7ea: Aborting `renderToStream`'s `signal` now settles and ends every streaming consumer. Before, the promise from `pipeTo` could stay pending forever after an abort, the `readable` view and a `createSSRResponse` body never closed, and a `pipe` sink was never ended, which kept the request alive. Now nothing more is written and each surface ends cleanly, as a close and not an error, since the bytes already sent stay sent: `pipe` ends its sink, `pipeTo` closes its writable and resolves without rejecting, and `readable` closes. `createSSRResponse` ends its `200` body after the shell and still resolves with a bodyless `500` before it. `onError` and `onCompleteAll` are not called. The awaited form rejects with `signal.reason` (see the companion changeset) (#4646).
- ccfc7ea: Reject `renderToStream` thenable consumers with `signal.reason` when its `signal` aborts, including consumers registered after cancellation. Render failures still resolve with the available HTML.
- a4e9d10: `renderToStream` now completes when a value the serializer cannot handle is written already settled (a `deferStream` value, or a `getHydrationWriter().write`). The failure was already reported as `{ kind: "render", handling: "serialize" }`, but the render stayed pending: no `onCompleteAll`, no end of the piped stream, no final dispose. `createJSONSerializer` (the frames default) had the same gap and is fixed too; its `close()` now always calls `onDone` once. Without an `onError`, a write that fails still throws, and both serializers now complete on `flush()` after it. `createHydrationSerializer` (internal) returns `{ write, flush, close }` instead of seroval's `Serializer`, with the same output.
- e8b0b15: `renderToStream`: a value that fails to serialize no longer leaves the other pre-shell hydration values pending on the client (#4242). Pending promises registered before the shell (async sources and Loading boundaries' `<key>_fr` completion flags) were handed to seroval as one object write. Since seroval 1.7, a value that fails to serialize ends the write it belongs to, so one failure stopped every value in that write. An async memo that resolves to an element, such as a nested `<Loading>`, left both boundaries unresolved and hydration never finished. The stubs are still held until the shell and handed over at the same point, in the same order, but each is now its own keyed write, so a failure only affects its own key, as on rc.17.
- 8a6de0f: Dev builds now warn with `STRICT_READ_UNTRACKED` (#1742) when an element's event handler expression reads reactive state, e.g. `onClick={selected() ? a : b}` or a `props.onClick` the parent passed a reactive expression. A handler is bound once, where its element is created, so such a read is not meant to be reactive; the warning says to read the value inside the handler function instead. A pending async read there throws `PENDING_ASYNC_UNTRACKED_READ`, as in a component body. The read still tracks, so dev re-mounts on a change exactly as production does.

  Production output is unchanged byte for byte. In dev DOM output both compilers wrap each handler expression that can read reactive state (anything but an identifier, an inline function or a literal), including the `[handler, data]` form's bound values on delegated events, in a new `strictHandler(() => expr)` helper from `@solidjs/web`. It reads `expr` through `strictReadTracked`, a dev-only strict-read window that keeps tracking (internal, from `@solidjs/signals` via `solid-js`). No production-compiled module imports either, so they tree-shake away.

- 56eb192: A hydrating client that boots mid-stream shows a `<Loading>`'s streamed content once when the boundary's fallback was a bare string (#4374). The hole holding the fallback kept it as a raw string, which tracks no node, so the hole never noticed that the fragment had swapped in and reconciled against a fallback it no longer had: a text node of the server's content stayed beside the client's copy (a nested `<Errored>`'s fallback drawn twice, text after an element repeated), or was replaced instead of adopted. While hydrating, a hole holding a raw string now re-claims its region, as it does when the nodes it tracks are gone.
- c42fc3f: Decoded server-function arguments no longer carry `__proto__` as an own key (#3168). Both decode roads (plain JSON and the codec) preserved the key faithfully, so an ordinary `Object.assign` merge in a handler re-prototyped its result with attacker-supplied data. The key is now stripped recursively at the argument-decode seam, covering plain objects, arrays, and revived Map/Set entries, with cycle protection.
- ca13ed1: Dispatch delegated events to EventListenerObject handlers through their handleEvent method, including after replacing a bound tuple.
- e16371f: Performance: add `CONFIG_SYNC` opt-in for sync-only computeds/effects. New `sync?: boolean` option on `MemoOptions`/`EffectOptions` skips the async-shape probe in `recompute` for nodes that provably never return Promise/AsyncIterable. Compiler-emitted `_$effect` and `_$memo` (via `@solidjs/web`'s `effect`/`memo` wrappers) opt in by default — `01_run1k` mean −0.62 ms and `08_create1k-after1k_x2` mean −0.80 ms in `js-framework-benchmark`. User-authored `createMemo`/`createEffect`/`createRenderEffect` keep full async-aware behavior unless they explicitly pass `sync: true`. Returning a Promise from a `sync: true` node throws `SYNC_NODE_RECEIVED_ASYNC` in dev (production silently stores the unawaited value, by contract).

  Correctness: `flush(fn)` now drains at every nesting level instead of only the outermost. Nested `flush(fn)` calls each honor their own contract — writes inside an inner `flush(fn)` propagate before it returns, rather than being held until the outer `flush(fn)` exits. Microtask scheduling and arg-less `flush()` are unchanged. Code that depended on the old hold-until-outermost behavior should switch to a harness-layer depth counter (see `js-reactivity-benchmark`'s `r3` / `r3-solid-target` adapters for the pattern).

- 7b405e9: Add `setTrustedTypesPolicy(policy)`, so Solid renders on pages that enforce `require-trusted-types-for 'script'`. The app passes a Trusted Types policy it created, and the runtime assigns the `TrustedHTML` that policy returns, for compiled template markup, for the server HTML the frames client parses, and for the `html` tagged template's text decoding. On the server it is a no-op, so an isomorphic entry can call it. Nothing changes for apps that do not call it.
- b3731b0: A text value that shares its parent with other children (`<p>Count: {n()}</p>`) no longer reads the text node's `.data` before each write. The node remembers the last value written and later updates compare against that, which takes a signal-driven text update from about 0.59 µs to about 0.35 µs. The first write to a node still compares with the DOM. One behavior difference: if something outside Solid rewrites such a text node and the value then re-evaluates to what Solid last wrote, the text is no longer written back.
- 8268cfd: Server trace and span ids (the W3C `traceparent` a render mints when the request carries none) are drawn from `Math.random` instead of `crypto.getRandomValues`. The ids need to be unique and well spread, not unguessable, which is also OpenTelemetry's default; the two `getRandomValues` calls cost about 10 µs per streamed render on Node, around 14% of the CPU between a request and its first chunk.
- 2a6567d: Update object-valued class bindings after in-place mutations by tracking a separate snapshot of the classes applied to each element.
- ab4c40c: Object-valued `style` / `class` bindings are read in the TRACKED half of their effect. `style()` and `className()` enumerate their object in the effect's untracked commit phase, so a proxy value — a store sub-object (`style={state.style}`, `class={row.classes}`), merged props, anything arriving through a spread — was identity-reactive only: in-place key mutations never re-applied, and every leaf read tripped `STRICT_READ_UNTRACKED` in dev. Both compilers now wrap the compute value of a non-inline `style={expr}` / `class={expr}` in a new compiler primitive, `readShallow()`, and `spread()` applies it to those two keys as it copies. `readShallow` is an identity passthrough for strings, plain objects and proxy-free arrays (a fresh literal is already the compute's own — the common case pays a `typeof`); a proxy is copied with one `ownKeys` trap (its own trap keeps the key set tracked) plus one tracked read per key; arrays are re-mapped only when an element is a proxy. Inline literals are untouched — they already compile per property. Provably-string expressions (string/template literals, concatenation) and literal objects/arrays skip the wrap at compile time. New Tier-1 bench `style-class-object`: plain-object rows at parity; store-backed rows go from identity-only (and, in dev, ~97 ms per 500 elements of diagnostics) to per-key reactive at ~3.5 ms. Octane svg-dashboard (prod build, store-backed style/attrs through spread): mount at parity, style_spread_pulse −6%, select_toggle −7%.

  `spread()` shares the same enumeration: its compute half copied the source with `for…in` + `hasOwn`, which on a proxy source (`merge()`/`omit()`, `{...props}` in a component, store records — nearly every spread) is an `ownKeys` trap plus two `getOwnPropertyDescriptor` traps per key, each allocating a descriptor and a getter closure. It now takes the key set from one `Reflect.ownKeys` trap (the trap keeps the key set tracked) and reads each string key once; plain sources use `Object.keys`, the exact own-enumerable set the old loop yielded. New Tier-1 bench `spread-enumerate` (500 elements, 8 keys): `merge(static, reactive)` 376 → 537 ops/s (+43%), store record 253 → 415 ops/s (+64%), plain object at parity.

- a1ff286: Run `transformResult` for plain thrown errors as its documentation already promises: the hook now runs once at the thrown path's entry (`context.thrown` set) for every thrown value — not only thrown Response/envelope shapes — and the response tail is selected from its output, while the wire stays sanitized and a hook that itself throws is contained as a sanitized 500 (#3247).
- c07edcb: Fail a server function call on a response the runtime did not write, instead of resolving it to `undefined` (#3087).

  Only the protocol's error header and a 5xx counted as failure, so every other non-2xx was decoded as a result — and decoding a login page, or an empty 405, yields nothing. A response at 400 or above carrying no body format now fails the call with the status on the error, undecoded, and before the passthrough control flow uses: a refusal can carry a `Location` of its own, and the passthrough would have handed it back as control flow. Redirects are left alone — `fetch` follows them, so an interstitial arrives as its page at 200, and a 3xx only reaches the transport where something opted out of following one.

  `BodyFormat.Void` marks the one response the runtime encodes without a format to carry — a function that returned nothing — so `respond(undefined, { status: 400 })` stays a result alongside `new Response(null, { status: 404 })` and `respond(value, { status: 400 })`. A client that predates the tag decodes it the same way; a client that has it, talking to a server that does not, reads an untagged void 4xx as a refusal.

  A 2xx is not judged at all: a login page served at 200 is indistinguishable from a void result by header alone. One runtime-produced shape is caught with the foreign ones — a verbatim `X-Content-Raw` response at a non-2xx status, which an integration's `responseHandler` claims before the check.

- 07471da: Add typed preload links to the server asset pipeline.

  Static manifests can attach `preloads: PreloadLink[]`, resolver results can carry the same shape for framework integrations, and any integration can register a link with `registerAsset("preload", link)`. The runtime preserves `as`, MIME type, CORS mode, integrity, referrer policy, fetch priority, and media attributes across string, streaming, embedded-head, custom-sink, and frame renders.

  `lazy()` and `clientOnly()` forward resolver-provided preload links alongside their JS and CSS.

  `JSX.HTMLPreloadAs` and `JSX.HTMLFetchPriority` are now exported for reuse.

  Preload links are explicit: manifest `assets` are not preloaded automatically. Existing stylesheet and modulepreload APIs are unchanged.

  Development builds warn when font or fetch preloads omit `crossorigin`, because a different eventual request mode cannot reuse that preload.

  Frame clients also retain and consume every late root asset record instead of dropping earlier records that reuse the same transport key.

- 6cca8b5: Dev builds now warn with `UNCOMMITTED_INPUT_OVERWRITTEN` (#4186) when a stateful DOM property binding (`value`/`checked` on an input, `value` on a textarea, `value`/`selected` on an option, `muted` on media) is about to re-write the value it wrote last time over an edit the user never committed to the bound signal — e.g. `value={props.name} onChange={commit}` with no draft signal, when another dynamic attribute in the same template changes. Runtime behavior is unchanged: the write still happens, once per element and property the warning names the fix (write the signal from `onInput`, use `defaultValue`/`defaultChecked` for an uncontrolled element, or write a rejected edit back with `e.currentTarget.value = next`).

  Production output is unchanged byte for byte. In dev DOM output both compilers write stateful properties through a new `setStatefulProperty(el, name, value)` helper instead of the inline `el.name = value`; hydratable output keeps `setProperty`, and `spread`/`assign` check in the runtime. The check lives only in `@solidjs/web`'s dev build; the production entry carries a plain `node[name] = value` stub that no production-compiled module imports, so it tree-shakes away.

  The "Form inputs" section of the DOM RFC, the cheatsheet and the solid-2.0 skill now say that a change to any other dynamic attribute in the same template re-runs a stateful binding, link the new code, and drop `equals: false` as a way to reject input (it is what the warning reports); write the accepted value back with `e.currentTarget.value = next` instead.

- 5ae39fc: `renderToStream`: an async value that resolves to something the serializer cannot handle after the first flush (midstream) now rejects its key on the client instead of leaving it pending forever (#4647) — and with it every promise or async iterable inside the value that already went out (a nested promise, an async iterable's later items), and every other key on the same value. The failure is still reported as `{ kind: "render", handling: "serialize" }` and the render completes; the payload settles the key's promise with an error that says it is a serialization failure and names the key (the failure's own text stays on the server). The hydrating read throws into the nearest `<Errored>`, whose fallback replaces the server-rendered content until `reset()` or an input change reruns the computation as a client fetch. With no `<Errored>` above, it is uncaught like any rejected key. Before the first flush the render fails instead (see the other changeset).
- f6a3540: Update dom-expressions to 0.50.0-next.16. Pulls in: per-slot insertion markers so adjacent expression slots no longer destroy nodes migrating between them (#2830), delegated events reaching outer roots across nested render roots (#2832), recovery from module preload failures during hydration plus manifest asset URL normalization (#2817), non-destructive style object diffing with explicit-undefined removal (#2828), preserved JS value semantics for wrapped `&&` conditions, and the hole id scope hydration fixes (#2801).
- 8ca127d: Update dom-expressions to 0.50.0-next.19. Pulls in resolver manifests: the
  `manifest` option of `renderToString`/`renderToStream` now also accepts
  `{ resolve(key), resolveSync?(key) }` (or a bare function) as an alternative
  to a static manifest object, so dev servers can answer asset lookups from
  their live module graph. `resolve` may return a promise and may resolve CSS
  entries to inline-style descriptors (`{ id, content, attrs }`) for HMR
  adoption; `resolveSync` is exposed on the render context as
  `resolveAssetsSync` for sync consumers like `lazy()`'s `moduleUrl` getter.
  Also picks up an internal perf refactor of root-level insert cleanup
  (foreign-sibling detection via O(1) pointer checks).
- 93ea8a1: Update dom-expressions to 0.50.0-next.34. Pulls in: single-flight for frames (`frameTransformFlightResult`, flight codec, per-frame versioning and outcome chunks), per-args boundary identity with host retention so cached server-component calls re-materialize instantly and never collide across argument sets, the server-component context barrier hook, keyed slot ranges relocating correctly across parents during morphs, a frame-client size pass, and the typed `transformFlightResult` seam.
- c3fa949: Update dom-expressions to 0.50.0-next.35. Pulls in: live slot props (args changes rebind the mounted slot instead of re-creating it), call-site handoff for dynamic's live mount when a server component changes arguments, streamed-fragment reveals routed through the runtime reveal policy (`_$HY.f`) so late-arriving fragments are held for their claimant instead of discarded, and the morph fix that restores displaced slot ranges into wholesale-inserted parents (regrown list rows no longer render blank after clearing a search).
- 3ba6c86: Update dom-expressions to 0.50.0-next.36 (identity split, fragment reveal ledger, identity-first morph grafts, held recordless-occurrence classification) and drop the temporary local runtime link. With the runtime now re-checking a recordless adopted occurrence until records can no longer arrive, the frames integration's `recordsPending` answers the actual question — parser still running (`document.readyState === "loading"`) or fragments still pending — instead of borrowing `boundaryMayArrive()`'s `!_$HY.done` term: holding classification until client hydration completes pushed adopted mounts past the hydrate window, where the claim adopted markup the client's state had already moved past.
- ce60796: Update dom-expressions to 0.50.0-next.37. Serialized server-component references now self-bootstrap the `_$SC` registry — each hydration script's first reference carries it as an idempotent expression — so no integration needs to splice a bootstrap script into `<head>`. The old head-open splice (vite-plugin-solid) put a script ahead of the authored head elements, where the hydration walk claimed it as the first walked child and drifted every positional claim in the head by one (metas claimed as title, title as link), warning in dev and silently drifting in production. The compiler also picks up the directive-DCE fix for type-only import remnants (solid-start #2273): pruning the last value specifier out of a mixed import now removes the whole declaration instead of leaving a bare server-module edge in the client bundle.
- 1c03436: Update dom-expressions to 0.50.0-next.40 — the published runtime for the freeze-gap public API this branch re-exports. The cookie codec lands as core platform-gap primitives (`serializeCookie`/`parseCookieHeader`, dependency-free percent-encoded round-trip; reads via `parseCookieHeader(event.request.headers.get("cookie"))`, writes via `event.response.headers.append("set-cookie", ...)`), with committed-stub write loudness (a post-commit `event.response` header write throws in dev, reports + no-ops in prod) and the multi-`Set-Cookie` portability guarantee (entry-by-entry `getSetCookie()` + append everywhere headers materialize, so multi-cookie responses survive Node/undici, workerd and Deno identically). The server-function handler's commit seam is public as `commitEventResponse(response, event?)` — the second of a handler's two exits, idempotent at handler edges because an already-committed stub passes the response through untouched. The serializer entry re-exports seroval's plugin-authoring API (`createPlugin`, `OpaqueReference`) from the runtime's own seroval instance so custom codec plugins are version-pinned by construction, and `RequestEvent.locals` is typed by the exported, module-augmentable `RequestEventLocals` interface. Also picks up the frames fixes: slot records wait for their `{$ref}` data args' arrival (async ref values compare by identity, so a re-sent pending ref re-suspends instead of freezing the previous value), rebind resets per-stream root affinity so a byte-identical shell still answers an address switch (#2977's stuck `isPending` re-arm), and the ambient hydration gather treats frame regions as opaque.
- 3b97432: Update dom-expressions to 0.50.0-next.41 — the published runtime for the DR-2/live-holes arc this branch builds on. The container tier lands (DR-2 case 3): reactive containers passed as slot args cross the slot border as their trace — an async iterable of a snapshot plus PatchOp batches — and materialize back into live read-only containers on the client, on both faces, with the `ContainerTracePlugin` riding the codec's default plugin set and its hooks living in a registered global so duplicated bundle copies share one protocol endpoint. Live markup holes reach the document face (Stage 4 producer half: one per-document engine, re-emissions on an eagerly-serialized `sc:live` record) and live attribute holes ship element-addressed via `data-lha` (Stage 3); document-face slot args get per-arg pending (a not-ready getter rides its own boundary instead of coarse-holding the occurrence) and mint-suppressed fill interiors, and scope-minting arg expressions latch instead of re-emitting (no duplicate projections, no never-ending responses). Server functions decouple the transport/codec from the codec-free registry surface (`server-functions/registry.js` + a late-bound RPC seam on `globalThis`), so an app with zero server functions stops shipping seroval and the fetch RPC client; results negotiate the JSON fast path with a lazily-loaded codec, and `isJSONSafe` survives cyclic and deeply nested values so negotiation failures stop masquerading as function errors (#566). Also picks up the serializer decode split (lazy readers load half the codec), Node16-CJS importable main-entry types, tree-shakable `ResponseEnvelope`, hydrating inserts keeping `current` honest about the DOM, and the streaming-SSR retry robustness fixes (branded retry wrappers ending O(N²) stack growth; real errors in retry passes fail the request, not the process).
- 57194d8: Update dom-expressions to 0.50.0-next.42 — the multi-root hydrate/islands fix. Pages that call `hydrate()` more than once (islands entry-clients, Astro-style one-render-per-island documents) hydrate correctly: each root re-installs its own captured registry/gather and re-arms `hydrating` across the deferred module-preload render instead of racing other roots on the shared live `sharedConfig`, and the root module map serializes renderId-scoped (`<renderId>_assets`, with a bare `_assets` fallback for the single-render islands shape) so per-island `renderToString` writes stop clobbering each other's preload maps. Whole-document renders are unchanged.
- 8d3e093: Update the bundled `dom-expressions`, `hyper-dom-expressions`, and `lit-dom-expressions` baseline to pick up the spread children caching fix, and add regression coverage for intrinsic spread children and `Dynamic component="div"` granularity.
- 433eae5: Add `runWithOwner` to rxcore shim to support callback refs from updated dom-expressions runtime
- b7e4f16: Keep the metadata of files and blobs sent to server functions with `enableRichArguments()`. A blob arrives as a `Blob` instead of a `File` named `blob`, an empty type stays empty instead of `application/octet-stream`, and a file keeps its exact name and its `lastModified`. The server still reads uploads from clients that send only the part index.
- 39411bd: Escape every `<` in `useHead` JSON script bodies as `\u003C`. JSON here means `importmap`, `speculationrules` and the JSON MIME types (`application/json`, `text/json`, any `+json` subtype such as `application/ld+json`). Only `</script` was rewritten before, so a JSON-LD value like `<!--<script>` put the HTML tokenizer in the double-escaped state, and the markup after the script became script text up to a later `</script>` or the end of the document. The escaped form parses back to the same JSON. The client writes and compares the same text, so hydration adopts the server's element instead of replacing it; a `</script>` inside JSON no longer causes that replacement either. Other scripts and data blocks keep their current body.
- 70a6180: `prepareRequest`'s return is validated instead of replacing the request init wholesale (#3174). A hook returning a fresh object — the natural way to write "add an auth header" — silently dropped the argument payload, the abort signal, and every protocol header, and the call still dispatched. A returned init that lost the transport headers (or is not an object) now fails the call at the call site naming the hook; deliberate body/signal replacement over a spread init remains in contract.
- 7f5f902: `merge()`/`omit()` views build their resolved key table on enumeration or once reads have paid for it, not on the first read; `ssrElement` walks a view's entries instead of asking for its table

  A `merge()`/`omit()` view over plain objects keeps a resolved table — every key mapped to the leaf that owns it — so a client `spread` rerunning its effect, or `Object.keys`/`{...props}`, is one lookup per key. Since the views became lazy (#3454) that table was built by the **first** per-key trap read as well. On the server that is the wrong trade: a component reads its merged props a few times, the element serializes them once, and the view is discarded, so a Kobalte-shaped component chain (`Dialog.Trigger` → `Button.Root` → `Polymorphic`) paid for a table per layer per element. Profiled under `renderToString`, a third of the time was in the table code (`mergeTable`, `tableSet`, `omitTable`) and the garbage it produced, plus `Array.prototype.concat` combining omit filters.
  - **Signals:** a per-key `get`/`has`/`getOwnPropertyDescriptor` answers by a source walk (last source first, one `in` each) until the view has been read 16 times — the break-even between a build (~60 ns per key of every leaf) and a walk (~20 ns per source) — and then builds the table as before, so a long-lived client view read on every reactive rerun is one lookup per read from its first few updates on. Enumeration (`ownKeys`, or a consumer asking `resolvedTable`) builds it outright, unchanged. An omit over one object never builds one. The read count lives in the table slot until it is decided, so a view carries no extra field. Combined omit filters are copied with `slice` + `push` instead of `concat` (2–3× cheaper once optimized, and — unlike a hand-written loop — no more expensive than the builtin in the interpreter and baseline tiers, which is what an instruction-count benchmark under Valgrind mostly runs).
  - **Web (SSR):** `ssrElement` no longer prefers a view's resolved table; it walks the view's entries the way it already walked the array form — an omit over a merge as its filtered leaf entries — so serializing an element builds no table at all. Attribute order is the same merged order (a key at the position of the last source that carries it).

  Same-process A/B on the tier-1 `polymorphic-chain` SSR bench (200 rows, `renderToString`): the chain form goes from 8.2× the compiled floor to 5.8×, chain-static from 7.7× to 5.6× (−27% wall-clock). At the signals layer the props-chain bench improves 5–17% on build, 6–14% on build+consume, and steady-state per-key reads on a prebuilt view are unchanged (the table is in use). The only slower band is a view read 16–20 times and never enumerated (+4–17% at depth 1–3, faster at depth 7), which is the transition the threshold is designed around.

  Tests: the table is undecided after a handful of reads on both a merge and an omit-over-merge, built after the 16th with identical answers before and after; enumeration builds it on a fresh view; a plain omit never builds one; a store-leaf view settles to "none" and keeps walking. SSR: a spread over an omit-over-merge and over a bare merge serializes the merged order and builds no table.

- bef6da9: Implement the `waitAsset` rxcore seam for client-side CSS reveal gating (dom-expressions `docs/client-css-reveal-gating.md`). During a transition or boundary reveal, the runtime's `useHead` warms a registered stylesheet as `rel="preload"` at discovery (overlapping the fetch with the data wait) and calls `waitAsset(loadPromise)` from the gating compute; the seam throws `NotReadyError` while the sheet is loading so the transition holds — content and its CSS reveal together, client parity with SSR streaming's `$dfs` gate. Loaded, errored, and cached sheets pass through without a wait. One detached async node per promise (WeakMap-shared across readers), created outside the calling compute so the retry it triggers can't dispose it and so it never consumes a hydration id from the calling owner chain.
- 0813a51: `commitEventResponse(response, event?)` is exported from the server entry (with a loud client-side mock, like the other server-only helpers) — handler-lifecycle plumbing completing the response-head choreography's two exits: page results leave through `createSSRResponse`, any other `Response` (a middleware early return, an API result) leaves through `commitEventResponse`; application middleware never calls it. It runs the same fold the server-function handler's responses take — cookies append entry-by-entry, other stub headers gap-fill (minus the protocol-owned family and body metadata on bodiless responses), status never — then commits the stub. Idempotent at handler edges: an already-committed stub (a page response from `createSSRResponse`) passes through untouched, so handlers apply it unconditionally after their middleware chain unwinds. `event` defaults to the ambient `getRequestEvent()`.
- 93fa11a: fix: `csstype` is declared by the packages whose published JSX types import it (#4922). `@solidjs/web` (#4923) and `@solidjs/h` now depend on it, and `solid-js`, whose types no longer use it, drops it.
- 7233451: Add `dynamicComponent`, the component-only sibling of `dynamic` (client and server entries). Same contract, semantics and hydration shape as `dynamic` — the two share one implementation — but its source type excludes tag names, and it never references the element runtime: `dynamic` must be able to render a tag, so one `dynamic` on a page retains `createElement`, `spread`, the prop-collection helpers and the SVG/MathML tables for everyone; `dynamicComponent` never does. It is the documented way to mount a server component (`dynamicComponent(() => getStory(id))`); a server-component page mounted through it sheds ≈ 2.2 KB brotli. `dynamic` is unchanged.
- 7182195: Move frames, server-functions, and serialization implementations into their subpath folders. Bind `@solidjs/h` and `@solidjs/html` directly to `@solidjs/web` instead of taking a runtime argument.
- 6b317b2: `@solidjs/web`'s published declarations no longer import `heldRead` from `solid-js`, which strips it from its own declarations. Any project with `skipLibCheck: false` got a type error from rc.22's `client.d.ts`. The seam now comes from `solid-js/internal`, which declares it. A new `skipLibCheck: false` type check over every `@solidjs/web` entry's published declarations catches a stripped import before release.
- 38a8b51: `httpHeader`/`httpStatus` retraction is declaration-exact instead of snapshot-restore: each response head keeps a ledger of live declarations per header (and for status), and disposing a scope removes only that scope's entry, replaying the survivors over the integration's base value in original write order. The write-time whole-field snapshot was only correct for LIFO disposal — when an earlier sibling SSR scope recovered while a later writer stayed live, restoring the earlier snapshot deleted the survivor's contribution (silently dropping e.g. a session `Set-Cookie`; same ordering hole for plain headers and `httpStatus`, #2984). Set-cookie ledgers stay entry-exact (`getSetCookie()` + re-append), and once a header's last declaration retracts its ledger is dropped so a later declaration re-reads a fresh base.
- da5646b: Server-function results negotiate a JSON fast path and the seroval codec
  loads lazily. The runtime's shared wire layer now late-loads the codec with a
  dynamic import the moment a Serialized body actually has to be encoded or
  decoded; since the server answers JSON-safe results (single-flight
  `{ value, data }` envelopes included) as plain JSON and void results
  body-less, a plain-data app's client bundle carries only the transport
  (~2.9 kB gz eager, down from ~7.3) and the codec arrives as a lazily-fetched
  chunk only when a rich value — a Date, a Map, a stream, a typed Error —
  appears on the wire. The packaging resolves that dynamic import to the public
  `@solidjs/web/serialization` entry (these single-file dists cannot
  code-split), so the app's bundler splits it at the package boundary and the
  lazily-loaded codec is the same module instance custom plugins are authored
  against.
- b7701b5: Nested subpath `package.json` files no longer declare `name`/`exports`, which shadowed the root exports map for `@solidjs/web/server-functions/client` under prefix-matching resolvers (Vite 8 / Rolldown, Node CJS). `@solidjs/web/server-functions/rich-args` now builds on Vite 8 without a `resolve.dedupe` workaround.
- adbdab3: Portal now participates in root-owned delegated events by registering outside-root mount points as listener containers for the owning render root.
- 234cfc9: `readShallow` (the compiler's one-layer tracked read of an object-valued `class`/`style`) reads a proxy's keys with `Reflect.ownKeys` directly — what `sourceKeys(value, SOURCE_PROXY)` resolves to by definition — instead of through `sourceKeys`, whose runtime kind argument kept the merge/omit view walkers of `@solidjs/signals` in every compiled page with a dynamic `class` or `style`, reached by nothing. Identical behaviour; −1,165 B minified / ≈ −350 B brotli on the compiled server-component page (a page with an element spread keeps the walkers through `spread()`).
- 0813a51: `event.locals` gets its typing augmentation point: `RequestEvent.locals` is typed by the exported, module-augmentable `RequestEventLocals` interface, replacing Start's ambient `App.RequestEventLocals` namespace (a plain exported interface, no global `App.*`). Augment `@solidjs/web` and the merge flows to `getRequestEvent()!.locals` everywhere the event surfaces — the main entry, `createRequestEvent`, the server-functions event — through one shared interface identity:

  ```ts
  declare module "@solidjs/web" {
    interface RequestEventLocals {
      user: User;
    }
  }
  ```

  The interface keeps the index signature the inline `Record` type had, so un-augmented code stays exactly as permissive as before (`event.locals.whatever = x` keeps typechecking); augmentation adds precision for the keys it names. The trade, matching Start's precedent: unaugmented keys read as `any` rather than erroring.

- 0813a51: `@solidjs/web/serialization` exports `createPlugin` and `OpaqueReference` — seroval's plugin-authoring API, re-exported from the runtime's own seroval instance so custom codec plugins are version-pinned by construction (a plugin built against your own `seroval` dependency edge would not fail the build; it would emit nodes the other end of the wire can't interpret — solid-start #1474). This closes the `@solidjs/start/serialization` gap for the Start retirement: author plugins from this subpath and feed them to the server-function `codec` option on both entries. `SerializerPlugin` is now generic (`SerializerPlugin<Value, Info>`; bare use unchanged), and the authoring surface is fully typed under `moduleResolution: "nodenext"` — the types are hand-declared against the pinned seroval line because seroval's own published d.ts degrade to `any` there. Deliberately excluded from Start's export list: seroval's granular context/`Plugin` type names — `createPlugin`'s generics carry the inference, and `SerializerPlugin` stays the one exported plugin type.
- 57611e8: The production server bundles build with `_DX_DEV_` replaced to false. The main server Rollup target (dist/server.js/.cjs — the only node/worker/deno artifact) was missing `replaceDev(false)`, and babel constant-folds the unreplaced truthy `"_DX_DEV_"` literal, so the shipped artifact permanently took the dev branch of every build-mode gate — most damaging the committed-stub header guard, which is spec'd to throw in dev but `console.error` + no-op in production: a post-commit header write from late async SSR work crashed a live production request instead of being reported and dropped (#2982). The frames server target had the same omission (dev-only useHead/insert warnings shipped in prod). Because the constant folding erases the `_DX_DEV_` marker whether or not the replace ran, the contract is pinned behaviorally by a new spec that imports the built dist/server.js directly, bypassing the suite's source aliasing.
- 8d66ae5: Server bundles that don't serialize no longer retain the serializer's plugin set. Five module-level statements that Rollup shakes but Rolldown (Vite) and esbuild keep are now side-effect free to every bundler: the frozen `DEFAULT_WEB_PLUGINS` array is `/* @__PURE__ */`-annotated, seroval `Feature` flags are read on use, the stub gap-fill header set is built on first use, the event-stream heartbeat's `new TextEncoder()` is annotated (and no longer built at import time by `dist/server.js`), and the flash-cookie matcher is a regex literal. A server bundle importing only `isServer` or `getRequestEvent` drops from ~11.7 KB to ~1.6 KB minified (seroval bundled; Rolldown), and `renderToString` bundles shed ~260–380 B. No behavior or API change.
- Updated dependencies [4b4c2cb]
- Updated dependencies [7b8fd28]
- Updated dependencies [a85c889]
- Updated dependencies [729a5e1]
- Updated dependencies [500d484]
- Updated dependencies [512fd5e]
- Updated dependencies [3d8a8a9]
- Updated dependencies [59dd11f]
- Updated dependencies [9015b12]
- Updated dependencies [fb2e43b]
- Updated dependencies [845b6bb]
- Updated dependencies [215de3b]
- Updated dependencies [df3f514]
- Updated dependencies [34c65b8]
- Updated dependencies [2a0da2f]
- Updated dependencies [8bf04ea]
- Updated dependencies [fd36d37]
- Updated dependencies [1a1e2f2]
- Updated dependencies [fd36d37]
- Updated dependencies [7c14e23]
- Updated dependencies [8d249c7]
- Updated dependencies [51ffcb9]
- Updated dependencies [427dc18]
- Updated dependencies [4b5272f]
- Updated dependencies [928ba28]
- Updated dependencies [5bef430]
- Updated dependencies [dea16f3]
- Updated dependencies [15dc3c6]
- Updated dependencies [b964dc7]
- Updated dependencies [76b11b2]
- Updated dependencies [23f7550]
- Updated dependencies [8b9c5bf]
- Updated dependencies [e841f8c]
- Updated dependencies [95ca987]
- Updated dependencies [46ab2dd]
- Updated dependencies [cf839ea]
- Updated dependencies [1b81476]
- Updated dependencies [0090fe3]
- Updated dependencies [c3e5e78]
- Updated dependencies [db8241c]
- Updated dependencies [43fae6e]
- Updated dependencies [d826cd3]
- Updated dependencies [ee94440]
- Updated dependencies [21b9784]
- Updated dependencies [a7c6b8e]
- Updated dependencies [56918c6]
- Updated dependencies [01ac18c]
- Updated dependencies [fd36d37]
- Updated dependencies [21ff8f8]
- Updated dependencies [f3accb3]
- Updated dependencies [3c1d512]
- Updated dependencies [9015b12]
- Updated dependencies [690228a]
- Updated dependencies [b8617ec]
- Updated dependencies [61bb177]
- Updated dependencies [c74365d]
- Updated dependencies [cc0396b]
- Updated dependencies [8923ac6]
- Updated dependencies [874c256]
- Updated dependencies [667a020]
- Updated dependencies [cdf4542]
- Updated dependencies [8402421]
- Updated dependencies [c6c415b]
- Updated dependencies [28d5289]
- Updated dependencies [178605c]
- Updated dependencies [17ec571]
- Updated dependencies [178605c]
- Updated dependencies [9a213bb]
- Updated dependencies [bd22ac8]
- Updated dependencies [db1fed6]
- Updated dependencies [711b557]
- Updated dependencies [74ea248]
- Updated dependencies [7599885]
- Updated dependencies [8187065]
- Updated dependencies [6717d35]
- Updated dependencies [c324d2c]
- Updated dependencies [f0c3692]
- Updated dependencies [b0c6e6a]
- Updated dependencies [6c8c956]
- Updated dependencies [d5aba4b]
- Updated dependencies [3ae0ca0]
- Updated dependencies [1a1e2f2]
- Updated dependencies [4a99c84]
- Updated dependencies [a2a5b6f]
- Updated dependencies [83aa07c]
- Updated dependencies [50a810b]
- Updated dependencies [0a7c278]
- Updated dependencies [3bcce84]
- Updated dependencies [df2ba6c]
- Updated dependencies [4afc662]
- Updated dependencies [f373683]
- Updated dependencies [6c8c956]
- Updated dependencies [1a1e2f2]
- Updated dependencies [0771dc8]
- Updated dependencies [53280e7]
- Updated dependencies [f5cf675]
- Updated dependencies [0f64d82]
- Updated dependencies [8f1d9d2]
- Updated dependencies [8f1d9d2]
- Updated dependencies [75ed5e9]
- Updated dependencies [c7f4403]
- Updated dependencies [0856fee]
- Updated dependencies [25fb7be]
- Updated dependencies [542ff6f]
- Updated dependencies [b460640]
- Updated dependencies [cb04b8e]
- Updated dependencies [284738e]
- Updated dependencies [3dbf12b]
- Updated dependencies [af97611]
- Updated dependencies [f8f992d]
- Updated dependencies [5869c94]
- Updated dependencies [8187065]
- Updated dependencies [03e2cca]
- Updated dependencies [8187065]
- Updated dependencies [23657d2]
- Updated dependencies [a37611e]
- Updated dependencies [a360ad0]
- Updated dependencies [2d64742]
- Updated dependencies [f658824]
- Updated dependencies [b0db6c9]
- Updated dependencies [47c0e6f]
- Updated dependencies [4cab248]
- Updated dependencies [3af4696]
- Updated dependencies [76cb1aa]
- Updated dependencies [39450e5]
- Updated dependencies [f083220]
- Updated dependencies [dc7b5c2]
- Updated dependencies [1122d74]
- Updated dependencies [cbd66e5]
- Updated dependencies [d9050a8]
- Updated dependencies [a10d33b]
- Updated dependencies [ae2bc9f]
- Updated dependencies [cf61b8e]
- Updated dependencies [ff5c321]
- Updated dependencies [681d6a5]
- Updated dependencies [f3da41e]
- Updated dependencies [7742b28]
- Updated dependencies [da84bd9]
- Updated dependencies [1c5cc7c]
- Updated dependencies [51f971b]
- Updated dependencies [b6a90f9]
- Updated dependencies [3242e50]
- Updated dependencies [3c68ab2]
- Updated dependencies [bbc5ac8]
- Updated dependencies [7f9bd7a]
- Updated dependencies [3424f9a]
- Updated dependencies [8ef7ece]
- Updated dependencies [98a7385]
- Updated dependencies [7742b28]
- Updated dependencies [8db4de8]
- Updated dependencies [f18780e]
- Updated dependencies [ed2079f]
- Updated dependencies [ba7560f]
- Updated dependencies [088f97e]
- Updated dependencies [ed60f05]
- Updated dependencies [4620612]
- Updated dependencies [ea7f892]
- Updated dependencies [62e7883]
- Updated dependencies [bbcce0a]
- Updated dependencies [2597a4a]
- Updated dependencies [5c961fa]
- Updated dependencies [a10cf1a]
- Updated dependencies [4a954e7]
- Updated dependencies [00c3f78]
- Updated dependencies [263be3f]
- Updated dependencies [b1b2f82]
- Updated dependencies [a79f974]
- Updated dependencies [8187065]
- Updated dependencies [a24a4de]
- Updated dependencies [157dfe2]
- Updated dependencies [51a1a49]
- Updated dependencies [4608539]
- Updated dependencies [c943c5c]
- Updated dependencies [f14e3e3]
- Updated dependencies [8b6c298]
- Updated dependencies [35b30a1]
- Updated dependencies [4f84cd5]
- Updated dependencies [5bc9080]
- Updated dependencies [b083833]
- Updated dependencies [c78ec9f]
- Updated dependencies [9788bad]
- Updated dependencies [59d84ba]
- Updated dependencies [0e8672a]
- Updated dependencies [7d985b6]
- Updated dependencies [e6177b4]
- Updated dependencies [8ef7ece]
- Updated dependencies [1833f14]
- Updated dependencies [25a5685]
- Updated dependencies [f41c6a4]
- Updated dependencies [17b0afb]
- Updated dependencies [4f14a34]
- Updated dependencies [c7bb2c8]
- Updated dependencies [8366208]
- Updated dependencies [bff4c21]
- Updated dependencies [f41c6a4]
- Updated dependencies [1458907]
- Updated dependencies [284738e]
- Updated dependencies [d46928f]
- Updated dependencies [a93a216]
- Updated dependencies [a60b288]
- Updated dependencies [cf92b55]
- Updated dependencies [d0e487b]
- Updated dependencies [9f27cdf]
- Updated dependencies [21fff6f]
- Updated dependencies [fd8b3df]
- Updated dependencies [66accfb]
- Updated dependencies [2645436]
- Updated dependencies [8858189]
- Updated dependencies [91e300a]
- Updated dependencies [d682022]
- Updated dependencies [009d3de]
- Updated dependencies [467ac97]
- Updated dependencies [40b05e1]
- Updated dependencies [40af691]
- Updated dependencies [1d3ec5d]
- Updated dependencies [1d3ec5d]
- Updated dependencies [3c1d512]
- Updated dependencies [3c1d512]
- Updated dependencies [3c1d512]
- Updated dependencies [1bcee91]
- Updated dependencies [47a217f]
- Updated dependencies [9d89df7]
- Updated dependencies [1d3ec5d]
- Updated dependencies [7233451]
- Updated dependencies [2c9fdd9]
- Updated dependencies [15b512f]
- Updated dependencies [c927463]
- Updated dependencies [b6071ba]
- Updated dependencies [3218b7a]
- Updated dependencies [4ba1731]
- Updated dependencies [00d1d5d]
- Updated dependencies [e0e4224]
- Updated dependencies [e0e4224]
- Updated dependencies [3154ed6]
- Updated dependencies [28f7bec]
- Updated dependencies [b68a907]
- Updated dependencies [b149cd2]
- Updated dependencies [60f2922]
- Updated dependencies [6c8c956]
- Updated dependencies [beb419e]
- Updated dependencies [fe1eb68]
- Updated dependencies [fb4e637]
- Updated dependencies [b298154]
- Updated dependencies [4404f9f]
- Updated dependencies [759a9b6]
- Updated dependencies [f14e4ec]
- Updated dependencies [7d21226]
- Updated dependencies [6c95f60]
- Updated dependencies [433eae5]
- Updated dependencies [56ca647]
- Updated dependencies [dbc5d00]
- Updated dependencies [fe3ab92]
- Updated dependencies [fe9ed90]
- Updated dependencies [5413c06]
- Updated dependencies [0c4bff7]
- Updated dependencies [4cc6113]
- Updated dependencies [6692a2c]
- Updated dependencies [eb31c86]
- Updated dependencies [80b4e8d]
- Updated dependencies [b1646a5]
- Updated dependencies [7c36f2b]
- Updated dependencies [0a49dd8]
- Updated dependencies [51d005a]
- Updated dependencies [c5da908]
- Updated dependencies [09e2d3b]
- Updated dependencies [7742b28]
- Updated dependencies [c50abb6]
- Updated dependencies [ec4483d]
- Updated dependencies [366da09]
- Updated dependencies [e345dc7]
- Updated dependencies [ffe0c1c]
- Updated dependencies [c9e1954]
- Updated dependencies [55779c0]
- Updated dependencies [84562fc]
- Updated dependencies [28fcc9b]
- Updated dependencies [913913a]
- Updated dependencies [ce8e46b]
- Updated dependencies [c320429]
- Updated dependencies [766ea30]
- Updated dependencies [f4d3c87]
- Updated dependencies [f7d5af6]
- Updated dependencies [e8d8403]
- Updated dependencies [899c2c4]
- Updated dependencies [c324d2c]
- Updated dependencies [12f15a2]
- Updated dependencies [3bd00d2]
- Updated dependencies [ad7d1f5]
- Updated dependencies [e3d5fed]
- Updated dependencies [dadeeeb]
- Updated dependencies [c324d2c]
- Updated dependencies [235173e]
- Updated dependencies [0bf5758]
- Updated dependencies [3ae9e92]
- Updated dependencies [0961d97]
- Updated dependencies [1807f7f]
- Updated dependencies [328580f]
- Updated dependencies [1d6c40f]
- Updated dependencies [384a631]
- Updated dependencies [e76279f]
- Updated dependencies [3ee92f3]
- Updated dependencies [0ef177e]
- Updated dependencies [8f1d9d2]
- Updated dependencies [8d249c7]
- Updated dependencies [8d249c7]
- Updated dependencies [d94d5c3]
- Updated dependencies [d0b9c91]
- Updated dependencies [8d1ba82]
- Updated dependencies [c4fad7a]
- Updated dependencies [3e48a75]
- Updated dependencies [1a1a5d4]
- Updated dependencies [fd36d37]
- Updated dependencies [fd36d37]
- Updated dependencies [fd36d37]
- Updated dependencies [757d1eb]
- Updated dependencies
- Updated dependencies [32b4294]
- Updated dependencies [8d249c7]
- Updated dependencies [1f9d41a]
- Updated dependencies [25935fe]
- Updated dependencies [5f29f14]
- Updated dependencies [1b94264]
- Updated dependencies [da59aea]
- Updated dependencies [d2529e3]
- Updated dependencies [04b5b7f]
- Updated dependencies [9c917ea]
- Updated dependencies [7230c08]
- Updated dependencies [85aa54f]
- Updated dependencies [000da61]
- Updated dependencies [3eed9c1]
- Updated dependencies [0d4c5e0]
- Updated dependencies [974506c]
- Updated dependencies [e77087a]
- Updated dependencies [9015b12]
- Updated dependencies [3f36f77]
- Updated dependencies [a39415c]
- Updated dependencies [bd563d0]
- Updated dependencies [e855fcb]
- Updated dependencies [2e4a924]
- Updated dependencies [52255dc]
- Updated dependencies [6fec663]
- Updated dependencies [d601119]
- Updated dependencies [80b4e8d]
- Updated dependencies [ac5159a]
- Updated dependencies [284738e]
- Updated dependencies [433eae5]
- Updated dependencies [5086c21]
- Updated dependencies [dd53561]
- Updated dependencies [2a7c6a5]
- Updated dependencies [6d6f03f]
- Updated dependencies [41fdf96]
- Updated dependencies [536dec5]
- Updated dependencies [9b4dd76]
- Updated dependencies [8cfa272]
- Updated dependencies [ac0067a]
- Updated dependencies [159d204]
- Updated dependencies [6a87fb2]
- Updated dependencies [ac0067a]
- Updated dependencies [eb4e019]
- Updated dependencies [de1c8b5]
- Updated dependencies [8d249c7]
- Updated dependencies [c74106f]
- Updated dependencies [dfb31ed]
- Updated dependencies [b749474]
- Updated dependencies [4645cff]
- Updated dependencies [0f6a978]
- Updated dependencies [e0e4224]
- Updated dependencies [bd95616]
- Updated dependencies [87a3862]
- Updated dependencies [61a114c]
- Updated dependencies [11beaf4]
- Updated dependencies [234cfc9]
- Updated dependencies [80ff52e]
- Updated dependencies [0d8347a]
- Updated dependencies [7623ce1]
- Updated dependencies [9ac1481]
- Updated dependencies [56858e7]
- Updated dependencies [f4b0956]
- Updated dependencies [3fd0499]
- Updated dependencies [ccf2cb5]
- Updated dependencies [af94f67]
- Updated dependencies [da1f7bf]
- Updated dependencies [8a380d0]
- Updated dependencies [0205756]
- Updated dependencies [a61c929]
- Updated dependencies [1561c7e]
- Updated dependencies [e87d694]
- Updated dependencies [38e0c49]
- Updated dependencies [1f558e5]
- Updated dependencies [84353de]
- Updated dependencies [aece1d4]
- Updated dependencies [01e3a57]
- Updated dependencies [3e3c875]
- Updated dependencies [254daf8]
- Updated dependencies [75eebc2]
- Updated dependencies [3d8a8a9]
- Updated dependencies [b8c4534]
- Updated dependencies [3d8a8a9]
- Updated dependencies [4e730a9]
- Updated dependencies [5426ffb]
- Updated dependencies [63560a1]
- Updated dependencies [34287d8]
- Updated dependencies [9b883e0]
- Updated dependencies [098876d]
- Updated dependencies [c8c5eb1]
- Updated dependencies [231a3d8]
- Updated dependencies [d966729]
- Updated dependencies [a405039]
- Updated dependencies [af1c71e]
- Updated dependencies [20204ec]
- Updated dependencies [7742b28]
- Updated dependencies [7addcc6]
- Updated dependencies [4ff6580]
- Updated dependencies [568ed6f]
- Updated dependencies [75eebc2]
- Updated dependencies [4e67d45]
- Updated dependencies [56a982c]
- Updated dependencies [234cfc9]
- Updated dependencies [8a6de0f]
- Updated dependencies [d1e6e29]
- Updated dependencies [8187065]
- Updated dependencies [8511fc1]
- Updated dependencies [26ea296]
- Updated dependencies [80b4e8d]
- Updated dependencies [d037842]
- Updated dependencies [a4c833d]
- Updated dependencies [84c80f9]
- Updated dependencies [ab5f83c]
- Updated dependencies [87934c1]
- Updated dependencies [5d57e12]
- Updated dependencies [d7f95bb]
- Updated dependencies [99d9821]
- Updated dependencies [381d895]
- Updated dependencies [07471da]
- Updated dependencies [6cca8b5]
- Updated dependencies [2c9fdd9]
- Updated dependencies [6c8c956]
- Updated dependencies [0c02d42]
- Updated dependencies [eb3d699]
- Updated dependencies [fbbd7e3]
- Updated dependencies [f6a3540]
- Updated dependencies [8ca127d]
- Updated dependencies [93ea8a1]
- Updated dependencies [c3fa949]
- Updated dependencies [6b4af47]
- Updated dependencies [2922dbb]
- Updated dependencies [53dcb14]
- Updated dependencies [dea16f3]
- Updated dependencies [93fa11a]
- Updated dependencies [6b317b2]
  - solid-js@2.0.0

## 2.0.0-rc.23

### Patch Changes

- cdf4542: fix(web): only a server function call made inside an action gets the default revalidation (#4913)

  A non-GET call made while an action body runs (a core `action`, or a router `formAction`) is a mutation: it asks for single-flight collection, and its response reaches the flight consumers even with nothing folded, so a router revalidates every query. A call made anywhere else, such as a query's fetcher, no longer does, which stops the refetch loop that started in rc.22. Explicit `X-Revalidate` keys and redirects still reach the consumers wherever the call was made.

- 7302320: A server function called with one argument whose encoding has no bytes (`''`, an empty `URLSearchParams`, `Blob`, `ArrayBuffer` or `Uint8Array`) receives that value when the host passes the request on with no body, as Node adapters do for `Content-Length: 0` (#4939). The format tag says one argument was sent, so the server decodes it from the empty body. Before, the call ran with no arguments: `echo('')` ran as `echo(undefined)`. An untagged empty POST is still a zero-argument call.
- 6c7f186: A reactive spread that evaluates to a falsy value (`{...(cond() && { k: 1 })}`) contributes no props, as `{}` does, on components and elements, on the client and the server (#4937). Since rc.9 it threw `Cannot use 'in' operator … in false` and halted reactivity: function sources were only checked for nullish values.
- eb31c86: Fix the reactivity bugs in Milo's `lean.test.ts` repros (21 of 25; the other four stay pinned as open questions or as rulings not built yet):
  - Sync glitches: a stale CHECK no longer stops the next flush's marking (S0). A memo that reads its own child sees the updated value (S1). A queued child moves with its owner and no longer runs before the owner that disposes it (S3). Height adjustment no longer requeues an owner that reads its child (S2). A pass's owned write to a signal it just read is a missed wake (S4, F-10).
  - A tick that nets back to its starting value (D-8) no longer asks async readers a new question. A pass that read only committed values asks the committed question again, which is a quiet re-ask (F-9, K1/K1b). `refresh()` no longer launders a held new question (K4).
  - `latest()` keeps showing a held error, or a held first answer, while the next question is in flight (D-22, D-41; T2, K3).
  - A write lands while an `<Errored>` shows its fallback over a pending read (F-3, F-12; E1).
  - A hold's commit lands each async node on the answer to its own question, and a user effect waits for the end of the hold: a run owed for a superseded pass is dropped (F-1, F-2; T1).

  Size offsets: `solid-js` exports `createRoot`, `createSignal` and `createRenderEffect` as live bindings that `enableHydration()` reassigns, instead of wrappers that spread their arguments into the hydrated or core function. A client-only app calls the core function directly.

- 0f6a978: `seroval` and `seroval-plugins` now depend on `^1.8.0` instead of the exact `1.7.0` pin, so apps can share one seroval copy with other packages on 1.8.
- bed865a: An SSR document a shared cache may store (`Cache-Control` with `public` or `s-maxage`, or a storable `CDN-Cache-Control`) no longer tells the browser the request's trace: no `<meta name="traceparent">` in the shell head and no trace entry in `Server-Timing` (#4938). The cache replays one response to every viewer, so each browser attached its spans to the request that filled the cache, and the per-request meta tag changed the body on every render, which defeated `ETag` revalidation. The decision reads the response head when the shell head is written, so an `httpHeader("Cache-Control", …)` set while the shell renders counts. Server-function reads already worked this way (#3985). `getTraceContext()` is unchanged.
- 93fa11a: fix: `csstype` is declared by the packages whose published JSX types import it (#4922). `@solidjs/web` (#4923) and `@solidjs/h` now depend on it, and `solid-js`, whose types no longer use it, drops it.
- 6b317b2: `@solidjs/web`'s published declarations no longer import `heldRead` from `solid-js`, which strips it from its own declarations. Any project with `skipLibCheck: false` got a type error from rc.22's `client.d.ts`. The seam now comes from `solid-js/internal`, which declares it. A new `skipLibCheck: false` type check over every `@solidjs/web` entry's published declarations catches a stripped import before release.
- Updated dependencies [cdf4542]
- Updated dependencies [eb31c86]
- Updated dependencies [0f6a978]
- Updated dependencies [93fa11a]
- Updated dependencies [6b317b2]
  - solid-js@2.0.0-rc.23

## 2.0.0-rc.22

### Patch Changes

- 366c0eb: `renderToStream().pipe()` no longer throws `buffer.flush is not a function` when the render is abandoned from inside its first write (#4745). With a shell of 16384 characters or more, a pre-flush redirect in `createSSRResponse`, a sink whose `write` throws or a `signal` aborted from inside that write left `pipe` flushing a buffer that had no `flush`, and the unhandled rejection ended the process under Node's default handling.
- 90d1a51: A viewer that joins a running `broadcast` is sent each live range once, as it shows now. Its snapshot used to carry the frame as it first rendered and then every changed hole whole again, so a late joiner downloaded a big live table twice (about 600 ms to join a 2,000-row table, now about 120 ms).
- 3ce08e9: A string `class` value no longer stores a property on the element when it is rendered on the client. `className()` cleared its applied-classes snapshot with `node._$classes = undefined` before every string write, which added an own property to each element the first time its class was set, even though only an object `class` value ever fills that snapshot. It now clears the snapshot only when one exists. Mounting 1,000 table rows with six string class bindings each allocates about 118 KB less (1,793 KB to 1,675 KB), and a uibench tree render is 5 to 10% faster. Behavior is unchanged. The hydrating path still seeds the snapshot as before.
- 1212095: Serializing a value that holds a cycle no longer copies the parts of it that have nothing to replace. An object an async memo answered with and a store also held stayed one object in the hydration data only when the store had no cycle; with one, the client got two copies (#4846).
- 8506dbf: fix(web): a `deferStream` source that rejects on the server hydrates as a rejection, so `reset()` refetches it on the client (#4747)
- bd38a8f: Delegated events no longer keep an unmounted component alive through `currentTarget`. Event delegation simulated `currentTarget` with a getter created for each event, and V8 can keep the first such getter in the shape every event of that type shares, along with the event, its target and the component around it. `currentTarget` is now set as a plain value when a delegated handler runs.
- c927463: fix(web): `useHead` tags of content behind a boundary's fallback are withdrawn while the fallback shows (an `<Errored>` keeps its content alive for `reset()`, so the error page kept the failed page's title) and come back when the content reveals (#4873)
- 4ba1731: A controlled input no longer loses typed text when its signal write is held (an async derivation of it is pending) and another binding in the same template re-runs, such as a sibling `isPending` class flipping: a stateful DOM prop (`value`, `checked`, …) in a grouped effect or a spread skips an unchanged write while the effect is a stale reader of an open hold, and the hold's landing writes the bound value (#4872). Outside a hold every run still writes (#2016, #4186).
- 803d269: feat(web): dev warns `INVALID_HTML_NESTING` when hydration claims an element the browser's HTML parser moved out of its parent (invalid nesting across a component boundary: `<div>` in `<p>`, `<a>` in `<a>`, `<tr>` straight in `<table>`); the key-miss warning for a `<form>` names a form nested in a form (#4875)
- 54456c9: A live server component's attribute whose value is still pending at the top of the render (no `<Loading>` around it) no longer writes the live-hole comment markers inside the tag or the attribute value (`<div<!--lh:1--> style="…"<!--lh:/1-->>`), which broke the element. The element keeps its attribute address, and the binding registers once the tag's pending values resolve, so later values update the attribute as an `attr` op.
- c50abb6: A `dynamic` mount of a live server component that switches arguments and comes back to its first call (a windowed view scrolling back to the slice the page was served with) shows that call again. The equals gate compared the incoming binding with the one the memo holds, which is the first resolution's, so the way back read as "nothing changed" and the mount stayed on the other address.

  A live connection cancelled before its body's `start` arrived now reads as a death, and the loop reconnects. A remount replaying a warm store gives up on a row-op record by cancelling the new connection so the resume re-sends the hole whole; with nothing open yet, the end read as a completion and the mount was left with no live connection.

- f675c66: fix(web): a server function mutation with nothing folded and no metadata still reaches every flight consumer, so a router revalidates after a direct call or a core `action` (#4883)
- 5a05b21: A disposed `Portal` no longer stays reachable through a live node of the same shape: every portal node shares one `_$host` getter that reads the slot's accessor from the node (#4852).
- 246a491: `insert` no longer carries the portal host tagging in a bundle that renders no `<Portal>`: Portal installs it on first use. A hand-written `insert(..., { host })` outside Portal now needs `installHostTagging()` first.
- 32b4294: Fail renderToStream when the default serializer reports a synchronous error before the first flush, matching asynchronous failures. No HTML is sent, onCompleteAll is skipped, and createSSRResponse returns 500 when consuming the stream. An error an `<Errored>` contained does not fail the render when it cannot be serialized: its record and the rejection of its source, deferStream or streamed, are sent as a plain Error with its message, the fallback stays, and the error hook hears the failure once. A rejection nothing contained still fails the render.
- 218fe4a: The DOM list reconciler no longer throws `NotFoundError` when user code moved a list node past the end of its list and the same update removes or replaces that node. The append step used the node after the list as its anchor even after the pass had taken it out of the parent; it now falls back to the marker, or the end of the parent.
- dfb1812: The DOM list reconciler does less work for common small edits. A node moved from one end of a list to the other takes one DOM move, a list whose nodes did not change returns before reading the parent, and the window map is an index stamp on the new nodes instead of a `Map`. On the Octane board js-framework's reorder operations take about 20% less time and a text hole beside sibling nodes updates about 13% faster. Bundles with the web runtime are 33 bytes smaller minified.
- b38d592: List reconciliation moves every connected node with `Element.moveBefore()` where the browser has it, not only the node holding focus, and no longer uses `replaceChild()` there. Moved rows stay connected, so focus and other node state survive any reorder, and a reorder places nodes instead of detaching and reattaching them: dbmon's 1,000-row sort drops from ~2.0 ms to ~0.75 ms, and shuffles and reverses get 3–7% faster. The per-pass `document.activeElement` read is gone. New nodes and browsers without `moveBefore()` keep `insertBefore()` as before.
- 9c917ea: A ref callback that reads a sync memo on a row mounted while an async memo is in flight no longer leaves that update held forever (#4767). Refs run in the attribute effect's commit half with no owner; a memo born into the hold has only a staged value, and an ownerless read of it threw `NotReadyError` (A19 exception 1), which errored the effect mid-hold so the transaction never landed. `runRefCallback` now marks the read, and `serve` returns the staged value only when the ref's creating pass was born into that memo's hold (F-7); production `ref()` always goes through `runRefCallback` so the mark is present outside dev too.
- 7230c08: A ref callback (`ref={el => …}`) now runs the way a render effect's callback runs at creation (#4761). It is untracked and runs in the context of the pass that creates the element, so its reads see what that pass is building. Before, it ran with no owner, so its reads were outside reads that saw the screen before the pass committed. A non-keyed `<Show>`/`<Match>` branch that an optimistic write had hidden could not come back: its ref read the narrowed accessor, got the old falsy condition, and threw a stale read that halted the app.

  A ref still owns nothing. In dev, creating a memo, effect or root inside it throws `PRIMITIVE_IN_EFFECT_CALLBACK`, and `onCleanup` inside it throws `CLEANUP_IN_FORBIDDEN_SCOPE`. Set those up in the factory that returns the ref, which runs in the component body. Writes, `refresh`, action calls and `onFlush` stay allowed in a ref, as in an effect callback.

- c8c5eb1: Server rendering only treats nodes the runtime made as finished markup. `ssr()`, `ssrElement()` and the frames sink now stamp their nodes with the `Symbol.for("solid.ssrNode")` symbol (as `$`, a value no data can hold), and every insert position checks it instead of the object's shape. A plain object with a `t` key (or `t`, `h` and `p`), such as one parsed from JSON, is data: it renders nothing and gets the dev warning UNRECOGNIZED_INSERT_VALUE, like any other plain object. The async-memo landing check (ASYNC_MEMO_ELEMENT) uses the same brand, so such data now serializes like other data instead of being refused. Server only; no client bytes.
- eabc4c5: A bound `<select value>` marks its matching `<option selected>` while the server renders, not in a pass over the finished html (#4891). The old pass was switched on for the whole process by a module-scope `ssrSelectValues()` call in any module that had a bound select, so every render after it scanned its full html and every streamed fragment, even with no select in it. Both compilers now read the select's value once ahead of its children (`ssrSelect`) and keep it on a transparent owner the select's children render under (`ssrIn`). Each compiled server `<option>` asks `ssrOption` whether it is selected. Options a `<For>`, a component or a later async pass renders inside the select are matched too, and a select whose options stream in after a `<Loading>` inside it is no longer left unmarked. `ssrSelectValues` and `resolveSSRSelectValues` are removed. A multiple select's bound value is matched as the client assigns it, entry by entry from an array, with no comma split. An option whose text content is markup (no `value` attribute) is not matched.
- 8a6de0f: Dev builds now warn with `STRICT_READ_UNTRACKED` (#1742) when an element's event handler expression reads reactive state, e.g. `onClick={selected() ? a : b}` or a `props.onClick` the parent passed a reactive expression. A handler is bound once, where its element is created, so such a read is not meant to be reactive; the warning says to read the value inside the handler function instead. A pending async read there throws `PENDING_ASYNC_UNTRACKED_READ`, as in a component body. The read still tracks, so dev re-mounts on a change exactly as production does.

  Production output is unchanged byte for byte. In dev DOM output both compilers wrap each handler expression that can read reactive state (anything but an identifier, an inline function or a literal), including the `[handler, data]` form's bound values on delegated events, in a new `strictHandler(() => expr)` helper from `@solidjs/web`. It reads `expr` through `strictReadTracked`, a dev-only strict-read window that keeps tracking (internal, from `@solidjs/signals` via `solid-js`). No production-compiled module imports either, so they tree-shake away.

- 7b405e9: Add `setTrustedTypesPolicy(policy)`, so Solid renders on pages that enforce `require-trusted-types-for 'script'`. The app passes a Trusted Types policy it created, and the runtime assigns the `TrustedHTML` that policy returns, for compiled template markup, for the server HTML the frames client parses, and for the `html` tagged template's text decoding. On the server it is a no-op, so an isomorphic entry can call it. Nothing changes for apps that do not call it.
- b3731b0: A text value that shares its parent with other children (`<p>Count: {n()}</p>`) no longer reads the text node's `.data` before each write. The node remembers the last value written and later updates compare against that, which takes a signal-driven text update from about 0.59 µs to about 0.35 µs. The first write to a node still compares with the DOM. One behavior difference: if something outside Solid rewrites such a text node and the value then re-evaluates to what Solid last wrote, the text is no longer written back.
- Updated dependencies [cf839ea]
- Updated dependencies [8858189]
- Updated dependencies [c927463]
- Updated dependencies [4ba1731]
- Updated dependencies [c50abb6]
- Updated dependencies [e76279f]
- Updated dependencies [32b4294]
- Updated dependencies [9c917ea]
- Updated dependencies [7230c08]
- Updated dependencies [c8c5eb1]
- Updated dependencies [231a3d8]
- Updated dependencies [8a6de0f]
  - solid-js@2.0.0-rc.22

## 2.0.0-rc.21

### Patch Changes

- 32163a9: A stylesheet released while it is still loading no longer hangs a gate that warmed it again inside the removal grace. The release schedules the element's removal 100 ms later; a mount in between (a `useHead` stylesheet under `<Loading>`) warmed the same registry entry and waited on that element's load, and the removal took the element out before it loaded. A removed link fires neither load nor error, so the boundary stayed on its fallback. The removal now settles a pending load the way an error does, and the gate warms the sheet again on a new element and waits on that one.
- bb51da6: `AssetManifest` admits a manifest that sets `_base` (#4502). It was `Record<string, Entry> & { _base?: string }`, and since `_base` also falls under the string index signature it had to be an entry too, so a manifest literal with `_base: "/"` did not type-check. The index signature now carries entries, metadata strings (`_base`, and any an integration stamps, such as the vite plugin's `_entry`) and `undefined`, so a read by key is an entry once narrowed (`typeof entry === "object"`). The server renderer narrows the same way: a metadata key enumerated while registering entry assets, or asked for by `resolveAssets`, is skipped instead of throwing.
- 3c47d06: A broadcast live read with a plain form query (`?room=a`, no `?args=`) is now keyed by that query, so viewers of different queries no longer share one source.
- 61bb177: `createOwner` leaves solid-js's public types: it is typed only through `solid-js/internal`, like the boundary primitives behind `Errored`, `Loading` and `Reveal` (#3709). It stays a runtime export for the renderers. Solid 1.x had no `createOwner`, and application code that used it in an RC should host a scope with `createRoot()` (its `dispose` argument can be passed around as a plain function) and re-enter one with `runWithOwner()`. A detached `owner.dispose` keeps throwing, since it is a method and not part of the public API (#4444).
- 62745f6: Shrink the compiled and hand-written floors: the dependent walks, dependency clearing, status writes, effect-run queueing, flatten's thunk walk and the delegated-event parent hop share their code (no behavior change).
- 551ef0d: An awaited `renderToStream()` that re-pulls root holes — as happens when a `lazy()` component's first load is shared across concurrent renders — now restores the render's `sharedConfig.context` first, the same restore the streamed path already performs in `doShell`. Without it the resumed render body runs under whichever concurrent render set the global last, so an async memo created there records into (and adopts from) another render's slot store and concurrent requests can read each other's values (#4595).
- 6b6b4da: Server-rendered `<link rel="modulepreload">` hints for modules outside the entry's static import closure (lazy and route chunks, and modules registered later through `registerAsset("module")`, streamed hints included) now carry `fetchpriority="low"`, so they yield bandwidth to the modules hydration waits on. The entry's static imports and modulepreload links written through the head API keep their default priority. `renderToString` and `renderToStream` take `lowPriorityPreloads: false` to turn the hint off. In an rc.15 app (Tailwind, five entry imports, four route chunks) patched the same way, Chrome under Lighthouse's devtools throttling hydrated about 310 ms sooner with an unchanged first paint.
- 3c47d06: A no-JS form post answered by `respond(value, { headers })`, returned or thrown, now keeps the envelope's `Set-Cookie` headers on the redirect.
- b656418: A direct server-function call no longer enters the request scope or copies property descriptors for each plain object and array in its result. The walk that binds deferred bodies now skips `bindDeferredBody`'s scoped promise probe for a plain object or array that has no own iterator or `Symbol.toStringTag` hook, reads each slot's descriptor on its own, and allocates a frame only for a container whose slots hold an object. Descriptors are still snapshotted before any authored code can run. A call returning 1,000 plain rows walks in 0.11 ms instead of 0.55 ms.
- 6262453: The server `ssrElement` joins a compiled dynamic child in place. The compiler emits a spread element's dynamic child as `() => scope(() => expr)`, and `ssrScope` returns a function in both modes, so after `ssrElement`'s one call the child was still a function and every such element fell to `resolveSSRNode` plus `ssr()`'s hole loop. Outside a live-hole render, `ssrElement` now calls the scope's evaluator once more, as `resolveSSRNode` would, and joins a string or number result directly. Other values resolve nested as before, and a suspension becomes the same async hole through a shared `pushSSRAsyncHole`. Server output is byte-identical. On a prod build, `spread-static-tail` renders 7–14% faster (500 rows).
- 5ae39fc: Fail `renderToStream` when an asynchronous value cannot be serialized after its key was handed to the default serializer, if that happens before the first flush (an awaited render, or before the shell went out). The render tears down without calling `onCompleteAll` and nothing is sent (#4647). Synchronous serialization failures and custom serializers keep their existing behavior.
- ccfc7ea: Aborting `renderToStream`'s `signal` now settles and ends every streaming consumer. Before, the promise from `pipeTo` could stay pending forever after an abort, the `readable` view and a `createSSRResponse` body never closed, and a `pipe` sink was never ended, which kept the request alive. Now nothing more is written and each surface ends cleanly, as a close and not an error, since the bytes already sent stay sent: `pipe` ends its sink, `pipeTo` closes its writable and resolves without rejecting, and `readable` closes. `createSSRResponse` ends its `200` body after the shell and still resolves with a bodyless `500` before it. `onError` and `onCompleteAll` are not called. The awaited form rejects with `signal.reason` (see the companion changeset) (#4646).
- ccfc7ea: Reject `renderToStream` thenable consumers with `signal.reason` when its `signal` aborts, including consumers registered after cancellation. Render failures still resolve with the available HTML.
- 5ae39fc: `renderToStream`: an async value that resolves to something the serializer cannot handle after the first flush (midstream) now rejects its key on the client instead of leaving it pending forever (#4647) — and with it every promise or async iterable inside the value that already went out (a nested promise, an async iterable's later items), and every other key on the same value. The failure is still reported as `{ kind: "render", handling: "serialize" }` and the render completes; the payload settles the key's promise with an error that says it is a serialization failure and names the key (the failure's own text stays on the server). The hydrating read throws into the nearest `<Errored>`, whose fallback replaces the server-rendered content until `reset()` or an input change reruns the computation as a client fetch. With no `<Errored>` above, it is uncaught like any rejected key. Before the first flush the render fails instead (see the other changeset).
- b7e4f16: Keep the metadata of files and blobs sent to server functions with `enableRichArguments()`. A blob arrives as a `Blob` instead of a `File` named `blob`, an empty type stays empty instead of `application/octet-stream`, and a file keeps its exact name and its `lastModified`. The server still reads uploads from clients that send only the part index.
- Updated dependencies [46ab2dd]
- Updated dependencies [61bb177]
- Updated dependencies [25fb7be]
- Updated dependencies [0d4c5e0]
- Updated dependencies [84353de]
- Updated dependencies [99d9821]
  - solid-js@2.0.0-rc.21

## 2.0.0-rc.20

### Patch Changes

- 122797e: A direct server-function call no longer copies every plain object and array in its result. The carrier walk that binds deferred bodies to the call's request scope now builds a container's shallow-rebuilt shell only when a value inside it is bound or a cycle reaches it. Before, it built one for every container up front and discarded it when nothing changed. A call returning 1,000 plain rows walks in 0.56 ms instead of 0.91 ms.
- 56eb192: A hydrating client that boots mid-stream shows a `<Loading>`'s streamed content once when the boundary's fallback was a bare string (#4374). The hole holding the fallback kept it as a raw string, which tracks no node, so the hole never noticed that the fragment had swapped in and reconciled against a fallback it no longer had: a text node of the server's content stayed beside the client's copy (a nested `<Errored>`'s fallback drawn twice, text after an element repeated), or was replaced instead of adopted. While hydrating, a hole holding a raw string now re-claims its region, as it does when the nodes it tracks are gone.
- Updated dependencies [178605c]
- Updated dependencies [17ec571]
- Updated dependencies [178605c]
- Updated dependencies [df2ba6c]
- Updated dependencies [c7f4403]
- Updated dependencies [ffe0c1c]
- Updated dependencies [bd95616]
- Updated dependencies [38e0c49]
- Updated dependencies [1f558e5]
- Updated dependencies [56a982c]
- Updated dependencies [5d57e12]
  - solid-js@2.0.0-rc.20

## 2.0.0-rc.19

### Patch Changes

- 2c9fdd9: A streamed boundary that fails on the server can leave nested reads still pending. The server abandons those reads, and their records used to settle as `undefined`, which the client's fresh render of the failed fragment would then adopt as the server's answer. The server now unregisters abandoned records, so those reads compute on the client. The fresh render also spends an id on each element's hydration key, as the server did, so its reads line up with the server's records by id.
- 2a0da2f: fix(web): refuse an async memo that resolves to an element (#4242)

  On the server, an async memo (or async iterable source) whose value is rendered output — JSX, a component's result, a `<Loading>`/`<Errored>` boundary — can no longer reach the hydration serializer. A boundary's output failed in seroval, so its record never resolved and the hydrating client waited on the memo forever (streamed, the boundary reverted to its fallback); a template object crossed as data, duplicating the markup, and streamed the client could not insert it (`UNRECOGNIZED_INSERT_VALUE`). The memo now rejects where its value lands, with the new diagnostic `ASYNC_MEMO_ELEMENT` (recorded on the observe channel; the dev message says what to do instead, other tiers carry the code), and its boundary contains the error like any render error: the nearest `<Errored>` renders its fallback and the client hydrates it; with none, the `<Loading>` fragment rejects and the client renders the subtree. Return data from the async memo and render the JSX from it. Ordinary data is never refused (only plain objects in the SSR template shape, boundary outputs and fragment arrays holding them count as rendered output), and content that never hydrates (`<NoHydration>`) is untouched.

  Also, a fragment failing while a boundary registered under an undefined key (one created inside an async memo's continuation) is pending no longer fails the whole request in `renderToStream`.

- 76e9094: Delegated dispatch removes its `currentTarget` and `target` overrides from the native event when its walk ends. Native listeners that run later in the same dispatch, such as ones on `document`, `window` or an element above the render root, read their own `currentTarget` again instead of the last node Solid visited.
- f5cf675: An `<Errored>` around a `<Loading>` whose async read fails during a streamed render now shows its fallback in the server HTML outside server components too, and the client adopts it. Before, the boundary's HTML was empty until hydration (neither the loading nor the error fallback), and the hydrating client rendered the failed boundary from scratch: it asked again and showed the loading fallback. Now, when the `<Loading>` is all of the `<Errored>`'s content, the server draws the error fallback in its place (in the shell, or in the streamed fragment after the shell) and serializes the error at the `<Errored>`, so a client that hydrates after the failure arrived claims that markup and adopts its data without asking again, and recovers when the content's inputs change, as for any hydrated failure (#4273). A client that hydrated before the failure arrived renders it once, with nothing of the server's swap left beside it. With markup between the two boundaries the server still leaves the position blank and the client renders the failure (#4287).
- 542ff6f: An `<Errored>` whose fallback reads async data, around a `<Loading>` that fails after the shell, now streams its fallback once that data is ready, and a client hydrating after it arrived claims it. Before, the failure landed while the fallback's read was still pending, so the server had no markup for it. On its own, the boundary swapped to a blank and the client rendered the failure itself, asking for the failed read again. Inside an outer `<Loading>` still pending, the outer fragment arrived with the Errored region blank, and the client hydrated against the blank with warnings and showed nothing there. Now the failure waits for the fallback, as a swap to a fallback waits for the fallback to be ready: the loading placeholder stays until the finished fallback replaces it (carried by the outer fragment when that is still pending), and the error is serialized with it (#4306).
- 2f7dc84: First mounts of a multi-node insert skip `reconcileArrays`' diff setup (spa-navigation mounts ~3%). The once-per-pass focus read from #4261 still applies, so a focused node arriving from another list keeps its focus.
- 2c9fdd9: A boundary whose server render failed is rendered fresh on the client while adopting the server's records. Inside that render, a `<Dynamic>` tag now creates its element instead of throwing a hydration mismatch, and a `<Portal>` mounts. Hydration also completes when the adopted error has no client boundary to catch it.
- e0e4224: A client hydrating mid-stream no longer asks again for an async read whose server answer was an error, nor flashes back to the `<Loading>` fallback after the failure showed (#4287, #4306). The content of a hydrated failure (a hydrated `<Errored>`'s content run, or a rejected fragment's fresh render over the `<Errored>` fallback the server drew) reads a shell memo a cycle after its error landed, and a later tracked read retries an errored async node; the serialized-value latch took that rerun for a client write and computed. Inside such a content run the rerun now re-serves the server's answer and arms nothing. A rejected fragment with no outcome streams an empty template (it was a lone space), so the nodes its swap lists are the server's outcome alone.
- b1b0667: A node that moves into a hole with no marker (a sole child, or the last child) no longer keeps the `$$SLOT` tag of the hole it came from. The markerless hole now retags it with its parent, so a later removal from that hole takes the node out of the DOM instead of skipping it as another slot's. Untagged nodes in markerless holes stay untagged, so lists like a `<For>` under `<tbody>` take the same path as before.
- 5601848: The focused node keeps focus when the runtime moves it, where the browser has `Element.moveBefore()` (#3997). List reconciliation moves the node that holds `document.activeElement` with `moveBefore()`, so a focused row survives a reorder, and a move into a list that updates before the one it leaves. While focus is in the list, the reconcile's `replaceChild` path inserts instead, leaving the old row in place until the pass places it. Focus is read once per pass, and not at all without `moveBefore()` or with focus on the body; every other node keeps plain `insertBefore()`, so reorders cost the same as before. Browsers without `moveBefore()` behave as before, with no focus restore. Array inserts into an empty slot now go through the same reconcile.
- 88ea86c: Each event replayed after hydration is its own instant, as it would have been live (#4285). `runHydrationEvents` now flushes after every replayed event, so a handler reads the writes of the events before it: two clicks on a counter queued before the client loaded bump it twice, not once.
- 4eb570e: Avoid retaining the first value-bound select and its form through the shared option-insertion hook.
- e8b0b15: `renderToStream`: a value that fails to serialize no longer leaves the other pre-shell hydration values pending on the client (#4242). Pending promises registered before the shell (async sources and Loading boundaries' `<key>_fr` completion flags) were handed to seroval as one object write. Since seroval 1.7, a value that fails to serialize ends the write it belongs to, so one failure stopped every value in that write. An async memo that resolves to an element, such as a nested `<Loading>`, left both boundaries unresolved and hydration never finished. The stubs are still held until the shell and handed over at the same point, in the same order, but each is now its own keyed write, so a failure only affects its own key, as on rc.17.
- Updated dependencies [2a0da2f]
- Updated dependencies [0090fe3]
- Updated dependencies [ee94440]
- Updated dependencies [f5cf675]
- Updated dependencies [8f1d9d2]
- Updated dependencies [8f1d9d2]
- Updated dependencies [0856fee]
- Updated dependencies [542ff6f]
- Updated dependencies [2c9fdd9]
- Updated dependencies [e0e4224]
- Updated dependencies [e0e4224]
- Updated dependencies [1d6c40f]
- Updated dependencies [8f1d9d2]
- Updated dependencies [6d6f03f]
- Updated dependencies [e0e4224]
- Updated dependencies [87934c1]
- Updated dependencies [2c9fdd9]
  - solid-js@2.0.0-rc.19

## 2.0.0-rc.18

### Patch Changes

- f5ad065: `broadcast(fn)` now shares data sources too. When a broadcast returns an async iterable of values (a generator of data), callers with the same arguments share one source: the first caller's runs, later callers' answers are closed unread, and each codec record is serialized once and written to every viewer. A viewer that joins later gets the latest value, then the shared stream. Before, a data broadcast was served per connection, exactly like `live`.
- ec4483d: Live `For` rows whose markup kept its structure now travel as text and attribute edits that the client writes in place, instead of html it parses and morphs; any other change still ships the row whole. A dev server also ships a hash of each patched row's element tree, so a row the browser's parser restructured is reported and resynced instead of written. A live `<Repeat>`'s rows now take the same path; before, its hole was re-sent whole on every change.
- 4645cff: Bump `seroval` and `seroval-plugins` to 1.7.0 (faster serialization: about 20–35% on hydration and JSON writes). A serialized write now ends at its first failing value, so later siblings in the same write are no longer sent after one fails; the keyed serializer settles that write instead of waiting for a `done` that seroval no longer sends. The JSON decoder's end-of-body open-stream count handles 1.7's single-consumer streams (from `ReadableStream` values).
- b883323: Add a `buildId` option to `configureServerFunctionsServer`. A call whose `X-Server-Function-Build` header names another build is answered `409` without running the function, and the client rejects with `error.unknownFunction: true`, the same as for a function the deploy removed. The build integration adds the header through `prepareRequest`, so the client runtime does not grow. This catches skew the unknown-id 404 cannot: a function whose id survived a deploy but whose arguments or result changed shape.
- a4e9d10: `renderToStream` now completes when a value the serializer cannot handle is written already settled (a `deferStream` value, or a `getHydrationWriter().write`). The failure was already reported as `{ kind: "render", handling: "serialize" }`, but the render stayed pending: no `onCompleteAll`, no end of the piped stream, no final dispose. `createJSONSerializer` (the frames default) had the same gap and is fixed too; its `close()` now always calls `onDone` once. Without an `onError`, a write that fails still throws, and both serializers now complete on `flush()` after it. `createHydrationSerializer` (internal) returns `{ write, flush, close }` instead of seroval's `Serializer`, with the same output.
- Updated dependencies [50a810b]
- Updated dependencies [f373683]
- Updated dependencies [ec4483d]
- Updated dependencies [4645cff]
- Updated dependencies [aece1d4]
  - solid-js@2.0.0-rc.18

## 2.0.0-rc.17

### Patch Changes

- a40b6cd: Experimental `broadcast(fn)`: a live server function whose answer is the same for every viewer. It implies `live` (and so `GET`); at the live address every caller with the same arguments shares one server render, and each viewer is a tap on it. A viewer that joins later gets the frame as it stands, then the shared batches; the render ends with its last viewer. The outer body still runs per call (auth, redirects), and the shared render runs under its own request event, so per-viewer state such as the router's query cache never reaches it.
- 9f64ca9: `live(fn)` now implies `GET`: a live source is a read by contract, so the declaration grants GET dispatch on the server and connects over the GET transport on the client. `live(GET(fn))` keeps working and is equivalent. The client's POST-at-the-live-address path is gone, which trims live pages by ~144 B minified.
- 0222d68: With `enableRichArguments()`, a server function can take files and blobs anywhere in its arguments. Calls like `upload(file, { tags })`, `upload({ file })` and `upload(formData, 1)` used to fail before sending. They now send multipart form data, with each file as its own part instead of encoded inside the arguments.
- ee4963a: A live server component's slot record that a commit changes now leaves in the same write as the holes that commit moved, with every arg current. Before, each arg of the occurrence re-sent the record as it updated, so the first copy went out alone with the other args still at their previous values, ahead of the hole. A client fill reading those args could show a state no commit had: the chat's pending message left the outbox before the thread showed its row.
- 5c0d190: `renderToStream` now reports two failures through the server error hook even when the render has no `onError` of its own (#4193). A value the serializer cannot handle reaches the render's hook, else the one set with `configureServerErrors`, as `{ kind: "render", handling: "serialize" }`, and the render settles. Before, it was an unhandled rejection and the render stayed pending forever. With no hook anywhere, the failure goes to `console.error`. An `onCleanup` that throws when the render is disposed after a normal completion is now contained as `abandon()` already did (#4029): it is reported as `{ kind: "render", handling: "failed" }` instead of escaping as an unhandled rejection.
- 6cca8b5: Dev builds now warn with `UNCOMMITTED_INPUT_OVERWRITTEN` (#4186) when a stateful DOM property binding (`value`/`checked` on an input, `value` on a textarea, `value`/`selected` on an option, `muted` on media) is about to re-write the value it wrote last time over an edit the user never committed to the bound signal — e.g. `value={props.name} onChange={commit}` with no draft signal, when another dynamic attribute in the same template changes. Runtime behavior is unchanged: the write still happens, once per element and property the warning names the fix (write the signal from `onInput`, use `defaultValue`/`defaultChecked` for an uncontrolled element, or write a rejected edit back with `e.currentTarget.value = next`).

  Production output is unchanged byte for byte. In dev DOM output both compilers write stateful properties through a new `setStatefulProperty(el, name, value)` helper instead of the inline `el.name = value`; hydratable output keeps `setProperty`, and `spread`/`assign` check in the runtime. The check lives only in `@solidjs/web`'s dev build; the production entry carries a plain `node[name] = value` stub that no production-compiled module imports, so it tree-shakes away.

  The "Form inputs" section of the DOM RFC, the cheatsheet and the solid-2.0 skill now say that a change to any other dynamic attribute in the same template re-runs a stateful binding, link the new code, and drop `equals: false` as a way to reject input (it is what the warning reports); write the accepted value back with `e.currentTarget.value = next` instead.

- Updated dependencies [db8241c]
- Updated dependencies [690228a]
- Updated dependencies [a2a5b6f]
- Updated dependencies [0771dc8]
- Updated dependencies [d682022]
- Updated dependencies [6cca8b5]
  - solid-js@2.0.0-rc.17

## 2.0.0-rc.16

### Patch Changes

- 3d8a8a9: Point JSDoc `@description` links at the 2.0 reference docs (v2.solidjs.com), document `isPending`, point the console footer, diagnostics guide and cheatsheet links at the `next` branch, and replace the stale `onMount` advice in the server-side client-only API error.
- 3cffd86: Async-mode renders (`await renderToStream(...)`) now produce the same bytes for the same data, whatever order the async sources settle in (#4028). Once the thenable is taken, hydration writes and the pending-promise stub batch are held until the serializer flush and handed to seroval sorted by hydration key, so reference ids and resolution chunks no longer follow settle order. A body-digest ETag now matches across renders whose only difference was API latency. Streaming consumers (`pipe` / `pipeTo` / `readable`) and custom serializers/sinks are unchanged.
- 86cf504: `data-*` attributes type-check in props objects (`ComponentProps<"div">`, `JSX.HTMLAttributes<T>`), not only in JSX: a template-literal index signature on `ElementAttributes` (#4082).
- 4a99c84: `effect` and `insert` take `loc` beside `name` in their options, and `spread` a trailing `loc` after its tag — the source site the compiler emits under `sourceNames` `locations` — so a diagnostic about a compiled binding reports `at src/App.tsx:14:7` and carries `event.loc`. Dev and observe builds keep it on the node; production ignores it.
- 96b615d: Remove the internal `scriptNonce`/`styleNonce` exports from the server build. They stayed exported after #4016 only because `@solidjs/vite-plugin` ≤ 3.0.0-next.49 imported them. 3.0.0-next.50 projects the nonce itself (solidjs/solid-vite-plugin#409). Apps must use `@solidjs/vite-plugin` 3.0.0-next.50 or later with this release.
- 8092282: fix(frames): a link inside nested slot regions is claimed once per adoption instead of once per enclosing region, and a streaming document whose server components mint no tier writes an empty `sc:tiers` record so the client skips its per-element slot-marker scan
- 8163bc3: Send data server functions called during hydration on a page with server components (#4033). The frames client holds a server-function call while the document may still deliver a boundary for it, and a data function never has one. A wait created under a hydration trace cached the trace's never-settling `Promise` stub, so every later call for that function hung; and a call made after the page's last reveal (a hydration-end recompute) was released only by a reveal that never came. Waits made under a trace are no longer kept, and outstanding waits are released when hydration ends as well as on reveals.
- 1bcee91: Server components hydrate their client slot occurrences on demand. The adoption pass mounts none of them; an occurrence mounts when an event lands in it (outermost first, before the event reaches a handler), before any signal or store write applies (every remaining occurrence, against the server's state), or in idle slices after the load event. Hydration stays in progress until the last one has mounted. The write side is an internal pre-write hook in `@solidjs/signals`, tree-shaken from apps without server components.
- 47a217f: Frames: a signal or store write during deferred hydration mounts only the slot occurrences the server recorded as its readers, then applies, instead of mounting every pending occurrence first. The server names plain signals (`<owner id>~<n>`) and plain stores (by their root) in server-component renders and emits `sc:deps` records per frame; writes it cannot vouch for (unnamed, derived, optimistic, projection or wide sources) still mount everything first. Apps without server components keep their sizes and code paths.
- 7ad2342: A server component consumer that mounts while its frame response is already streaming no longer reports a false `ASYNC_WATERFALL` (#4140). The landing promise the mount awaits now carries the request's start (`OBSERVE.attribution.markFlight`): the server-function client hands its response handler `ctx.startedAt`, the frame host stamps the landing it mints for an open flight, and the mount's wrapper inherits that stamp. A re-ask after an error is still new work. Observe and dev builds only; production output is unchanged.
- 5bc0e5e: Frames: the live-hole and attribute-hole appliers move out of the eager frames client into the lazy `wire` tier (about 280 B brotli off every server-components page). The server announces `wire` whenever a response or document carries a live hole, so the tier loads alongside the first hole update; a hole record that arrives before the tier is resident waits and is applied when it installs. Row ops are still sent only on live responses.
- 2aa9e86: Frames: the range morph (the reconcile that lands a refetched or navigated root over shown content) moves out of the eager frames client into the lazy `wire` tier, about 790 B brotli off every server-components page. A frame call on a page that shows frames starts the tier's load with its request (so a router's hover preload warms it), and a root landing over shown content waits for the tier; adoption and first materialize never morph and never load it.
- 9c8930c: Frames: a write that carries only slot records mounts or updates the occurrences it names from the frame's last slot walk instead of walking the whole frame again. A document's records arrive one write per occurrence, so eager hydration walked a page of N occurrences N times (401 walks of a 7,948-element frame on a 400-card page, about 1 s at 4x CPU); it now walks once. Any content change drops the cached walk, and an occurrence the walk did not see falls back to the full sync. A flush's content passes (assets, segments, live holes) now walk only the store's non-slot keys instead of enumerating every record on every write, and deferred hydration keeps its walk across record writes, touching only the occurrences a write names.
- e4edd34: Frames: the frame stream now carries versioned batches of keyed records (`{ id, version, r }`), the same writes the client's resident store applies, instead of eleven typed chunks the client translated into records. The server writes records natively: `renderServerComponent`, `renderToFrameStream` and the response helpers pipe these wire messages, so there is one format from the producer to the store. Records written in the same synchronous flush leave as one message per frame (a segment's assets, content and reveal travel together; a sweep stays one batch), with nothing held across a flush. Only `start`, `data` and the single-flight `outcome` keep a `type`, and the document face's live channel carries the same batches. The eager frames client loses its translation step (about 0.2 KB brotli off every server-components page). Experimental wire format: a client and server must come from the same release.
- 10b3f55: Frames client: a live-hole apply no longer searches the frame for its marker on every write. Each hole's target is cached between applies and reused while it is still the frame's and still matches; otherwise the search runs as before.
- 1f3b5b4: fix(frames): a frame rendered off the live address marks only the holes that can change within its response (the document face's gate), so synchronous holes ship without `lh` markers, `data-lha` addresses or hole digests; the live address keeps every marker for its reconnect have-list
- ccd9948: Smaller floor bundles: the optional engines (lanes, verdicts, boundaries, stores, affects, external sources) install their scheduler hooks as module variables, so an app that never loads them no longer retains their paths in `recompute`, `read` and the settle step; client-only `render` no longer retains hydration text adoption, and the delegated dispatcher drops dead guards. The JSX hello world goes from 10.35 KB to 9.75 KB brotli.
- fda29a4: An insert decides whether its inner effect's first run is inline (the first render) or scheduled into the effect phase (any later render) from a flag, not from the previous computed value. A hole that was an element's only child normalizes to `undefined` while it renders nothing, which read as "never ran": content arriving there later — a `<Show>` flipping to a branch whose reads are held by an action — ran its inner effect inline, mid-compute, and mounted ahead of the hold (an enabled, empty input before the commit, against D-23). Multi-slot holes, whose normalized value is always an array, already scheduled correctly; single-child holes now match.
- 0e0c043: Write one `data-lha` address on an element whose attribute was still pending inside a `<Loading>` in a live server component (#4032). When the in-tag hole escalated, the attribute capture was dropped but the address it had spliced into the tag stayed, and the boundary's resume minted a second one in front of it. The stale address rode every later attr op for the element, so the first op moved the element off its bound address and every op after it was dropped. The address now goes with the dropped capture.
- 0a49dd8: Live holes: on a live response, a sweep that changed some rows of a `<For>` sends just those rows (replace, append, truncate by index), and the frames client morphs only their ranges. A client whose range doesn't show what the rows were taken against resumes its live connection, which sends the hole whole.
- 347f242: New dev check `SSR_LIVE_HOLE_LATCHED` (#4023): a live markup hole that shipped its markers and then stopped updating, because re-running it would create reactive scopes (most often a compiler condition memo for `{m.usage && …}`), is now named on the console, located by its component, instead of going quiet. Behavior is unchanged; hoisting the property into a local keeps the hole live.
- c5da908: A live hole whose content calls a slot keeps updating. Before, the first re-run that called a slot latched the hole (`SSR_LIVE_HOLE_LATCHED`, cause "records"). Now each occurrence's identity belongs to its hole: it is its position there, or its `$key`. Calls outside any hole keep the ids they had. A re-run sends a record only for a new occurrence or for args that changed. On the client, the hole's morph resolves slot ranges against the frame's displaced-range index, the same way the root morph does. An occurrence that survives keeps its range, its interior and its mounted component, even when it moves into another hole. New occurrences mount and the ones that are gone dispose. Under deferred hydration, an occurrence that is not mounted yet claims its markup with the record that markup was rendered from, then takes the newer one. A live attribute that calls a slot still latches, and so does a re-run that creates owners.
- b972757: Live holes keep updating when their markup creates reactive scopes (a nested `<For>`, a compiler condition memo such as `{m.usage && …}`, a component). Each re-render runs in a throwaway scope disposed once its markup is out; only a scope still waiting on async work closes the hole (#4023).
- 8e2590e: Hydrating a `<Loading>` whose `lazy()` module lands after hydration starts no longer moves its server-rendered nodes when the boundary has a sibling in the same fragment (#4049). A sibling before the boundary used to swap the boundary's static and lazy children (A/C/B instead of A/B/C), and a sibling after it detached and re-attached the boundary's content, restarting CSS animations and blurring a focused input. The late claim now leaves server nodes in place when they already sit in the region, in order, around the nodes the insert was tracking.
- 8fbadfd: Frames morph: when a text hole empties, the reconcile drops the stale text node instead of relocating the next element in front of it, so the elements after an emptied text hole stay put instead of being re-inserted.
- e1bf2af: Frames morph skips an identical subtree with one native `isEqualNode` compare instead of walking it.
- e43e22f: Server components: a client fill nested in server content that another fill places (a region) now sees the context that enclosing fill provides, on the server render, at hydration (eager or deferred, including an inner occurrence mounting first) and for occurrences a stream or live hole adds later. On the server, a fill called while an enclosing occurrence's args evaluate renders when the region is placed, under the placing owner; the region's usage flip runs after the fill's output has resolved, so content placed inside a provider (whose children resolve in the walk) ships as markup instead of an occluded record. On the client, a nested fill mounts under the owner that read the region, waits while the region is unplaced, and mounts afresh at the next placement after one is disposed. A fill's two claim windows now share one claim owner, so a fill rooted at a context provider claims its server markup instead of rendering a detached copy.
- 8e2446f: The keyed reconciler is back on the slot-ownership design from May: the common-prefix and common-suffix walks match by identity, with no per-node liveness check. #574 — a node dropped after a replace plus an end-swap — is fixed at its cause instead: the suffix walk is bounded to the open range, so it can no longer reach back into entries the pass already consumed. The append branch anchors on a node the slot still owns, so a node user code moved away cannot make an insert throw. In the map branch, an old node that is no longer ours is consumed rather than "replaced" by an insert at the region's end, so the changed window lands in list order around a moved-away node. A node moved away that sits in the unchanged prefix or suffix stays where it was moved, as it did before the #574 patch. A 1000-row swap drops from about 30 to 25 µs; long reorders and memo-wall's one-change update 10–50%.
- 7f8ab2d: A server function reference can declare its own client send with `withMeta(fn, { fetch: (address, init, next) => ... })`. The transport uses it for that function's requests, with the configured send (the app's `fetch`, or the global) as `next`, so an integration that answers some calls itself (a prerendered build's static artifacts) no longer competes with the app's `configureServerFunctionsClient({ fetch })`. Exported type `ServerFunctionsSend`.
- 3f36f77: Server components: binding slots are removed. Client components in slots replace them: place a client component through a `Slot` (`<props.x />`) where the server's markup needs client behavior, or a form `action` for a mutation. Removed with them: the `BindingSlot`, `SlotOutput` and `SlotError` types, the lazy `@solidjs/web/frames/bind` entry and its `"bind"` tier, the `_s:*` position markers and the compiled `ssrClaim` hole, the effect of the `serverComponents` compiler option (`@solidjs/compiler` and `@solidjs/babel-plugin` still accept it, so existing build configs keep working, and ignore it), and the `BINDING_SLOT_POSITION` diagnostic code (`@solidjs/signals`' `DiagnosticCode`, `solid-js`'s `diagnostics.json`). Ordinary slots, their `slot:<id>` ranges and records, and `$key` are unchanged.
- 8e2590e: `respond(value, init)` accepts every value a plain return does (#4060). Its passthrough JSON body — read only by consumers without the client runtime — is now encoded when read instead of when the envelope is built, so a `bigint` no longer throws inside `respond()` and fails both the direct call and the HTTP call. Unscripted HTTP callers get the carried JSON body only when JSON carries the value faithfully; otherwise the value is encoded the same way as a plain return.
- 8bd7a5b: Bind each server-component site to its own frame when the server minted the sites in a different order than the client mounts them (#4042). Document adoption took sites of one server function by ordinal (`id`, `id~2`, …), so a site behind async setup, rendered after its neighbours on the server but mounted first on the client, adopted a neighbour's element, and its first update landed in the wrong frame. A document frame for a call with arguments now carries the call's argument hash (`data-fa`), and a mount takes the unclaimed site showing its own arguments, falling back to the first unclaimed site when none does. Argless calls render byte-identical markup.
- 9ac1481: The server error hook (`configureServerErrors`, a render's `onError`) now hears each error object once per request — once per render when no request is in scope — instead of once per process (#4125). Reusing one `Error` object across requests (a module-level constant, a cached rejection) used to notify only the first request's hook and hand later requests the first request's mapped wire value; each request now gets its own report and its own answer. Within a request the hook hears an error once per `kind`: a direct server-function call that throws during SSR is heard as `server-function`, and the `<Errored>` or `<Loading>` that contains it is heard as `render`, so a render's `onError` alone tells you the render failed. Every road still carries the first mapped value.
- 3e94215: Server functions: arguments never decode `Response` or `Request` values. The handler decodes client → server argument payloads with the configured plugin list minus the `Response`/`Request` plugins, so a call carrying one — top level, nested, or inside a promise or stream — is refused with `400` before the function runs. `enableRichArguments()` rejects such a call before sending. Results and hydration keep the full plugin set.

  Server-function responses now default to `X-Content-Type-Options: nosniff`; a value the function sets itself is kept.

- a61c929: A server component in a document marks its live holes only once the render has served something a later commit can replace: an async iterable it pumps, or a loading value or seed shown ahead of its landing. Until then a hole that resolves synchronously ships without `lh` markers, `data-lha` addresses or a ledger binding, because no channel op can ever address it. On a request/response page that is every hole: the 1,406-comment hackernews thread drops from 948 KB to 787 KB and renders in about half the server time.
- 36039e2: The shell-end marker is spliced in before `</body>` instead of being appended after `</html>` when the shell is a whole document (#4030). Async render mode and a stream with nothing pending now end with `</html>` again; a shell without `</body>` (an embedded render) still gets the marker appended.
- 46db1cf: `renderToStream` waits one task before flushing the shell while fragments are still pending, so a read whose retry chain outruns the microtask drain (a server function over in-memory data, a cache answering on `setImmediate`, I/O that already completed) renders inline instead of shipping its `Loading` fallback, a `<template>` and a reveal that shifts the page. Renders with nothing pending flush exactly as before; genuinely pending I/O pays one task of first-byte latency.
- 3d8a8a9: Ship the Solid 2.0 primer for coding agents as the `solid-2.0` skill, emit `CHEATSHEET.md` as the `solid-2.0-cheatsheet` skill on build, give every shipped skill the `name`/`description` frontmatter the Agent Skills format requires, and add the `tanstack-intent` keyword so skill registries discover them in `node_modules`.
- 8d4a285: A cleanup that throws while a stream is torn down no longer crashes the server (#4029). Aborting `renderToStream`'s `signal` disposes the render inside the `abort` listener, where a throw became an uncaught exception; the teardown now reports it through `onError` as a failed render (`handling: "failed"`) and finishes.
- 8268cfd: Server trace and span ids (the W3C `traceparent` a render mints when the request carries none) are drawn from `Math.random` instead of `crypto.getRandomValues`. The ids need to be unique and well spread, not unguessable, which is also OpenTelemetry's default; the two `getRandomValues` calls cost about 10 µs per streamed render on Node, around 14% of the CPU between a request and its first chunk.
- Updated dependencies [3d8a8a9]
- Updated dependencies [1b81476]
- Updated dependencies [b8617ec]
- Updated dependencies [4a99c84]
- Updated dependencies [0f64d82]
- Updated dependencies [467ac97]
- Updated dependencies [1bcee91]
- Updated dependencies [47a217f]
- Updated dependencies [dbc5d00]
- Updated dependencies [7c36f2b]
- Updated dependencies [0a49dd8]
- Updated dependencies [51d005a]
- Updated dependencies [c5da908]
- Updated dependencies [3f36f77]
- Updated dependencies [eb4e019]
- Updated dependencies [dfb31ed]
- Updated dependencies [9ac1481]
- Updated dependencies [a61c929]
- Updated dependencies [3d8a8a9]
- Updated dependencies [3d8a8a9]
- Updated dependencies [4ff6580]
  - solid-js@2.0.0-rc.16

## 2.0.0-rc.15

### Patch Changes

- 617d195: Element claims fire after an element's initial attributes are applied, and the attributes whose writes re-claim are consumer-declared (#3923).

  A claim consumer (a router's link-state layer) is told about each `a[href]` / `form[action]` once per mount — with its dynamic `href`, `target`, `rel`, … already applied — instead of at creation before the binding effect's first run. Compiled output claims a static element at creation, an element with bindings at the tail of its binding effect's first run (under the owner captured at creation, since a held mount lands ownerless), and `spread` claims an `a`/`form` it applies after the first application (so `dynamic("a")` anchors are covered too). Writes before the mount claim never re-claim.

  Public API:
  - `registerElementClaim(handler, options?)` takes an options bag: `{ attributes?: readonly string[] }` names the attributes whose compiler-owned writes (`setAttribute`, `setAttributeNS`, `setProperty`, the spread's property path) re-claim an already claimed element — plain names; `prop:href` and `xlink:href` map to `href`. The write sites consult the union of every registered consumer's set. Default stays `["href", "action"]`, so existing consumers keep today's behaviour. New exported type `ElementClaimOptions`.
  - `claimElement(node, owner?)` (compiler-emitted primitive, `@internal`) takes the optional reactive owner the handlers run under.

  Without a registered consumer every hook folds away: the three every-page size scenarios (`app: CSR`, `app: compiled CSR`, `app: compiled hydrating`) are byte-identical.

- 56c309c: Direct server-function calls no longer report thrown `Response` or `ResponseEnvelope` values as `server-function/thrown` failures, matching HTTP dispatch. Callers still receive the response or the envelope's value. A response that reaches a boundary or the render root is still reported by the renderer.
- a497d4b: Remove `state`, `noscroll`, `replace`, and `preload` from core anchor JSX types. They are not standard `<a>` attributes; a routing integration declares them by augmenting `AnchorHTMLAttributes`. `link` stays — it is the shared explicit-links opt-in, and the SSR claim bag already copies that name. Media and webview `preload` attributes are unchanged. Types only.
- 4afc662: Move `dynamicComponent` into `solid-js`. `@solidjs/web` keeps `dynamic` and re-exports `dynamicComponent`.
- a14c18b: A 304 from a server function no longer stamps a body-format header onto the cache update, so a browser replaying a cached GET still decodes the stored value.
- 372005f: The client runtime restores the native submission value for checkbox and radio inputs by removing the `value` attribute when `value` or `defaultValue` is nullish. Checked inputs then submit `"on"`. Explicit empty values are preserved, and text inputs and textareas still clear to `""`.
- 469733e: Fix aborting a document that renders a live server component crashing Node: the document's `sc:live` channel now marks itself closed when the abort cancels it, so the render's own end (and any late hole op) no longer closes or writes the cancelled stream, which escaped as an unhandled `ERR_INVALID_STATE` rejection.
- 43570f8: Reapply a select's bound value when its options arrive after the value was written.
- 1365d31: Render input `defaultValue`/`defaultChecked` and option `defaultSelected` supplied through SSR spreads as `value`, `checked` and `selected`. Within prop sources, a default takes precedence over the bound value in the initial HTML. Named attributes compiled after the spread retain precedence.
- 06c7717: A server component that throws during its synchronous render is no longer cacheable. `respond(View, { headers })` puts those headers on the frame response, and the response is a 200 whose body carries the error, so an author's `cache-control: public, max-age` stored the failure. When the render fails before the head is built, the frame response sends `Cache-Control: no-store` and drops the CDN-targeted fields that would override it at a CDN (`CDN-Cache-Control`, `<CDN>-CDN-Cache-Control`, `Surrogate-Control`). The status stays 200 and the body still carries the error record. A render that succeeds keeps the author's headers, and so does a returned `{ error }` value: the author chose that value and the headers that travel with it. A failure that lands after a suspended shell has already left can no longer change the head.

  `@solidjs/web/frames/server` no longer exports `renderServerComponent`, `renderToFrameStream`, `serverComponentResponse` or `createFrameSink`. They were internal building blocks: a server component reaches the client by being returned from a server function (directly or wrapped in `respond()`), and the transform hooks (`frameTransformResult`, `frameTransformFlightResult`, `frameTransformDirectResult`) render and frame it. The entry is experimental, and the hooks and document-shell exports are unchanged.

- abe12fc: Frames client: the adopt-time slot walk reads the server's tier announcement for the scan, not only the load — a page whose `sc:tiers` record names other tiers and not `bind` is never scanned for binding-slot markers (`_s:*`), and the bind tier is never loaded for it; an un-announced page keeps detection. `collectSlots` is one TreeWalker pass over comments (and elements only when markers may exist), testing a comment's data by prefix before any regex. Same slots found, in the same order; no public API change. Measured on the HN story page (652 occurrences, 17k comments): `collectSlots` 14.2 → 5.4 ms.
- f64fcfe: Fix an unbounded request loop when a server component's re-asked flight fails the same way as the error it replaces. The server writes an escaped render failure as its message string, so two flights that fail alike carry equal payloads; a mount's content node told "already surfaced" from "the next flight's error" by the payload and re-asked on every flight instead of surfacing the error. It now keys a surfaced error by the response version that carried it: `reset()`, and a fresh mount over an errored address (e.g. after a hover preload that failed), make one request and the error reaches the nearest `<Errored>` again.
- e5a4c8e: fix(web): `hydrate()` started mid-parse waits for the end of the shell (#3971)

  An `async` client entry can run while the browser is still parsing the server shell. `hydrate()` then gathered only the `_hk` nodes parsed so far, created fresh client nodes for the rest, and left the server copies parsed afterwards in the document, dead (no listeners, no bindings).

  A render that emits `<HydrationScript />` now ends its shell with a small marker script, after its records, and its bootstrap declares the ledger the marker writes to. When `hydrate()` starts before that marker has run and the parser is still working, it parks until the marker runs (or `DOMContentLoaded`, if none comes), then hydrates against the complete shell. Streamed fragments arrive after the shell and are claimed as before, so streaming still hydrates before the stream ends. No API change. A host-placed bootstrap (`generateHydrationScript()`: hand-built documents, islands hosts such as Astro that await each island's children themselves) declares no ledger and never parks; renders without `<HydrationScript />` and `noScripts` renders are byte-identical.

- 6232d18: A server component's markup hole that contains an element with a dynamic attribute is no longer sent twice. The first render writes a `data-lha` address on such an element and the sweep's re-evaluation does not, so the unchanged hole compared as changed and its markup shipped again as a `hole` record on the document's live channel. The baseline now ignores those addresses, as it already ignored the `lh` comment markers. The markup that ships is unchanged.
- 3173a14: A server component factory mounted more than once keeps an independent hydrated client slot at each site. The first site still uses the function id; each later site gets its own frame scope so hydration keys, slot records, and adoption do not collide.
- 5d75ed8: A nested server region keeps its own stream version, so a same-argument refetch no longer makes the next argument's region look stale.
- 86ac6da: Frames (document adoption): gather an adopted boundary's hydration keys once per adoption, not once per occurrence. Each adopted occurrence's claim window used to select `[_hk^="<prefix>"]` over the whole hydration root — 37 ms on a 652-occurrence comment thread, more than the rest of its hydration. The boundary now indexes the `_hk` nodes under its element once (bucketed by occurrence prefix) and serves every window — the occurrence's and a streamed `<Loading>`'s resume inside it — from that index; a fragment revealed into the element later extends the index for the revealed parent, so late (post-done) claims still find their nodes. The page-level gather and the streamed boundary's resume path are unchanged.
- c2d4571: A synchronous `prepareRequest` hook no longer defers the server-function request by a microtask, so reads adopted during hydration stay inside the hydration trace instead of refetching from the browser (#3959). An async hook is still awaited.
- 49bed5c: `respond()` is typed as its value and its envelope is a real `Response`; direct calls unwrap it.
  - **Direct calls unwrap envelopes.** A server function called in-process during SSR that returned `respond(value)` handed its caller the `ResponseEnvelope` itself, while an HTTP caller decoded `value` — and a server component wrapped for its headers (`respond(View, { headers })`) reached the render as an object, so the frames policy never branded it and the hydration serializer failed on the envelope. The direct leg now resolves with the value (a thrown envelope rejects with it) before `transformDirectResult` runs. Of the metadata, `Set-Cookie` is appended to the render's response head; other headers describe the function's own address and the status is the page's, so neither is applied to the document.
  - **The envelope is a `Response`.** `ResponseEnvelope` now extends `Response`, carrying the given response's body, status and headers, so a consumer with no Solid knowledge (a fetch-style API dispatch) answers with it as-is instead of JSON-encoding the wrapper. `new ResponseEnvelope(response, value)` keeps its signature; `response` is the envelope itself, or `undefined` when constructed without one. Solid's own consumers still recognize it with `isResponseEnvelope()`.
  - **The helpers are typed by what they mean to the caller.** `respond<T>()` returns `T`, and `redirect()`/`reload()` are `<T = never>(…): T` — control flow, not values, so they vanish from the returning function's inferred type, while an annotated return or a `Response`-typed request handler supplies `T` (a literal `never` would also mark code after a bare call unreachable). A bare `"use server"` function's own signature is therefore its callers' type, with no wrapper narrowing (`NarrowResponse`) needed. At runtime the helpers are unchanged.

- 43570f8: Keep every bound value of a multi-select selected when its options arrive later.
- b749474: Pin `seroval` and `seroval-plugins` to exactly `1.6.7`: 1.6.8 changed the stream representation in a patch release and grew bundles. Stream detection now requires a real stream — the JSON decoder (server functions, frames) treats a value as a stream only when seroval's `isStream` holds and it has a callable `.on`, so decoded plain data that happens to carry a `__SEROVAL_STREAM__` key stays data. The frames container-trace check, the client container-trace materializer and the render stream's channel guard also recognize seroval's untagged stream class, and the frames border walk tests for an async iterator first.
- 234cfc9: The server-component half of hydration installs from `@solidjs/web/frames`' `installServerComponents()`, not from `hydrate()`: `sharedConfig.holdBoundary` (the client hold on adopted markup counted as a pending boundary), `sharedConfig.hydrateWindow` (the claim window an adopted occurrence re-enters hydration through), fragment ownership by rendering (the `_$HY.fa` term of the reveal policy) and the ledger's published answer `_$HY.fr` on the solid side; the declared claim roots (`sharedConfig.claimRoots`) and the frame-region exclusion of the root sweep on the DOM runtime's side. A hydrating page without server components carries none of it — −686 B minified / ≈ −205…−243 B brotli on the hydrating apps (this returns the bytes the frames A0 correctness pass added to every hydrating page); a server-component page pays the two installers' glue (≈ +220 B minified).

  Public surface (`@internal`): `enableServerComponentHydration()` on `solid-js` (runtime) and `solid-js/internal` (typed), a no-op on the server entry; `installServerComponentHydration()` on `@solidjs/web`, which installs both halves — the frames client calls it where it installs its reveal hook.

- be845cb: A `GET` (or `HEAD`) server-function response whose `Cache-Control` lets a shared cache store it (`public` or `s-maxage`, unless `no-store` or an unqualified `private` is also set), or whose `CDN-Cache-Control` a CDN may store from, no longer carries the request's trace in `Server-Timing` (`traceparent` and any provider entries), so one request's trace is not replayed to every viewer from the cache (#3985). `POST` responses and documents are unchanged.
- a26ee62: `HydrationScript`, `generateHydrationScript` and `createSSRResponse` now take the same `CSPNonce` as `renderToString`/`renderToStream` (a string or a `{ script, style }` pair) and use its script half, so `event.nonce` can be passed to all of them as is. `scriptNonce` and `styleNonce`, which only existed to do that projection, are now internal: they are no longer documented, and stay exported only for `@solidjs/vite-plugin`'s generated handler until it stops importing them.
- 22f942d: SSR: a router can mark links in server HTML (#3878). Element claims never fire during SSR, so plain anchors arrived without `aria-current="page"` / `data-active` — late on hydrated pages, never on pages that do not hydrate. Both compilers now give every candidate `<a href>` in SSR output one hole after its attributes, `ssrLinkClaim(attrs)`, where a render's **link handler** writes the anchor's link state and `""` otherwise. A static anchor's hole is one eager call over a hoisted attributes object (no allocation per render); a dynamic anchor's joins the element's attribute group and reuses the raw value its `href` hole evaluated. Anchors the compiler can rule out — a static non-empty `target`, a `download`, a `rel` naming `external`, an author-written `aria-current`, an empty href or a non-HTTP scheme — get no hole at all. The hole creates no owner and takes no hydration id. A spread anchor's link attributes are collected by `ssrElement` from its winning sources (an anchor's trailing link attributes stay a source instead of baked tail markup).

  New server API (`@experimental`): `setLinkClaim(handler)` sets the handler of the render the caller belongs to — found through the owner chain like `getHydrationWriter()`, so concurrent renders never share one — and returns `false` outside a render; `undefined` clears it. The handler, `(attrs) => string`, receives the anchor's link-relevant attributes (`href`, `target`, `rel`, `download`, `link`, `aria-current`, raw values as written) and returns its attribute markup. An author-written `aria-current` always wins. Server components inline in the document render under the page's handler; a server component's own frame stream has none unless its render sets one.

  Trust marker: the first `setLinkClaim` of a render writes the `links` hydration record once (`_$HY.r.links = 1`, with the shell's hydration script on the document face, a data record on a frame stream). `hasServerLinkState()` (client; `false` on the server) reads it non-destructively, so a link consumer can tell "this page's anchors carry the server's link state" from "no handler ran" and trust the HTML at hydration instead of resolving every anchor's URL at claim. Without a handler the HTML and the hydration ids are byte-for-byte what they were.

- 39411bd: Escape every `<` in `useHead` JSON script bodies as `\u003C`. JSON here means `importmap`, `speculationrules` and the JSON MIME types (`application/json`, `text/json`, any `+json` subtype such as `application/ld+json`). Only `</script` was rewritten before, so a JSON-LD value like `<!--<script>` put the HTML tokenizer in the double-escaped state, and the markup after the script became script text up to a later `</script>` or the end of the document. The escaped form parses back to the same JSON. The client writes and compares the same text, so hydration adopts the server's element instead of replacing it; a `</script>` inside JSON no longer causes that replacement either. Other scripts and data blocks keep their current body.
- 234cfc9: `readShallow` (the compiler's one-layer tracked read of an object-valued `class`/`style`) reads a proxy's keys with `Reflect.ownKeys` directly — what `sourceKeys(value, SOURCE_PROXY)` resolves to by definition — instead of through `sourceKeys`, whose runtime kind argument kept the merge/omit view walkers of `@solidjs/signals` in every compiled page with a dynamic `class` or `style`, reached by nothing. Identical behaviour; −1,165 B minified / ≈ −350 B brotli on the compiled server-component page (a page with an element spread keeps the walkers through `spread()`).
- Updated dependencies [4afc662]
- Updated dependencies [b460640]
- Updated dependencies [39450e5]
- Updated dependencies [cbd66e5]
- Updated dependencies [b083833]
- Updated dependencies [5413c06]
- Updated dependencies [0c4bff7]
- Updated dependencies [25935fe]
- Updated dependencies [b749474]
- Updated dependencies [234cfc9]
- Updated dependencies [d966729]
- Updated dependencies [a405039]
- Updated dependencies [234cfc9]
  - solid-js@2.0.0-rc.15

## 2.0.0-rc.14

### Patch Changes

- ecb68a1: Binding slots: the fill runs once per occurrence, untracked, under the occurrence's owner — as a component body and a template-slot fill do. State created in the fill lives as long as the occurrence; a top-level read is a one-time read (dev: `STRICT_READ_UNTRACKED`, naming the fill); getters are the reactive form. Handlers and refs are read once when an element binds and go through `assign`, so events delegate, tuples bind and interactions wrap as in client JSX. On the server an array at a handler position is a dev finding (reason `tuple`) instead of being flattened; only `ref` merges arrays. Template-slot fills are untracked on every render path and carry the same labelled warning.

  Breaking: `AttributeSlot` is renamed `BindingSlot`, with no alias, and its return is constrained (`SlotOutput<J>` / `SlotError<M>`, both exported) so an array, DOM node, function, async value or `$`-prefixed key is a type error on both sides. The diagnostic code `ATTRIBUTE_SLOT_POSITION` is renamed `BINDING_SLOT_POSITION`. The fill-shape finding also names async values.

- d4b10b5: Binding slots: a slot property placed as a child (`<strong>{list.remaining}</strong> items left`) is a text position. The server emits a comment pair around it, `<!--_s:t=<occurrence>:<key>-->…<!--/_s:t-->`, with the escaped t=0 value inside on the document face and nothing on the stream face; the client writes the text between the markers from the occurrence's render effect, and a refetch's morph keeps the client's text. Strings and numbers render; nullish and booleans render empty, as a client insert renders them. Any other value is a new client dev finding (`BINDING_SLOT_POSITION`, reason `text-shape`) and clears. The content of `<textarea>`, `<title>`, `<style>` and `<script>` is not a text position (a comment is literal text there); bind `value=` or a style property instead.

  Breaking: a slot property as a child used to render nothing and raise the `text` finding; it now renders and binds, and the `text` reason is retired.

- 2eb6e00: Cancelling a server function or frames stream partway through a chunk now ends it cleanly instead of failing as a malformed stream.
  - Chunk headers must be exactly `;0x` plus 8 hex digits plus `;`, and payloads must be valid UTF-8.
  - A stream that fails to decode is cancelled instead of being left unread.
  - The reader frees the memory from a large chunk once it is read.

- 721eb06: Performance tracks no longer run the attribution cost checks by default (#3739). `enablePerformanceTracks()` — which `@solidjs/vite-plugin` calls in every `vite dev` session — now takes a records-only engine hold, so the six cost checks (`hotRuns`, `hotTime`, `wideDeps`, `unstableMemos`, `fanOut`, `wastedRecompute`) are opt-in again. To turn them back on, pass `enablePerformanceTracks({ attribution: { checks: true } })` (or `performanceTracks: { attribution: { checks: true } }` in the vite plugin), or take your own `attribution.enable()` hold. In dev builds, the `insert` child-resolution effect (which must track each row's resolved child, e.g. every `<Show>` row of a `<For>`) is also exempt from `WIDE_SCOPE_DEPS`; `HUGE_FAN_IN` still covers it.
- 365f37d: Fix a hydration key miss on a `dynamic()` / `<Dynamic>` element whose prop getter mints a hydration id (a conditional expression over a signal compiles to a condition memo) and whose children include an element (#3741). The client's runtime `spread` inserted `children` before running its attribute effect, while the server's `ssrElement` read attributes first, so the memo and the child element took each other's ids and the child was rebuilt instead of claimed. `spread` now applies attributes before inserting children — the order a compiled element already uses — and `ssrElement` reads a `children` prop after every attribute regardless of key order. Observable on the client: a `ref` on a `dynamic()` element now runs before its children are inserted, as it does on a compiled element.
- 98d35b9: Fix computed keys in compiled SSR `style` objects (builds without `serverComponents`). A computed key's name got no `;`, so `style={{ color: "red", [k]: v }}` rendered `color:redtop:1px` and the browser dropped both declarations. Hydration keeps the server's inline style, so they stayed dropped. A nullish first value also no longer leaves a leading `;`. Both compilers now pass a multi-entry object to a new `ssrStyleProperties(name, value, …)` helper, which writes the separator only between the entries it writes; a single entry keeps `ssrStyleProperty`.
- b57eb2e: Streamed fragments gated on their stylesheets now reveal under a nonce-based CSP, and no longer stay on the fallback when a sheet loads before its fragment's template is parsed (#3747). The gated links carry `data-dfc` instead of inline `onload`/`onerror` handlers, which a strict `script-src` blocks; a capture-phase listener installed by the stream's fragment helpers, from a script that carries the nonce, counts them down. The content template is now written ahead of its links: a cached sheet could fire `load` before the parser reached the template, and `$dfr` dropped the reveal.
- 3c1d512: frames: A1b + A4 (S-ref) — a slot record's `{$ref}`s settle at the host's write, through the response's own data table (`FrameHostOptions.resolve(ref, frameId, version, current)`); an undelivered key is a pending read the response's `data` chunk settles and its `complete`/`error` rejects (L1 — a value that never comes is an error, not a silence); a fresh mount waits for the record to settle, a mounted occurrence's prop pends and holds its value. Codec data tables are per response (keyed by frame id and version). Deleted: `ServerComponentHandlerOptions.onStream`, `STAGED_DATA` and the staged tables, `FrameHost.resolve`, `FrameHostOptions.isContainer`/`FrameHost.isContainer`, `Frame.rebase`, the frame's record dedupe (`#refArgsUnchanged`, `#slotResolvedRefs`) — a re-sent record's equality is the fill's per-prop memo's — and the frame's error/root value latches (applied state keyed by record identity). `FrameHost.preview`/`Frame.preview` lose their `resolve` parameter and stay: the compute-half preview is what stages a refetch's args with the transaction that read it.
- 3c1d512: frames: a reveal applies its range (frames-rulings 2.3, A3). A revealed segment's content is applied against the store as it is revealed — its fills mount and the segments whose placeholders it carries reveal inside it, in the same flush and before a reconstructed boundary commits the content — so the frame's flush no longer retries over its segments, and a segment nested in content a pending fill holds no longer waits for a chunk that never comes. The readiness/retry model's second ledger (`#revealed` / `#fallbackShown`) is gone: a reveal's applied state is the content record it applied, a fallback's the gate it materialized, by identity, in the one applied map; whether a segment is shown is the DOM's to say. `Frame.isRevealed(segment)` is removed.
- 3c1d512: frames: A4 (S-record) — the document face declares a slot record at its marker: `_$HY.r["sc:slot:<fid>:<occurrence>"]` is a pending promise written with the occurrence's markup and settled with the args by the record's data script (the shape a fragment's `<key>_fr` takes), so the adopting client awaits a record that trails its range's reveal through the value's own `.then` instead of polling the registry (C2 (a2) flips). Output shape: ≈ +32–38 B per document slot record (the resolver helpers are shared with the page's fragment declarations); a sync render (`renderToString`) writes the settled value as before. Deleted: the #2968 `setTimeout` re-drain poll and `FrameOptions.recordsPending` / `FrameOptions.drainRecords`.
- 3c1d512: Frames A5′ — a deferred fragment's placeholder inside a server component's element is the frame's content by rendering, not by adoption (frames-rulings 3.3, ruled 2026-10-06).

  **`solid-js`:** the document fragment ledger's `fragmentPolicy` lets a post-done swap proceed when the fragment is owned — its `pl-*` template is in the document and the integration's ownership predicate `_$HY.fa(placeholder)` says so — beside the existing claimant case; no hold, no replay for owned fragments. `_$HY.fr.claim` / `_$HY.fr.release` are removed from the published ledger (`_$HY.fr` is `{ pending, subscribe }`); `_$HY.fa(placeholder): boolean` is the new integration hook. `fragmentPending` now reads a revealed fragment from its swap record (`_$HY.v`) before its `_fr` stamp: the producer emits the swap script and then the `_fr` settle in the same batch, so a `_$HY.fr.pending()` read inside the reveal notification saw the revealing fragment as still pending — a page's last reveal never read as exhaustion and a waiter released on exhaustion waited forever.

  **`@solidjs/web` (frames client):** installs `_$HY.fa` once (`pl.closest("[data-fid]")`, minus elements of a boundary disposed in place — C14); deletes `claimRegionFragments`, the per-adoption claim set, the cascade's claim half and the release loop (the dev-only rejection report over the region's `pl-*` templates stays, 0 prod bytes); `documentBoundary` pends on the intercept's one arrival answer (`awaitBoundary`) and `boundaryWaiters` is deleted (G9). A post-done swap into server-component markup no client has adopted yet now lands at once; the adoption that follows finds it in place and reads its declared records synchronously.

- 3c1d512: frames: a frame's error is an errored async value (frames-rulings 3.3, A7). `FrameHost.landing(address)` rejects with the error record at the response's `:error` write, so the mount's content node throws to the nearest client `<Errored>` — the covering `<Loading>` no longer releases over an empty `<solid-frame>`. An error after the landing (a later yield failing, a cut-off stream, a refetch's response erroring) errors the node the same way; with no client `<Errored>` the core halts, as for any uncaught async error. The `<Errored>`'s `reset` re-asks: an errored landing is not a landing for a fresh consumer, and the re-read opens a new flight for the same address — the handler records the call behind every address it handles or the document answered (`callFor`, `@internal`), and the client re-invokes it through the server-function registry's RPC seam, whose client half now carries `createServerReference(id)`. A response for an address whose mounts show an error writes through instead of being staged. `frame.error` still records the error.
- 9d89df7: frames: the address is an async source (S-flush) — a mount's covering `<Loading>` pends on the bound address's first flush through `FrameHost.landing(address)` (content or error), per bound address, so a switch is a new question and the superseded address's late writes release nothing (contract C17 a, c); the store is one response's — a version bump or rebind replaces it wholesale, root included (C6 a1, b2; C7 c); a called occurrence (`prop#n`) found without its record waits for it instead of being evaluated argless (C18); the document face's reveal cascade syncs the adopting frame — a reveal is an apply (C2 b, C4 d).
- 7233451: frames: the assets tier (frames savings pass C5) — the head mirror a segment's `assets` record drives (the stylesheet gate, module and typed preloads, inline styles) leaves the eager frames client for the lazy chunk `@solidjs/web/frames/assets`, loaded through the tier mechanism. A segment whose assets record carries stylesheets or inline styles is not ready while the tier is not resident: the server's fallback stays on screen and the reveal happens at max(tier load, stylesheet load) — no segment reveals unstyled. Once the tier is resident only stylesheets gate; inline styles, modules and preloads apply at the record's arrival, and a segment with none of these never waits on the tier. New export path `@solidjs/web/frames/assets` (`@experimental`); `InstallOptions.tiers` loaders resolve `TierModule` (a module with or without `install()`).
- 7233451: frames: the binding-slot tier (`@solidjs/web/frames/bind`, `@experimental`) — the `_s:*` marker parsers, consumer discovery, the morph's owned-position arms, the per-frame consumer sets and the fill's binding leave the eager frames client as a lazy chunk; `assign` leaves with them. A marker met while the tier is absent holds the frame under frames-rulings 3.1 (hydration-done waits; the install's flush binds). The delegated-event replay window is closed by a bare ` _hk` the server stamps on each document-face element with an `_s:on:*` position (4 bytes each, nothing else stamped): the tier marks the element completed at the bind and drains the queue, so a click before or during the hold reaches the bound handler. Data occurrences now mount with the current record.
- 3c1d512: A server `<Loading>` inside a server component that fails after the first flush renders the server's outcome into its fragment instead of a blank (C12 (c), frames-rulings 3.3): the nearest server `<Errored>`'s fallback for the error, at the `<Loading>`'s position (asked through the boundary error handler's new `outcome` mode; a `<Loading>` between passes the question up); with no server `<Errored>` the error escapes the component — the frame's own `:error` on the stream face (an unkeyed `error` chunk), a frame-addressed `{ type: "error", fid, error }` op on the document face's `sc:live` channel (only the owning adopted boundary applies it) — and the position keeps the boundary's own fallback. `_fr` still rejects and the keyed error chunk still rides (the diagnostics). Outside a server component nothing changes (the blank the client twin renders fresh over). `HydrationContext.registerFragment`'s resolver gains a third argument (`escaped?: { frame?: string }`) and the context an internal `frameId`.
- 3c1d512: frames: one server sweep lands as one frame (C13). The sink collects the `hole` / `attr` re-emissions one sweep produces and emits them as one `{ type: "ops", ops: [...] }` chunk on the stream face (one wire line) and one `sc:live` op of the same shape on the document face; a sweep that changes one binding emits that member alone, as before. The client maps the unit to one record map and applies it as one write — one hole pass, one `frame:applied` (the hole pass now announces once per flush, not once per hole). The document op log flattens a unit into its members (last value per hole). Additive wire (`FrameChunk` gains the `ops` member; RFC addendum in `frame-streams-rfc.md`).
- 3c1d512: An adopted frame occurrence claims its server markup by re-entering hydration the way a streamed `<Loading>` resume does (frames-rulings 3.1 / 3.2, the savings plan's A2 — S-hold's window form).
  - `solid-js`: `hydrateWindow(id, fn, scope?)` is factored out of a streamed boundary's resume and reached as `sharedConfig.hydrateWindow` (`@internal`): the keys under `id` gathered into the registry (the captured `scope` pair when another `hydrate()` root replaced the live one, #2917), hydrating on for the synchronous window, the current owner the claim owner (a render the window forces elsewhere is a client render, #3504), the owner the window's snapshot and live scope when none is open — so a write during a late claim is held and replays once the claim is over, and a late claim no longer re-marks the root's scope. `sharedConfig.claimRoots` (`@internal`) is typed: the claimant declares a range that may be detached around its window. `holdBoundary` stays the registration; the resume path is unchanged in behaviour.
  - `@solidjs/web` (frames): `claimRender` is the window — one `createOwner({ id: prefix })` and the call — instead of a registry of its own gathered by walking the range, a hydrating flag flipped through `sharedConfig`'s setter (which reset hydration-done and re-ran its completion from outside the runtime), and a hand-over of keys from the root registry: `gatherClaims` and `hasPendingFragment` are deleted (the window gathers by the producer prefix and always engages). `adoptBoundary` captures the registry/gather pair it adopts under so a claim made long after — under the frame's hold, at a fragment's reveal — gathers against the root that holds the frame.
  - `@solidjs/web`: `gatherHydratable`'s prefix-scoped gather selects its keys natively (`[_hk^="…"]`) instead of sweeping every `_hk` and filtering in JS — it now runs once per adopted occurrence, not only per late resume.

- 9d89df7: frames: a `data` chunk is under the store's version guard like every other chunk — a superseded response's late data lands nowhere, never in the table that is now the current response's (contract C5 a, b, e).
- 7233451: frames: drop the three dead `#slotNodes` writes for data occurrences — the only reader (the zombie check) skips data occurrences, so the consumer-element arrays were built and never read
- 9d89df7: frames (dev): a server `<Loading>` fragment inside an adopted server component that rejects on the server is reported — the client shows what the server rendered for that outcome and invents no error state of its own (contract C12 c, client half).
- 9d89df7: Hydration-done counts the frames client's holds (frames-rulings 3.1, ruled): an adopted occurrence the frame has not claimed yet — waiting for its args record or a `{$ref}`'s data — registers as a pending boundary through the same registration a streamed `<Loading>` resume takes (`sharedConfig.holdBoundary`, internal), so `onHydrationEnd` and `isHydrationInProgress()` mean the same thing with or without server components (contract C3 a).
- 7233451: frames: the live wire moves into a lazy tier (`@solidjs/web/frames/wire`, the sixth chunk). The connection a `live()` loop's response runs under — the open-frame count its end is judged by (a death with frames open vs a completion), the join of a second loop onto an address already live, the supersession cancel, `connection.ended` / `cancel` — the have-list ledger per mount with its encoder, and the resume shape (`Last-Event-ID` + `X-Frame-Have`) load with the chunk. The eager client keeps the arm that awaits the tier's residency before a live response's body is read, so a live connection without the chunk cannot happen; the chunk's import starts at the `live()` call, before its first fetch (preload-at-call, through the new optional `responseHandler.onLive()` hook the sf client fires), and a non-live call never loads it. One accepted degraded case: content applied before the chunk was resident kept no ledger, so that first connect sends no have-list (and no ordinal) and receives a full snapshot.

  Public surface: `Frame.have?()` is removed from the `Frame` interface (the ledger is the tier's `haveOf(frame)`, `@internal`); `encodeHaveList` moves from `frame-transport` into the tier (`@internal`; `decodeHaveList` and the `FRAME_HAVE_*` constants stay); the `@solidjs/web/frames/wire` export path is added; `ServerFunctionsClientConfig.responseHandler` gains the optional `onLive()`; `ServerComponentHandler` gains `onLive()`.

  Pins: `consistency/tier-wire-preload.spec` and `server-functions-live-loop.spec` — the latter drives `live()`'s reconnect loop from the consumer's side (first-connect failure, the fail-fast 4xx set and 408 / 425 / 429 / `Retry-After`, the cursor as `Last-Event-ID`, the `online` wake, `return()` and a caller's signal at every phase, `live(GET(fn))`, the handler's local answers), closing the loop's branch-coverage gap.

  Size: frames eager −965 min / −305 br (10.89 KB); pages −349 / −335 br eager; the `wire.js` chunk 1,922 / 934 (lazy; the live page loads it at its first `live()` call). Caps ratcheted to measured + 10 B.

- 3c1d512: frames: a plain (non-`live`) server component response ends at a streaming bound. A response whose content reads a standing source — a generator memo, a projection — used to stay open until the source settled, which for a source that never returns was never, with none of `live`'s reconnect semantics. The producer now ends it after `maxYields` emitting sweeps past the first flush (default 64) or `maxDurationMs` after the first flush (default 30 000 ms) — and when the request's `signal` aborts after the first flush — emitting `{ type: "complete", bound: "yields" | "time" }` before the body closes, and tears the render down quietly (sources returned, no abandonment finding). Both are new options on `FrameStreamOptions` (`renderServerComponent`, `renderToFrameStream`, `serverComponentResponse`); a `live` response is never bounded. The client stores `:bound` beside `:complete` and, in dev, warns once per cut-off naming `live()` as the declared way past the bound. `createFrameSink` gains an optional fourth `hooks` argument (`onYield`) and its `end(bound?)` takes the bound. Additive wire; RFC addendum in `frame-streams-rfc.md`.
- 1b9ceb6: Frames client: an address switch re-arms the shell gate and rebinds the frame in the pass that sees the new address (the follow's compute), not in an effect's run. Under the hold model a switch delivered while the previous switch's gate still pends lands the binding in the frame that gate holds, and an effect's run is stashed with that frame — behind the very gate the rebind would release, so a second switch mid-flight never bound to the live call. The gate signal takes `ownedWrite` (the re-arm and a warm rebind's release are written from the pass). Both the call-driven mount and the document-adoption face.
- 203ab1a: Server-component content for a call a boundary is showing now lands with the transition that read it, instead of morphing in when the response arrives. A refetch, or a single-flight region, is staged: the call resolves to a binding naming the staged version, and the mount commits it when that binding reaches it. The slot args go first, under the transition, so a fill deriving optimistic intent over a server arg never reads the old arg. The markup lands at the commit. Single-flight regions show when the integration's cache takes the mutation's slice, so any cache that subscribes to flight data drives it, not just Solid Router.

  An address switch's new content lands at the same commit: the frame re-binds in the run of the effect that follows the address, while the switch gate re-arms in its pass and settles on the new address's first content through a frameless registration on the host — so a second switch mid-flight still binds to the live call, and the morph no longer lands beside siblings the transaction still holds.

  Behaviour change: a response for a showing call that no reader mounts is never shown. Previously it morphed every mount of the address on arrival.

- 7233451: frames: C4 — the regions tier. Nested server-content regions (`{$frame}` slot args resolved to `<solid-frame>` region elements with frames bound over them) leave the eager frames client for the lazy chunk `@solidjs/web/frames/regions` (a new `@experimental` export path), loaded through the tier mechanism: the server announces `regions` where it mints one; a record naming a region met before the tier is resident waits — a fresh mount in the held set (the frame's hold registered under frames-rulings 3.1 on the adopt path, the server interior on screen), a mounted occurrence's new record pending in the store until the install's flush. `InstallOptions.tiers` now types a tier's module as the new exported `TierModule` (its exports are the tier's appliers; `install()` stays optional). Frames eager −1,078 B minified / −237 B brotli; the page scenarios −1,083 B minified; the non-SC scenarios unchanged.
- 7233451: Frames client, residue pass 1 — the D list (dead / incidental code off the eager client; frames residue pass §2 rows 2b, 2c, 2e, 2f, 2g). `documentAddress` is gone: an adopted mount's address comes with its binding (every serialized reference resolves to the call's binding), and a mount with none — the per-function placeholder rendered directly — binds the function id. `slotsFor` keeps one dispose map: a live range binding's `insert` lives under the fill's own owner where there is one, else under an owner registered the same way, so a re-call disposes whichever path the previous invocation took. The zombie heuristic and the `#slotNodes` map it read are gone — the morph relocates ranges among siblings and recreates nothing (DR-5), so "mounted" is the frame's set. `#revealSegment` has one path: a frame created without `FrameOptions.reveal` reveals through a default seam that inserts the content at once (no boundary) — the content is applied as it is revealed, as on the boundary path — and a placeholder missing its closing comment is not revealed (dev error; `#showFallback` already treated it so). `handler.showing` no longer brands the bare per-function component: the reference a reader holds at t=0 is the bootstrap's binding, branded there. The capture arm (`contentHTML` + the last-unmount capture) stays: `lifecycle-matrix/remount` pins it.
- 7233451: `FRAME_HAVE_HEADER` and `FRAME_HAVE_BUDGET` leave the `@solidjs/web/frames` client entry's export list (frames residue pass §2 row 5a). They stay exported from `@solidjs/web/frames/server`, where the header is read; the client sends the have-list itself through the handler's `resume` and nothing consumed the names off the client entry. Removed public surface, `@experimental`.
- 7233451: The lean re-ask (frames residue pass §3.3). The server-function client hands its response handler the call it dispatched as a thunk — `ctx.retry` on `responseHandler.handle`, `info.retry` on `responseHandler.intercept` — the same reference, arguments, declared shape and per-call options, so a `GET`-declared read stays a GET by construction. The frames client's re-ask for an errored boundary's `reset` (frames-rulings 3.3) is that thunk: `callFor(address).retry()`. Gone with it: the frames client's `reask` installer and its reads of the RPC slot and the metadata brand, and `createServerReference(id)` on the client half of the server-function RPC slot (`getServerFunctionRPC()`, `@internal`), which nothing reads any more. `callFor` (`@internal`) now returns the recorded call with its `retry`. The `responseHandler` type in `ServerFunctionsClientConfig` documents the existing `intercept` seam alongside `handle`, both carrying `retry`.
- 7233451: Frames client: every slot fill is placed by `insert` — the fill's output has the core's lifecycle (created under the fill's owner, claimed in place under hydration through `insertExpression`'s claim pass, disposed with the owner) instead of a frame-side copy of it. The Solid binding's static path (`normalizeSlotContent`, `isReactiveContent`, the in-place `settle` test) and the frame runtime's own range writer (`#replaceRange`) are gone; a static fill is one `insert` of a non-function value (no effect created), a reactive one binds the range as before. `createFrame` / `createFrameElement`: the frame element IS the range — the never-used comment-marker range mode of the runtime is removed. **`Slot` (`FrameOptions.slots`, `@experimental`) changes shape:** a callback owns its range — it places or binds its output before `ctx.range.end` over `ctx.existing` — and its return value is no longer read (before: returned nodes were placed by the frame; `undefined` claimed). A slot range missing its end marker (`FRAME_MARKER_CORRUPTED`) is left as the server rendered it instead of being filled at the parent's end.
- 7233451: frames: residue 4 — a pending `{$ref}` read is owned by the decode table. A slot record's `{$ref}` to a key its response has not delivered yet is answered by that response's `createJSONDataTable` with a promise the table owns (marked `s = 0`, carrying `c`, the callbacks run when it settles), settled by the key's `data` chunk through the table's own `apply` and rejected by `close(error)` when the response ends (L1 — a value that never comes is an error where it is read, not a silence); a version bump drops the superseded table and its reads. The frames host keeps only the `record.pending` count (a fresh mount waits for its record, the covering `<Loading>` pends on the landing alone) and one fan-out helper; `pendingRef` / `settleWait` / the per-store waits are gone. `FrameHostOptions.closeData(frameId, version, error?)` (new, `@experimental`) tells the integration a response ended; the shared host closes that response's table. The transport awaits `prepareData` before a `slot` chunk whose args carry a `{$ref}`, as it does before a `data` chunk, so `resolve` always has a table. Frames eager client −505 min / −174 br (34,272 / 11,367 → 33,767 / 11,193); the lazy decode chunk +420 / +161.
- 3c7631a: ABANDONED_FLIGHTS no longer fires for a frames slot arg that every re-shipped record re-reads while it is still pending (#3852). Dev builds mark the per-key slot-arg memo with an internal option that the check skips; the memo's flights are still recorded and still counted in `feedback()`.
- 7233451: Frames: the server-announced tier mechanism (frames savings pass §2, Phase B — the seam alone; no tier is cut yet, every capability stays eager).

  The server learns at render time which frames-client capabilities a response or a document needs — it mints each feature — and announces their names so the client can start the tier's import in parallel with the content instead of at first use: on a frame stream, the `X-Frame-Tiers` response header (the tiers the sync render pass minted) and, for a tier first needed after the head left, an in-band `tiers` member on the next chunk out (`FrameChunk.tiers`, additive); on a document, the `_$HY.r["sc:tiers"]` hydration record (cumulative, re-written at each new mint) plus a `<link rel="modulepreload">` per tier whose chunk URL the integration gave (`frameTransformDirectResult(value, { id, args, tierUrls })` — the server does not know the client's chunks; absent, the record alone carries the name). The sink's `needs(tier)` runs at the mint sites: a binding-slot position read (`bind`), a nested server-content region (`regions`), an assets chunk (`assets`), a traced container in a slot arg (`trace`), a `live` response (`wire`). A sync `renderToString` document announces nothing (no shared render slot); the client detects.

  The client (`@solidjs/web/frames`): `installServerComponents(host?, { tiers })` takes the tier → loader map (`() => import(...)`, the module exporting `install()`), reads the document's record and starts each named load; `applyFrameResponse` reads the header before the body and `chunk.tiers` at each chunk, and a `data` chunk awaits the tiers it names before it decodes (its node tree needs them). A fresh mount whose tier is not resident — a data occurrence's `bind`, a region-carrying record's `regions` — waits like a recordless called occurrence: on the adopt path that wait is one more reason in the frame's registered hold (frames-rulings 3.1 — the event-replay window stays open, hydration-done waits), on the stream path the record stays pending in the store; the readiness check itself starts the load when nothing announced it (detection is the fallback), and the install flushes every live frame so the held occurrence mounts with the record it was held on. A name with no loader is resident (eager), which is every name today.

  Measured before written (edited dist copies, `scripts/size`): frames eager client +473 B min / +145 B br (≤ +150 budget; the plan's ≈ +100 estimate, ×2.5 pre-estimate ≈ +250); pages +478 min; every non-server-component scenario 0 B. Frames server dist +793 B min; `@solidjs/web`'s own server entry 0 B.

- 7233451: frames: the trace tier's update-site wait. A MOUNTED occurrence's new slot record whose args carry a `{ $tr }` container-trace marker while the trace tier is absent (a live slot op minting the page's first trace after the shell, a refetch adding a projection arg) now stays pending in the store: the live binding keeps the args it shows, the tier load starts, and the install's flush applies the record as an args change with the marker materialized. Before, `#syncSlots` guarded only the fresh mount (`needsTrace`) and the regions tier at the update site (`needsRegions`), so such a record was pushed into the live binding raw — the marker read as the value. Mirrors the regions tier's update-site wait.
- 7233451: frames: the container-trace materializer is the frames client's traces tier — `@solidjs/web/frames/trace`, loaded through the server-announced tier mechanism (`prepareTier("trace")`), so the store engine leaves every server-component page that never meets a trace (page base −6.6 KB brotli, page live −6.7 KB; frames eager −83 B). `solid-js/internal/container-trace` is a new `solid-js` entry carrying `materializeContainerTrace(marker, claiming?)` (the store engine reached through `@solidjs/signals`, the hydration dispatch `withStoreHydration` and the patch protocol read back from `solid-js`); the materializer leaves `solid-js`'s main and `solid-js/internal` entries. The eager frames client keeps the trigger: the loader entry, the held-set predicate (an adopt-time record whose args carry a `{ $tr }` marker while the tier is absent is held under frames-rulings 3.1 — its server interior on screen, hydration-done waits — and mounts with the record it was held on, a replacement applying as an args change), and the `claiming` hint (`FrameHostOptions.revive(value, claiming?)`), which keys the materializer's parked backlog on the claim again: a fresh mount reads the fold of its whole backlog at once.
- e44b2e4: Hydration: a `<Loading>` around `lazy()` whose module is still loading when hydration starts no longer moves its server-rendered nodes once the module lands. The boundary claims those nodes on its late resume, but the enclosing insert had tracked its region as empty, so it re-inserted them, which moved connected nodes and blurred a focused input. While hydration is in progress, an insert whose region is untracked now leaves the incoming nodes in place when every one of them is already a child of its parent. Once hydration completes, inserts behave as before. Fixes #3749.
- 01e80a6: The hydration bootstrap marks every promise the inline payload files under `_$HY.r` as handled when it lands, so a serialized async read that rejected under an `<Errored>` (which already rendered its fallback) no longer raises `unhandledrejection` in the browser. A consumer reading the record still receives the rejection.
- be82cf3: Observe: one interaction frame per event, not per listener. `InteractionRef` takes an optional `event`; frames with the same `event` re-enter one interaction record, which stays joinable for the event's dispatch and is recorded at the next task. The web runtime keys its frames by the DOM event, and `@solidjs/web` exports `dispatchAsInteraction(e, fn)` so a listener outside the runtime (a router's `document` click handler) joins the frame of the same event — `fn()` in production builds. One anchor click is now one interaction record carrying both the `onClick` work and the navigation (#3754).
- 4f67697: **Breaking:** only `on` followed by an uppercase letter (`onClick`, `onPointerDown`) is an event handler. Lowercase `on*` names (`onclick`, `onmouseover`) are plain attributes everywhere:
  - Both compilers compile `onclick={expr}` like any other attribute (`setAttribute`, reactive when `expr` is dynamic) instead of binding a delegated or native event, and SSR renders it as an escaped attribute instead of dropping it. A leftover 1.x `on:click={fn}` is likewise a plain namespaced attribute (it previously compiled to `addEventListener(":click", fn)`).
  - `@solidjs/web` `spread`/`assign` set lowercase `on*` keys as attributes, the server spread walk renders them, and `useHead` applies lowercase `on*` attributes (camelCase handler names stay skipped). `ssrAttribute` escapes a function value instead of interpolating its source raw.
  - `@solidjs/html` and `@solidjs/h` elements wrap a function passed to a lowercase `on*` in a getter like any other attribute; only `onXxx` and `ref` are exempt.
  - `@solidjs/html` components follow `@solidjs/h`'s rule: every zero-argument function prop, `onXxx` handlers and `ref` included, is a getter, so a component handler must declare its event argument (`onClick=${e => …}`).
  - New dev-only check `LOWERCASE_EVENT_ATTRIBUTE` (added to the `DiagnosticCode` union): warns once per attribute name when a function is set on a lowercase `on*` (or `on:`) attribute, naming the camelCase handler to use.

- 41fdf96: `reportRequestFailure(error, event)` (`@solidjs/web`, server) reports a failure that fails a request outside any render or server function the runtime reports, such as a middleware throw that a framework's request handler catches. The ambient server error hook hears it as `kind: "request"`, `handling: "failed"`, with the request event, once per error object, and its return is ignored. With no hook registered the failure goes to `console.error`, as a render that fails before its shell does. `ServerErrorSite.kind` (`solid-js`) gains `"request"`. On the client the function is a no-op.

  A synchronous throw out of `renderToString`, or out of `renderToStream`'s first pass (and so `renderToFrameStream` and `serverComponentResponse`), is now reported to the server error hook as `kind: "render"`, `handling: "failed"` before it is rethrown, where it previously reached the caller without the hook hearing it. A request handler that catches it and calls `reportRequestFailure` adds nothing; the hook hears it once, as the render's.

- 53ef0e6: Single-flight delivery now settles slice entries the server folded while still pending before handing the envelope to the flight-data consumers. A collector may fold values that are still in flight (the router's collector returns its preloads' `query` promises as they stand), and the codec streams those after the response head; since the body decode resolves on the first chunk, the mutation call resolved, and a router action settled (busy state cleared, `onSettled` ran) before the refreshed route data existed. `deliverFlightData`, shared by the plain client and the frames client, now waits for every pending entry (`allSettled`, so a failed read stays with the cache entry it seeds) before running consumers.
- 2656284: `createSSRResponse` no longer hangs when a streamed render ends before its shell flushes (#3719). A render that fails pre-shell (`onError` hears `handling: "failed"`) or is aborted through its `signal` now resolves with a bodyless 500, or a redirect when a `Location` is already on the response stub, and the stub is committed. A render that succeeds with an empty document resolves with an empty 200. The promise still never rejects.
- 9338c00: `createSSRResponse` over a stream result now tears the render down when nobody will read it (#3768). Cancelling the resolved body (the client went away, a HEAD request whose body the host cancels) disposes the render through `renderToStream`'s disconnect path, as cancelling its `readable` does: every async source still being pulled is returned, `onCleanup` runs, and nothing more is written. This emits `SSR_STREAM_ABANDONED` with `data.reason: "consumer"`. A pre-flush `Location` (a bodyless redirect) tears the render down the same way, as the JSDoc already said, but without the finding, because nobody left. Previously both only dropped writes, and the render ran on until its sources happened to end. The render's observe record settles as `"abandoned"` in both cases.
- 7addcc6: Fix two SSR failures when the shell suspends above an `<Errored>` (a lazy memo throwing `NotReadyError`, the router's flash-decode shape). A `<Loading>` below the boundary whose content settled before the shell's suspension did lost its content: the fallback shipped and nothing swapped it, because the fragment inlined into a shell that did not yet hold its placeholder. And a hole that reached a suspension through a returned accessor (`{props.children}` resolving to an `<Errored>` whose subtree is pending — a `lazy()` route with no `<Loading>` between, for one) re-read its expression on every retry, re-creating every component above the boundary — state and pending sources included, so a component owning its pending source never converged. The retry now resumes the accessor that suspended.
- 6f77b1b: Fix the end of a streamed render racing a suspended shell. A `<Loading>` fragment settling while the shell was still suspended (a lazy memo throwing `NotReadyError` above it) could empty the fragment registry before the shell's root holes re-pulled, and the render flushed its serializer then: everything the re-pull serialized was dropped from the hydration data, and the awaited form (`renderToStream(...).then`) completed with an empty document — or, with an `<Errored>` holding the suspended subtree, never completed. The end of the response now waits for pending root holes.
- 537e945: SSR validates dynamic attribute and tag names: a spread key the HTML parser would not read back as one attribute name (whitespace, quotes, `<`, `>`, `/`, `=`, control characters, or empty) is dropped, as the client's `setAttribute` refuses it; other names are written as is (`&` is no longer escaped to `&amp;`, which the parser keeps literally in a name). A `<Dynamic>`/`ssrElement` tag that is not one element name throws, as the client's `createElement` does.
- 7233451: Add `dynamicComponent`, the component-only sibling of `dynamic` (client and server entries). Same contract, semantics and hydration shape as `dynamic` — the two share one implementation — but its source type excludes tag names, and it never references the element runtime: `dynamic` must be able to render a tag, so one `dynamic` on a page retains `createElement`, `spread`, the prop-collection helpers and the SVG/MathML tables for everyone; `dynamicComponent` never does. It is the documented way to mount a server component (`dynamicComponent(() => getStory(id))`); a server-component page mounted through it sheds ≈ 2.2 KB brotli. `dynamic` is unchanged.
- 8d66ae5: Server bundles that don't serialize no longer retain the serializer's plugin set. Five module-level statements that Rollup shakes but Rolldown (Vite) and esbuild keep are now side-effect free to every bundler: the frozen `DEFAULT_WEB_PLUGINS` array is `/* @__PURE__ */`-annotated, seroval `Feature` flags are read on use, the stub gap-fill header set is built on first use, the event-stream heartbeat's `new TextEncoder()` is annotated (and no longer built at import time by `dist/server.js`), and the flash-cookie matcher is a regex literal. A server bundle importing only `isServer` or `getRequestEvent` drops from ~11.7 KB to ~1.6 KB minified (seroval bundled; Rolldown), and `renderToString` bundles shed ~260–380 B. No behavior or API change.
- Updated dependencies [4b4c2cb]
- Updated dependencies [21ff8f8]
- Updated dependencies [3c1d512]
- Updated dependencies [9a213bb]
- Updated dependencies [b0c6e6a]
- Updated dependencies [da84bd9]
- Updated dependencies [3c1d512]
- Updated dependencies [3c1d512]
- Updated dependencies [3c1d512]
- Updated dependencies [9d89df7]
- Updated dependencies [7233451]
- Updated dependencies [759a9b6]
- Updated dependencies [e345dc7]
- Updated dependencies [41fdf96]
- Updated dependencies [87a3862]
- Updated dependencies [7addcc6]
  - solid-js@2.0.0-rc.14

## 2.0.0-rc.13

### Patch Changes

- 1f9d41a: Public hydration API, so data libraries (Solid Router, TanStack Solid Query / Router) no longer reach into `sharedConfig` from `solid-js/internal`:
  - `isHydrating()` (`solid-js`): whether the running code is claiming server-rendered DOM — the root pass of `hydrate()`, or code under a streamed boundary while that boundary resumes. `false` on the server. Not reactive.
  - `isHydratable()` (`solid-js`): whether the calling owner sits where hydration applies — `false` under `<NoHydration>`, `true` again inside a nested `<Hydration>`, `false` with no owner; on the server it also requires the owner to belong to a render in progress. The client `<Hydration>` stays a passthrough: a client `<NoHydration>` zone renders only outside hydration, so there the answer stays `false`.
  - `getHydrationWriter()` (`@solidjs/web`, server): the caller's render's keyed server-to-client channel, found through the owner, else through the request scope when exactly one render is open for the request; `undefined` outside a render and on the client. `write(key, value, { deferStream })` — the first write of a key wins, a key counts as written only once serialized, a write after the render closed returns `false`, and a promise under `renderToString` throws. Writes are not gated on `<NoHydration>`: the library decides with `isHydratable()`.
  - `takeHydrationValue(key)` (`@solidjs/web`, client): reads and removes the value written under `key`, as a `HydrationValue` — `resolved`, `rejected`, or `pending` with the streaming promise. `undefined` on the server. Tests can seed `globalThis._$HY = { r: { key: value } }`.
  - New types `HydrationWriter` and `HydrationValue` (`@solidjs/web`).

- Updated dependencies [b68a907]
- Updated dependencies [1f9d41a]
  - solid-js@2.0.0-rc.13

## 2.0.0-rc.12

### Patch Changes

- 5bef430: Move `createErrorBoundary`, `createLoadingBoundary` and `createRevealOrder` types to `solid-js/internal`; they remain runtime exports of `solid-js` but are no longer part of its public types (#3709)
- 829f981: Fix `class` object values rejecting `undefined` at the type level. `ClassValue`'s record form was `Record<string, boolean>`, so `class={{ active: props.active }}` with an optional prop did not type-check, which 1.x `classList` allowed. The runtime already treats `undefined` as off.
- ad1ecc5: `dynamic`: a kept resolution's address delivery no longer trips the dev owned-scope write guard when the source is a memo that already settled the server-component call (`todos = createMemo(() => getTodos())`, `dynamic(() => todos())`, `refresh(todos)` in an action — the multi-flight shape; the hydrated document's first refetch takes the same path). The delivery then runs inside `dynamic`'s own compute rather than a promise microtask; the per-site address signal is now created with `ownedWrite`, since nothing in that compute reads it back. Before, dev builds threw `REACTIVE_WRITE_IN_OWNED_SCOPE` into the nearest error boundary on the first refetch.
- cbf47d5: `getRequestEvent()` no longer returns another request's event. When the request store came back empty (a sync-only `async_hooks` polyfill after an `await`, a callback the store does not follow), it fell back to the module-global `sharedConfig.context.event`, which belongs to whichever render started or finished last, so under concurrent requests one request could read another's headers, cookies, and locals, and a direct server-function call could run under the other request's event. The fallback now resolves through the caller's owner to its own render's context (where an integration such as Solid Start writes the event), so a render pass the runtime drives keeps its event; a read that no render can be attributed to (async user code after an `await` with no store, code outside any render) returns `undefined` with the existing warning.
- 7f9bd7a: `lazy()`'s `preload()` and `moduleUrl`, and `getTraceContext()` outside a request scope, resolve the caller's own render instead of the global SSR context

  Both read the module-global `sharedConfig.context`, which is whichever render started or finished last. A `preload()` or `moduleUrl` read made outside the component's own render pass (a route data function, code after an `await`) registered its modulepreload/stylesheet hints into, and resolved its URL through the manifest of, whatever render held the global, possibly another concurrent request's page. An unscoped `getTraceContext()` read the same way could return another render's trace. Both now resolve the render through the caller's owner, walking to the render root the renderer claimed. A call no render can be attributed to hints nowhere, and `moduleUrl` returns the raw specifier and `getTraceContext()` returns `undefined`. The component's own render still registers its assets when it mounts. A render's `"render"` observe record settles under the render's root owner, so its listener still reads that render's trace.

- 51a1a49: Server errors reach their own request's `onError`, never another request's. The server error hook picked the per-request hook off the module-global `sharedConfig.context`, which is whichever render touched it last, and a finished `renderToString` context stays there. So a failure that landed later from async work went to another in-flight or finished request's `onError`. That request's handler got the error with all its details, and its return became the wire value this request's client received. The affected paths are a `<Loading>` boundary failing from its resume loop (`failed` pre-shell, `client` post-shell), a streamed hydration value that won't serialize, a server function dispatched over HTTP without a handler `onError` (its thrown tail and result-graph channels), and an in-process server-function call during SSR that rejects late or is made after an `await`.

  `reportServerError` no longer reads the global context. Every caller passes the hook of the render or request the failure belongs to. Boundaries pass the `errorPolicy` of the context they were created under, and the renderer passes its own `onError`. An HTTP-dispatched server function uses its handler's hook. An in-process call uses the hook of the render serving the request it was made under, which the render files against its request event when it starts. A failure no render or request owns reaches the ambient `configureServerErrors` hook alone.

- 1ad0be0: Fix SSR `class` and `style` objects rendering a leading separator when their first entry is skipped (`class=" on"`, `style=";top:1px"`). `ssrClassName` and `ssrStyle` added the separator by loop index; it now depends on what was already written.
- ad1ecc5: Server components: attribute slots are rebuilt as one slot per data context, bound per position; the spread shape and behavior claims are gone. A slot renders one of two things — markup, placed as `<props.x />`, or **attribute values**: a called slot's result is a plain object the server template reads by property at positions (`class={row.rowClass}`, `hidden={row.removed}`, `checked={row.done}`, `onInput={row.toggle}`, `ref={row.el}`). Each read marks the element (`_s:class="row#0001:rowClass"`, `_s:on:input="row#0001:toggle"`, `_s:class="list:allDone=completed"` for a class-name read) and the client binds exactly those positions: it runs the fill once per occurrence, writes the values that change per position, dispatches events to the current handler, fires `ref` once, and a morph skips the positions a fill owns. One call is one occurrence, grouped by data context, consumable across many elements; a call repeated within a render (a component prop getter re-evaluated per read) is one occurrence and one record — by `$key` when given, by structural args otherwise, so `$key` is optional and names an entity for state that must follow it across responses. On the document face the fill runs at t=0 so values are in the HTML before JavaScript and hydration binds the same nodes; on the stream face reads yield stand-ins and the record carries the args.

  The rule, in one sentence: a slot property is a JSX attribute value, whole, and nothing else. A stand-in that is stringified, used in an expression (`Symbol.toPrimitive`; reason `coerced`), placed as text, or reached inside template quotes renders **nothing on either face** and reports `ATTRIBUTE_SLOT_POSITION` (dev), so a misuse shows on the first render rather than the first refetch. A stand-in passed in another slot's argument — at the top or nested in plain objects and arrays (`{ nested: { x: row.done } }`, `[row.done]`; a `Map`, `Set` or class instance is not walked) — is not data the server has: the arg carries `undefined` at that path on both faces (the record, and the document face's t=0 fill reads the same), with a finding (reason `arg`, `data.path` when nested). A cyclic arg crosses the border as a cycle (three walks used to overflow the stack on it; the border walk `toBorderForm` — every document-face serialization — is copy-on-write with no per-node bookkeeping on ordinary data, measured at or below its previous cost, and falls back to a memoized clone once a cycle is met past depth 16, with replacements reused so a shared generator is seated once). A value reachable at two arg paths crosses as one (one seat for one generator, the identity the input had); a stand-in shared between two paths is reported once, at its first. On the runtime spread path, a stand-in at a `prop:*` key is a finding (reason `prop`; the compiled form drops `prop:*` as SSR always has). Fill output keys are the fill's, save an explicit reserved set (`$`-prefixed, digit-leading, `length`, `slice`, `t`/`h`/`p`, `then`, `constructor`/`toString`/`valueOf`/`toJSON`): a key that shadows an `Array.prototype` method (`filter`, `at`, `map`) binds as data on both faces. The frame client reports the otherwise-silent failures — an element whose markers can never bind because no fill resolves for the prop, or a called occurrence's args record never arrived (reason `orphan`, `data.why` `fill`/`record`, once per occurrence), and a fill that is not a function or returns a DOM node or a non-object where data was read (reason `fill-shape`). Handler positions get one listener per element and event, dispatching to the current fill's handlers; a rebind that releases a key clears the attribute it wrote; an occurrence's end detaches the listeners it attached, so a kept un-keyed element carries one listener (not one per occurrence that bound it, firing twice) and a dropped occurrence's handler never runs through its disposed fill. On the document face `claims` is armed on a render context derived from the page's for the component's subtree, so the page's elements after a server component keep the pre-slot spread walk. Named `ref`/`on*` on a spread element (`<button {...rest} onClick={row.go} />`) bind like every other handler position: `ssrElement` takes the compiled claim map as an optional seventh argument (a thunk keyed by source index, read only under an armed render context) and reads it — and the spread's own handler keys — through `ssrClaim`'s logic (arrays of refs, merged duplicates, handler tuples, the `server-local` finding). A handler position settles in source order, as the client's `spread`/`merge()` do: the last source that _has_ the key — a spread or a named attribute at its position, whatever the value, `undefined` included — owns it, and a nullish owner binds nothing (`<b {...rest} onClick={cond ? row.go : undefined}>` binds nothing on both sides when `cond` is false); refs merge whatever their order; one marker per position (see the compiler changeset). A merged array ref (`ref={[a, b]} ref={c}`) binds every entry on the template path too. The lazy-asset resolution cache is created on the root render context, so a `lazy()` under a derived context (a Loading boundary, a server-owned frame) and one outside it share one cache — one resolver call per module per request. Under the `serverComponents` compiler option a dynamic `class`/`style` on an intrinsic element compiles to `ssrElementAttribute`, so `class={undefined}` writes nothing where template quotes wrote `class=""` (nullish is "not set", as for every other attribute). `@solidjs/web` now ships `skills/server-components/SKILL.md` (the package's `files`) with the rule, the fill idiom and the diagnostic's reasons.

  Surface added: `AttributeSlot<P, J>` from `@solidjs/web/frames` — `(props: P & { $key? }) => J`, `props` optional when `P` is empty; the `_s:*` markers, `SLOT_VALUE`/`slotValue`/`isSlotValue`, `SLOT_MARKER`, `SLOT_FACE_*` from `@solidjs/web`'s server entry as the runtime surface; the `ATTRIBUTE_SLOT_POSITION` diagnostic code (reasons `spread`, `stringified`, `coerced`, `inline`, `text`, `markup`, `server-local`, `reserved-key`, `arg`, `prop`; client: `orphan`, `fill-shape`). Removed: the `_bnd` behavior-claim marker, `CLAIM_PROP`, `BEHAVIOR_CLAIM_DROPPED` (a server-local function at a handler position is now `ATTRIBUTE_SLOT_POSITION`), the frame `props` option and `FrameHostOptions.delegate`/`FrameOptions.delegate`. The client frame's binding reads slot values in the render effect's compute phase, so a fill of getters tracks each position's own reads.

- ad1ecc5: Frames: a refetch of a server-component call that a boundary is already showing now settles when its response has applied, not at the response header. The header is not an answer for a showing call — until the new content lands the boundary still shows the previous render — so `isPending(source)` stays true through the refetch and a `yield refresh(source)` inside an action holds its transaction (and any optimistic write in it) until the refetched slot args are on screen, matching what a single-flight mutation already does. Cold mounts and switches to an address nothing shows keep header-time resolution.
- fe1eb68: The route the document arrived on, declared by the router with the call it already uses. `NavigationRef.initial` on `OBSERVE.attribution.withOrigin`: a router wraps the work that establishes its initial match (building its context) instead of a location write, on both sides. On the client the attribution engine opens the frame at the time origin (`at` defaults to `0`, the document's own navigation start; a router mounted late passes its own), takes no `from`, and settles it `committed` with `writes: 0` when the frame closes, so the first `"navigation"` record (`NavigationEvent.initial: true`) names the route the page loaded as — the pageload's route pattern, which every navigation but the first already had. It is a declaration, not a timing: kept out of `feedback().navigations`. On the server, where there is no engine, the server entry's `withOrigin` files the ref on the render, and the request's `"render"` record carries it as `RenderEvent.route` (`{ name, to, params }`, read from the ref when the render settles) — the name a consumer gives the request (`http.route`) where the URL would scatter one page across as many names as it has parameters. New type `RenderRoute` from `@solidjs/web`.

  `NavigationRef.interaction`: a router that awaits between the request and the write (guards or loaders resolved in its core before it publishes the location) captures `OBSERVE.attribution.currentOrigin()` in the request and hands it back on the ref, and the write it publishes later joins the click as if it had been synchronous. Declared beats ambient: the key's presence is the declaration, and an interaction on the stack at write time is used only when the key is absent.

  `formatOrigin` renders the initial declaration `initial navigation to /users/:id (/users/42)`. Prod artifacts byte-identical; the observe tier's client artifacts byte-identical.

- fb4e637: `sharedConfig` and `$DEVCOMP` are no longer part of `solid-js`'s public types; they are typed from `solid-js/internal` (not public API, no semver guarantee). Their runtime exports from `solid-js` are unchanged. Libraries that import `sharedConfig` from `solid-js` must switch to `solid-js/internal`. Under `skipLibCheck: false`, `solid-js`'s declarations now type-check clean (they re-exported both names after stripping them, #3709). The `REACTIVITY_HALTED` message now points to `<Errored>` only.
- ad1ecc5: JSX typings: `$key?: string | number` is declared on intrinsic elements (`JSX.CustomAttributes`), the entity identity the frame morph matches keyed server elements by. Both compilers already handled it (SSR → `_key`, DOM strips it); TypeScript rejected it.
- 0bf5758: Observe tier: `OBSERVE.include(owner)` and a body viewer's `"call"` record.
  - `OBSERVE.include(owner)` re-admits an owner subtree under an excluded one; `isExcluded` answers by the nearest marked ancestor, so an observer that renders the app inside its own shell (`<DevToolbar><App /></DevToolbar>`) can hide its chrome and still see the app. One mark per owner — a later `exclude`/`include` on the same owner replaces it — and a mark belongs at the owner's creation (the engine caches each node's verdict on first read).
  - `OBSERVE.records.subscribe(type, listener, { bodies?: boolean })` — a listener that reads the live handles an emitter pays per record to take asks for them; `OBSERVE.records.observed(type, "bodies")` is that emitter's second gate, true only while such a listener of the type is installed (`RecordSubscribeOptions` exported from `@solidjs/signals` and `solid-js`). Accepted for any type; meaningful today for `"call"`.
  - The `"call"` record's bodies are taken only under that opt-in — a plain listener (an APM adapter, the performance tracks) gets no `live.request` and the transport's own `live.response`, as before. With it, `live.request` is the request as dispatched (final url and `RequestInit`, `prepareRequest` applied), built into a `Request` of the listener's own — with the body only when it is a `string`, `URLSearchParams`, `FormData`, `Blob`, `ArrayBuffer` or a view of one, and without it for a `ReadableStream` or an async iterable (a streaming upload); `live.response` is an unread `clone()` taken before the transport's decode. The clone is not taken for an event-stream response, is cancelled at settle for a deferred result (a generator's stream — the branch would buffer every chunk for nobody), and falls back to the transport's object when `clone()` refuses (an already-read response a configured `fetch` handed over); the request is absent when the address is relative and there is no `location` to resolve it against, and when the `Request` constructor rejects what the configured `fetch` accepted — nothing taken for the record can fail the call. `CallEvent.name` carries the reference's metadata name (the compiler's dev-only seed, or an explicit label, which survives to production).

- 644eaf3: New **`"request"` record** on `OBSERVE.records` (`CallRequestEvent`, `CallRequestListener`; augmenting `HostRecordTypes` through `solid-js` beside `"call"`): one per server-function request the browser **sent**, delivered at the send — after argument serialization and `prepareRequest`, immediately before the transport's `fetch` receives the request — so a network panel can show a call that is still in flight, or one that never settles, which the `"call"` record (delivered at settle) cannot. `{ side: "client", id, name?, at, method: "GET" | "POST", origin? }`: `id`, `name`, `method` and `origin` as on the call's `CallEvent`; `at` is `performance.now()` at the send (not the call's dispatch — `CallEvent.at` is when the call was made, and the gap is what building the request cost); `side` is the client's today, the server half (the request arrived, ahead of its `"invocation"`) additive later, the way `"frame"` has two halves.
  - **`CallLive` is one object across a call's records** — documented and pinned: the `live` handed to the `"request"` listener is, by identity, the `live` handed to the `"call"` listener at settle, filled in as the call proceeds (`args` from the start, `request` at the send, `response` and `result`/`error` at settle — on every settle, whether or not a `"call"` record goes out, so a `"request"` listener alone reads the outcome off the object it holds). An in-process consumer joins a call's request to its settle by identity — the way `origin` joins a record to the interaction's — with no id-plus-time join and no sequence number. It is one mutable object and one `Request` shared by both records: treat it as read-only, and read the request's body through `live.request.clone()` so the other record's listener still can.
  - **Gated per call, delivered per emission**: every gate is read once at the call's start — the observation exists when either `"call"` or `"request"` is observed; a `"request"` record is built only if `observed("request")` and a `"call"` record only if `observed("call")` were true then (explicit now — a `"request"` listener alone gets no settle record). Each record is delivered to the listeners installed when it fires, so a listener subscribing mid-call can receive a `"request"` and never that call's `"call"`, or a `"call"` without its `"request"`. `bodies` on a `"request"` subscription governs `live.request` alone: the request is reconstructed when `observed("call", "bodies") || observed("request", "bodies")`, set on `live` before the `"request"` record is delivered; the response clone stays the `"call"` listener's opt-in. `at` is read before the reconstruction, so its cost is not in the send's timestamp.
  - **What emits nothing**: a call that failed before its request was built (argument serialization or `prepareRequest` threw) emits no `"request"` — nothing was handed to `fetch` — only its `"call"` settle; a call whose fetch never settles emits `"request"` only; a call an integration answered locally (`intercept`) emits neither. A `fetch` that throws synchronously still emits `"request"` ("left" means handed to `fetch`). A deferred/streaming result emits `"request"` at the send and `"call"` at handoff, as today. A throwing `"request"` listener is reported and cannot break the call; listeners run synchronously before the send, so a slow one delays the fetch — hand work off to a microtask.
  - Production artifacts are byte-identical: everything lives behind `IS_OBSERVE`. Not in the diagnostics capture's `RECORD_TYPES` (capture artifacts keep settled summaries only); no performance-tracks change.

- e040dae: Server `serialize` checks its own render's closed state instead of the global context, so a `renderToString` finishing during another request's stream no longer drops that stream's later hydration records
- ad1ecc5: SSR: `ssrElement`'s spread walk keeps its pre-slot shape on the hot path. Attribute-slot handling — a `class`/`style` object, a stand-in at an attribute or behavior key, a slot's return among the sources — moves into helpers reached only for object values and non-literal sources; a string `class`/`style`, a plain attribute and a plain source cost what they did before slots (`spread-static-tail` bench: the two-source forms had regressed 7–28%).
- Updated dependencies [7b8fd28]
- Updated dependencies [5bef430]
- Updated dependencies [7f9bd7a]
- Updated dependencies [51a1a49]
- Updated dependencies [d0e487b]
- Updated dependencies [fe1eb68]
- Updated dependencies [fb4e637]
- Updated dependencies [0bf5758]
  - solid-js@2.0.0-rc.12

## 2.0.0-rc.11

### Patch Changes

- solid-js@2.0.0-rc.11

## 2.0.0-rc.10

### Patch Changes

- ce17c29: Type the anchor's scroll opt-out as `noscroll`, not `noScroll` (solidjs/solid-router#605). The client-navigation contract on plain `<a>` elements is spelled lowercase — `link`, `state`, `replace`, `preload` — like every other HTML attribute in these types (`novalidate`, `autofocus`, `crossorigin`), and the router documents and reads the lowercase form (`a.hasAttribute("noscroll")`); `noScroll` was the one camelCase outlier, so the spelling the router README shows was a type error. Runtime is unchanged: `setAttribute` and the HTML parser already lowercase the name, so existing `<a noScroll>` markup keeps working and only needs the spelling updated to type-check.
- fd36d37: `attribution.enable(opts)` now returns the release of the hold it takes (idempotent, like `subscribe`), and options combine across holds by the most demanding request per key (the log prints while any holder wants it, a check runs while any holder wants it at the most sensitive threshold asked for, `historyLimit` is the largest), so a hold adds to what the engine does and never takes away what another asked for — a track enabled with `log: false` beside a console session leaves its log alone, in either order — instead of every call rebuilding the options from defaults. `disable()` is the full teardown whatever holds are outstanding (the console's reset), so re-enabling to reopen a window and calling `disable()` once cannot strand a hold. `enablePerformanceTracks` releases through the token. Dev builds create a component's `console.createTask` task only for components rendered while an attribution engine is installed — the stack capture per call roughly doubled dev mount for a session with nothing enabled; the tracks enabled at bootstrap still see every component's site.
- fd36d37: Attribution engine: shared-consumer foundation
  - `attribution.enable(opts)` is a hold on the engine and returns its release (idempotent, like `subscribe`). The engine is one per page and shared by every consumer (a profiler track, an APM adapter, a diagnostics capture); it stays installed while any hold remains, and the last release uninstalls and clears everything. Options combine across holds by the most demanding request per key — the log prints while any holder wants it, a check runs while any holder wants it at the most sensitive threshold asked for, `historyLimit` is the largest — so a hold adds to what the engine does and never takes away what another asked for, whatever order the holds were taken in; releasing a hold withdraws its requests. A hold taken while already enabled opens a fresh window over the ring buffers and folds without disturbing live tracking state or other consumers' subscriptions. `disable()` is the full teardown whatever holds are outstanding (the console's and a test harness's reset) — a consumer sharing the page releases its own hold instead.
  - New `AttributionOptions.checks` (default `true`). `false` turns off all five cost checks — `hotRuns`, `hotTime`, `wideDeps`, `unstableMemos`, `wideWrites` — at once, so a records-only consumer pays for none of their bookkeeping. Hold/long-hold/waterfall tracking are unaffected.
  - `isSilentHold` and `isLongHold` are exported from `@solidjs/signals/attribution` (inert in prod), so consumers apply the engine's own hold verdicts instead of thresholds of their own.
  - `InteractionEvent.at` is now the browser event's own `timeStamp` when `@solidjs/web` dispatches the handler (guarded against epoch-clock stamps), so it equals `PerformanceEventTiming.startTime` for the same interaction — a direct join to INP. New `InteractionEvent.inputDelayMs` reports event creation → handler entry; `handlerMs` is now entry → return, and `settledMs` continues to measure from `at`.

- fd36d37: Attribution engine: timeline records, and a `flushStart` hook

  Five new listener-gated records on `attribution.subscribe`: `create` (a computation's creation run — the mount flame), `effect` (an effect callback, timed and joined to its compute run), `flush` (one scheduler drain: runs, creations, whether it parked a transition, the interaction it served), `flight` (an async flight from origin to landing or abandonment, with the async node's owner path) and `fallback` (a loading boundary's fallback from show to hide). None is built, logged or folded unless something is subscribed to its type, so the console/agent readers pay nothing for records only a timeline wants. `OBSERVE.subjectOf` answers for the node-bearing ones.

  Core: a `flushStart` hook beside `flushEnd` (one drain, never nested), and `effectRunStart` now fires in observe builds like its `effectRunEnd` twin, so writes inside effect callbacks carry their `effect` origin in observe too, not only in dev. The observe core grows by 67 bytes minified; prod is byte-identical.

  The engine's effect-frame → node map is now filled by the first write inside a callback rather than by every callback (every reader resolves it through a write's origin, and most effect callbacks never write), which removes a WeakMap write per effect callback from the enabled engine's hot path.

  `@solidjs/web/performance-tracks` paints the new records: creation runs and effect callbacks on the `Effects`/`Memos` tracks, drains on the `Propagation` track (one wave per drain), flights and fallbacks on a new `Async` track.

- 5e46732: In the dev build, a live `GET()` grant now survives an SSR program reload that re-evaluates the server module without the module that declared the read: a router's `query()`-declared reads no longer answer 405 until the next document render (#3564). The carried grant is provisional and dispatch-only — the origin gate stays on for that id, so a cross-site GET still answers 403 — until the live binding re-declares `GET()`; a `GET()` on a reference from the earlier evaluation grants nothing and no longer throws. Production builds are unchanged and still revoke the grant on every rebind (#3129).
- 56918c6: Close a serialized async iterator once the response that carries it is abandoned. When a `renderToStream` consumer cancels the readable or a `pipe` sink throws, the render is disposed, but the tapped iterator handed to the serializer kept delegating `next()` to the source, so an iterable memo, an async memo that resolves to an iterable, and a generator projection kept pulling (or never ran their `finally`) for as long as the source lived. The tapped iterator now answers `done` and calls the source's `return()` once its computation is disposed, and the projection pump closes its source when it stops for disposal. The render's wind-down also closes the serializer, which returns every async iterator it is still pulling — including a source whose pending `next()` never settles, which the disposed check on the next pull could never reach.
- fd36d37: `sourceNames.bindings`: compiled binding effects are named by what they write. An attribute effect gets `<tag>.<attribute>` as written (`span.textContent`, `div.class:active`, `div.style:color`; a template's merged effect lists all of its bindings), a hole's insert is named for the parent it fills (`div.children`), and a spread passes its tag so the runtime labels its attribute effect `div.spread` and its children insert `div.children`. The names travel as a trailing options argument on `effect`/`insert` (`{ name }`) and a trailing string on `spread`; `@solidjs/web`'s `effect`, `insert`, and `spread` accept them and put them on the render effect nodes, where the dev and observe tiers show them in owner paths, attribution chains, and the Propagation track — a binding effect reads `span.textContent ← count` instead of `effect ← count`. Production ignores the names; output with the option off is unchanged. DOM output only; `sourceNames: true` turns it on with `components`.
- fd36d37: Rename the compilers' `componentNames` option to `sourceNames`, now `boolean | { components?: boolean }`. `sourceNames: true` (or `{ components: true }`) is what `componentNames: true` was — the tag as written in source as `createComponent`'s third argument, on DOM and SSR output. The option is now the home for every kind of source name the compilers can carry into output for the dev and observe runtimes to label the reactive graph with (binding effects and primitives follow); the object form picks kinds. `@solidjs/compiler` rejects `componentNames` as an unknown option, so a stale `@solidjs/vite-plugin` fails loudly rather than compiling without labels.
- 7599885: Dev diagnostic `UNSCOPED_HOLE_ALLOCATED_IDS`: an unscoped hole that took hydration ids at a position the other side does not share (#3567 follow-up)

  The one hydration-key gap left after #3599 is a bare identifier bound to a function — `const renderHead = () => props.header; <div>{renderHead}</div>`. The compiler sees a value and scopes nothing; both runtimes unwrap the function, but not at the same point (the client's `insert` at the statement, the server's `ssr()` inside the walk after every scoped sibling reserved its slot), so the keys of the hole's content and of the holes after it permute. `JSX.Element` excludes functions in 2.0, so type-checked code cannot write this hole; by ruling it is **not** scoped (no production cost for a shape the types reject). Instead the dev builds detect the permutation and raise `UNSCOPED_HOLE_ALLOCATED_IDS` (`warn`, kind `render`, once per site) on both server render and client hydrate. The server reports structurally — the counter's next id when the hole was registered (`data.registered`) differs from the one it was evaluated at (`data.before`, `data.after` after it ran); the client, which always builds in place, reports when the content it built inside an unscoped function hole moved the counter and missed a server-rendered key. A function hole with nothing scoped after it lands on the same ids on both sides and stays silent (a boundary's zero-arity `fallback={() => <F />}` thunk built by the consuming hole is that shape). `data.name` is the function; the message names the fix: call the function at the hole (`{renderHead()}`) or pass the built value. Scoped holes, memo and component accessors, `children()`, `<For>` rows and the runtime's own children inserts never raise it.

  Plumbing: a dev-only `sharedConfig.devPeekNextContextId()` on both `solid-js` facades (the next child id of the current owner, read without consuming — on the server without materializing a pending hole slot), installed under the dev gate so the prod and observe artifacts of `solid-js` and `@solidjs/web` are byte-identical to before.

- 6717d35: Diagnostic code consolidation. Codes are public API (the Sentry fingerprint roots); three renames.
  - `WIDE_WRITE` is folded into `HUGE_FAN_OUT` — one code, one threshold story. The core's always-on check warns at 2000 subscribers; the attribution engine's `fanOut` threshold (default 250, was `wideWrites`) warns earlier while it is enabled and reports through the same emitter, so `data.count` is the subscriber count and, from the engine, `data.write` says which write reached it (`"write"`, `"refresh"`, `"async"`). One WeakMap dedupes both reporters (re-warn after another 500). `AttributionOptions.wideWrites` → `fanOut`.
  - `SERVER_FN_ERROR_SANITIZED` and `SSR_ERROR_SANITIZED` are one code, `SERVER_ERROR_SANITIZED` — the same fact from two roads. `data.source` is `"server-function"` (severity `error`, from `@solidjs/web/server-functions`) or `"ssr"` (severity `info`, from the SSR `<Errored>`/rejection path); `data.error` is the original and `data.wire` the replacement on both.
  - `ASYNC_WATERFALL` is client-only again: the server's boundary-passes verdict is its own code, `SSR_BOUNDARY_WATERFALL` (kind `ssr`; `info` for two sequential waits, `warn` for three or more; `data: { boundary, passes, sequentialMs }`). `data.side` is gone with it.

- 663031d: Fix the document live channel (`sc:live`) crossing as an async iterator instead of a ReadableStream. The hydration serializer's channel guard (#3468) treated every async iterable as a source to wrap, and Node's `ReadableStream` is one — so the frame sink's hole/attr op channel reached the client in a shape its pump (`getReader`) never reads, and a server component streaming into the initial document froze at its first value (the chat welcome stopped after its first paragraph). A `ReadableStream` now keeps its type through the guard: a stream over the source's chunks whose failure crosses sanitized, like a rejection.
- 1d3ec5d: `dynamic`'s source type admits `AsyncIterable<T>` — the answer of a `live` server component reference. Type-only: `dynamic` is a memo and already pumped the iterable.
- 1d3ec5d: `dynamic`: a live server component's reconnect after its source switched arguments keeps the mounted instance at the standing address. The binding equals-gate read "the address that is not the delivered one" as incoming, but the memo holds its first (kept) resolution forever, so the reconnect's re-yield of the standing binding swung the frame back to the document's address and the reconnect's render landed where nothing was bound. The gate now reads its arguments as `(prev, next)` and delivers `next`'s address when it is not the one showing.

  Signals: the lane landing in `asyncWrite` now calls a user `equals` comparator as `(prev, next)`, the order every other commit path uses (it passed `(next, prev)`).

- a360ad0: Fix SSR hanging when a derived async computation reads a bare `ssrSource: "client"` hole inside `<Loading>`. `createMemo(async …)`, `createProjection`, and `dynamic({ deferStream: true })` whose compute throws the client-hole NotReady now classify FINAL — the boundary hands the subtree off to the client exactly as a direct read does — instead of subscribing a retry to a source that never settles and leaving the response open. A client hole that surfaces before the shell has flushed now takes the same fallback + `$$f` route as one found at discovery, rather than rejecting the fragment over an empty region.
- bfc320c: Let the `csrf.origin` allowlist admit a cross-origin caller, and answer it with CORS (#3538). `configureServerFunctionsServer({ csrf: { origin } })` accepted a string, a list or a matcher, but the handler refused `Sec-Fetch-Site: cross-site` (and `same-site`) before consulting it, so an explicitly listed origin was refused by every current browser and WebView — a client-only build in a Capacitor WebView could not call server functions on another host at all. Now a cross-site request carrying a browser-set `Origin` is decided by the matcher: refused when none is configured (today's default) or when it does not answer `true`; `none` stays refused. An admitted cross-origin caller gets `Access-Control-Allow-Origin` echoing its exact `Origin` (with `Vary: Origin`), the protocol's response headers exposed, and the `OPTIONS` preflight answered for the transport's methods and headers — on every response, the labelled unknown-id 404 included. `Access-Control-Allow-Credentials: true` is sent only with the new `csrf.allowCredentials` option, so listing an origin never silently turns on cookie sharing. The same-origin path is byte-identical to before, with one exception: once a matcher is configured, every `GET`-declared read carries `Vary: Origin` — the read stays ungated and `Allow-Origin` appears only for a listed origin, but a declared read is cacheable and its answer now depends on who asked, so a shared cache must not serve a same-origin page's header-less variant to the listed origin. Without a matcher, reads carry no `Vary`, as before. The client's `endpoint` option now documents an absolute URL, with `csrf.origin` as the server-side allowlist that makes it work.
- 3af4696: fix(web): an async `dynamic()` instance serializes its landing and the client adopts it (#3666)

  `dynamic()` no longer opts its memo out of hydration serialization. The per-instance value memo is an ordinary async memo: when the source introduced async (returned a thenable during SSR) its landing is serialized under the instance's id and the client memo adopts the record during hydration instead of re-running the source and waiting on it — the pending beat that committed the enclosing `<Loading>` to a fallback the server never rendered, then missed the SSR'd nodes. A server component lands as a flight reference (`_$SC.r(id, address)` now resolves to the call's binding, so a wrapped `query()` or `async` arrow around a server reference hydrates the same as a direct call), a tag name as its string, and a sync source lands nothing — unchanged.

  A source that resolves to a client component _function_ cannot serialize and is now refused on the server at the point the memo would serialize it — new diagnostic `DYNAMIC_ASYNC_COMPONENT` (recorded on the observe channel; the memo rejects into the nearest `<Errored>` / `onError` in every tier). Move the async upstream (`createAsync`/`createMemo` read synchronously by the source) or use `lazy()`.

  Wire shape: each async `dynamic()` instance now writes one hydration record, and every `dynamic()` instance allocates one more hydration owner id (keys under a `dynamic()` element shift by one slot).

- cf22713: Single-flight mutations that revalidate a server component answer with a frame stream again, and single-flight delivery is one shared path (#3638).

  The fold keys flight data by source — `{ [source]: slice }`, the unnamed collector's slice under `"true"` — but `frameTransformFlightResult` scanned only the top level of `data` for components, framed nothing, and the handler fell back to the plain codec, which cannot encode a function (`Server function result could not be encoded … "function"`). Every single-flight mutation revalidating a server component (the router's `createFlightDataCollector` with server-component routes) failed. The transform now scans each source's slice, frames component-valued entries as regions addressed by their call (a bare function entry is addressed by its key), and keeps the source keys in the serialized envelope.

  Two more halves of the same protocol drift are fixed alongside: the frames client delivered the whole keyed envelope to the unnamed consumer only, and the frame policy stamped a bare `X-Single-Flight: true` that won the header merge and dropped named sources. Delivery is now one implementation in `@solidjs/web/server-functions` (`deliverFlightData`, internal) that both the plain client and the frames client call — each registered consumer receives its own slice, in registration order, with identical metadata handling — and the fold owns the single-flight header on every body shape.

  `ServerComponentHandlerOptions.consumer` and `.codec` (`@experimental`) are removed: they existed for a bundling condition (two copies of the server-function client) that the frames build rules out by construction.

- 78523bf: Fix `X-Frame-Stream: ""` on single-flight server-component responses: the frames server artifacts (`@solidjs/web/frames/server`, all three tiers) bundled their own copy of the server-function runtime, so the invocation the handler recorded was never the one `frameTransformFlightResult` read — every POST server-component call with a flight source registered answered with an empty frame id and the client rendered nothing (#3641). The frames server build now resolves the server-function runtime and its wire layer to `@solidjs/web/server-functions/server` and the SSR runtime to `@solidjs/web` (externals, one instance per app by construction), which also fixes `<select value>` inside a server component streaming unresolved: compiled output armed the select-value gate through `@solidjs/web`, and the bundled renderer copy never saw it. `frames/dist/server.js` drops from ~155 KB to ~44 KB. `ChunkReader`, `createChunk`, `frameAddress` and `serializeStream` are now re-exported from `@solidjs/web/server-functions/server` (internal transport building blocks the frames artifact imports).
- 495db9c: Remove a sole text child of `0` or `NaN` when that hole is replaced with an element, an array, or other content. Those values stay tracked as the raw primitive, and the old truthiness checks skipped cleanup, so the text node was left in place and zeros accumulated on later toggles.
- f41c6a4: Fix `renderToStream` hanging or throwing `TypeError: Cannot read properties of undefined (reading 'emit')` when an async read that rejects is the direct child of `<Loading>` (#3569).
  - `solid-js`: a bare child's throw (`<Loading>{data()}</Loading>`, or a component whose return is the read) now routes through the boundary's error handler exactly like a template hole's does — the fragment rejects and the client re-renders the subtree (`handling: "client"`), instead of escalating to a request failure pre-flush.
  - `@solidjs/web`: a render failure (`failRender`) now completes the consumer — the awaited promise resolves with the HTML produced so far, `pipe()` ends its sink, `pipeTo()`/`readable` close the writable — and the serializer's completion no longer assembles a shell on the disposed render.

- fd8b3df: Fix `hydrate()` halting with `TypeError: Cannot read properties of null (reading '_config')` when a `useHead({ tag: "link", props: { rel: "stylesheet", href } })` sheet is still loading as hydration reaches it (the default with an async entry script), including on a late streamed boundary resume. The `waitAsset` gate memo is created without an owner, and the hydrating `createMemo` tried to peek a hydration id from that null owner; the gate is now `transparent`, so hydration never sees it. `useHead` also no longer gates stylesheets while hydrating: that content is already visible, and a pending read inside a boundary's claim window made the boundary render fresh DOM beside the server's.

  A streamed `<Loading>` boundary whose fragment swap the server holds on a stylesheet (`$dfs`) now resumes when the swap lands, not when its `_fr` record settles. Resuming on the settle claimed against a document that did not have the content yet, then the delayed swap inserted a second copy.

- 1d3ec5d: Live server components reconnect conditionally (frame face). Every frame chunk carries a server-minted digest (`html`: skeleton digest plus a `holes` map; `fragment`/`hole`/`attr`: their own), the mount keeps a ledger of applied content (`Frame.have()`), and the `live` loop asks the frames handler per connect (`responseHandler.resume`) so a reconnect sends the address's version ordinal as `Last-Event-ID` and the ledger as `X-Frame-Have`. A frame render given that list (`FrameStreamOptions.resume.have`, read by `frameTransformResult` at the live address) skips the root when the skeleton matches and emits only the settled holes and attrs whose digest differs — never a fragment or a fallback reveal over content the client names. `FrameChunk` gains `hole` and `attr` members; `FRAME_HAVE_HEADER` / `FRAME_HAVE_BUDGET` are exported from the frames client and server entries.
- 1d3ec5d: Frame renders tear down when their reader is gone. `serverComponentResponse`'s body `cancel()` and the request's abort (`frameTransformResult` / `frameTransformFlightResult` pass `event.request.signal`) now dispose the render through `renderToStream`'s disconnect path — previously `cancel()` only dropped writes and the render ran on until its sources happened to end. `renderToStream` gains a `signal?: AbortSignal` option for this (the `SSR_STREAM_ABANDONED` finding reports it as `data.reason: "signal"`); `renderToFrameStream`, `renderServerComponent` and `serverComponentResponse` accept it through their options. A frame flight response stops at the frame in progress and skips the rest. In `solid-js`, the server pump over an async iterable in frame scope closes its source from the compute's disposal — `return()` now, not at the source's next yield — so a standing source (a change feed, a subscription) does not hold what it subscribed to until an event nobody would see.
- 1d3ec5d: Frames consume `live`: a server component called through `live(fn)` streams as an event-stream frame response (live headers, heartbeat, dev chaos knob) and the reference's loop owns the connection's lifetime — a body ending with the frame open is a death (backoff, reconnect, one morph, no fallback, no remount), `complete` is a completion, supersession from another response cancels the connection so the loop reconnects, and one live connection is held per address. `getServerFunctionInvocation()` reports `live`; `serverComponentResponse` takes `live`. Without a loop, a frame response ending before a started frame's `complete` is now that frame's error.
- 1d3ec5d: Live server components on the document face (Stage 8 B3)

  Server: a component a `live` server function answers with renders into the document under a live scope — every async source it reads takes its first value into the markup and is closed, so the document completes; nested server components inherit the scope. The scope is judged from the memo's owner, which also fixes an unbranded thenable-resolved stream in server-component scope serializing instead of pumping. New dev-only check `SSR_UNDECLARED_LIVE_SOURCE`: an undeclared async iterable still pumping five seconds into a document render is named (frame-stream renders are never judged).

  Client: the frames intercept is consulted synchronously by `live()` and its answer rides on the iterable (`LIVE_LOCAL`); a hydrating `dynamic()` adopts it as its value at t=0 — no request, no pending beat — and takes over at its hydration scope's release, re-yielding the adopted binding and connecting once at the live address. A boundary the page is still delivering is answered with a promise that lands at its reveal, so a `dynamic(() => call())` over a streaming boundary waits for the document instead of fetching. `dynamic`'s memo treats the same server-component instance (same component and address) as equal, so placeholder and per-address binding never remount.

- 7742b28: `live` calls move to a live address, `<endpoint>/live/<id>`, answered in event-stream framing.

  A `live` loop is a third caller kind receiving a third answer shape, so it gets a third path beside `/data/<id>` (caches key on the url, and a read carries no transport header). The server frames what it answers there as server-sent events — `text/event-stream`, `Cache-Control: no-store`, `X-Accel-Buffering: no`, one codec payload per `data:` event, a comment heartbeat every 20s — so buffering middleboxes pass live responses through. Each value-shaped yield carries a digest of its JSON form as the event's `id:`; the loop echoes the last one back as `Last-Event-ID` on reconnect, and a reconnect whose position equals the first yield's digest gets that yield skipped (fewer yields than before on a digest-equal reconnect — flagged). A cursor source reads the header off the request. Streamed answers at the data address are byte-identical to before.

  A client and server versioned apart miss each other on live calls until both are current. Development builds warn once when a page holds more than five live connections and the document came over HTTP/1.1.

- 7742b28: Dev chaos-reconnect knob for `live`: `configureServerFunctionsServer({ chaosReconnectEvery: ms })` ends every live response N ms after it opens, the way a dying connection ends it (the body breaks off with the stream still open), so the client loop's reconnect path — backoff, `Last-Event-ID`, the digest-equal skip, `onstatus` — runs continuously without a network to break. Applies to every event-stream response the live address answers; inert outside the dev build.
- 7742b28: `live` claims the whole response and its post-hydration takeover fires per hydration scope.
  - A live connection now lives as long as its response: an answer holding nested promises or async iterables (`{ meta, progress: gen }`) keeps the connection open until every one has settled. A body ending with deferreds still open is a death — the loop reconnects and re-yields the whole answer, fresh; one whose deferreds all settled is a completion. Nothing is added to the wire: the decoder counts what the codec's own close records leave open (`createJSONDeserializer`'s returned function gains an `open()` accessor beside `abort()`). Deferreds a reconnected-from death left open stay pending until the iteration ends for good, then fail.
  - In process, `live()` brands the answer that is the source — the top-level iterable, or a function-valued answer (a component) as a whole. Sources nested in a value answer are not branded: they are bounded and end on their own, and a document render pumps them to their end as it does any streamed answer (their sharing between the serializer and a reading memo is the SSR fix in the companion changeset).
  - The hydration takeover gate is keyed per snapshot scope: a live node in the shell reconnects when the root pass ends, a live node under a boundary when that boundary hydrates — no live node waits on another boundary or on page-wide hydration end. A later hydration pass (islands) arms its own gate.
  - The takeover run tells the live answer the value the page was served with (`Symbol.for("solid.LiveResumeFrom")`), which the loop names as its first connection's `Last-Event-ID`; a takeover that finds the same value on the server yields nothing.

- 7742b28: live: a consumer ending a live iteration (`return()` — e.g. a memo re-invoking with new arguments) now COMPLETES the nested streams still open in its answer and leaves nested promises pending, instead of failing them with the transport's own AbortError. A child memo still reading a nested stream saw that error as an uncaught failure and halted the page on a route change. Ending by error (a 4xx, the caller's signal) still fails what is nested.
- 7742b28: `live`: an iteration stamped with the value it resumes from (hydration's takeover of a server-rendered value) now yields that value first, before it connects. The server's digest-equal skip means the wire may carry no first emission, and the node that re-ran its compute for the takeover had no other way to land — left pending, it held every write of the tick that released it (the identity minted at `onSettled`, for one) until the source changed. Landing the adopted value is equality-quiet for a memo and a no-op reconcile for a projection; `Last-Event-ID` and the wire skip are unchanged.
- 235173e: Prune the observability surface: `OBSERVE.attribution.install`, the `AttributionHooks` type, `DEV.setConsoleFooter`, the `TraceSlot` and `OriginRef` aliases, `PerformanceTracksOptions.group`, and the untested `solid-js/refresh` runtime modes (`esm`, `webpack5`, `rspack-esm`) are gone — `@solidjs/compiler`'s `transformRefresh({ bundler })` accepts only `"vite" | "standard"` to match. `ownerPath()` is now `OBSERVE.ownerPath(subject)` and `diagnosticGuideUrl()` is `DEV.guideUrl(code)`; `why()` also accepts a scope name. Engine record types (`RerunEvent`, `HoldEvent`, …) live on `solid-js/attribution` only, and `InteractionRef`/`NavigationRef` on the main entries only. `@solidjs/diagnostics` types its record tables off the runtimes' own catalogue (`RecordEvent<K>`), adds the `recovery` table, and bumps the artifact `formatVersion` to 8.
- b8ac688: `renderToStream`: a serialized source that rejects before the shell completes no longer exits the process. Before the shell, `trackSerialized`'s race waits in the stub batch, and seroval subscribes to it only when the batch is flushed. While another fragment is still pending, that flush comes a macrotask later. A source rejecting in between rejected the race with no handler attached, so Node reported an unhandled rejection. Examples are an async memo that throws right away, or a router `query` whose guard refuses the request. The race is now observed where it is created, and seroval still receives the rejection when it subscribes.

  The fragment promise `registerFragment` parks in the same batch (`<key>_fr`) had the same exposure: a `<Loading>` whose content throws on a retry pass while the shell is still held — on a pending root hole, or a no-progress timer — rejects its `_fr` promise before anything has subscribed to it, and the process exited the same way. An `<Errored>` outside the boundary does not help pre-shell (the fragment channel owns the error once registered). That promise is now owned where it is created as well; the rejection still reaches the client, and the server error hook still hears it once.

- 384a631: One records channel: the attribution engine's records (`rerun`, `create`, `effect`, `flush`, `flight`, `fallback`, `interaction`, `hold`, `navigation`, `graph`) are `RecordTypes` entries delivered on `OBSERVE.records.subscribe(type, (event, live) => …)`, with the live node beside each record. Removed `attribution.subscribe` (both overloads), `OBSERVE.subjectOf`, the `AttributionRecords`/`AttributionRecordType` types, and the `isSilentHold`/`isLongHold` helpers — `HoldEvent` now carries `silent` and `long`, computed at settle. `attribution.history()`, `waterfalls()`, `holds()`, `navigations()` and `interactions()` collapse into `attribution.history(type)`. `DiagnosticListener` receives the subject as its second argument. The channel allocates nothing per emit (copy-on-write listener lists), and a `RerunEvent` is built only while a listener, a fold or the log wants it. Record listeners belong to the channel and are no longer dropped by `attribution.disable()`.
- fd36d37: Fold the source-name plumbing out of the production artifacts: `createStore`'s declared name is recorded in an observe-only branch of the public entry (no extra parameter on the store constructor), the web `spread` labels ride a module-level `spreadName` that `effect` and `insert` read while the spread body runs (no options argument at the call sites), and the boundary node names gate the call or set `_name` after it. The minified prod bundles are structurally identical to `next` (identifier-normalised diff empty); the observe-tier caps are ratcheted for the performance-tracks records with an audit note.
- fd36d37: `@solidjs/web/performance-tracks`: Solid's records on the Chrome Performance panel

  `enablePerformanceTracks(options?)` paints the attribution engine's records — re-runs (`Effects`/`Memos`, coloured by self time, `warning` for a provably wasted run), interactions (input delay, handler, settle by outcome), holds (`warning` for a silent hold, `error` for a long one — the engine's own verdicts), navigations (named by route) — and the web runtime's server-function `call` and `frame` records (`Server`) as custom tracks in the group `Solid`, through the panel's extensibility API. Every span is emitted retroactively from the record's own `performance.now()` stamps; labels come from the shared formatters (`formatOrigin`, `formatRerun`, `ownerPath`), so the timeline agrees with the diagnostics artifact by construction. Dev builds emit `performance.measure` entries with `detail.devtools` (why-chain tooltips, cause/deps/blocker properties; entries cleared in batches); observe builds emit `console.timeStamp` spans with a `0.05ms` floor and scrub value previews and non-button element text. Prod builds fold the module to a no-op. Options: `attribution` (the engine hold's options, `log: false` by default — asking for no console log, which quiets it only while no other holder wants it), `minMs`, `rich`, `group`, `scrub`. Returns the release of this adapter's hold — the engine's and its own.

  `solid-js` now exports `ownerPath` (already public on `@solidjs/signals`) — the root-first owner labels of a subject — on both the client and server entries, so in-process consumers of the records (this adapter) can label a re-run by its component path without importing signals directly.

- fd36d37: Performance tracks: findings as markers, JSX-site stacks, richer properties
  - Every `DiagnosticEvent` delivered while `enablePerformanceTracks()` is on becomes a marker on the Performance panel's Timings track (`SILENT_HOLD — <App> › <Search>`), coloured by severity; at `warn` or worse it is annotated as a performance issue (`detail.devtools.performanceIssue`) for the Insights sidebar, linking the repair guide's section for the code. Under the scrub only the code, kind and owner travel.
  - In dev, the component wrapper stores a `console.createTask(label)` task on the component record (`_component.task`) for components rendered while an attribution engine is installed (a session with nothing enabled pays nothing), and every span and marker is emitted inside the nearest component's task, so the entry's stack in the panel points at the JSX site that rendered the component.
  - Rich mode adds `Owner path` (the unfolded runtime path), `Node id` and the root write's `Origin` to every node span.
  - `solid-js` exports `diagnosticGuideUrl(code)` — the repair guide URL the console footer already prints.

- ed13427: `@solidjs/web/performance-tracks`: track-entry labels now start at the nearest component the developer wrote (`<Search> › results`) instead of the full folded owner path (`<Document> › body › <App> › <Router> › … › <Search> › results`), which the Performance panel elided in the middle — losing exactly the segment that says which component the node belongs to. Solid's own flow and platform components (`<Show>`, `<For>`, `<Repeat>`, `<Switch>`, `<Match>`, `<Errored>`, `<Loading>`, `<Reveal>`, `<Portal>`, `<Dynamic>`) are not anchors, so a node under `<Card> › <Show>` still labels `<Card> › <Show> › effect`. The same cut applies to `Effects`/`Memos`/`Propagation` spans, `Async` flights and fallbacks, Timings markers for findings (`SILENT_HOLD — <Search>`) and the `Server` track's `solid-boundary` spans; wherever the label is shorter than the path, the full runtime owner path is the span's `Owner path` property. Presentation only: the records the engine delivers are unchanged.
- fd36d37: `@solidjs/web/performance-tracks`: a `Propagation` track (replacing `Scheduler`)

  Nothing re-renders in Solid, so React's component flame has no counterpart here; the picture a Solid developer wants is the graph a write travelled. The `Propagation` track paints each scheduler drain as a wave named by the writes that started it and what they reached (`count 0 → 1 — click on button#next · 5 runs, 1 unchanged`), and every run inside it — compute runs, creation runs, effect callbacks — at its own time, labelled by what made it run (`<TodoRow> › effect ← doubled`). The panel stacks the runs beneath their wave by time, so a wide flat wave is a coarse signal everyone depends on, a deep one a chain of memos, and a `warning` node with nothing after it the equality cutoff at work; a wave that mostly re-ran unchanged nodes is itself a `warning`. The wave span ignores `minMs`, so a fan-out of runs too small to paint still reads as its count.

  Node labels fold framework structure into what the developer wrote: a flow control's own nodes (`<Show>`'s `condition value` / `condition` / `value`, a boundary's `children` / `boundary` / `value`, `<Switch>`'s `conditions`, `<Reveal>`'s `reveal order`) present as the tag, and a `primitive.local` name (the store convention, and what the compiler will emit for a composed primitive's internals) as the primitive — with the runtime's name kept in the span's `Node` property. Presentation only: the records are what the engine delivered.

  Engine: `ChangeRecord` carries `nodeId` (the written signal's, or the changed memo's — the same id space as `RerunEvent.nodeId`), so a derived cause joins the run that produced it and repeated writes to one signal join each other after the record has left the process. `@solidjs/signals`' boundary nodes and `<Switch>`'s condition-builder memo are now named in observe builds (`children`, `boundary`, `value`, `reveal order`, `conditions`) where they read as anonymous `computed`s in owner paths before.

- fd36d37: `@solidjs/web/performance-tracks`: one instance per page — a second `enablePerformanceTracks()` joins the running one and returns its own release (HMR re-evaluation no longer paints every span twice or strands a hold); the `./performance-tracks` export resolves to the inert artifact under the `node`/`worker`/`deno` conditions so an SSR pass takes no engine hold and emits nothing; host `performance`/`console` calls are guarded so a throw drops the entry instead of propagating into the engine's record loop; `rich: false` falls back to `performance.measure` where `console.timeStamp` is missing; rich mode clears only the User Timing names it owns outright, leaving an app measure that shares a label alone. Engine: fallbacks staged on a transaction are held weakly, so a transaction dropped without settling releases them.
- 757d1eb: Performance tracks: server spans in the browser panel (Stage 5)

  Dev and observe servers now write the request's timed work as `Server-Timing` metrics beside the trace entries: `solid-invocation;dur;desc="<id>"` on a server-function response, and `solid-shell;dur` plus one `solid-boundary;dur;desc="<owner path>"` per boundary that waited and settled before the shell on a document. Dev builds always write them; observe builds only while something on the server is subscribed to the `invocation` / `boundary` records (no wire change without an observer); prod builds carry no code. `desc` values are sanitized to printable ASCII (a non-ASCII header value throws from `Headers.append`, which used to be able to hang a response whose first write carried it).

  `@solidjs/web/performance-tracks` reads the metrics back: a `call` record's response headers become `<id> · server` spans beneath the call, placed against the resource's `responseStart` (via `PerformanceObserver` for late-arriving entries, centred in the call when none arrives within 30 s), and the document's `PerformanceNavigationTiming.serverTiming` paints `shell · server` / `boundary … · server` when the tracks enable.

- dd53561: `"render"` record and `AttributionOptions.values` — the two remaining places where the observe surface duplicated a record or scrubbed one after the fact.

  **`"render"` record** (`@solidjs/web`, server). A server render — `renderToString` or `renderToStream` — is now a record on `OBSERVE.records`: `RenderEvent { mode: "string" | "stream", at, shellMs?, durationMs, boundaries, outcome: "complete" | "abandoned" | "error" }`, delivered when the render ends, with `RenderLive { event?: RequestEvent, trace: TraceContext }` beside it. `shellMs` is render start → the shell complete (the stream's shell handed to the sink; the string's document assembled); `boundaries` counts the `<Loading>` boundaries the shell waited on. Types `RenderEvent`, `RenderLive`, `RenderListener` are exported from `@solidjs/web`.

  The response's `Server-Timing` metrics are now strictly projections of records, one gate each (`observed(type) || dev`): `solid-invocation` from the `"invocation"` record, `solid-shell` from the `"render"` record's `shellMs`, `solid-boundary` from each `"boundary"` record the shell waited on — computed from the record objects at head commit, no second push. Wire format unchanged. **Behavior change (observe tier):** `solid-shell` now rides the `"render"` listener, not the `"boundary"` listener; an observe deployment that subscribed to `"boundary"` alone keeps its `solid-boundary` metrics and needs a `"render"` subscription for `solid-shell`. Dev builds still write all three always.

  **`AttributionOptions.values: "full" | "labels" | "none"`** (`@solidjs/signals`, re-exported by `solid-js/attribution`). One engine option governs the user-data fields of the engine's records at the source: `ChangeRecord.prev`/`value`, `HeldWrite.prev`/`value`, `ChangeOrigin.target` (and so `InteractionEvent.target`, `HoldEvent.interaction.target`), and every sentence built from them (`formatRerun`, `formatOrigin`, `SILENT_HOLD`/`LONG_HOLD`, `OPTIMISTIC_REVERTED`). `"full"` is today's dev output; `"labels"` drops value previews and keeps element text only on a `button` or an `a`; `"none"` drops both. **The default is the build tier's: `"full"` in dev builds, `"none"` in observe builds** (folded at build time — the observe engine ships `"none"` only). Across holds the **least permissive** level wins; a holder naming no level asks for the tier's default, so in an observe build it tightens to `"none"` beside anyone, while a single holder passing `"full"` there gets `"full"`; an explicit `"full"` never loosens what another holder demanded. Observe-tier consumers that export records should pass their level explicitly and treat it as their export contract.

  **Removed:** `PerformanceTracksOptions.scrub` and the adapter's scrub helpers. `@solidjs/web/performance-tracks` paints what the engine put on the record: an observe build's tracks inherit `"none"` (tighter than the old scrub — no element text on buttons/links either); the old observe posture is `enablePerformanceTracks({ attribution: { values: "labels" } })`. **Behavior change:** a finding's marker always carries `event.message`.

  Internal: `solid-js`'s server render context seam `_timing` became `_recordBoundary(event: BoundaryEvent)` — the boundary files its record, the web runtime projects the header from it.

- 777916a: Revert #3615: `hydrate()` no longer defers on `_$HY.p`; the ordering it guarded against does not occur in a correctly assembled document.
- fb35efb: Server-function calls that end in a string no longer turn an earlier `undefined` argument into `null`. `search(1, undefined, "milk")` took the bound form-post path, which moves the leading arguments into `?args=` as JSON, so the function ran with `limit = null` and its default parameter never applied. A trailing string now goes through the codec like any other argument list that JSON cannot carry: with `enableRichArguments()` the function receives `undefined`, and without it the call throws the same "sent as JSON by default" error as `search(1, undefined)`. Bound form actions (`action.with(id)` posting FormData, URLSearchParams or a File) keep the `?args=` shape and still send `undefined` as `null`, which matches the no-JS action url.
- 1d3ec5d: `serverFunctionUrl` on a `live` reference returns the live address (`<endpoint>/live/<id>[?args=...]`) — the url that reference's own call requests, so a fetch of it is the call: a standing event stream to fetch by hand (`curl -N`), not to preload or prefetch. It used to return the data address, which a live call never requests. The one-shot url is the inner `GET(fn)`'s.

  Frame attr holes: an `attr` re-emission now matches the element to the tag's whole attribute text the way the root morph matches server output — attributes absent from it are removed even when the emission carries no `removed` list (a conditional reconnect's cannot). `data-lha` and a `<details>`/`<dialog>` `open` are kept, as the morph keeps them.

- e10a4ba: SSR element and props-view fast paths for the per-element hot path. `ssrElement` takes an optional trailing `attrs` — attribute markup the caller already holds (a spread element's trailing attributes, a class a library computed and knows is clean), a string or a thunk called after the sources are walked — appended after the props' attributes in place of a `{ class, style }` source that was built, keyed and precedence-walked on every render; `ssrElementAttribute(key, value)` (compiler primitive) serializes one attribute by the spread walk's rules for such a thunk. Per tag name, `ssrElement` remembers one record — the `<tag` and `</tag>` markup, void, textarea, raw-text — in place of building both strings and testing the name on every element; the attribute-name escape is remembered per name; and every source body is read as `props[prop]` (a plain read or the proxy's trap, which is all the source helper did for these kinds), with only the key list depending on the source's kind. On a button with four props, a skip predicate and a computed class, `ssrElement` runs within 9 ns/element of a hand-written writer that knows its tag and keys (from 22). `merge()` sizes its source arrays up front and its `get` trap walks plain sources directly, reading before the `in` check. A `$PROXY`-marked source is classified by ONE read of a new internal brand, `$RECORD` — a merge or omit view answers its record, a store answers `undefined` on its symbol fast path, a proxy that does not know the key forwards it to a target without it — where `$TARGET` and then each view kind was two to four trap hops per source at every `merge()`, `omit()`, `isStatic` and `ssrElement` (a merge over an omit view: 81 → 50 ns; an omit over a merge: 63 → 36 ns; `ssrElement` on a view: −8%). The private `$SOURCES`/`$OMIT`/`$VIEW` symbols are retired for it; a store-shaped proxy that implements the brand protocol should answer `$RECORD` with `undefined` to keep the read off its generic path. No output changes.
- 7742b28: SSR: one async source, every reader. A generator yields to one reader, so under a server render the serializer pumping a memo's answer `{ meta, progress: gen }` and a memo reading `answer().progress` split the generator's yields between them (the client received half the sequence; the reading memo could miss V1). Every async iterable the runtime reads on the server now goes through a seat on a shared multicast of the source (`shareAsyncIterable`, `solid-js/internal`): one pump, the whole sequence for every seat, a log trimmed to the slowest open seat, the last seat out closes the source. The serializer takes its seat through the border walk (`toBorderForm`, formerly `envelopeContainerTraces`) at `context.serialize` — for iterables nested anywhere in a memo's resolved value on the document face, and for frame slot args — and the frame sink's first-yield tap for document-face slot args uses the same seats, so a server component reading a source it also passes across no longer splits it.
- b7701b5: Nested subpath `package.json` files no longer declare `name`/`exports`, which shadowed the root exports map for `@solidjs/web/server-functions/client` under prefix-matching resolvers (Vite 8 / Rolldown, Node CJS). `@solidjs/web/server-functions/rich-args` now builds on Vite 8 without a `resolve.dedupe` workaround.
- Updated dependencies [fd36d37]
- Updated dependencies [fd36d37]
- Updated dependencies [43fae6e]
- Updated dependencies [21b9784]
- Updated dependencies [56918c6]
- Updated dependencies [fd36d37]
- Updated dependencies [c74365d]
- Updated dependencies [7599885]
- Updated dependencies [6717d35]
- Updated dependencies [75ed5e9]
- Updated dependencies [a360ad0]
- Updated dependencies [2d64742]
- Updated dependencies [3af4696]
- Updated dependencies [a10d33b]
- Updated dependencies [ae2bc9f]
- Updated dependencies [cf61b8e]
- Updated dependencies [7742b28]
- Updated dependencies [7742b28]
- Updated dependencies [ed60f05]
- Updated dependencies [f41c6a4]
- Updated dependencies [f41c6a4]
- Updated dependencies [fd8b3df]
- Updated dependencies [1d3ec5d]
- Updated dependencies [1d3ec5d]
- Updated dependencies [1d3ec5d]
- Updated dependencies [3218b7a]
- Updated dependencies [b149cd2]
- Updated dependencies [7742b28]
- Updated dependencies [c9e1954]
- Updated dependencies [55779c0]
- Updated dependencies [84562fc]
- Updated dependencies [28fcc9b]
- Updated dependencies [235173e]
- Updated dependencies [384a631]
- Updated dependencies [fd36d37]
- Updated dependencies [fd36d37]
- Updated dependencies [fd36d37]
- Updated dependencies [757d1eb]
- Updated dependencies [974506c]
- Updated dependencies [e77087a]
- Updated dependencies [dd53561]
- Updated dependencies [20204ec]
- Updated dependencies [7742b28]
- Updated dependencies [eb3d699]
  - solid-js@2.0.0-rc.10

## 2.0.0-rc.9

### Patch Changes

- d826cd3: The client error hook — `configureClientErrors({ onError })` from `solid-js`, and `render`/`hydrate`'s `onError` option in `@solidjs/web`: the prod-tier seam through which an app, or an error monitor, hears the one failure nothing else can see — an `<Errored>` / `createErrorBoundary` collected it and renders its fallback. The twin of the server's `configureServerErrors`. An uncaught error is not this hook's: the halt (`REACTIVITY_HALTED`) hands its cause to the platform's `reportError`, the channel every monitor already listens on.

  Once per error object (a `reset()` re-collecting the same failure says nothing new; a primitive is reported per sight); `ownerPath` carries the component labels where the runtime keeps owner names; no return — the client has no wire to map for; a throwing hook is reported and ignored. A root's own hook wins over the ambient one for failures under it.

  Pay-for-use: the hook machinery (`core/error-hooks.ts`) is retained by `createErrorBoundary` or the app's own `configureClientErrors` import; a root's hook is parked on the root owner under the registered `ROOT_ERROR_HOOK` symbol (defined in the scheduler), so `render` retains nothing for an app that passes none. Core floor unchanged; apps with a boundary +~200 B.

  **The server surface consolidates on the same name.** `onError` on `renderToStream`/`renderToString` and on `handleServerFunctionRequest` _is_ the server error hook (`(error, context) => wire | void`); `onServerError` is removed. A one-argument `onError` written for the old shape keeps working and now hears every handled failure — filter on `context.handling === "failed"` for the request-failing ones alone. New `handling: "serialize"` for a hydration value that would not serialize (what seroval's `onError` reported, for a render that passed one). With no hook anywhere, a failure that fails the request still reaches `console.error`.

- 6d2bdeb: Move delegated event handlers off the `$$<type>` element key Solid 1 uses.

  Solid 1 delegates from `document` and fires any `$$click`/`$$input`/… it finds while walking up from the target, so a 1.x runtime on the same page — an older embedded widget, a devtools panel built on 1.x — ran every delegated handler in a 2.x app a second time. Compiled output and the runtime now stamp `_$$<type>` / `_$$<type>Data` instead; neither version can see the other's handlers, in either nesting direction.

  The key, the `_$SOLID_EVENT_OWNER` mark, and the walk rules are documented in `client.ts` as the delegated-event wire contract shared by every Solid copy on a page. Anything reading `el.$$click` directly must switch to `el._$$click`.

- 17b0bda: Deprecate `<Dynamic>` in favor of `dynamic()`

  `<Dynamic component={…}>` is the same primitive as `dynamic()` with a worse shape: the tag travels in the props bag, so every instance merges `component` in at the call site, `omit`s it back out inside, and builds a fresh `dynamic()` factory (with its memo) because a JSX wrapper has nowhere to hoist one. Polymorphic-component libraries end up omitting `as`, handing the tag to `<Dynamic>`, which merges it back in under `component` to omit it again. `dynamic()` has none of that for one extra line:

  ```tsx
  // before
  <Dynamic component={multiline() ? RichTextEditor : "input"} value={value()} />;

  // after — hoist per component instance, or per module for a constant tag
  const Field = dynamic(() => (multiline() ? RichTextEditor : "input"));
  <Field value={value()} />;
  ```

  `Dynamic` and `DynamicProps` are marked `@deprecated` (editors strike them through; no runtime warning). They remain available in 2.0 — the RCs are past public API removals — but new code should use `dynamic()`. The migration guide and control-flow RFC are updated accordingly.

- 1af28a1: Call `runHydrationEvents()` after `dynamic()` spreads props onto a string tag, so events the hydration script queued for a `<Dynamic>` element are replayed instead of being dropped until `_$HY.done`.
- d2a36f5: `dynamic(source, { static })` and `isStatic(o, key)`

  `dynamic()` pays for a factory memo plus a per-instance memo so the source can
  change. A great many call sites never change: a runtime `styled()` that always
  renders `"li"`, and — the case this exists for — a polymorphic component whose
  `as` arrived as a literal. The compiler encodes `as="button"` at a call site as
  a data property and `as={isLink() ? "a" : "button"}` as a getter, so which one
  the caller wrote is readable at runtime.

  `isStatic(o, key)` reads it: one descriptor lookup, no read of the value,
  nothing tracked, looking through `merge()`/`omit()` views to the leaf that owns
  the key. Data property or absent-from-a-fixed-key-set is static; a getter, a
  store key, or a memo-backed `merge()` source is not.

  `dynamic(source, { static: true })` then says the source cannot change: it is
  called once, untracked, at `dynamic()` time, and each instance renders the
  result with no computation of its own — a tag goes to the compiled element path
  (create or claim, spread), a component is called directly. No owner is created
  on either side, so hydration ids stay aligned between server and client. A
  static source may not return a promise.

  ```tsx
  function Polymorphic(props) {
    const Tag = dynamic(() => props.as, { static: isStatic(props, "as") });
    return <Tag {...omit(props, "as")} />;
  }
  ```

  `as` stays public and reactive; the literal case stops paying for it. Note the
  two paths produce DIFFERENT hydration ids (the memo path's element sits one
  owner deeper), which is fine because `isStatic` reads the same descriptors on
  both sides — but it is why the classification must be per instance rather than
  per component.

- c452850: `dynamic()` / `Dynamic` with a tag-name source honor an `xmlns` prop when creating the element (#3386)

  The compiler resolves a tag's namespace from its parent at build time; the `dynamic()` runtime path creates the element before it has a parent, so a tag that exists in both HTML and SVG (`a`, `script`, `style`, `title`) was always created as an HTML element — `<svg><Link href=…/></svg>` with `Link = dynamic(() => "a")` produced an HTML anchor inside the SVG tree. The instance can now say which one it means with the same attribute compiled JSX uses for the same purpose: `<Link xmlns="http://www.w3.org/2000/svg" href=…/>`. Like `is`, `xmlns` is read once, untracked, at creation (the DOM can't re-namespace a node) and then applied as an ordinary attribute, so a client-rendered element carries the same attribute the server serializes. Without `xmlns` the namespace is still inferred from the tag name. Hydration is unaffected: it claims the parser-namespaced node.

  Types: `xmlns` is now accepted on the four tags that exist in both HTML and SVG (`a`, `script`, `style`, `title`) in addition to the SVG/MathML attribute sets that already had it — those are the only tags where the attribute changes what gets created, and the compiler has honored `<a xmlns=…>` on them all along. Unambiguous HTML tags (`div`, `span`, …) still reject it. `dynamic()`'s tag-name components inherit it through their intrinsic attribute types. Also syncs `@solidjs/h`'s generated JSX types.

- 53280e7: The error hooks and `SSR_RENDER_ERROR_CONTAINED` tell where an error was thrown apart from where it was met.

  `ownerPath` on `ClientErrorContext` and `ServerErrorContext` is now where the error was **thrown**: the labels root-first up the owner chain of the computation that threw — the component that broke — falling back to the boundary's chain when the throw crossed nothing the runtime could name. A new `boundaryPath` is where it was **met**: the same labels up the chain of the `<Errored>` that rendered its fallback (client and server) or the `<Loading>` that shipped the rejection (server, `handling: "client"`). Before, `ownerPath` was the boundary's on both sides, so every component under one boundary grouped into one path. On the client the engine's status wrapper already named the thrower (`StatusError.source`); on the server the owner scopes stamp it as the error escapes. The `SSR_RENDER_ERROR_CONTAINED` finding follows: `ownerPath` locates the throw, `data.boundary` / `data.boundaryPath` the boundary.

- 5b31076: `ssrElement` no longer emits `style=""` / `class=""` for nullish values; they are omitted like every other attribute, matching the client. Skipped props also leave no stray whitespace in the opening tag (#3382).
- 084e621: SSR emits the `<!--!$-->` text separator only between items that resolve to text. Adjacent memos and components that yield elements — every `Dynamic`, `Show`, or wrapper-library instance in a list — no longer carry a separator and a comment node each. Text that becomes adjacent through a nested array or a dropped nullish item is now separated, so it hydrates into distinct text nodes (#3383).
- a429b44: Server-function flight consumers now receive every mutation response that carries integration metadata — the redirect carrier or `X-Revalidate` keys (`redirect()`, `reload()`, `respond(value, { revalidate })`) — whether or not the server folded data alongside it. Metadata is envelope-level (it names what the mutation did to every cache on the page), so it reaches each registered consumer with `data` set to `undefined` where no slice was collected for that source, and the call resolves with the plain value. An integration that subscribes a consumer therefore owns redirects and revalidation without wrapping the call, and a redirect the server could collect no data for (a cross-origin target, no collector registered) navigates instead of landing on the caller as a raw `Response`. Reads (GET or `read: true`) keep the whole-response passthrough; `FlightDataConsumer`'s `data` parameter is typed `D | undefined` accordingly.

  `revalidate` gains a reserved all-keys spelling: `REVALIDATE_ALL` (`"*"`), the host-independent way to declare that every cache entry went stale, distinct from omitting `revalidate` (the host's default — Solid Router revalidates everything after an action, a router without that convention reloads only what it owns) and from an empty list (nothing). The helpers refuse `"*"` beside named keys; `ServerFunctionOutcome.revalidateKeys` delivers it to collectors as declared.

- 549f482: Trim per-node work on the hydration claim path. `gatherHydratable` asks once whether the root contains frame regions and tests containment against that list, instead of walking every keyed node's ancestor chain with `closest("[data-fid]")`; `insert()` builds a parent's claim array in one indexed pass over `childNodes` that drops separators as it copies, instead of an iterator spread followed by a compacting pass; and `clearSnapshots` assigns `undefined` to the extension's `_snapshotValue` rather than `delete`-ing it, which pushed every hydrated source's extension object into dictionary mode.
- 3154ed6: A signal written from `onSettled` or `createEffect` during hydration no longer strands the DOM it reveals (#3504). Two halves: a root created while hydrating marks the hydration snapshot scope itself, so a write during the root pass is held until the pass completes and then replays — previously the scope was marked lazily by the first hydration-aware primitive, so a `<Show>` condition created before that sat outside it and the write cascaded mid-claim. And a streamed boundary's resume window now claims only the subtree under that boundary: a write from the resumed content that reaches a signal above it (a route's `onSettled` adding a toast to a provider) re-renders that already-hydrated region as a client render — fresh nodes, live inserts — instead of claiming against the server registry, missing with a "Hydration key miss" warning, and rendering detached.
- b298154: Move the runtimes' seams off the `solid-js` surface and behind `solid-js/internal`

  `merge()`/`omit()` returning lazy views (#3454) gave `spread()` and
  `ssrElement()` a protocol for reading props leaf by leaf instead of trapping
  through the proxy per key. Because `@solidjs/web` and `@solidjs/universal`
  depend on `solid-js` alone — never on `@solidjs/signals` directly, so an app
  holds exactly one reactive engine — every piece of that protocol went out
  through `solid-js`'s main export: eleven names, `mergeSources` before them in
  #3325, on the public surface with no marking. None of it is API.

  The protocol (`viewOf`, `mergeView`/`omitView`, `MergeView`/`OmitView`,
  `sourceKeys`/`sourceHas`/`sourceGet`, `hasStaticKeys`, `resolvedTable`, the
  `SOURCE_*` kinds, `SourceKind`) now lives on a `solid-js/internal` subpath,
  along with the server-scope seams that were already `@internal` in JSDoc and
  consumed only by `@solidjs/web` (`ssrHandleError`, `ssrScope`,
  `runInServerComponentScope`, `inServerComponentScope`, `creationStamp`,
  `getProjectionTrace`, `materializeContainerTrace`). The names stay exported
  from the main entries at runtime, so the subpath shares one module state and
  the single-engine guarantee is untouched; `stripInternal` keeps them out of
  the generated declarations, so TypeScript no longer offers or types them.
  `internal-surface.spec.ts` pins the boundary in both directions.

  Also dropped from the entries: `storeIsShallow`, `storeHasFamily`,
  `storeHasOptimisticFamily` (leftovers of the gutted patch channel),
  `storePath` and `$REFRESH` (referenced only by `@solidjs/signals`'s own
  internals), and `NoHydrateContext` (`@internal`, used only by `solid-js`'s
  server code). Nothing in the repo consumed them.

  No runtime behavior change. `merge`, `omit`, and the rest of the reactive
  surface are unaffected.

- 899c2c4: `merge()` and `omit()` are always lazy views, and props consumers read their leaves

  `omit(props, ...keys)` returns a live view of `props` for every input — a plain object included — instead of copying it with a `getOwnPropertyDescriptor` + `defineProperty` per prop. A predicate form hides keys by rule without enumerating first: `omit(props, k => k[0] === "$")`. `merge()` no longer builds an eager copy when its sources are plain objects: under `Proxy` it always returns an O(1) view over the flattened sources (a single non-function source is returned as is).

  The two compose flat. An `omit()` over a `merge()` carries one filtered view per flattened merge source, a `merge()` over an `omit()` takes the view record as a leaf, and nested omits fold their filters into one record. A component chain of `merge(defaults) → omit(consumed) → merge(statics) → omit("as")` — the shape headless-UI libraries render every element through — collapses to leaf views over the original objects, each with its accumulated filter, with no proxy layer left between the outermost spread and the author's props. `merge()` keeps the omitted keys hidden by construction (#3014) rather than by treating the omit as opaque. Construction cost drops 3–7× at depth 1–7; the SSR polymorphic-chain bench (#3448) runs ~2.4× faster.

  Reads stay cheap: a view over plain objects resolves a key → owning-leaf table once, on first read, and every `get`/`has`/descriptor is one lookup after that. `spread()` (DOM and universal) and `ssrElement()` read the leaves directly — never through the proxies' traps — and walk that table when there is one, so an effect rerun costs one read per key, as it did over the copy. Both proxies use a class target and one shared handler (no per-instance closures).

  A view over a store asks the store nothing but the read. Each source's kind (plain object, omit record, proxy, memo) is decided once, when the view is built, and carried beside it — every brand check on a Proxy is a trap (`instanceof` is a `getPrototypeOf` trap, as expensive as a store read), and store detection goes through `$TARGET`, a symbol the store's `get` trap answers on its fast path, never its generic tracked-read path. `merge(defaults, store)` constructs ~30% faster than the copy did and reads ~15% faster; `omit(store)` reads at parity.

  The views tell the truth: `Object.getOwnPropertyDescriptor(view, key)` reports a data descriptor only when the key is a data property of a plain leaf (the compiler's encoding of a static prop) and an accessor for a getter, a store key, or a memo source. Together with the new internal `hasStaticKeys()`, `spread()` now skips the children effect for static children behind `omit`/`merge` layers (#3388 through views).

  Behavior changes:
  - Writes to a `merge()` or `omit()` result are no-ops (they already were for the proxy forms). A caller that needs its own object copies it (`{ ...merged }`), and the copy carries no sources (#3384). `@solidjs/html` now collects its own props and spreads into one `merge()` at the end instead of assigning onto the result.
  - A data property on a source is read live through the view rather than snapshotted at `merge()`/`omit()` time.
  - Key order of a merged view is the merged order — every key at the position of the last source that carries it — matching `ssrElement`'s array form.
  - Sources are treated as own-keyed; a key added to a plain source after merging is not seen (the copy did not see it either).
  - Enumerating a view through its traps (`for…in`, `Object.keys`, `{ ...view }`) costs a trap per key, as any proxy does; the internal consumers avoid it. Environments without `Proxy` keep the copy paths.

  Internal helpers for consumers, exported from `solid-js`: `viewOf(o)`, `mergeView(o)`, `omitView(o)`, `sourceKeys(entry, kind)`, `sourceHas(entry, kind, key)`, `sourceGet(entry, kind, key)`, `hasStaticKeys(o)`, `resolvedTable(o)`, the `SOURCE_*` kinds.

- 3ae9e92: `OBSERVE.records` — one records channel on both platforms (observe/dev tiers); frame records from both ends; the client `"call"` record; `observeServerFunctionCalls` removed
  - **`@solidjs/signals`**: `OBSERVE.records` — `subscribe(type, listener)`, `observed(type)`, `emit(type, event, live)` — the channel every runtime record rides, created once per process and registered on `globalThis` under `Symbol.for("@solidjs/signals/observe/records")` so a second copy of the core (a bundled server build instrumented through `--import`) and wire layers bundled without a framework import reach the same listener sets. Listeners are snapshotted per emit; a throwing listener is reported and the rest run. Types: `Records`, `RecordTypes` (extends `HostRecordTypes`; both declared empty, for the runtimes to augment — one augmenter per interface), `RecordType`, `RecordEvent`, `RecordLive`, `RecordListener`. Folds out of prod. New **`OBSERVE.attribution.currentOrigin()`** (and the `currentOrigin` hook on `AttributionHooks`): the provenance a root write performed now would be stamped with — the interaction whose handler is running, the navigation/effect/action frame open, or inside a recompute the origin of the change that caused it — as the engine's own `ChangeOrigin` object, `undefined` when external or with no engine; for a runtime stamping a record of its own. The installed hooks are also registered on `globalThis` under `Symbol.for("@solidjs/signals/observe/attribution")`, the same reach-without-an-import the channel has.
  - **`solid-js`**: the `"boundary"` record moves from `OBSERVE.server.records` to `OBSERVE.records` (augmenting the core's `RecordTypes`). `OBSERVE.server` keeps only the `trace` slot; `ServerRecords` is gone.
  - **`@solidjs/web`**: the `"invocation"` and `"frame"` records move to `OBSERVE.records` (augmenting `HostRecordTypes` through `solid-js`). New **`"call"` record** (`CallEvent`, `CallLive`, `CallListener`): one per server-function call made from the browser, at the caller's settle — `{ id, at, durationMs, method: "GET" | "POST", outcome, status?, origin?, deferred? }` with `{ args, response?, result? | error? }` beside it; joins the server's `"invocation"` by `id`, and — through `origin`, the engine's own interaction/navigation object read at dispatch via `currentOrigin()` — the attribution engine's `InteractionEvent` / `NavigationEvent` / `HoldEvent` by identity, so an observer files the call under the click that made it without a time join. The **`"frame"` record now has a client half**: `FrameEvent` is `FrameProducedEvent | FrameAppliedEvent`, discriminated by `side`, same census on both; the client half (`applyFrameResponse`, one per stream in a response) adds `address` (the `as` remap) and `outcome: "truncated"` for a body that ended before `complete`, with `live.response`. Server census fix: `regions` counts `html` chunks addressed to a child frame id (the former count read a chunk type that does not exist), and `shellMs` is set by the stream's own shell only. The emitters and their wrappers fold out of the prod client artifacts behind the observe literal (prod `applyFrameResponse` and the server-function dispatch are the pre-existing functions, no extra frame or promise hop). The server-functions and frames **client** entries gain `observe` and `development` builds and export conditions (`server-functions/dist/client.{observe,dev}.js`, `frames/dist/client.observe.js`); the server-functions client is now built with its flags replaced in every tier (before, `_SOLID_DEV_` there was an unreplaced truthy string).
  - **Removed**: `observeServerFunctionCalls` and the `ServerFunctionCall` / `ServerFunctionRequestCall` / `ServerFunctionResponseCall` types, from both server-function entries. Subscribe to `OBSERVE.records` `"call"` (client) or `"invocation"` (server) instead.
  - **`@solidjs/diagnostics`** (format v6): `artifact.server` is replaced by `artifact.records: { boundary, invocation, frame, call }` — always present, captured on both platforms including the browser bridge; types `BoundaryRecord`, `InvocationRecord`, `FrameRecord` (`FrameProducedRecord | FrameAppliedRecord`), `CallRecord` (with `origin?: ChangeOrigin`), `ArtifactRecords` replace the `Server*Record` / `ArtifactServer` names. JSONL: one line per record with `type` naming its table; the meta line's `boundaryCount`/`invocationCount`/`frameCount` become `recordCounts: { boundary, invocation, frame, call }`.

- 328580f: `omit()` over a `merge()` is one record that holds the merge's record, not one leaf view per merge source

  An omit over a merge used to flatten at construction: one `OmitView` plus one combined hidden-key list per flattened leaf, and the next `merge()` copied those entries into its own arrays. On a component chain of defaults + omit + spread (Kobalte-shaped: `merge(omit(merge(omit(props))))`, four layers) that was ~19 records and as many list copies per element — the largest allocation of the render. The omit now holds the `MergeView` record itself (a new source kind, `SOURCE_MERGE`) and is one record however many leaves the merge has; a later `merge()` carries it as one entry, and a later `omit()` folds into it. Nothing is read through a proxy trap along the way: the entry helpers (`sourceKeys`/`sourceHas`/`sourceGet`, `hasStaticKeys`, descriptors, the resolved table) recurse into the record by function call.
  - Reads through the nesting are one walk per read (a nested entry answers presence and value together), and a nested record counts no reads of its own toward the table threshold — the view that was asked decides for the whole tree, and its table is collected in one pass over the leaves rather than one table per layer.
  - New `@internal` `sourceOwners(source, keys, owners)`: every key of a props source — a plain object, a store, or a merge/omit view — appended in merged order with the object that owns it, in one pass, later sources moving a key to the end. `ssrElement` collects any spread that is not plain objects only (a view, a store, the array form with one among them) this way, so each attribute is one direct read of its owner — no `in` walk per key through the layers, no key list per leaf, no table, and no per-entry classification (`pushEntry` is gone).
  - An omit's `$SOURCES` never answers anything now (previously its filtered leaf views); consumers reach the record through `viewOf` and walk it as one filtered entry.

  Measured against `next` (interleaved, min of N, quiet machine): the tier-1 polymorphic-chain SSR harness allocates 12% less per row (14.6 → 12.8 KB) and is 2–6% faster across the interpreter, Sparkplug, Maglev and TurboFan tiers; the props-chain microbench builds 6–65% faster and builds+consumes 7–31% faster by depth and tier; the omit/merge micro-suite is flat or better in every shape. On the yak-bench SSR lanes with every yak piece on Solid primitives: +7% geomean, +20–36% on the component-composition cases (`polymorphic-chain`, `tabs`, `multifile-composition`), which brings those to parity with yak's hand-rolled runtime.

- da6ed76: SSR: fold the text-separator entry wrappers back into `tryResolveString` and `resolveSSRNode`. #3394 split each walker into an entry function that reset the separator state and a recursive body; the bodies are too large for V8 to inline, so every template hole paid an extra call. The recursion now passes a `nested` flag instead — one function each, same output — recovering the ~2% SSR throughput that split cost on element-heavy pages (up to 7% where holes are dense).
- 5f688a6: GET-encoded server function calls no longer send the `X-Server-Function-Instance` header (#3406). A `<link rel="preload" as="fetch">` is reused only by a fetch that matches it exactly, headers included, so the per-call header made browsers fetch every preloaded read twice. A read's identity is now its url alone; the instance id keeps riding the POST transport, where it still names the call to the handler's hooks as `context.instance` (null for reads, as for no-JS callers). `prepareRequest` validation adapts: on a GET call the method the transport set stands sentinel for a returned init that dropped the original.
- c66130d: Remove the `X-Server-Function-Instance` header from the server-function wire protocol. Since #3094 it decided nothing: the answer shape is the address (`/data/` for the scripted transport, bare for plain HTTP), no-JS gating is the address plus a form post, and #3416 had already dropped it from GET reads so preloads could match. What remained was a per-call id the handler copied into `context.instance` for `transformResult` / `transformFlightResult`, which nothing consumed; cross-wire correlation is the trace context's job (`traceparent`, #3402). Breaking, nominally: `context.instance` is gone from the hook contexts, and `INSTANCE_HEADER` is no longer exported from `@solidjs/web/server-functions/{client,server}`. A legacy header on an incoming request is ignored, as it already was. The `prepareRequest` validation (#3174) now uses the transport's method as its sentinel on every call shape, so a hook returning a fresh `{ headers }` instead of spreading is still refused before dispatch. Client-side `observeServerFunctionCalls` events keep their local `instance` id for pairing a request with its response.
- 36db287: `renderToString` now disposes its reactive root synchronously before returning instead of via `setTimeout`, so a synchronous loop of renders no longer retains every graph until the next macrotask (#3385). The request event's response head is committed right before that dispose — the same head-freeze point an awaited `renderToStream` already uses — so `httpStatus`/`httpHeader` declarations still reach `createSSRResponse`. A render that throws leaves the head uncommitted and retracts its declarations as before.
- 61a114c: Server boundary records on `OBSERVE.server.records` (observe/dev tiers)
  - New `"boundary"` record: one per `<Loading>` boundary that waited during a server render, delivered when it settles — `{ id, at, durationMs, heldMs, passes, outcome: "settled" | "fallback" | "client" | "error", streamed, revealGroup?, ownerPath? }`, with the thrown error beside it. `id` pairs it with `SSR_RENDER_ERROR_CONTAINED`; `passes` counts render passes (a sequential chain reads as `3+`); under a `<Reveal>` group the record waits for the group's swap so `heldMs` measures how long finished content was held for its siblings. No clock is read without a listener, and the emitter folds out of prod.
  - The server records channel is `OBSERVE.server.records.subscribe(type, listener)` — the server twin of `OBSERVE.attribution.subscribe(type, …)`. `OBSERVE.server.invocations` (unreleased) is renamed onto it: `subscribe("invocation", …)`. The `InvocationChannel` type is gone; `ServerRecords` is the channel's interface.
  - Types now layer one augmenter per interface: `@solidjs/signals` declares `ServerObserve` empty; `solid-js` augments it with `records: ServerRecords` and `trace: ServerTrace`, declaring both; `@solidjs/web` augments those two through `"solid-js"`. `TraceSlot` in `@solidjs/web` is now an alias of `solid-js`'s `ServerTrace`. (Two augmentations of one re-exported interface through different module aliases merge order-dependently in TypeScript — one set was silently lost.)
  - `@solidjs/signals` exports `ownerPath(subject)` — the root-first component-label walk its diagnostics already make — so a record's `ownerPath` and the finding it pairs with come from the one walk.

- 0d8347a: Server records reach the diagnostics artifact and the dev checks (server-dev-build-plan P4)
  - `@solidjs/diagnostics` artifact format **v5**: `artifact.server: { boundaries, invocations } | null` folds `OBSERVE.server.records` when the scenario runs under the server runtime — `captureArtifact(() => renderToStream(…))` — one row per `<Loading>` boundary that waited and per server-function execution; `null` for client captures and the browser bridge. New exported types `ArtifactServer`, `ServerBoundaryRecord`, `ServerInvocationRecord` (mirrors of the runtime's `BoundaryEvent`/`InvocationEvent`; the package still depends on `@solidjs/signals` alone). JSONL egress adds `boundary` and `invocation` lines and the header counts.
  - `InvocationEvent.boundary`: a direct server-function call made during a `<Loading>` boundary's render pass carries that boundary's hydration id, the `"boundary"` record's `id` — the join between a boundary's wait and the calls under it.
  - Two dev checks derived from the boundary facts in `ssrLoadingBoundary`: `ASYNC_WATERFALL` with `data.side: "server"` (`passes - 1` sequential flights; 2 → `info`, structured only; 3+ → console `warn`) and a new code `SSR_CLIENT_CONTENT_MASKED` (`warn`, `ssr`) for client-only content that surfaced only after a real server wait — the server's work discarded, the fallback shown for the wait. Dev tier only; the boundary clock now runs in dev without a listener.
  - `solid-js`'s server `emitFinding` keeps `info` findings off the console (structured channel only), matching the core.

- 7623ce1: Server diagnostics on `OBSERVE.diagnostics`; `OBSERVE.server` owned by `solid-js`'s server entry

  The server runtime now reports on the same structured channel as the client. **Findings** — facts about a render, present in observe and dev builds — `SSR_RENDER_ERROR_CONTAINED` (a render error a boundary routed; `data.handling` is `fallback`, `client`, or `failed` — the structured face of what `renderToStream`'s `onError` receives, on the process-wide channel), `SSR_SUBTREE_ABANDONED` (a failed fragment's pending descendants discarded), `SSR_STREAM_ABANDONED` (consumer cancelled or sink failed mid-render), `LATE_HEADER_WRITE` (recorded beside the existing dev throw / prod log), `SERVER_FN_ERROR_SANITIZED` (the original error the production wire replaced), and `FRAME_MARKER_CORRUPTED` from the frames client. **Checks** — dev-only guidance — convert every server `console.warn` to a code: `SERVER_WRITE`, `REVEAL_IN_RENDER_TO_STRING`, `LAZY_ASSET_UNMAPPED`, `PRELOAD_DESCRIPTOR_INVALID`, `HEAD_TAG_INVALID`, `BEHAVIOR_CLAIM_DROPPED`, and `UNRECOGNIZED_INSERT_VALUE` (now one code and a `render` kind on both platforms); `ASYNC_OUTSIDE_LOADING_BOUNDARY` on the server records with `data.side: "server"` before it throws. Server components are labelled for `ownerPath` (`createComponent` runs the body under a transparent `<Name>` owner in observe/dev — no hydration id consumed), so `in <App> › <Page>` reads the same on both sides, and the server entry installs the same repair-guide console footer as the client. Prod artifacts carry none of it; `DiagnosticKind` gains `ssr`, `head`, `render`.

  `OBSERVE.server`'s objects (the invocation listener set, the trace-provider slot) are now created by `solid-js`'s server entry, once per process under `Symbol.for("solid-js/observe/server")` on `globalThis`, rather than by `@solidjs/web`'s module init: an observer's `init()` that imports only `solid-js` can subscribe and `provide` before the web runtime has loaded, and a host that bundles the runtime into its server build and instruments through a `--import`ed module finds one listener set and one provider across both copies. The core keeps `server: {}`; the client pays nothing.

- 56858e7: The server error hook — `configureServerErrors({ onError })` from `@solidjs/web`, `onServerError` on `renderToStream`/`renderToString` and on `handleServerFunctionRequest`: the prod-tier seam through which a server integration hears every failure the runtime handles and may say what the client receives instead (sentry-integration-plan C6, #3468 part 3).

  Until now a production build reported only the failure that fails a request (`renderToStream`'s `onError`); an `<Errored>` fallback rendered, a `<Loading>` fragment rejected and re-rendered by the client, and a server-function throw sanitized onto the wire were observe-tier findings only. The hook is called **once per error object, at first sight**, with where the failure was met — `kind: "render"` (`fallback` / `client` / `failed`, with the boundary's hydration id and the component labels when compiled in) or `kind: "server-function"` (`thrown` / `channel`, with `functionId` and `direct` for an in-process call during SSR) — and the request event. Its return is the **wire value**: rendered into the fallback, serialized for hydration, sent as the RPC error; `undefined` keeps the default policy (generic outside dev, fidelity in dev); ignored for `failed`. A direct server-function call that throws during SSR is reported once as the function's failure, and the boundary that contains it reuses the verdict. Two tiers as `wrapInvocation` has: ambient (registered on `globalThis` under `Symbol.for("solid-js/server/errors")`, shared by a bundled build and an `--import`ed module) and per request, the latter winning. A throwing hook is reported and treated as silent. The hook fires in every tier; `onError` keeps its meaning.

  Internals: `solid-js`'s server entry owns the verdict engine (`reportServerError` / `ssrSanitizeError` through `solid-js/internal`, one cache per error object); the SSR context gains `errorPolicy` and `flushed`; the `_fr` rejection reads its verdict at delivery. A rejected async source's own serialized rejection is encoded in the rejection's microtask, ahead of the boundary, and carries the default policy's value — the mapping reaches the boundary's record, which the hydrating client renders from; no tick is added to the error path. `SSR_ERROR_SANITIZED` carries `data.wire`.

- 537faea: `serverFunctionUrl(fn, ...args)` is now the url a `GET()` reference's own call requests — `<endpoint>/data/<id>[?args=…]`, built the way the transport builds it, so a `<link rel="preload" as="fetch">` of it (or a prefetch, a service-worker warm, a fetch by hand) matches the later call in every cache that keys on the url (#3440). It takes the reference, like the rest of the surface, because only the reference knows the call is a GET and how its arguments encode; it throws with a pointer for a reference on the default transport (a POST is not described by its url — `invoke(fn, { priority: "low" }, ...args)` starts such a call early), for arguments that need the codec, and for a url past the length at which the call falls back to POST.

  The form-post address the function used to build — what a `<form action>` posts to without the runtime, also `fn.url` — is now `serverFunctionActionUrl(fn | id, ...boundArgs)`, with `parseServerFunctionActionUrl(url)` as its inverse (formerly `parseServerFunctionUrl`). The id form remains for the integration that has only an id, reconstructing a callable before the declaring module has loaded. Rendered form actions and `fn.url` are unchanged.

- af94f67: Server observe surface: `OBSERVE.server` and the invocation channel

  `OBSERVE` gains a `server` slot — an augmentable `ServerObserve` interface declared empty in `@solidjs/signals` (re-exported by `solid-js`), typed and emitted into by `@solidjs/web`'s server runtime, so server-side observability consumers subscribe on the one `OBSERVE` object they already know from the client. The first channel is `OBSERVE.server.invocations`: `subscribe("invocation", (event, live) => …)` delivers one `{ id, direct, at, durationMs, outcome, deferred? }` record per server-function execution — HTTP dispatch and direct SSR calls alike — when it settles, with the request event, `request`, `args`, and the result or the error as thrown beside it. Observers, not policy: any number of listeners, none able to alter the call; `wrapInvocation` remains the single policy hook.

  `@solidjs/web` now publishes observe-tier server artifacts (`dist/server.observe.js`, `server-functions/dist/server.observe.js`, `frames/dist/server.observe.js`) under the `observe` export condition, alongside the existing dev/prod pairs. The surface and every emit site fold out of the prod artifacts.

- 042b540: Trace context: `getTraceContext()`, W3C `traceparent` on the exchange, and the `OBSERVE.server.trace` provider slot

  The server runtime now reads the W3C Trace Context half of the HTTP exchange once per request — continuing an incoming `traceparent` (with `tracestate`/`baggage` beside it) or originating a trace when none came in — and exposes it through `getTraceContext()` from `@solidjs/web`: `{ traceId, spanId, parentId?, sampled?, state?, baggage?, entries }`, one object per request (direct SSR-time server-function calls included), the render's own for a render outside a request scope, `undefined` outside both and on the client. Application code forwards a trace downstream with `entries.traceparent`. This is core HTTP behavior in every build tier.

  The trace is also handed down to the browser: `entries` are emitted as `Server-Timing` metrics (`traceparent;desc="00-…"`) when the response head commits — `createSSRResponse`, `commitEventResponse` (now also for an event without a response stub, such as the server-function handler's default event), and `commitResponseStub` (which accepts the owning `event` in its options) — and as `<meta name="…" content="…">` tags in the HTML shell head, delivered wherever the head content goes (`</head>` splice, `onHead`). A `Server-Timing` name the application already wrote is respected; `Server-Timing` now folds entry by entry when a stub and a response/`responseInit` both carry one. The browser is told only when something is recording the trace — the incoming `traceparent` was sampled, or a provider answered — never for a trace the runtime originated alone or an unsampled upstream one (what load balancers and meshes stamp on every request), so an app with no APM sees zero wire change.

  In observe/dev builds, `OBSERVE.server.trace.provide(provider)` installs a single global provider whose answer merges over the derivation (fields replace, `entries` merge by name) — how an APM's server SDK contributes its active span and vendor entries (`sentry-trace`/`baggage`) once, with no per-request entry point into the host.

- 7f6332a: `spread()` creates fewer reactive nodes per element (#3388): `ref` folds into the attribute effect and is re-applied only when its identity changes (refs run with no owner, so nothing they create is disposed by the fold); children keep their own owned `insert` — that effect owns the child subtree, and merging it would rebuild the children on every attribute change — but a plain object whose `children` is a data property inserts the value with no effect at all. Three nodes become two when children flow through the spread, one when they don't. `spread` also accepts an array of sources with an optional `skip` predicate — `spread(el, [a, b], skipChildren, skip)` — the union of own keys with later sources winning, only the winning source read, function sources called inline with no memo (and so no hydration id), matching the server `ssrElement` array form.
- a732d2b: `ssrElement` serializes the common element shapes without the general resolver's allocations
  - Children that are one string, a number, nothing, or one finished node now join the open and close tags in place. The general path — `resolveSSRNode` into a fresh `{ t, h, p }` result (an object and three arrays), then `ssr()` over a template array — is taken only for arrays and pending nodes, which need it. Output is unchanged; on a text-content-heavy page this was the single largest cost of a spread element.
  - The array-sources form over plain objects, and an omit over a merge, walk the array they were handed: the resolved `sources`/`kinds` lists (and the `fill(SOURCE_OMIT)` list) are built only when entries differ in kind. A plain source in `pushEntry` is classified with one `$PROXY in` check instead of two.

  On yak's element-dense SSR cases (`dyn-translate`, `dyn-fair`, `dyn-inline`) this is +15–21% throughput and −27% bytes allocated per instance, closing the gap to the hand-written writer from 1.76× to 1.46×; `multifile-composition`/`tabs` +3–6%.

- 40977c9: `ssrElement` accepts an array of prop sources and an optional `skip` predicate: `ssrElement(tag, [a, b, c], children, needsId, skip)`. The array form serializes straight from the sources with the exact output of `ssrElement(tag, merge(a, b, c), ...)` — later sources win per key, attributes land in merged order, only the winning source's getter is read (once), and `skip(key)` drops a key from every source without reading it — so libraries and compilers spreading several sources no longer have to build an intermediate merged object that is walked once and discarded. The array (or a thunk yielding it) is resolved after the hydration key is taken; a function source is a plain thunk called once that creates no memo and consumes no hydration ids. Nullish sources are empty. The single-object form is unchanged.
- 34287d8: SSR render failures reach the client sanitized (#3468): the wire policy the server-function handler has applied since #3113/#3116 now covers every SSR road a failure takes — the error an `<Errored>` serializes for hydration, a rejected async source serialized into the stream, a `<Loading>` fragment's `_fr` rejection, a frame stream's error chunks (the fragment's, a live hole's, the root's). Outside the dev build a plain thrown value is replaced with a generic `Error` (`"Internal Server Error"`); `message`, `cause` and own properties stay on the server. A `"use server"` function called in-process during SSR never touches the RPC wire, so before this the production page load shipped what that wire withholds.
  - **`solid-js`** (server): `<Errored>` sanitizes _before_ rendering its fallback and serializes the same replacement, so fallback markup and the hydration record agree. A fallback printing `err().message` shows the generic message in production, as for a server-function failure. `markSafeError` (`Symbol.for("solid.SafeError")`) passes through with own properties; an Error reached as a _value_ is data and passes as written (#3113's ruling). One replacement per original, however many roads it takes. New finding `SSR_ERROR_SANITIZED` (`info`, observe + dev; `data.error` the original), beside `SSR_RENDER_ERROR_CONTAINED` which carries the failure itself. `ssrSanitizeError` is exposed to the runtimes through `solid-js/internal`. Server findings now carry their `ownerPath` in the **observe** artifact too — the core's walk reads `_parent` under its own build's property mangling and found nothing on a server owner there, so the server entry locates its findings itself.
  - **`@solidjs/web`** (server): the hydration serialize funnel guards every channel it writes (a promise's rejection, an async iterable's thrown step); a fragment's terminal error reaches the `_fr` rejection and a transport sink's error chunk sanitized while the abandonment ledger keeps the original; the frame sink's root error chunk and the live-hole/live-attribute error chunks carry the replacement's message.
  - **`@solidjs/signals`**: the `SSR_ERROR_SANITIZED` code.

  The dev/prod line is the build variant: the `development` server artifacts keep full fidelity; production and observe sanitize.

- 48f007e: `renderToStream` completes when a nested `<Loading>` settles before its parent fragment fails (#3478). A settled nested fragment parks its markup on the pending parent to be spliced in on resolve; when the parent then rejected, the splice ran over an undefined value, threw out of the fragment's resolver before `<key>_fr` could reject, and the response waited on it forever. The error path now drops the parked children — the client re-renders the whole subtree off the outer rejection — and the failure is reported once.
- 7f5f902: `merge()`/`omit()` views build their resolved key table on enumeration or once reads have paid for it, not on the first read; `ssrElement` walks a view's entries instead of asking for its table

  A `merge()`/`omit()` view over plain objects keeps a resolved table — every key mapped to the leaf that owns it — so a client `spread` rerunning its effect, or `Object.keys`/`{...props}`, is one lookup per key. Since the views became lazy (#3454) that table was built by the **first** per-key trap read as well. On the server that is the wrong trade: a component reads its merged props a few times, the element serializes them once, and the view is discarded, so a Kobalte-shaped component chain (`Dialog.Trigger` → `Button.Root` → `Polymorphic`) paid for a table per layer per element. Profiled under `renderToString`, a third of the time was in the table code (`mergeTable`, `tableSet`, `omitTable`) and the garbage it produced, plus `Array.prototype.concat` combining omit filters.
  - **Signals:** a per-key `get`/`has`/`getOwnPropertyDescriptor` answers by a source walk (last source first, one `in` each) until the view has been read 16 times — the break-even between a build (~60 ns per key of every leaf) and a walk (~20 ns per source) — and then builds the table as before, so a long-lived client view read on every reactive rerun is one lookup per read from its first few updates on. Enumeration (`ownKeys`, or a consumer asking `resolvedTable`) builds it outright, unchanged. An omit over one object never builds one. The read count lives in the table slot until it is decided, so a view carries no extra field. Combined omit filters are copied with `slice` + `push` instead of `concat` (2–3× cheaper once optimized, and — unlike a hand-written loop — no more expensive than the builtin in the interpreter and baseline tiers, which is what an instruction-count benchmark under Valgrind mostly runs).
  - **Web (SSR):** `ssrElement` no longer prefers a view's resolved table; it walks the view's entries the way it already walked the array form — an omit over a merge as its filtered leaf entries — so serializing an element builds no table at all. Attribute order is the same merged order (a key at the position of the last source that carries it).

  Same-process A/B on the tier-1 `polymorphic-chain` SSR bench (200 rows, `renderToString`): the chain form goes from 8.2× the compiled floor to 5.8×, chain-static from 7.7× to 5.6× (−27% wall-clock). At the signals layer the props-chain bench improves 5–17% on build, 6–14% on build+consume, and steady-state per-key reads on a prebuilt view are unchanged (the table is in use). The only slower band is a view read 16–20 times and never enumerated (+4–17% at depth 1–3, faster at depth 7), which is the transition the threshold is designed around.

  Tests: the table is undecided after a handful of reads on both a merge and an omit-over-merge, built after the 16th with identical answers before and after; enumeration builds it on a fresh view; a plain omit never builds one; a store-leaf view settles to "none" and keeps walking. SSR: a spread over an omit-over-merge and over a bare merge serializes the merged order and builds no table.

- Updated dependencies [8bf04ea]
- Updated dependencies [d826cd3]
- Updated dependencies [cc0396b]
- Updated dependencies [53280e7]
- Updated dependencies [3154ed6]
- Updated dependencies [b298154]
- Updated dependencies [899c2c4]
- Updated dependencies [3ae9e92]
- Updated dependencies [328580f]
- Updated dependencies [61a114c]
- Updated dependencies [0d8347a]
- Updated dependencies [7623ce1]
- Updated dependencies [56858e7]
- Updated dependencies [af94f67]
- Updated dependencies [e87d694]
- Updated dependencies [5426ffb]
- Updated dependencies [63560a1]
- Updated dependencies [34287d8]
  - solid-js@2.0.0-rc.9

## 2.0.0-rc.8

### Patch Changes

- 711b557: Move the #3338 diagnostics out of prod bytes. The `lazy()` "not preloaded" explanation and the document-root preload-failure framing are dev-only; prod keeps terse messages and, at a document root, hands the preload failure itself to `reportError` (no wrapper `Error`). The `haltReactivity` `reportError` hand-off is compacted.
- 9e6c867: Document the `createEvent(request)` contract: the request is a standards-shaped `Request` and nothing more. Body-size enforcement may hand a rebuilt `Request`, so host-specific fields on the inbound object are not carried; hosts surface platform handles on the event from their own request.
- 7d985b6: Fix SSR XSS: strings yielded by flow-control memos rendered unescaped

  `<Show when={s}>{s}</Show>`, `<For>{v => v}</For>`, `<Dynamic component={() => s} />`,
  `<Switch>/<Match>`, boundary fallbacks and any component that returns a string through a
  memo rendered that string raw on the server. The server flow controls return memos for
  hydration-id alignment; `escape()` passed functions through by identity, and the resolver
  appended whatever they later produced without escaping.

  One rule now: `escape(x)` at a hole covers everything reachable from `x` — strings, array
  items, and what a function yields when the resolver calls it (a deferred-escape wrapper).
  Finished `{ t }` nodes pass through. `Loading` escapes its content the way it already
  escaped its fallback. The compilers stop wrapping fragment / mixed component children in
  `_$escape` (they are values; escaping them too double-escaped through
  `<Comp>{props.children}</Comp>`), and a single-expression fragment at a hole keeps the
  hole's wrap. Live-hole tags ride the wrapper and `$slot` survives the array copy, so
  frames behave as before.

- 3b4db21: Fix an rc.7 SSR hydration regression: a self-closing element that spreads props containing `children` (`<a {...props} />` in a wrapper component) read the compiled `children` getter twice on the server, building the child element twice and consuming a hydration id the client never allocates. Every element after the first such spread then hydrated against the wrong node and the client halted. `ssrElement` again reads each spread key at most once and never reads `children` when JSX children are present; the textarea `value`/`defaultValue`-as-content behaviour from #3286 is preserved.
- ded39d2: The flash cookie key is now derived with PBKDF2 instead of a single SHA-256 hash.
  - Guessing a weak `secret` from a captured cookie is now 100,000 times more expensive.
  - Set `secret` to a high-entropy value of 32 bytes or more. The option docs show how to generate one.
  - Flash cookies in flight when you deploy read as no flash, the same as a secret rotation.

- fe3ab92: Make a failed lazy() hydration observable instead of a silently dead page (#3338):
  - The client's "was not preloaded before hydration" error no longer says to add a Loading boundary — none is required for root-level `lazy()`. It now names the actual cause: the server serialized no client entry for the module (check the server log for "Asset manifest returned no client assets for module"), or the hydration id namespaces are misaligned.
  - An uncaught error that halts the reactive system is handed to `reportError` where the platform provides it, so it reaches `window.onerror` / error monitoring. Creation-time throws (a lazy miss during the hydration render) are converted to status by ancestor recomputes and never reached the top; console.error was their only trace.
  - `hydrate()`'s "module preload failed → fall back to client render" path no longer runs for a document root, where a client render is impossible (the shell cannot be created) and died deep in the walk with an unrelated "Hydration Mismatch" as an unhandled rejection. It now reports an explicit error carrying the preload failure as its cause.

- 1807f7f: Observe tier: split dev-only checks from production-legal observability wiring.

  **Breaking (pre-release):** `DEV.diagnostics` moved to a new `OBSERVE` export
  — `OBSERVE.diagnostics.{subscribe,capture,emit}`, `OBSERVE.subjectOf(event)`.
  `DEV` keeps the devtools surface (`hooks`, `getChildren`/`getSignals`/
  `getParent`/`getSources`/`getObservers`) and gains the console face
  (`DEV.report`, `DEV.setConsoleFooter` — formerly
  `DEV.diagnostics.setConsoleFooter`). Both are exported from `@solidjs/signals`
  and `solid-js` (client and server).

  **Breaking (pre-release):** the attribution engine is its own entry.
  `DEV.attribution.enable()` and friends are now
  `import { attribution } from "solid-js/attribution"` (or
  `@solidjs/signals/attribution`) — `enable/disable/subscribe/history/why/
subscriptions/costs/waterfalls/holds/feedback/markFlight/format/formatOrigin`,
  plus the record types (`RerunEvent`, `ChangeRecord`, `ChangeOrigin`,
  `HoldEvent`, …) which were previously unexported. The runtime keeps only the
  core's side as `OBSERVE.attribution`: `install(hooks)`/`installed` (the hook
  slot an engine — built-in or a devtools' own — installs into) and
  `withInteraction(ref, fn)` (the frame the web runtime opens around every event
  dispatch; `fn()` when no engine is installed). A build that never imports the
  engine never ships it: the observe tier costs ~1.3 KB brotli over prod on the
  CSR scenario, the engine 9.7 KB more when enabled. The import is legal in
  every tier — prod resolves an inert engine with the same surface.
  `@solidjs/diagnostics` requires `OBSERVE` and imports the engine itself; it now
  works against observe builds.

  **New build tier.** Every package with wiring ships `<entry>.observe.{js,cjs}`
  beside its prod and dev artifacts, selected by a new `observe` export condition
  (listed after `development`, so dev still wins when both are set): signals
  `dist/observe/` + `dist/node.observe.cjs` (each with an `attribution` entry
  beside `index`; the flat dev/CJS builds are code-split so both entries share
  one module instance), solid-js `solid.observe.*` and
  `server.observe.*`, web `web.observe.*`, universal `universal.observe.*`.
  Observe builds keep attribution hook sites, owner labels (`_name`, flow-control
  memo names, component roots), graph edge counters and the diagnostics channel;
  they fold out strict-read checks, invariants, forbidden-scope guards, devtools
  brands and all console output. Entries without wiring (frames, server-functions,
  storage, h, html, element) fall through to prod under `observe`. Signals gates
  on `__OBSERVE__` (dev implies observe; asserted at init), solid-js/web/universal
  on the `"_SOLID_OBSERVE_"` literal. Default prod artifacts are unchanged apart
  from the new `OBSERVE = undefined` export; `_name` is reserved from property
  mangling so the cross-package label survives in the observe tree.
  `OBSERVE.diagnostics.emit` accepts an explicit `ownerPath` for hosts whose
  owners are not signals' owners (the SSR runtime).

- a71e42e: Rebuild the buffered server-function request from its url, method, headers and signal instead of through the `Request` copy constructor, so a host adapter's lazy request (Nitro via srvx) no longer fails every POST with 400 "Malformed server function arguments"; only a failed upload read answers 400 now, a failure to put the bytes back surfaces as its own error.
- a39415c: **Breaking:** all runtime packages are ESM only and declare `engines.node >= 22.12`.

  Every `.cjs` artifact, every `require` branch in the exports maps, and the `types-cjs/` declaration mirrors are gone. Node 22.12+ loads ESM through `require()` natively, so a CommonJS host resolves the same files through the same export conditions it always did (`browser`, `node`, `development`, `observe`, …) — there is one module graph per tier rather than two to keep in step. `main` now points at the ESM server entry.

  For consumers:
  - ESM apps, Vite, Vitest, Bun, Deno, workers: no change.
  - CommonJS Node apps: require Node 22.12 or later. `require("solid-js")` keeps working.
  - TypeScript CommonJS projects: use `module: "NodeNext"` (TS 5.8+), which type-checks `require()` of ESM packages; `module: "Node16"` will report TS1479.
  - Jest: needs Node 22.12+ for `require(esm)`; any preset that maps specifiers to `.cjs` paths (as `solid-jest` does for Solid 1.x) has nothing to map to and must be updated.

  `@solidjs/signals` drops its flat `dist/node*.cjs` builds; its ESM entries (`dist/prod/`, `dist/observe/`, `dist/dev.js`) are the only ones. `@solidjs/babel-plugin` and `@solidjs/compiler` (build-time tooling loaded by Babel/Node) are unchanged.

- 8cfa272: Require `seroval` and `seroval-plugins` `~1.6.7` (minor-locked, as before). Seroval 1.6 ships bundled declarations with no extensionless relative imports, so the `@solidjs/web` `server-functions`, `serialization` and `frames` type surfaces now type-check under `module: NodeNext` from a CommonJS project without `skipLibCheck` — the packaged-types check covers every public `@solidjs/web` specifier.
- 839c05e: Keep the server-function dispatch registry on `globalThis` so a re-evaluated runtime (Vite's SSR program reload after an edit in dev) shares one registry with the RPC seam: `query()`-declared reads no longer answer 405 after the first HMR update (#3346).
- 4e730a9: `spread()` reads a `merge()` proxy through its sources instead of through the proxy. A spread mixed with other attributes compiles to `spread(el, merge(statics, () => rest))`; going through the proxy cost merge's `keys()` (a `Set` plus an own-enumerable scan of every source) and then, per key, a right-to-left `in` walk of the sources, on every run. The spread now iterates the flattened sources directly — the union of own string keys, later sources overriding earlier, `children`/`ref` excluded — and enumerates each source through the same single-trap path as `readShallow()`. `omit()` is not a merge and stays opaque: it is enumerated through its own filtering trap. Own keys only, per source: a key an earlier source owns and a later source merely inherits resolves to the earlier source's value (the proxy's `in` walk saw the inherited one) — spread has always applied own properties only. `@solidjs/signals` gains an `@internal` `mergeSources()`. Guarded by the Tier-1 `spread-enumerate` bench (`merge(static, reactive)` row). `readShallow()` re-maps a class array element-wise instead of copy-on-write (−58 B brotli on `web.js`; `className` allocates for an array anyway, measured at parity).
- ab4c40c: Object-valued `style` / `class` bindings are read in the TRACKED half of their effect. `style()` and `className()` enumerate their object in the effect's untracked commit phase, so a proxy value — a store sub-object (`style={state.style}`, `class={row.classes}`), merged props, anything arriving through a spread — was identity-reactive only: in-place key mutations never re-applied, and every leaf read tripped `STRICT_READ_UNTRACKED` in dev. Both compilers now wrap the compute value of a non-inline `style={expr}` / `class={expr}` in a new compiler primitive, `readShallow()`, and `spread()` applies it to those two keys as it copies. `readShallow` is an identity passthrough for strings, plain objects and proxy-free arrays (a fresh literal is already the compute's own — the common case pays a `typeof`); a proxy is copied with one `ownKeys` trap (its own trap keeps the key set tracked) plus one tracked read per key; arrays are re-mapped only when an element is a proxy. Inline literals are untouched — they already compile per property. Provably-string expressions (string/template literals, concatenation) and literal objects/arrays skip the wrap at compile time. New Tier-1 bench `style-class-object`: plain-object rows at parity; store-backed rows go from identity-only (and, in dev, ~97 ms per 500 elements of diagnostics) to per-key reactive at ~3.5 ms. Octane svg-dashboard (prod build, store-backed style/attrs through spread): mount at parity, style_spread_pulse −6%, select_toggle −7%.

  `spread()` shares the same enumeration: its compute half copied the source with `for…in` + `hasOwn`, which on a proxy source (`merge()`/`omit()`, `{...props}` in a component, store records — nearly every spread) is an `ownKeys` trap plus two `getOwnPropertyDescriptor` traps per key, each allocating a descriptor and a getter closure. It now takes the key set from one `Reflect.ownKeys` trap (the trap keeps the key set tracked) and reads each string key once; plain sources use `Object.keys`, the exact own-enumerable set the old loop yielded. New Tier-1 bench `spread-enumerate` (500 elements, 8 keys): `merge(static, reactive)` 376 → 537 ops/s (+43%), store record 253 → 415 ops/s (+64%), plain object at parity.

- Updated dependencies [01ac18c]
- Updated dependencies [711b557]
- Updated dependencies [7d985b6]
- Updated dependencies [fe3ab92]
- Updated dependencies [0961d97]
- Updated dependencies [1807f7f]
- Updated dependencies [a39415c]
- Updated dependencies [8cfa272]
- Updated dependencies [4e730a9]
  - solid-js@2.0.0-rc.8

## 2.0.0-rc.7

### Patch Changes

- 7c14e23: Attribution: write provenance — who performed a change.

  Every root `ChangeRecord` now carries `origin`: the imperative frame that made the write. `interaction` (a user event — type, described target such as `button#next "Next →"`, and dispatch time), `effect` (the callback's name), `action` (the generator's name), `async` (the landing's node), or `external` (timers, sockets, promise callbacks — including writes after an `await` rather than a `yield` inside an action, the documented transaction escape). Frames nested under an interaction carry it: an action a click started (every step, including post-`yield` resumptions), an effect whose run a click's write caused, an async flight a click's write launched. Why-chains print the origin after the write; `RerunEvent.interaction` and `HoldEvent.interaction` expose the interaction a run or hold traces back to, and `SILENT_HOLD` now opens with what the user did and measures the wait from the event, not from the first parked flush.

  `@solidjs/web` declares the interaction around its two dispatch sites — delegated events (`onClick`, `onInput`, `onKeyDown`, pointer events: every INP-relevant type) and runtime-attached direct handlers (spreads, non-literal handler expressions) — via the new `DEV.attribution.withInteraction(ref, fn)`, which custom renderers and test harnesses can call themselves. New core dev hooks `effectRunStart`/`effectRunEnd` (replacing `effectRun`) and `actionStepStart`/`actionStepEnd`; all sites fold out of prod, verified byte-identical against the size scenarios.

- 1226381: Bind `GET()` grants to the function identity they were declared about (#3237). The grant — GET/HEAD dispatch plus the CSRF origin-gate exemption — was keyed by id alone, so `register -> register -> GET(oldReference)` handed the NEW function cross-site GET execution on the strength of a declaration the old one signed. The grant now records the declared function, and a single `declaresRead(id)` check governs both dispatch and the 405 `Allow` advertisement; a stale or unverifiable declaration fails closed (GET refused, POST + origin gate required). A declaration or `withMeta({ method })` write that would change an existing grant's binding throws in dev and fails closed in prod, never silently rebinds.
- 7009adf: Bound the request body cap by the bytes actually received: a conforming Content-Length under the limit no longer skips the counting read, so an under-declared body cannot stream past `bodySizeLimit` into the decoder, and the abort/teardown coupling for abandoned uploads now covers declared-length POSTs too (#3236).
- ef2b02c: Internal cleanup with no behavior change: inline four single-use helpers (`hasContext`/`isUndefined`, `markCovered`, `shallowWithSymbols`), delete two dead ones (`isNextProxy`, `ownEnumerableKeysPlain`), and collapse `spread()`'s nullish-source handling into one accessor closure. A few dozen bytes off the app scenarios.
- a14c138: Dedupe the requested single-flight source ids to a first-seen-order set at entry, so a repeated id runs its collector once and echoes once in the response header instead of multiplying work by the caller-controlled list length (#3251)
- bd22ac8: Rename the three legacy client dev artifacts to the `<entry>.dev.{js,cjs}` convention every other dev build already uses: `solid-js/dist/dev.*` → `dist/solid.dev.*`, `@solidjs/web/dist/dev.*` → `dist/web.dev.*`, `@solidjs/universal/dist/dev.*` → `dist/universal.dev.*`. With server dev builds now shipping as `dist/server.dev.*`, a bare `dev.js` no longer says which entry it is the dev build of. The `exports` maps are updated; only code deep-importing `dist/dev.js` directly (bypassing `exports`) is affected.
- 6c8c956: Diagnostics console addressability: compiled JSX binding effects (attribute, class, style, property, spread, insert) are tagged in dev with the element they write, and a console diagnostic about such an effect prints that element as a second argument — hover highlights it on the page, click jumps to it in the Elements panel. Why-chains (`DEV.attribution.enable()` logging) print as collapsed console groups, one headline per run with the causes inside. The once-per-code footer now pairs the installed skill path with the file's stable GitHub URL, anchored to the code's section.
- c08e974: Document the per-handler `wrapInvocation` option as entry-only (#3240). Ruled: entry-only semantics are kept — the option wraps exactly the invocation the request addressed, and nested direct server-function calls made by the dispatched body are not re-wrapped by it; hop-by-hop policy belongs to the configured (ambient) hook, which wraps every direct call. TSDoc only, no runtime behavior change; the boundary is now pinned by a regression test.
- fbe5bef: Encrypt the no-JS flash cookie (#3239). The flash carries the submitted form input — whatever the user typed — so its payload is now AES-GCM encrypted under a key derived (domain-separated) from the deployment secret: `configureServerFunctionsServer({ secret })`, falling back to the `globalThis.__SOLID_SECRET__` value the Solid bundler plugin injects into server builds. With no secret configured the outcome is withheld rather than sent in the clear (the post still redirects; dev builds warn once). Decryption failure — a tampered cookie, a rotated secret — reads as "no flash". The cookie now also carries `SameSite=Lax` and `Max-Age=60`, and `encodeFlashCookie`/`decodeFlashCookie` are async.
- 292bdc5: Enforce provideEvent's exactly-once contract on direct SSR calls too: the invocation count #3172 added to HTTP dispatch now guards both legs through a shared `provideEventOnce` seam, so a hook that double-invokes or skips the callback fails loudly during a render instead of silently double-committing a mutation or answering `undefined`, while synchronous direct calls keep returning their value synchronously (#3246).
- 285a717: Defuse the promise the decoder's abort sweep is about to reject (#3267). A `PromiseConstructor` node whose ref id collides with an already-assigned id (or is malformed) throws mid-registration, leaving a `{p, s, f}` deferred in the decoder's refs whose promise `ownDecodedPromises` never claimed — the deferred is not itself a Promise. The end-of-stream sweep then rejected that promise with no owner, and under Node's default policy one unauthenticated POST with a crafted argument body ended the process after the request was already refused 400. The sweep now takes ownership of `.p` before rejecting it, covering every promise it touches regardless of how the entry reached refs.
- 8f11ea7: Guard failure channels under an Error carrier's non-enumerable own data slots (#3268). The #3235 guard walked Error carriers with `Object.keys`, but seroval encodes an Error's own properties through `getOwnPropertyNames` — so a rejected promise or erroring stream parked on a non-enumerable slot (`cause` is non-enumerable by spec since ES2022, and the ordinary place a wrapped driver error carries its context) was encoded without ever being walked: its failure reason rode the wire verbatim on a committed 200, and the rejection had no owner. The guard now descends an Error's own string-keyed data slots, enumerable or not. Hidden accessors remain the codec's read (47995412's pinned ruling): the walk still does not invoke what the author hid.
- d0ca3a4: The no-JS flash cookie now records the UNBOUND function base as the submission's `url` — the request's pathname (`<endpoint>/<id>`), never the query. A `.with()`-bound form's action url carries its bound arguments in `?args=…`, and integrations match submissions against the action's unbound base (the router's `s.url === fn.base`): a flash url wearing the binding stored, decoded, and then matched nothing on the post-redirect render. The seed now matches the scripted submission shape exactly — the base as `url`, bound arguments prepended to `input` (which the argument parser's `?args` prepend already provided).
- b6a90f9: Fix `deferStream` being a silent no-op inside a code-split `lazy()` component (#3299). A module load is code, not data: the shell's "no new async discovered during the sync render" rule cannot be evaluated for a segment whose code has not run, so the shell now waits for the chunk even under a `<Loading>` (the boundary still owns the data the loaded code discovers — plain async streams behind the fallback as before, and a `deferStream` read inside the chunk holds the shell exactly like one in an eagerly imported component). Only the first render that reaches an un-preloaded chunk pays; a lazy mounted by a post-shell fragment streams as before.

  Also closes a gap in the flush loop where a shell blocker registered while a boundary resumed during the drain — after the awaited set had settled but before the flush attempt snapshotted it — was never re-awaited.

  `dynamic()` keeps streaming its source by default (a source is data of unknown cost) and gains a `deferStream` option to opt into holding the shell on it, with the same meaning as `createMemo`'s.

- 6164667: Fix a lone reactive spread crashing when its source is `null` or `undefined` (#3297). `<input {...props()} />` compiles to `spread(el, props)` with the accessor passed through, so an absent optional props object threw inside `spread()` (and `ssrElement` on the server) and halted the app's updates. A nullish source is now an empty spread: attributes applied by the previous value are removed and reactivity continues.
- b64071c: Render textarea values supplied through SSR spreads as text content rather than invalid HTML attributes.
- b3586e8: Validate document-shell templates in the document context (#3259). The `validate` pass round-trips templates through a body-context fragment parse, which strips `<html>`/`<head>`/`<body>` wrappers no matter how well-formed the markup — so once #3099 made validate failures compile errors, a root component owning the document shell failed to compile in plain client mode, and merely importing it (the jsdom component-test configuration) was fatal. Shell-rooted templates now parse as a document and the shell element is compared back — the analogue of the synthetic `<table>` wrap for table partials, in both the Babel plugin and the native compiler. Genuine restructuring (an implied `<head>`, flow content in `<head>`, a `<p>` split in `<body>`) still errors. Since `<template>` parsing flattens shells, actually client-creating one now throws a descriptive dev-mode error from `template()` pointing at `hydrate()` — the failure moved from every import to the one broken act.
- f21e060: Flash falsy no-JS outcomes (`0`, `false`, `""`, `null`) instead of silently dropping them: the flash decode and the no-JS handler now decide structurally (result presence, `Response` shape) rather than by truthiness, and dispatch no longer erodes a returned `null` to `undefined` on its way to the handler; an `undefined` outcome keeps its current no-cookie behavior pending ruling (#3248)
- ecdfc3a: An awaited `renderToStream(...)` result now freezes the request's response head at completion — the render commits `event.response` right before its final dispose — so `httpStatus`/`httpHeader` declarations survive into `createSSRResponse(html, event)`, which sees the already-committed stub and passes it through. Previously the thenable disposed the render owner before resolving, while the head was still open, so every scope-tied declaration's cleanup retracted it: a page calling `httpStatus(404)` rendered through `await renderToStream(...)` came back as a 200 and its `httpHeader` writes vanished. The piped forms are unchanged (they already froze at shell flush), and so are the retraction semantics themselves — a scope disposed mid-render, such as an errored boundary that recovered, still retracts its declarations. Integrations no longer need to commit the stub from `onCompleteAll` to work around this.
- 5cee0f7: Guard enumerable failure channels carried on Error results: the result-encoding guard walk now descends Error-prototyped carriers (which seroval encodes with their own properties) so a rejecting promise, erroring stream, or throwing iterable assigned onto a returned Error is sanitized and torn down like any other channel, while the carrier keeps its prototype, message, and own data (#3235).
- 6bb51c9: Keep `-0` off the server-function JSON fast path. `JSON.stringify(-0)` is `"0"`, so a signed zero admitted by `isJSONSafe` rode the fast path and arrived as `+0` — a silent sign flip on the exact guard that already refuses `NaN` and the infinities for the same reason. `-0` now answers "not JSON-safe" and rides the codec, which spells it exactly, on both legs (argument lists and results).
- ff2ecf1: Own every promise the server-function decoder mints. A rejected promise decoded out of a peer's payload — a rejection frame arriving mid-stream, or an atomic rejected-promise node settling synchronously during decode — had no owner when the consumer never read (or abandoned) the slot, and escaped as an unhandled rejection that ends a Node consumer under its default policy. The decoder now attaches a noop rejection handler at mint time, mirroring the encode side's `guardedPromise` ownership (#3216); real consumers still observe the rejection unchanged.
- c0bc9ba: Adopt a `transformFlightResult` Response via the ownership seam (`ownResponse`) before stamping the mutation's cookies and accumulated headers onto it, so a Response the integration retains (a memoized shell) never accumulates one caller's session cookies and serves them to the next (#3234, completing #3155)
- ace227e: Canonicalize resource identity qualifiers instead of comparing raw prop values, so two declarations of one request dedupe to one `<link>` on both sides of hydration.

  `false` now means absent, matching both attribute writers: `crossorigin={cond && "anonymous"}` no longer emits a second, byte-identical link when the condition is false.

  `crossorigin` is compared by its CORS state rather than its spelling. It is a CORS settings attribute with three states — absent is No CORS, `use-credentials` (ASCII case-insensitive) is Use Credentials, and every other present value including `""`, a bare attribute and an invalid one is Anonymous — so the same font is no longer preloaded once per spelling, and the client adopts the server's link instead of mounting a second one for a request the browser already has.

  Qualifier values are length-prefixed, so a value containing the identity delimiters can no longer collide with a different qualifier set and silently suppress another resource (`type: "a:media=b"` and `type: "a", media: "b"` were one identity).

  Client-side adoption of a mount-once head resource now matches a server-emitted element on the full request identity rather than the href alone: two preloads sharing an href still differ if their destination, CORS mode, type, media or source set differ. The document client, the standalone frame client and the server all apply the same rules.

- b7b17ab: Make `extractBody` own the stream it decodes: the body is read where it lies, never from an internal clone. An unread tee branch queues the whole payload in memory for the life of the read and defeats backpressure and cancellation — the same ownership defect fixed for the upload leg in `bufferBodyWithin` (#3217–#3219). `decodeResponse` keeps its documented contract (an integration's response stays readable) by cloning at its own entry — a branch that is then read in full; the client transport decodes the response it owns directly, and the server's argument road reuses its one deliberate clone (kept so `event.request` stays readable) for the empty-body inspection instead of teeing again. This is the clone half of #3244 only; connection teardown on completion is deliberately not included.
- ed6b605: Throw a clear configuration error for invalid `wrapInvocation` values (#3238). A value other than a function or `undefined` — `null`, `false`, an options bag in the wrong slot — used to fail in the quietest available direction: falsy values silently took per-invocation policy (auth, logging) off the call, truthy non-functions threw a bare "not a function" mid-dispatch. The hook is now validated at the point it is resolved for an invocation, on both roads (HTTP dispatch and direct SSR calls), with an error naming `wrapInvocation` and the received type; `undefined` stays the one spelling of absence.
- 6c9f8f4: Refuse an unrecognized `X-Server-Function-Format` tag before the decode switch runs. The content-type sniffing branches (there for untagged form posts) matched regardless of the tag, so a body tagged with a format this build has no case for — version skew from a newer peer, or a duplicated header that `Headers.get` joins into one unknown value — was silently reinterpreted as a form and the function ran on an argument it was never sent. Such bodies now answer 400 before dispatch, with a development message naming version skew; untagged bodies keep the sniffing, and an untagged empty body stays a zero-argument call (#3214).
- 3393fb6: Refuse to flash when no storable cookie exists for a no-JS outcome (#3249). The degrade ladder (#3137) bounds the input echo and the result but never looked at `url` — pathname + search of a request the caller chose — so a long enough form action pushed the fully-degraded payload past the ~4 KB cookie ceiling and the encoder emitted a cookie the browser discards whole, with `truncated: true` inside asserting a degradation that never stored. `encodeFlashCookie` now returns `null` when even the degraded payload cannot fit, and the no-JS handler falls back to the plain redirect — never an oversized cookie, never a url truncated to a prefix that would attach the outcome to a submission it does not identify. Cookie naming, attributes, and refusal/redirect statuses are untouched (#3239, #3250 pending).
- d601119: Remove the experimental patch channel and patch-mode list driver (always opt-in, never default). Graph-native regions own value delivery and the unified-For design owns list structure, so the channel's parallel delivery machinery is retired: `patch.ts`/`patch-driver.ts` deleted, the compiler-contract exports (`registerPatch`/`registerRowOps`/`registerSlotPatch`/`patchableRaw`, `patchDriver`/`rowProof`/`driveList`) removed, the `patchDriver` compiler option dropped from both compilers, the insert `$ll` seam stripped, and the write-side channel struct dieted to the single written-keys bound (`t.wk`) the core fold/notify paths actually use. Store-family app bundles reclaim up to ~900 B brotli; every measured tier shrinks.
- ace227e: Support `imagesrcset` and `imagesizes` in typed image preloads, including the standard form without `href`. Candidate URLs inside `imagesrcset` must already be resolved by the integration.

  The responsive pair is image-only. On any other destination the attribute is dropped and the link still ships — an integration that computes `imagesrcset` for every asset keeps its script and style preloads. An empty or non-string value counts as absent for the same reason, so a source set is never emitted as garbage the browser cannot parse. A descriptor whose only source was such a filtered attribute is dropped entirely rather than emitted as a `<link rel="preload">` with nothing to fetch.

  `mountHeadResource` can adopt a source-set link: it has no href, so it matches a server-emitted link on a null href plus the identity qualifiers — the rule the frame client already applied.

  Development builds warn when `imagesrcset` uses a width descriptor without `imagesizes` (the source size falls back to `100vw`, so the preload can miss the image the `<img>` selects), and when a manifest source set carries a relative candidate — candidates are not joined with `_base`, so they resolve against the document URL whichever base the manifest declares. That check walks the source set the way the spec's parser does, so commas inside a candidate URL are not mistaken for candidate separators.

- d2b50e9: Revert #3187's deferred element creation in `Dynamic`. String-component `Dynamic` is once again an element at component creation on the client — `spread` and `ref` callbacks run then, matching the hydration path — instead of a thunk materialized by the consuming `insert()`. The deferral moved ref writes into the render phase of the flush for `<Dynamic>` inside `<Portal>`, where `createTrackedEffect` readers never observed them (#3291: every Kobalte popper rendered unpositioned). The namespace of ambiguous tags (`a`, `script`, `style`, `title`) rendered through `Dynamic` inside SVG content is an accepted limitation, as in 1.x; use a static element for those.
- 84a94bc: Scope deferred work nested inside plain-object and array carriers to the producing call's request event (#3241, completing #3222). The HTTP road already applied the wrapping in the encoded representation (the guard walk's rebuilt shells); the direct SSR road only looked at the returned value itself, so `return { rows: cursor() }` ran its generator under the render's ambient event — two concurrent direct calls read and wrote each other's `locals`, and the render's own. The direct road now descends plain-object/array carriers and hands the caller a shallow-rebuilt carrier with the bound wrappers in the deferred slots; the user's returned containers are never written into, and results with nothing deferred keep their identity. Set/Map members, class instances, and frozen/non-writable slots are deliberately out of the carrier set (pinned by test): bodies reached through them stay bound to nothing, as before.
- 80ff52e: Add development server builds — `dist/server.dev.*` for `solid-js` and `@solidjs/web`, and `frames/dist/server.dev.*` — selected by the `development` export condition nested under `node`/`worker`/`deno` (nesting is required: those conditions precede the top-level `development` key, so a top-level entry never matched on a server). Until now SSR had no dev build: the only server artifact was built with `_SOLID_DEV_` stripped, so the server runtime's dev checks (head/preload descriptor validation, `useHead` warnings, the committed-response header guard) never ran outside the test suite.

  The server entries now gate their public dev flags on the same `_SOLID_DEV_` replace as their internals instead of hard-coding them: `solid-js`'s server `DEV` is `@solidjs/signals`' `DEV` object in the dev artifact (so `DEV.diagnostics.subscribe`/`capture` work server-side) and `undefined` in prod; `@solidjs/web`'s server `isDev` is `true` in the dev artifact and `false` in prod.

  Behavior change for dev SSR hosts that pass the `development` condition (Vite dev does by default): a header write after the response has committed now **throws** with the offending header named, where the production artifact continues to `console.error` and drop the write.

  Also runs `replaceDev(false)` on `solid-js`'s production server build so a future `_SOLID_DEV_` gate in `src/server/` cannot constant-fold into the dev branch in production.

- a1ff286: Run `transformResult` for plain thrown errors as its documentation already promises: the hook now runs once at the thrown path's entry (`context.thrown` set) for every thrown value — not only thrown Response/envelope shapes — and the response tail is selected from its output, while the wire stays sanitized and a hook that itself throws is contained as a sanitized 500 (#3247).
- Updated dependencies [215de3b]
- Updated dependencies [1a1e2f2]
- Updated dependencies [7c14e23]
- Updated dependencies [c6c415b]
- Updated dependencies [bd22ac8]
- Updated dependencies [6c8c956]
- Updated dependencies [d5aba4b]
- Updated dependencies [3ae0ca0]
- Updated dependencies [1a1e2f2]
- Updated dependencies [6c8c956]
- Updated dependencies [1a1e2f2]
- Updated dependencies [b6a90f9]
- Updated dependencies [3424f9a]
- Updated dependencies [6c8c956]
- Updated dependencies [f4d3c87]
- Updated dependencies [d601119]
- Updated dependencies [ac5159a]
- Updated dependencies [de1c8b5]
- Updated dependencies [80ff52e]
- Updated dependencies [01e3a57]
- Updated dependencies [6c8c956]
  - solid-js@2.0.0-rc.7

## 2.0.0-rc.6

### Patch Changes

- ee73e05: Treat adapter-provided empty POST streams as zero-argument server function calls while continuing to refuse non-empty or invalidly tagged bodies.
- c7c0ffb: `provideEvent`'s invocation contract is enforced at HTTP dispatch (#3172). A hook that invoked the callback twice double-committed a mutation under a 200, and one that never invoked it answered a void success without running the function. A second invocation is now refused before the function body runs again, and both violations fail the request with a sanitized 500 (the hook is named in development), re-checked after the hook returns so a swallowed refusal cannot answer 200.
- a964f03: A 2xx the client transport cannot recognize now fails the call instead of resolving as `undefined` (#3173, revisiting #3087). A captive portal, WAF interstitial, or misrouted SPA index answering 200 with HTML was indistinguishable from a void result; the transport now requires a success response to carry the runtime's body-format tag (stamped on every encoded response, void included) or the verbatim-passthrough marker, and rejects anything else with the status and content-type named. Genuine void results and raw passthroughs are unaffected; the header alone is judge, never the body.
- 67bf03d: Handle primitive class values consistently between static, dynamic, and array forms (#3189). Dynamic numeric class values now stringify like the compiler's static template output on both client and server, and standalone booleans inside class arrays are ignored per clsx-style composition instead of emitting a literal "true" class.
- 7d559bf: Eager JSX evaluated during hydration whose template claim misses (e.g. stored in a variable behind an initially false `<Show>` — the server allocated its hydration ids but never rendered it) now materializes its dynamic inserts like a client render, so revealing the detached subtree later produces fully initialized DOM (#3163). Text-node adoption during hydration is restricted to nodes actually being claimed (connected or under a claim root).
- 8f26066: Preserve statically selected options when a dynamic `multiple` expression on `<select>` is initially truthy (#3179). The template parses under single-select rules before the binding effect runs, so the first truthy `multiple` write now restores selectedness from the options' defaults, matching the static attribute. Later toggles keep the live selection state, exactly like toggling the attribute on static markup.
- 3c357fb: Create ambiguous SVG tags (`a`, `script`, `style`, `title`) in the SVG namespace when Dynamic renders them inside SVG content during client rendering (#3187). Dynamic intrinsic elements now materialize lazily inside the insert() that renders them, where the live insertion parent provides the namespace hint — matching how the parser resolves these tags in static templates and server-rendered markup (children of `foreignObject` stay HTML).
- e220cfa: Stop buffering aborted or refused server-function uploads and answer broken request bodies cleanly.
- a1a68a7: Default server-function error-stack serialization from the compiled development variant
- bbff5e0: Direct `value`/`checked` (and other stateful DOM property) bindings no longer overwrite pre-hydration user input during the hydration claim pass (#3182). Hydratable compiled output now routes locked DOM properties through `setProperty`, which skips writes on hydrating nodes and carries the `<select value>` microtask and input/textarea nullish special cases.
- c21b0a4: Reactive style bindings (`style()` and `setStyleProperty()`) no longer overwrite server-rendered inline styles during the initial hydration pass, consistent with class and attribute bindings (#3180). The first subsequent reactive update applies the client value.
- d5fbfa3: Ignore inherited properties in client-side style objects and JSX spreads, including special children and ref positions, to match SSR output.
- 57e3178: Prevent an abandoned sanitized promise in a server-function result from causing an unhandled rejection when another value fails to encode.
- b73635b: Keep bound handler tuples reusable across non-delegated events by leaving the user-provided tuple unchanged when installing a listener.
- 74a11e3: Reduce collision-safe client event listener bookkeeping while preserving handler identity and removal options
- f22d6e7: Remove replaced non-delegated event listener objects with their original capture option.
- 0a2fcf0: Keep generator bodies, stream pulls, and encoded result getters inside their server-function request event for HTTP dispatch and direct SSR calls.
- f4e490b: Judge decoded arguments, guarded results and navigation targets by what they
  are rather than by how they are spelled, and never forward a `Content-Length`
  that describes a body the transport replaced.

  Seven defects, five of them introduced by the guards added in #3168, #3170,
  #3175 and #3176. Each fix removes a special case rather than adding one: the
  argument walk stops for no prototype, the guard shell keeps only the flag that
  reaches the wire, the scheme floor asks the URL parser instead of a regex, and
  the event is awaited only when it is genuinely a promise.

  Runtime-composed SSR responses now discard stale body-framing headers, and
  late streaming redirects emit a client script only for relative or HTTP(S)
  targets.

- c42fc3f: Decoded server-function arguments no longer carry `__proto__` as an own key (#3168). Both decode roads (plain JSON and the codec) preserved the key faithfully, so an ordinary `Object.assign` merge in a handler re-prototyped its result with attacker-supplied data. The key is now stripped recursively at the argument-decode seam, covering plain objects, arrays, and revived Map/Set entries, with cycle protection.
- ca13ed1: Dispatch delegated events to EventListenerObject handlers through their handleEvent method, including after replacing a bound tuple.
- 2a6567d: Update object-valued class bindings after in-place mutations by tracking a separate snapshot of the classes applied to each element.
- 70a6180: `prepareRequest`'s return is validated instead of replacing the request init wholesale (#3174). A hook returning a fresh object — the natural way to write "add an auth header" — silently dropped the argument payload, the abort signal, and every protocol header, and the call still dispatched. A returned init that lost the transport headers (or is not an object) now fails the call at the call site naming the hook; deliberate body/signal replacement over a spread init remains in contract.
- Updated dependencies [a7c6b8e]
- Updated dependencies [8d1ba82]
- Updated dependencies [3e48a75]
- Updated dependencies [04b5b7f]
- Updated dependencies [da1f7bf]
  - solid-js@2.0.0-rc.6

## 2.0.0-rc.5

### Patch Changes

- 5ab6c61: Add the `selectedcontent` HTML element to the JSX intrinsic element types.
- bacfb34: Add `serializeErrorStacks` to the serialization codec options (and `createSerializer`): error-stack disclosure defaulted to `NODE_ENV === "development"`, which describes the process rather than the artifact — a production build run with `NODE_ENV=development` shipped stacks to the wire, including application-code stacks for errors marked with `markSafeError`. Deployments can now pin `codec: { serializeErrorStacks: false }` regardless of the ambient variable (#3152)
- 51392f3: Bound what a server-function call may send (#3115). The argument payload is buffered and decoded before dispatch, so its cost was paid before application code could decline it: a 32 MB body was accepted and decoded, and a modest argument list forced a range error out of any function when spread into the call. `bodySizeLimit` (default 1 MiB, matching the neighbours' server-action ceilings) now refuses an oversized POST body or `?args=` encoding with 413 before any decoding — a declared Content-Length is checked up front, a chunked body is buffered under the cap — and `maxArguments` (default 1000) refuses an oversized argument list with 400. Both are configurable through `configureServerFunctionsServer` and per-handler options; `Infinity` removes a bound. The decode depth cap also now holds whichever body format the caller selects (#3119): the plain-JSON format walked into a bare `JSON.parse` with no ceiling, where the framed codec enforced 64 levels — the same ceiling now applies to both, and a non-array argument encoding in either body format answers 400 instead of surfacing as the function's own failure.
- 02e0ebf: Enforce the `Location`/`X-Revalidate` bounds at the transport edge (#3158). `redirect()` and the revalidate helpers refuse over-long values, but a hand-built `Response` reached the wire unchecked — a ~1 MB `Location` became a ~1 MB redirect header, to die at the proxy after the mutation committed. The bound is now a property of the transport, one check where the composed headers leave for every producer; the helpers' authoring-time throws remain the legible fast path. Refused, never trimmed: a cut target is a different address, a dropped revalidate key is a silently stale cache.
- ec52360: Contain flight-data collector errors per source: a throwing collector no longer fails the mutation response (the client received an error for a mutation that succeeded) or drop the other sources' slices — the failing source is simply omitted and logged.
- da50a36: Warn in dev when a scripted server function call is answered with 304 Not Modified (#3101). The scripted transport sends no conditional headers, so a hand-rolled 304 resolves the call to `undefined` rather than "unchanged" — the warning points at GET-declared reads with ETag/Cache-Control, where the browser owns the conditional exchange and replays its cached answer.
- 2f18c56: Deliver a server-function encode failure as a failure, not an empty success (#3117). When the codec could not encode a result, the head was already committed — status spent, no error tag possible — and the body simply stopped; a truncated body decodes to `undefined`, the same answer a void function gives, so a mutation that ran and committed its side effects was indistinguishable from one that returned nothing, and a data layer might retry it. The failure now travels in band: a terminal error-trailer frame (a `!`-prefixed payload on the existing chunk framing, unambiguous because codec frames always open with `{`) that the decoder throws — as the call's failure when it is the first frame, and into every still-pending async value when a later value's encoding fails mid-stream, with the delivered head keeping its data. The trailer is sanitized like any thrown error (generic in production, cause preserved in dev via `Server function result could not be encoded: …`). Version skew degrades safely: an old client reading a trailer fails the call with a decode error rather than resolving `undefined`.
- 0932c89: Amortize ChunkReader buffer growth: the framed-stream reader reallocated and copied everything received so far on every network read, making one frame O(reads²) — ~200× the CPU for a payload delivered at slow-client read sizes, on both the server (argument decode) and client (response decode) legs. Growth now appends in place, compacts drained frames, and reallocates at ≥2× only when outgrown (#3154)
- 817b4d1: Bound the composed redirect and revalidate response headers (#3131, the
  #3093 class). A 20K-character redirect target or a few hundred
  revalidation keys produced a header past receivers' limits — undici's
  16 KiB default, nginx's one-page proxy buffer for the whole header block —
  so the response died at the socket (HPE_HEADER_OVERFLOW) after the
  mutation committed. Truncation is not an option for these values the way
  it was for #3093's error label: a trimmed target is a different address
  and a trimmed key list is a silently stale cache. So `redirect()` and the
  `revalidate` option now refuse past 4096 characters with a legible error
  naming the remedy (carry the state server-side; split the invalidation or
  use coarser keys). The bound sits in the producing helpers, which run
  inside the function body, so both the returned and thrown spellings land
  on the ordinary error path — what leaves dispatch is the error shape,
  attributable and parseable. A raw `Response` built by hand with an
  oversized `Location` remains the author's own; only the helpers are
  bounded.
- 929642b: Trust only a conforming (digit-string) Content-Length in the bodySizeLimit guard: a negative declaration (`-1`) satisfied neither the over-limit check nor the undeclared-body buffer path and streamed the body into the decoder uncapped; non-conforming declarations now route through the bounded buffer (#3153)
- ecfee20: Two cookie fixes. The no-JS flash cookie now degrades instead of vanishing
  when an outcome exceeds the browser's 4 KB cookie ceiling (#3137): past it
  the whole Set-Cookie was silently discarded — no error anywhere, and the
  page after the redirect looked like nothing was submitted, inviting the
  retry that writes twice. The encoder drops the input echo first, then
  bounds the value itself (a string keeps the longest prefix that fits,
  structured results reduce to the outcome flag), and the submission arrives
  with `truncated` set so integrations can say "succeeded, result too large
  to display". And `serializeCookie` now refuses in dev the shapes every
  browser silently rejects on arrival (#3138): `__Host-`/`__Secure-` prefix
  requirements and `SameSite=None`/`Partitioned` without `Secure` — each one
  attribute away from a cookie that never comes back, with login-shaped
  consequences. The validation compiles out of production builds. CHIPS
  `partitioned` is also supported now, so partitioned third-party cookies no
  longer require hand-building the header string.
- 30f9387: Direct (SSR-time) server-function calls now run under a per-call shallow copy of the render's `locals` instead of sharing the object: concurrent calls no longer overwrite each other's (and the render's) per-request context. Reads still inherit everything middleware set, and nested objects stay shared by reference; `event.response` remains deliberately shared (#3156)
- af4cfc8: Two server-function grant fixes (#3129, #3128). A `GET()` declaration now
  dies with the binding it was made about: `registerServerFunction` revokes
  the id's declared method when it rebinds the id to a different function,
  so a mutation registered onto a once-declared id (an id collision, a
  module re-evaluated in a live process after an edit dropped the wrapper)
  no longer inherits GET dispatch and the origin-gate exemption — a function
  that still declares GET re-runs `GET()` right after re-registering, which
  re-arms the grant exactly when it is still meant. And the single-flight
  request header is now honored on POST only, the server half of the
  client's own rule: folding on a GET would put a second body — an envelope
  carrying data computed from that caller's request — at a cacheable url
  under whatever public Cache-Control the author wrote, with nothing naming
  the variance, one curl away from a shared-cache poisoning.
- be7bcd2: The bare server-function address no longer decides its answer shape by the
  absence of a header (#3139). The no-JS redirect convention (303, outcome
  in the flash cookie) engaged on shape alone — form content type, no format
  tag — which a page script's `fetch(url, { body: new URLSearchParams(...) })`
  also matches: the script followed the 303 to the referrer's HTML, read
  `response.ok === true`, and its answer disappeared into a cookie it would
  never look at. Dispatch now reads the browser's own word for the caller
  kind: `Sec-Fetch-Mode: navigate` (or no fetch metadata, for older
  browsers) keeps the convention, while a script's form-shaped post is
  refused 400 before dispatch — before the mutation runs — pointing at the
  data address and the format tag, the two spellings that work. Tagged
  direct-HTTP callers keep the plain response as documented.
- 08b4d1c: Never mutate an application-held Response: the server-function handler takes ownership of the dispatched Response with a copy before any transport stamp lands, and `commitEventResponse` folds cookies/gap-fill headers onto a rebuilt Response instead of writing in place — a module-level cached Response no longer accumulates every caller's Set-Cookie (one user's session cookie served to the next) (#3155)
- 93adc02: Three transport-correctness fixes on the server-function HTTP surface. A
  POST whose body-format tag names no decoding this runtime has — an unknown
  tag, a duplicated format header comma-joined by `Headers`, an untagged
  non-form body — is refused 400 before dispatch instead of calling the
  function with a substituted `undefined` argument that let the mutation
  commit and answer 200 (#3130). The transport's defaulted
  `Cache-Control: no-store` is no longer written onto a 304, which is a
  cache UPDATE rather than a stored response — the default was instructing
  caches to evict the very entry the conditional request had just confirmed
  (#3134). And `redirect()` percent-encodes non-ASCII code points in its
  target before the value touches the latin1 `Location` header: targets
  above U+00FF used to throw (masked as a sanitized 500) and latin1-range
  characters rode as raw bytes a client decoded to U+FFFD, redirecting
  `/café` to `/caf%EF%BF%BD` (#3135). ASCII passes through untouched, so
  already-encoded targets are not double-encoded.
- 19fa8b0: Fix two server-function transport encoding issues:
  - Bound the error response header value (#3093). The header is a classification label — the structured error travels in the body — so long thrown messages (nine-fold inflated by percent-encoding for non-latin1 text) no longer blow past receiver header limits and turn the application error into an unreadable response.
  - Support null-body statuses (204, 205, 304) (#3095). `respond(undefined, { status: 204 })` and raw null-body `Response`s now answer with a real bodiless response at the declared status instead of a `TypeError` from the `Response` constructor that dispatch sanitized into a phantom generic error at 200. A value-carrying result on a null-body status is reported as a legible authoring error naming the status, in every build.

- 1a95943: Server-function failure is now signaled by the protocol's error tag alone, and thrown errors answer a real 500 (#3097). The client no longer treats `status >= 500` as failure on responses the runtime encoded — `respond(value, { status: 500 })` resolves with its value like any other returned value, and only a thrown outcome rejects. A peer's own 5xx (proxy, load balancer) carries no body-format header and is still refused before decoding. On the server, a plain thrown error now answers 500 instead of 200-with-tag, so intermediaries — CDN metrics, load-balancer health, log alerts — see what the tag tells the client; thrown envelopes keep the author's status as before.
- 5be07a8: Forward an author's 3xx status consistently (#3096). The scripted redirect mask now covers exactly the statuses fetch follows (301, 302, 303, 307, 308) — a 304, the natural answer for a conditional read, forwards untouched for every caller. Returned envelopes keep their status for unscripted callers (the returned path used to hardcode 200 where the thrown path forwarded it), and the no-JS form convention honors a returned redirect envelope's Location the way it already honored a thrown one.
- 8963843: Fix SSR stream never closing when a fragment rejects terminally while async work in its subtree is still pending (#3165). Pending promises written to the hydration serializer now join an abandonment ledger keyed by hydration id; a fragment settling with an error releases everything under its key — descendant registry fragments settle so `flushEnd` can drain, and abandoned serialized deferreds resolve so seroval's completion fires. Independent live boundaries keep gating the response as before.
- 8d34af1: Answer the labelled version-skew 404 before the CSRF origin gate (#3136).
  A removed id is no longer in METHODS, so it could not be recognised as a
  declared read and the gate fired on it: every caller without origin proof
  — a CDN revalidating a GET-declared read, an uptime monitor, a
  server-to-server client (Node's fetch sends none of the headers the gate
  reads) — got a bare 403 instead of the `X-Server-Function-Unknown` 404,
  so a deploy that removed a function read as an auth/WAF failure in the
  edge logs and the #3110 recovery signal was invisible. Nothing is
  registered at an unknown id, so the gate had nothing there to protect,
  and the ids were never secret — the compiler ships them in the client
  bundle. The hoisted lookup is a side-effect-free Map read, the labelled
  404 no longer carries the CSRF `Vary` (its answer does not depend on
  origin proof, so it must not fragment shared-cache entries on it), and
  the meaningless-path 404 stays bare and stays gated. Diagnosed, measured,
  and drafted by @frenzzy.
- fc5d079: Name the contract a `GET()` declaration signs, and add the opt-out of its trade (#3114). The origin gate is skipped for GET-declared reads by design — same-origin policy already keeps a cross-site caller from reading the response, and the gate's `Vary` fragments the shared-cache entries the helper exists to enable — which makes declaring GET a safety assertion, not only a transport choice: the function becomes executable from any origin, with caller-chosen arguments, carrying the user's ambient cookies. That contract is now stated on `GET()`'s documentation on both entries (declare GET only for reads that are safe in the RFC 9110 §9.2.1 sense), and `csrf: { protectDeclaredReads: true }` lets a deployment that does not rely on shared caches apply the origin gate to its reads as well. Both halves are pinned by tests: the default skip, and the opt-in gate.
- 1d2d1e5: Fix a deep-but-legal server function result being reported as a failed call (#3160). `guardFailures` walked the result recursively, so ~10k+ nesting overflowed the stack and the `RangeError` escaped into dispatch's catch as a phantom function error — a successful, committed call answered with a generic 500. The container walk now carries an explicit stack (the `isJSONSafe` precedent), and any residual synchronous throw on the codec road is renamed to an encode error before rethrow so misattribution cannot recur from another cause.
- 2320bc9: Channels behind a plain-object getter or used as a Map key are now guarded (#3176). The failure-guard walk previously skipped both while the codec pumped them anyway, so a rejecting promise behind either rode the wire with its raw message, streams reached that way were never torn down at disconnect, and the getter shape could take the whole process down as an unhandled rejection (the fast-JSON probe minted an extra, unobserved promise per read). Getters are now invoked exactly once and materialized as data properties, Map keys are walked like values, the JSON-safe probe reads through descriptors so it never invokes an accessor, and a throwing getter fails the call as a sanitized 500 instead of an encode-time in-band failure.
- 2f6d8cc: Label the unknown-id 404 so version skew is recoverable (#3110). A call whose well-formed address is not registered in the answering deployment — a tab holding the previous build's ids across a deploy, or a genuinely removed function — now answers with an `X-Server-Function-Unknown` header, and the client stamps `unknownFunction: true` (plus a directed message) on the rejection. Integrations can act on it — typically by reloading the document onto the current build — instead of surfacing a generic failed call. A 404 for a path the address scheme gives no meaning to stays unlabelled.
- fe4bfa0: Type the client `live()` reference truthfully: calling it returns the reconnecting iterable itself, synchronously — not a `Promise` of one. The declaration previously routed through `ServerFunction`, whose call signature promises `Promise<T>`; the mismatch was masked by the dangling declaration references this release also fixes. Isomorphic consumers are unaffected: they `await` the call, and awaiting the client's plain iterable is identity.
- 02f87fe: live() reconnects through the 4xx statuses that say "retry" and honors Retry-After (#3100). The reconnect loop treated the whole 4xx band as a definite rejection, so a rate limiter's 429 — or a gateway's 408 — permanently closed a healthy stream. 408 (RFC 9110 §15.5.9), 425 (RFC 8470) and 429 (RFC 6585 §4) now reconnect like a 5xx, as does any failure whose response carries Retry-After — the peer inviting the retry in as many words. A named Retry-After wait (seconds or HTTP-date, stamped on the error as `retryAfter` in seconds for policy layers) replaces the exponential backoff guess for that attempt, capped at 60s so a misconfigured header cannot end the stream in all but name.
- 5230666: Fix hydration ids drifting after a reactive lone spread (#3105). A lone spread now passes its accessor straight to `spread()` on the client — no `mergeProps`, no memo, no hydration id — matching the server's existing pass-through fast path. The runtime resolves a function props source inside its own tracking scopes.
- 653dd41: Multi-source single-flight: named flight-data sources alongside the unnamed hook

  The single-flight channel assumed exactly one data-owning integration — one
  `collectFlightData` hook on the server, one `subscribeFlightData` consumer on
  the client, later registrations displacing earlier ones. An app running two
  caches (a router's route data and a query library's client) had no way to
  refresh both from one mutation response: whichever library registered last
  silently won.

  The channel now multiplexes named sources over the same round trip:
  - `registerFlightDataSource(id, hook)` (server) registers a collector
    additively next to the unnamed `collectFlightData` slot, which remains the
    data-owning integration's (a router's).
  - `subscribeFlightData(id, consumer)` (client) subscribes a consumer to its
    source's slice; the bare legacy signature keeps meaning the unnamed source.
  - The request-leg `X-Single-Flight` header now carries the subscribed source
    ids, so the server only runs collectors the client can consume; the
    response leg echoes the ids actually folded, making the payload shape
    self-describing. With named sources in play, `data` is the keyed envelope
    `{ [source]: slice, ... }` and each slice is delivered to its consumer,
    awaited, before the mutation's promise resolves.

  Fully wire-compatible in every cross-version pairing: a lone unnamed
  registration still sends and echoes the literal `true` with the raw payload
  shape, byte-identical to the previous protocol, and unrecognized opt-in
  values from hand-tagged requests still reach the unnamed hook. Existing
  integrations (Solid Router, TanStack Solid Start) keep working unchanged; the
  keyed envelope only materializes when a named source registers on both ends.

- 8d17083: Server function response streaming now demand-gates and tears down every async-iterable or ReadableStream source in the result graph, not just a top-level one (#3125). A stream nested inside the result (`{ items: rows(), total }`) no longer produces unbounded ahead of a slow consumer, and a cancelled or aborted request closes it — `iterator.return()` runs, so generator `finally` blocks release their resources instead of leaking per abandoned request. The demand gate is shared across concurrently pumped sources (a consumer read wakes all parked pulls; each steps once and re-parks).
- 006a115: Carry masked redirects in a dedicated header and retire the RC transition shims. Scripted callers now receive redirects as `X-Server-Function-Redirect: <status> <url>` with the target resolved server-side against the request URL (#3102) — `Location` never rides a masked 200, so an authored `Location` on a forwarding status (a 201's created-at) stays data, and integrations compare origins on a real URL instead of guessing navigation strategy from the author's spelling (#3107). `decodeRedirectHeaderValue` is exported for readers. Removed the transitional instance-header scripted fallback at the bare address and its forced no-store (#3094): the answer shape is now a function of the URL alone, with the data address as the only scripted path.
- e637272: Navigation targets now carry an http(s) scheme floor on both legs of the redirect header (#3175). `maskRedirect` resolves targets with `new URL(target, requestUrl)` where an absolute scheme wins over the base, so `throw redirect(next)` with user data emitted `javascript:alert(document.cookie)` as the header's "resolved absolute target" — same-origin script execution in any integration that navigates to the decoded value. The transport now refuses non-http(s) schemes on `X-Server-Function-Redirect` and `Location` with a sanitized 500 (relative targets and cross-origin http(s) still flow — the same-origin-vs-allowlist policy is a separate, pending decision), and `decodeRedirectHeaderValue` enforces the resolved-absolute-http(s) contract it documents, so a hostile peer cannot re-open the class against `location.href = decoded.url` integrations.
- 0b9d69a: Fix post-`createEvent` refusals silently dropping the event's response stub (#3159). The scripted-form 400, malformed-arguments 400, and maxArguments 400 returned directly instead of through `commitEventResponse`, so a `Set-Cookie` an integration wrote in `createEvent` (a rotated session, a fresh CSRF token) never reached the browser on exactly the requests where something already went wrong. Every exit past `createEvent` now folds and commits the stub, which also arms the stub's late-write instrumentation on refusals.
- f739ec3: Sanitize a failure that escapes through a server function's result graph.
  `sanitizeServerError` guarded the one road a thrown error takes out of
  dispatch; a rejected promise, an async iterable that throws, or a stream
  that errors reaches the codec as a value to encode instead, and shipped
  its `message` and every own-property to the client verbatim — a driver
  error's failing query, connection string and bound params included —
  under a 200 carrying no error tag, because the head was already
  committed. Those channels are now wrapped before either serializer sees
  them: the response encoder and the frames flight sink, which encodes its
  outcome with a serializer of its own.

  The walk covers plain objects, arrays, `Map` and `Set`. A channel held by
  a class instance or behind an accessor is left alone — rebuilding one and
  invoking the other are not the runtime's to do. `markSafeError` remains
  the escape hatch, an `Error` that is a returned value is untouched, and
  the wire format is unchanged, cycles and shared references included.

- 9522945: Scripted server-function calls now go to their own data address, `<endpoint>/data/<id>`, leaving the bare `<endpoint>/<id>` address to plain HTTP (#3094). The two caller kinds get differently shaped answers — codec encodings for the client transport, verbatim responses / form-convention handling for everyone else — and shared caches key on the URL, so a header-driven shape meant one caller kind's cached answer could be replayed to the other (a `GET`-declared function returning a raw `Response` with a public cache policy could serve its codec encoding to a browser navigation, or its raw body to the app's own transport). The answer's shape is now a function of the URL alone. A reference's `.url` and rendered action urls stay on the bare address; reconstructed callables splice the `data` segment in ahead of the id for their own calls. Transitional: the instance header still summons the scripted shape at the bare address so already-loaded tabs survive a server deploy, with those answers forced `no-store`.
- 45f6b5f: Three server-function transport guards: the CSRF origin matcher's verdict is now checked strictly (`=== true`) so truthy non-booleans fail closed instead of open (#3169); an async `createEvent` is awaited instead of flowing downstream as a pending Promise that dropped every header the integration wrote while answering 200 (#3170); and a throwing `transformResult` on the thrown path is contained to the same sanitized 500 it produces on the return path instead of escaping the handler (#3171).
- fe4bfa0: Fix server function references typing as `any`: the emitted `server-functions` declarations referenced `ServerFunction`/`ServerFunctionMetadata` without importing them (the `export type` blocks only re-export the names), so under `skipLibCheck` every `GET`/`live`/`createServerReference` return type silently collapsed to `any` for consumers.
- 21a5122: Single-flight always folds the keyed envelope — the raw legacy payload shape is gone with the other RC shims. The unnamed registration's slice rides under its reserved id "true" like any named source, so `{ value, data }` has one shape, not two; the client always delivers `data[source]` to each consumer. The unrecognized-opt-in courtesy (arbitrary truthy header values reaching the unnamed hook) is also removed: only exact source ids run collection.
- f06f7b1: Pull a streamed server-function result behind a demand gate (#3118). The
  response stream was built with no `pull` and no queuing strategy, and
  every codec node is enqueued the moment it is parsed, so the producer ran
  as fast as it could resolve whether or not anyone was reading: one slow
  consumer buffered the whole result in server memory, unbounded and
  invisible to application code. The consumer's reads now drive `pull`,
  which releases one source pull at a time, so an unread stream stays near
  the queue size instead of running away.

  Scope: the gate sits on the source the runtime wraps, which is the
  result itself. An async iterable nested inside the result — `{ items:
rows() }` — is pumped by the codec directly and is not yet gated. Ending
  the stream releases a parked pull, so an aborted, cancelled or failed
  stream still closes its source; a consumer that abandons a stream without
  cancelling it now leaves the producer parked rather than running it to
  completion.

- 07471da: Add typed preload links to the server asset pipeline.

  Static manifests can attach `preloads: PreloadLink[]`, resolver results can carry the same shape for framework integrations, and any integration can register a link with `registerAsset("preload", link)`. The runtime preserves `as`, MIME type, CORS mode, integrity, referrer policy, fetch priority, and media attributes across string, streaming, embedded-head, custom-sink, and frame renders.

  `lazy()` and `clientOnly()` forward resolver-provided preload links alongside their JS and CSS.

  `JSX.HTMLPreloadAs` and `JSX.HTMLFetchPriority` are now exported for reuse.

  Preload links are explicit: manifest `assets` are not preloaded automatically. Existing stylesheet and modulepreload APIs are unchanged.

  Development builds warn when font or fetch preloads omit `crossorigin`, because a different eventual request mode cannot reuse that preload.

  Frame clients also retain and consume every late root asset record instead of dropping earlier records that reuse the same transport key.

- Updated dependencies [51ffcb9]
- Updated dependencies [91e300a]
- Updated dependencies [00d1d5d]
- Updated dependencies [07471da]
- Updated dependencies [0c02d42]
  - solid-js@2.0.0-rc.5

## 2.0.0-rc.4

### Minor Changes

- 475744c: Add `invoke(fn, options, ...args)` — the per-call server function invocator (#3057). Applies one call with invocation-scoped options: `signal` (aborting rejects the call and cancels the request; ends a live source's iteration across reconnects), `keepalive`, and `priority`. Longer-lived concerns are refused with a redirect to their home (`prepareRequest`, `withMeta`/`GET`, the data layer via `signal`) — never a `RequestInit` passthrough. Dispatch rides a registered-symbol invocation channel (`SERVER_FUNCTION_INVOKE`) that wrappers forward like declaration metadata, so `invoke` composes through `GET`, `live`, and integration wrappers that adapt it. On the server the call runs in-process: `signal` rejects the caller, transport hints are no-ops.
- 8d249c7: Patch-mode list hydration: claim + register only. The list driver claims each
  server row positionally through the row's own `_hk` key (a row-scoped
  explicit-id owner makes the compiled template's getNextElement resolve it),
  and patchDriver skips the initial force-apply while hydrating — server HTML
  stays the truth until the first transition. All driver-side `each` reads and
  the probe are id-isolated (throwaway/private explicit-id owners), so lazily
  minted prop-getter memos can no longer shift the ambient hydration id chain
  on either the engage or decline path.
- 8d249c7: Patch-mode list driver: keyed `<For>` over a store array is offered to the
  runtime's row-ops driver (create/bind at op-apply, LIS moves, node removal —
  no mapArray, no per-row owners, no DOM-side reconcile). `For` carries `$ll`
  metadata on a lazy classic accessor so unaware renderers and declined lists
  (non-store subject, impure rows proven by a bind-time owner probe, fallback
  or index usage) fall through to today's mapArray path unchanged. Array
  identity swaps keep keyed semantics by raw-identity matching. Adds
  `ownerIsBlank` (signals) for the purity probe and `driveList` (web, rxcore
  seam) for the runtime.
- 8d249c7: Close two list-driver coverage gaps found by the JFB store scenario: setter-
  channel structural mutation (push/splice/index assignment/permutation) now
  emits identity-keyed row ops at the fold — a driven list stays DOM-correct
  for stores mutated without reconcile — and empty-initial lists engage
  TENTATIVELY, deferring the purity probe to the first created row, with a
  late decline handing the region to the classic mapArray path through the
  runtime's re-entry thunk
- 8d249c7: Shallow store lists through the compiled driver: slot patches graduate from
  prototype to channel semantics (key-aligned value-replaced slots only —
  structure rides row ops — queued at effect phase under the registration
  owner), and the list driver collects a shallow row's compiled bodies at bind
  (rows are raw; nothing to register on) and dispatches them from the array's
  slot channel, rebasing indices with structural ops. Adds storeIsShallow;
  kind-changing subject swaps (shallow <-> deep) hand off to classic.

### Patch Changes

- 8d249c7: External-audit fixes on the patch-list driver surface: family (projection/optimistic) arrays now decline the driver — their structural changes emit no row/slot ops and the proxy identity is stable, so an engaged list would freeze on optimistic or projection structure (classic mapArray handles them correctly, including on identity-swap handoff). Shallow slot-patch registration is now multi-consumer — two driven lists over one shallow array previously overwrote each other's channel. Adds `storeHasFamily` (with server stub) and regression tests for both.
- 54506e0: Clarify invoke's wrapper contract: declaration wrappers (GET, live) forward the invocation channel mechanically (1:1 call mapping); wrappers that share calls (deduping caches, multicast channels) opt in deliberately or decline, and invoke's error now directs callers to the underlying reference or the wrapper's own idioms.
- 0043643: Document two boundaries of the client `fetch` option's contract: a retrying wrapper may re-send a request that got no response but must never replay one whose response ended (mid-body death may have executed a mutation; live-source reconnection is the runtime's job), and the call-to-request mapping is delivery detail, not contract.
- c9b4f2a: SSR `<select value>` resolution now handles empty-string bound values (#3013 follow-up). Empty attribute values serialize as bare attributes (`<select value>`, `<option value>`), which the flush-time pass didn't recognize — a bound `''` never marked the `value=""` placeholder option `selected`, so the pre-hydration page showed the first option while app state said `''`. The pass now reads the bare form as the empty string on both the select and its options, matching React's SSR output for the single-select placeholder pattern.
- 8c48a2e: Fix whole-document hydration dying when `useHead` coexists with shell-authored `<head>` children (#3081). A charset/base registration is spliced as a prelude immediately after the `<head>` open tag — a deliberate byte-placement constraint — landing it ahead of every head child the shell authored itself. The compiled head traversal is positional (raw `firstChild`/`nextSibling` chains in production), so the prepended tag shifted every read by one and hydration for the whole document died on a null read. `hydrate()` now moves the registry-inserted leading run (`data-dh` without the `data-dhf` in-place-rewrite stash) to the end of head before any claiming: the parser already consumed the byte-placement guarantees, the moved metas are inert in an unrendered element, and the walk sees exactly the shell's authored children. The in-place rewritten static `<title>` keeps its stash, its position, and its claim.
- 8d249c7: The list driver's identity matching unwraps store proxies on both sides — draft-authored permutations store row proxies verbatim, and matching them against raw records rebuilt every surviving row (caught by the JFB keyed-reorder identity gate).
- 2f01f23: Module-level "use server" exports now register by value: the server build registers each export's evaluated terminal initializer whole, so server-side wrappers compose onto every call path — `export const getUser = withValidation(schema, fn)` applies the wrapper to HTTP dispatch and in-process SSR calls alike, and patterns like `withDelay(fn, 400)` work for server mocks. The client build always emits bare references, so wrappers, schemas, and helpers stay server-only by construction. The compiler never inspects the initializer's shape; `registerServerReference` now throws at module eval when handed a non-function, turning stray non-function exports into loud boot errors instead of dead references. Anonymous default expressions (`export default withDelay(...)`, `export default async () => ...`) get a synthesized binding and register too — previously they were silently dropped from both builds. Supersedes the unreleased wrapped-export compile error.
- 8d249c7: Optimistic family arrays are drivable by the patch-mode list driver, completing the family channel: structural optimism (push/splice/reorder/replace in optimistic drafts) emits identity-diffed row ops at lane timing from the override channel — visible in flight, bypassing the transition stash like optimistic record patches — and reverts emit an identity RESYNC the driver resolves against the live post-revert view. The driver binds optimistic lists from the optimistic view (classic reads the same view through the proxy), and the identity-swap matcher is shared between swaps and resyncs. Equivalence matrix extended with async optimistic scenarios (mounted → in-flight → settled, revert and land, element-level and parent-key structural writes).
- 8d249c7: Patch channel is pay-for-use: the list driver and `patchDriver` moved out of the always-retained web runtime into `patch-driver.ts`, arming the insert seam lazily from `rowProof`/`patchDriver` (which only compiled patch-mode output imports); the store's emitters ride hooks installed at first registration (`patch-hooks.ts`) instead of static imports. Apps without patch-mode output retain only a ~100 B insert hook; the store write-path seams cost ~490 B on the store floor. Before this, every client app carried the full driver (~2.4 KB brotli).
- 8d249c7: Second re-audit hardening of the patch channel: adoption seams demote accessor-bearing adoptees to tracked effects in development, with a loud diagnostic (production emits directly — per-adoption accessor scans cost ~12% of dbmon's tick, and getter-bearing adoptees on patched records are a development-caught shape); setter-returned root replacements and chained-store swaps emit their patches and row ops at fold commit; the list driver's ops application builds every new row before any destructive step (a throwing row factory leaves DOM and bookkeeping atomically unchanged); patch errors route to the nearest computed ancestor so `Errored.reset()` can recompute it (reset also skips non-computed sources), and unhandled patch errors halt like unhandled effect errors; key equality is SameValueZero and occurrence-aware everywhere keys compare — NaN keys stay retained and duplicate keys adopt per occurrence on both channels; same-batch duplicate patch emissions coalesce (one application per batch, effect parity).
- 8d249c7: Third re-audit hardening of the patch channel: same-batch coalescing updates the queued entry in place (latest `next` wins — adoption replaces the captured object, so dropping later emissions applied stale state) and the drain clears the channel stamps (no batch retention on quiet records); the adoption remainder window builds from the misalignment point so prefix-consumed rows are never re-offered to duplicate keys; optimistic tentative matching gains SameValueZero + occurrence-aware parity with the plain channel; a failed row-ops application forces an identity resync on the next update (the store committed the failed topology while DOM kept the old one — positional ops would mis-index) and suppresses slot ticks until the baseline is restored; a throwing row factory also severs its own partial registrations.
- 8d249c7: Fifth-round hardening of the patch channel: no-op adoptions (A→B→A in one batch) clear the adopted flag so later setter row ops never freeze a driven list; transition merges retarget the moved entries' coalescing stamps (post-merge emissions coalesce instead of double-applying at commit); multi-consumer patch dispatch snapshots the registration list (a callback unbinding a sibling no longer skips consumers); the list driver's initial construction severs partial registrations on throw like update-time builds (one failed initial render no longer elevates patchCount globally); a failed apply actively resyncs from the next slot tick instead of waiting for a structural update; and identity swaps register the new subject's channels before applying so a throwing swap stays recoverable.
- 8d249c7: Patch-channel contract hardening from the stage-2 re-audit: ordinary `patchDriver` registrations unbind with their owner (entries no longer leak past unmount); merged transitions move their held-patch stash so no patch strands; the optimistic drain shares the normal drain's per-entry error isolation and boundary routing; accessor-bearing records are excluded at admission (scan-before-trust) and records that acquire accessors demote their patches to tracked effect fallbacks; writable projection arrays emit setter row ops at their fold-commit visibility moment; row-ops/slot registrations resolve chained backings to the ultimate owner; duplicate keys match occurrence-aware instead of first-wins; the production dev-token typo (`_DX_DEV_`) is fixed; `patchDriver: true` normalizes identically in Babel and the native loader, the option is typed in `TransformOptions`, and a `dom-patch` parity tier ratchets patch-mode output across both compilers (currently byte-identical on all fixtures).
- 8d249c7: Patch-channel semantics completion: a throwing patch now routes through its
  registering owner's queue chain to the enclosing error boundary (render-
  effect parity; sibling isolation preserved, unhandled errors still rethrow),
  and the dual-driver effect fallback splits phases with the same compiled
  body — a next===prev read pass tracks in compute, the force apply writes in
  the effect phase where transitions and batching expect DOM writes
- 8d249c7: Patch-mode lists now implement the identity semantics the view declares instead of the reconcile key's. Deep lists are unaffected (adoption preserves proxy identity, so key ops and reference semantics coincide). Shallow reference-keyed lists rebuild rows whose records were replaced — matching classic `mapArray` exactly, where the driver previously patched them in place (a default-on compiler mode must never change observable DOM identity). `For` forwards its `keyed` prop on the list metadata; explicit `keyed={fn}` lists decline the driver until the accessor-row binding contract lands.
- 8d249c7: Patch-channel arming is two-tier so the default-on cost stays proportional: `patchDriver` no longer retains the list driver (only `rowProof` — the compiled marker of a patch-mode list — arms the insert seam), and the store emitters split into value hooks (armed by `registerPatch`) and row hooks (armed by list registrations), so non-list patch templates never retain row binding, LIS, or reconcile's diff builders. Flip-preview size scenarios pin both tiers.
- 8d249c7: Patch-mode lists retain per-row unbind handles: a record the app keeps beyond its row's life no longer holds a live patch registration updating detached DOM — registrations are severed on row removal, contract-leave handoffs, and list disposal. Dev builds also warn when a stamped row's build attaches computations or cleanups to the shared list owner (owned work in handler/attribute value position is unsupported in patch-mode rows).
- 8d249c7: Projection (non-optimistic) family arrays are drivable by the patch-mode list driver: their recomputes walk reconcile, whose row/slot emissions were never family-gated and ride the transition-stamped apply queue. The blanket family decline narrows to optimistic families only (`storeHasOptimisticFamily`), whose user writes ride node overrides and emit no structural ops. Fixes chained-backing patch registration: a projection wrapper's backing is another store's proxy, so `registerPatch`/`patchableRaw` now resolve through the chain to the ultimate owner target — patches registered on wrapped projection rows previously never fired (value transitions fold on the source). Equivalence matrix extended with 13 projection scenarios including recompute-driven structure and retention topology.
- 8d249c7: Patch-mode list admission moves entirely to compile time: driveList engages only for row functions carrying the compiler's `rowProof` stamp (exported from @solidjs/web), and the runtime purity probe is deleted — no speculative execution of user row code, no probeMark/probeGate seams, no ownerIsBlank, no tentative empty-list engagement with late decline. Unstamped rows take the classic mapArray path before any DOM work; `lateClassic` remains only for engaged lists whose subject later leaves the contract (identity swap to a derived array, shallow/deep kind switch).
- 258c76a: Harden the server function handler's HTTP layer. The method gate is now an allowlist: POST always dispatches, GET and HEAD dispatch only to `GET`-declared functions, and every other verb answers 405 — previously a HEAD (or PUT/DELETE/PATCH) request bypassed the GET gate entirely and executed any registered function with attacker-chosen query arguments (#3069). HEAD runs the function like GET and strips the body per spec. Responses now default to `Cache-Control: no-store` unless the function set its own cache policy, and GET/HEAD requests to `GET`-declared functions skip the CSRF origin gate so their responses no longer carry the `Vary: Sec-Fetch-Site, Origin, Referer` that fragmented shared-cache entries — declared reads are protected by same-origin policy, and caching becomes opt-in on the wire instead of just in prose (#3071).
- 79b96cf: Address server function calls by path: `<endpoint>/<id>`, with arguments staying in the query.

  The id travelled in `X-Server-Function-Id`, with `?id=` as the fallback for requests the client runtime did not make. Both are gone; it moves into the path — what per-function edge rules, cache policies and `http.route` labels key on — leaving one place in the request that carries it, so a cache in front of the app cannot be made to store one function's response under another's key (#3070). POST addresses move too, and `endpoint` now gates dispatch on both halves: a request whose path does not start with it is not a call.

  `serverFunctionUrl(id, boundArgs?)` and `parseServerFunctionUrl(url)` ship on both entries for integrations composing action urls. A GET call whose url would exceed 2000 characters dispatches over POST instead, marked as a read — a cache miss rather than a 414.

  A read whose query is not an argument encoding hands that query to the function as a lone `URLSearchParams`, the read-side mirror of a no-JS form post decoding to a lone `FormData`, so a `method="get"` submit reaches the function it addresses. Which reading applies is decided by the url alone, never by a header; `args` stays reserved on the query, and a value under it that is not an argument array answers 400.

- 82b4e14: Add `fetch` to `configureServerFunctionsClient`: the function the transport sends every server-function request with, typed and called as `(address, init)` — the address relative to the document, as the global one receives it — so an ordinary fetch wrapper drops in, a hand-written one needs no casts, and `parseServerFunctionUrl` reads the id back out for telemetry. `null` restores the global.

  An app-shaped url is what makes it worth a seam: the handler takes a web `Request`, so a route that rewrites into the canonical address dispatches like any other call, and nothing downstream — the router's action-url interception, the plugin's dev middleware, the generated dispatch gate — has to learn a second address format. A wrapper forwards `init` — the call's `signal` rides on it — keeps the call same-origin, and hands back what the peer answered, unread. The seam is the client transport's exit only: a server-side call runs in process and never reaches a fetch.

  Also tidies the `endpoint` documentation on both entries, which the path-addressing change left saying the same thing twice.

- c07edcb: Fail a server function call on a response the runtime did not write, instead of resolving it to `undefined` (#3087).

  Only the protocol's error header and a 5xx counted as failure, so every other non-2xx was decoded as a result — and decoding a login page, or an empty 405, yields nothing. A response at 400 or above carrying no body format now fails the call with the status on the error, undecoded, and before the passthrough control flow uses: a refusal can carry a `Location` of its own, and the passthrough would have handed it back as control flow. Redirects are left alone — `fetch` follows them, so an interstitial arrives as its page at 200, and a 3xx only reaches the transport where something opted out of following one.

  `BodyFormat.Void` marks the one response the runtime encodes without a format to carry — a function that returned nothing — so `respond(undefined, { status: 400 })` stays a result alongside `new Response(null, { status: 404 })` and `respond(value, { status: 400 })`. A client that predates the tag decodes it the same way; a client that has it, talking to a server that does not, reads an untagged void 4xx as a refusal.

  A 2xx is not judged at all: a login page served at 200 is indistinguishable from a void result by header alone. One runtime-produced shape is caught with the foreign ones — a verbatim `X-Content-Raw` response at a non-2xx status, which an integration's `responseHandler` claims before the check.

- Updated dependencies [8d249c7]
- Updated dependencies [f0c3692]
- Updated dependencies [f3da41e]
- Updated dependencies [a10cf1a]
- Updated dependencies [8d249c7]
- Updated dependencies [8d249c7]
- Updated dependencies [8d249c7]
- Updated dependencies [8d249c7]
  - solid-js@2.0.0-rc.4

## 2.0.0-rc.3

### Minor Changes

- 89a0531: Absorb the 0.50 expressions snapshot into this repo: lift compilers as `@solidjs/babel-plugin` and `@solidjs/compiler`, dump runtimes into `@solidjs/web` / `h` / `html` / `universal`. Origin: ryansolid/dom-expressions@e97e4290 (0.50.0-next.44).
- 89a0531: Collapse the expressions dump: drop the rxcore seam, flatten runtimes into package `src/`, delete `babel-preset-solid`, and publish compiler natives as `@solidjs/compiler-*`.

### Patch Changes

- 8710b78: Type the shared JSON codec options resolver so packed CommonJS declarations remain valid for strict Node16 consumers.
- e9ae1d2: Reuse text nodes for dynamic text in multi slots. `normalize` now leaves string/number values raw (the compute phase stays free of DOM writes and allocations, so transition forks cannot leak state before commit) and `insertExpression` materializes them at commit — adopting the positional text node with a `.data` write and allocating only when no text node is there. Previously every changed text value beside an element sibling allocated a replacement node and swapped it in, roughly halving update throughput on dbmon-style workloads. Hydration claiming still adopts the server's live text node, and a failed claim keeps the phantom-render semantics the old fresh-node allocation triggered.
- 848d25a: Type the server entry against the client `solid-js` declarations it actually resolves, type the client `HydrationScript` stub as a JSX component, and point published `@solidjs/web` types at the same JSX module `jsx-runtime` uses so router `Action`s type-check as form `action`s.
- 4fba79d: Fold render/hydrate policy into the runtime implementations, drop the duplicate `mergeProps` re-export, keep JSX type sources in `packages/web/jsx/`, and colocate the SSR package entry at `src/index.server.ts`.
- 7182195: Migrate the dumped DOM runtime from JavaScript plus colocated `.d.ts` files to TypeScript sources, so published types come from `tsc`.
- da59aea: Recover from `REACTIVITY_HALTED` in dev workflows. A halt is global to the runtime instance, so one uncaught error used to permanently brick HMR (hot swaps are signal writes, which a halted scheduler drops) and playground-style embedders (a fresh `render()` never mounts because its queued effects can never flush) until a full page reload. Now the refresh runtime revives scheduling before patching a hot update, and `render()` resets the halt in dev before mounting. `resetErrorHalt` is re-exported from `solid-js` (no-op on the server) so dev tooling can do the same. Production behavior is unchanged: a halt remains a hard crash.
- b8c4534: Use Solid-native names for internal development markers and experimental frame protocol identifiers.
- 7182195: Move frames, server-functions, and serialization implementations into their subpath folders. Bind `@solidjs/h` and `@solidjs/html` directly to `@solidjs/web` instead of taking a runtime argument.
- Updated dependencies [a85c889]
- Updated dependencies [28d5289]
- Updated dependencies [bbcce0a]
- Updated dependencies [35b30a1]
- Updated dependencies [da59aea]
- Updated dependencies [0205756]
- Updated dependencies [b8c4534]
  - solid-js@2.0.0-rc.3

## 2.0.0-rc.2

### Patch Changes

- 3878001: The shared frame host passes `delegateEvents` to `createFrameHost` as the new `delegate` option — behavior-claim event arming flows through platform glue instead of a core-entry global, keeping dom-expressions' tree-shaken client subsets free of the event system.
- 515ff56: Server-component mounts pass their raw client props to the frame runtime for behavior-claim resolution: ref/on\* positions on server-rendered elements (compiled under the `serverComponents` option) resolve by prop name through the mounted frame's live props at dispatch and materialize time.
- 3dbf12b: Fix the document-face slot-fill hydration misses (the chat welcome/status shape): adopted fills now claim the settled server markup instead of key-missing and re-rendering. Three defects, one per layer. `@solidjs/web`: the lazy async-read memos in `slotArgsProxy` minted a hydration child id the document producer never allocated (shifting every subsequent key in the occurrence namespace) and treated record-revived settled promises as pending — they are now `transparent` and fast-adopt the serializer's settle stamps. `solid-js` boundary: a SUPERSEDED fragment (settled `_fr` whose markup never shipped because an outer boundary converged first) was hydrated "straight through", claiming keys the document never emitted — the boundary now detects the unswapped placeholder, hydrates the showing fallback, and resumes with fresh client DOM. `solid-js` containers: `materializeContainerTrace` gains a synchronous path for the raw-stream trace wire shape, so a snapshot the document already delivered reads as ready DURING the synchronous claim walk instead of suspending a settled boundary into a phantom fallback.
- 8a44c9e: Pin hydration id parity for a conditional expression in a forwarded JSX prop (#3033). On rc.1 the prop getter's compiler-minted condition memo consumed a flat sibling id slot at read time, and the two sides read the getter at different walk points (server: open-tag attribute serialization, before children; client: attribute effect, after claiming them), so the forwarded keyed child failed its claim. On next the forwarded child keys compose under the memo's own id scope, which both sides agree on regardless of read order — a parity-harness scenario now guards this. Also documents why the `_$memo` runtime binding must NOT be transparent: the ssr generate wraps whole hole bodies in it, making its id slot the retry-stable scope deferred holes re-run under.
- e900893: Protect server-function requests from cross-site calls by default.
- ab0674c: Adopt `@dom-expressions/runtime` 0.50.0-next.44 and expose server-function call observers.
- e6d64f6: server-mock types adopt CSPNonce for renderToString/renderToStream, matching the runtime's per-destination nonce split (string or { script, style } with false to leave a destination un-nonced).
- Updated dependencies [db1fed6]
- Updated dependencies [3dbf12b]
- Updated dependencies [6692a2c]
- Updated dependencies [ccf2cb5]
- Updated dependencies [8a380d0]
  - solid-js@2.0.0-rc.2

## 2.0.0-rc.1

### Patch Changes

- 8fec5a3: Document the supported document-shell hydration pattern on hydrate(): when the server renders a full document but the client hydrates only the app subtree, wrap the shell in NoHydration and re-enter with Hydration around the app so both sides share a hydration id namespace (#3000). The pattern is now pinned by server/client test pairs.
- 56ca647: `lazy()` and `clientOnly()` accept an `{ export }` option to select a named export of the resolved module (defaults to `default`). The export name is a call-site literal available in both bundles, so lazy hydration still resolves the component synchronously from the preloaded module — wrappers that pick an export at runtime inside the import thunk remain unsupported and now fail loudly in dev. `lazy()`'s bundler-injected `moduleUrl` moves to the third argument to make room, matching `clientOnly()`.
- Updated dependencies [3c68ab2]
- Updated dependencies [62e7883]
- Updated dependencies [4f84cd5]
- Updated dependencies [8366208]
- Updated dependencies [66accfb]
- Updated dependencies [56ca647]
- Updated dependencies [366da09]
- Updated dependencies [254daf8]
  - solid-js@2.0.0-rc.1

## 2.0.0-rc.0

### Patch Changes

- Updated dependencies [427dc18]
- Updated dependencies [667a020]
- Updated dependencies [d9050a8]
  - solid-js@2.0.0-rc.0

## 2.0.0-beta.34

### Patch Changes

- 57194d8: Update dom-expressions to 0.50.0-next.42 — the multi-root hydrate/islands fix. Pages that call `hydrate()` more than once (islands entry-clients, Astro-style one-render-per-island documents) hydrate correctly: each root re-installs its own captured registry/gather and re-arms `hydrating` across the deferred module-preload render instead of racing other roots on the shared live `sharedConfig`, and the root module map serializes renderId-scoped (`<renderId>_assets`, with a bare `_assets` fallback for the single-render islands shape) so per-island `renderToString` writes stop clobbering each other's preload maps. Whole-document renders are unchanged.
- Updated dependencies [f14e4ec]
  - solid-js@2.0.0-beta.34

## 2.0.0-beta.33

### Patch Changes

- f3accb3: Container tier at the slot border (DR-2 case 3): projections passed as slot args to server components cross as bounded async traces — one snapshot, then PatchOp batches — and materialize on the client as live read-only projections. Server: the projection trace registry (`getProjectionTrace`) with a multi-consumer shared pump (one source iterator drives an append-only patch log; hydration resume and every slot crossing replay from their own cursor, snapshots captured only at stable pull boundaries). Client: `materializeContainerTrace` — a projection fed by the trace under its own root; the container reference is available synchronously, reads into it suspend until the snapshot (the fill's own `<Loading>` covers them), patch batches apply granularly, the trace's end latches the last state. The frames client installs the materializer, revives document-face `{ $tr, $ta }` marker literals at arg-read, and classifies containers FIRST and trap-safe (a pending projection's property probe throws not-ready): the slot props proxy returns the store instead of async-probing it, and the record-dedupe compare identity-tests containers through the host's `isContainer` hook.
- 8923ac6: Shrink CSR bundles by moving the hydration-phase coordination seams (`sharedConfig.isHydrationInProgress` / `sharedConfig.onHydrationEnd`) out of the `sharedConfig` object literal and into `enableHydration()`, matching the null-slot pattern every other hydration hook already follows. Declaring them in the literal retained their bodies and the hydration-phase bookkeeping they close over (`_pendingBoundaries`, `_hydrationDone`, the callback list) in every client bundle; installed by `enableHydration()` they shake out of pure-CSR builds (≈100 B brotli on the CSR size scenario, ≈80 B on the minimal-app floor). Both fields were already typed optional and documented as cross-package internal wiring; consumers treat absence as "not hydrating" — the refresh runtime already optional-chains, and `clientOnly` now falls back to a bare `queueMicrotask`, which is byte-for-byte the behavior `onHydrationEnd` itself had outside hydration.
- 3bcce84: Document-face live holes (Stage 4): `inServerComponentScope` gates live-hole arming and the iterable-memo pump to server-component render barriers on the document face, and the frames client pumps the `sc:live` channel record — one module-level reader broadcasting hole/attr ops to every adopted boundary (geometry routes; a log replay catches up boundaries that adopt after ops arrived, and call-driven streams supersede document ops).
- dd163c5: Apply document-face `slot` ops from the `sc:live` channel (DR-2 case 1 at t=0): a re-emitted occurrence record updates the adopted occurrence's live props in place. Slot ops are store-keyed rather than geometry-routed — two boundaries can share an occurrence name — so they carry the producing frame's id and only the owning boundary applies them.
- a8d56dc: `RequestEventLocals` reaches the public types through a real (non-type-only) re-export: the types build rewrites the copied `client.d.ts`'s `export type { RequestEventLocals }` to a plain re-export (failing loudly if upstream drifts), so `declare module "@solidjs/web"` augmentation identity never depends on TypeScript's `export type` alias handling. Acceptance type tests now cover augmentation from a `.ts` module that imports nothing from the package and from a module-form `.d.ts`, and RFC 12 documents the two sharp edges reproduced while investigating: a `declare module` block in a global _script_ file (a `.d.ts` with no top-level import/export) is an ambient module declaration that replaces the package's types wholesale rather than augmenting them, and a `foo.d.ts` sharing a sibling `foo.ts`'s basename is treated as compiled output and silently dropped from the program.
- 2722022: Frames client, size audit pass: (1) the seroval codec no longer ships in the eager graph — the per-response data tables materialize lazily through the frame host's new `prepareData` hook (`import("@solidjs/web/serialization")` awaited by the transport before the first `data` chunk delivers), so HTML chunks, scalar slot args and document records (self-executing hydration scripts) stay codec-free; the eager frames consumer drops from ~16.8 to ~10.9 kB gz, with the codec loading on demand only when serialized data actually arrives. A new size scenario pins the eager entry at 10.35 KB with the codec external, so a static seroval import creeping back fails CI. (2) The `sc:live` catch-up log compacts on last-value-wins keys (`type:fid:key`) instead of retaining every op for the life of the page — memory is bounded by distinct targets and a late-adopting boundary replays the latest state in one pass instead of the whole history.
- 3740fde: Include the cookie API declaration files in the published package for both ESM and CommonJS consumers.
- 09e2d3b: Server support for live markup holes (Stage 3): `creationStamp()` exposes an owner-creation counter the live-holes engine uses as an impurity gate, boundary output accessors (`Loading`, error boundaries) tag `$lhSkip` so boundary machinery is never treated as a re-runnable hole, and the async-iterable memo pump acquires the response-window hold (`ctx.hold()`) so iterable-fed holes stream every value before the response closes.
- 536dec5: Require a declared commit #0 for `ssrSource: "client"` (#2981). The server cannot run a client source, so the author must say what the pre-compute window renders: `loadingValue` on signal-family sources (`createMemo`, function-form `createSignal`/`createOptimistic`; an explicit `loadingValue: undefined` is a valid declaration — put the undefined in the type and branch on it), `seedLoadingValue: true` on store-family sources (`createProjection`, derived `createStore`/`createOptimisticStore`; the seed is what the window shows). Effects are exempt — nothing renders from them.

  Enforced at the type level (the bare `"client"` overloads are gone) and with a runtime error naming the fix — behind the dev flag on the client (zero production bytes; prod falls back to the previous gate behavior), always-on in the single-build server entry, where the implicit promotion would flush into markup. `Portal`'s internal client-sourced memos now declare `loadingValue: undefined` ("server renders nothing" is their honest commit #0).

- 45ef757: New `@solidjs/web/serialization/decode` entry: the codec's decode half on its own (the web plugin set, `createJSONDeserializer`, `createJSONDataTable`). The frames client and the server-function response path late-load this entry instead of the full serialization module, so the encode machinery ships to a browser only when rich arguments actually serialize — the lazy codec chunk drops from ~13 kB gz to ~6.5. The full `@solidjs/web/serialization` entry is unchanged (it re-exports the decode half).
- 3b97432: Update dom-expressions to 0.50.0-next.41 — the published runtime for the DR-2/live-holes arc this branch builds on. The container tier lands (DR-2 case 3): reactive containers passed as slot args cross the slot border as their trace — an async iterable of a snapshot plus PatchOp batches — and materialize back into live read-only containers on the client, on both faces, with the `ContainerTracePlugin` riding the codec's default plugin set and its hooks living in a registered global so duplicated bundle copies share one protocol endpoint. Live markup holes reach the document face (Stage 4 producer half: one per-document engine, re-emissions on an eagerly-serialized `sc:live` record) and live attribute holes ship element-addressed via `data-lha` (Stage 3); document-face slot args get per-arg pending (a not-ready getter rides its own boundary instead of coarse-holding the occurrence) and mint-suppressed fill interiors, and scope-minting arg expressions latch instead of re-emitting (no duplicate projections, no never-ending responses). Server functions decouple the transport/codec from the codec-free registry surface (`server-functions/registry.js` + a late-bound RPC seam on `globalThis`), so an app with zero server functions stops shipping seroval and the fetch RPC client; results negotiate the JSON fast path with a lazily-loaded codec, and `isJSONSafe` survives cyclic and deeply nested values so negotiation failures stop masquerading as function errors (#566). Also picks up the serializer decode split (lazy readers load half the codec), Node16-CJS importable main-entry types, tree-shakable `ResponseEnvelope`, hydrating inserts keeping `current` honest about the DOM, and the streaming-SSR retry robustness fixes (branded retry wrappers ending O(N²) stack growth; real errors in retry passes fail the request, not the process).
- 38a8b51: `httpHeader`/`httpStatus` retraction is declaration-exact instead of snapshot-restore: each response head keeps a ledger of live declarations per header (and for status), and disposing a scope removes only that scope's entry, replaying the survivors over the integration's base value in original write order. The write-time whole-field snapshot was only correct for LIFO disposal — when an earlier sibling SSR scope recovered while a later writer stayed live, restoring the earlier snapshot deleted the survivor's contribution (silently dropping e.g. a session `Set-Cookie`; same ordering hole for plain headers and `httpStatus`, #2984). Set-cookie ledgers stay entry-exact (`getSetCookie()` + re-append), and once a header's last declaration retracts its ledger is dropped so a later declaration re-reads a fresh base.
- da5646b: Server-function results negotiate a JSON fast path and the seroval codec
  loads lazily. The runtime's shared wire layer now late-loads the codec with a
  dynamic import the moment a Serialized body actually has to be encoded or
  decoded; since the server answers JSON-safe results (single-flight
  `{ value, data }` envelopes included) as plain JSON and void results
  body-less, a plain-data app's client bundle carries only the transport
  (~2.9 kB gz eager, down from ~7.3) and the codec arrives as a lazily-fetched
  chunk only when a rich value — a Date, a Map, a stream, a typed Error —
  appears on the wire. The packaging resolves that dynamic import to the public
  `@solidjs/web/serialization` entry (these single-file dists cannot
  code-split), so the app's bundler splits it at the package boundary and the
  lazily-loaded codec is the same module instance custom plugins are authored
  against.
- 57611e8: The production server bundles build with `_DX_DEV_` replaced to false. The main server Rollup target (dist/server.js/.cjs — the only node/worker/deno artifact) was missing `replaceDev(false)`, and babel constant-folds the unreplaced truthy `"_DX_DEV_"` literal, so the shipped artifact permanently took the dev branch of every build-mode gate — most damaging the committed-stub header guard, which is spec'd to throw in dev but `console.error` + no-op in production: a post-commit header write from late async SSR work crashed a live production request instead of being reported and dropped (#2982). The frames server target had the same omission (dev-only useHead/insert warnings shipped in prod). Because the constant folding erases the `_DX_DEV_` marker whether or not the replace ran, the contract is pinned behaviorally by a new spec that imports the built dist/server.js directly, bypassing the suite's source aliasing.
- Updated dependencies [f3accb3]
- Updated dependencies [8923ac6]
- Updated dependencies [3bcce84]
- Updated dependencies [23657d2]
- Updated dependencies [a37611e]
- Updated dependencies [ba7560f]
- Updated dependencies [28f7bec]
- Updated dependencies [09e2d3b]
- Updated dependencies [913913a]
- Updated dependencies [ce8e46b]
- Updated dependencies [c320429]
- Updated dependencies [766ea30]
- Updated dependencies [536dec5]
- Updated dependencies [af1c71e]
- Updated dependencies [ab5f83c]
- Updated dependencies [d7f95bb]
  - solid-js@2.0.0-beta.33

## 2.0.0-beta.32

### Patch Changes

- b160a5f: New `asyncArg` helper on `@solidjs/web/frames` (both faces): the type-level statement of the DR-2 value-tier contract at the slot border. What you pass is what ships — the promise / async iterable itself rides the data channel — but the client's prop read settles, so `Slot<P>` deliberately types the fill's props as the settled values. `asyncArg<T>(value: PromiseLike<T> | AsyncIterable<T>): T` is the identity that lets a server component pass an async value through a slot typed with its settled shape without widening `Slot`'s parameter type (which would leak async unions into every client fill's contextual typing).
- 311cc4e: DR-2 value tier, client half: async values passed whole as slot args (promises, async iterables) suspend at the consumption read. The slot-props proxy routes an async-valued prop through a lazily created async memo under the occurrence's owner, so the read follows the normal async path — it suspends into the covering loading boundary and settles when the server's data chunk lands. Applies on both the live-props and static-args paths. (The shell gate this leans on — a fresh mount's covering `<Loading>` holding until the frame's first apply — shipped separately; here it's what gives a t=0 fill's pending async arg read its covering boundary.)
- e999401: Fix a remounted `dynamic` server-component site rendering the first resolution's content instead of the latest call's (the away/back navigation regression on the identity split). `dynamic`'s kept-resolution path returns `prev` — a binding whose `.address` is frozen at the first resolution — and delivers fresh addresses only to currently-mounted sites, so a site that unmounts and later remounts initialized its address accessor from the stale binding: the fresh mount bound the first call's resident store (the SSR payload, in the document-adoption shape) while the remount's refetched response warmed a store nothing was bound to. The latest resolved address is now tracked at the `dynamic()` level and new mounts initialize from it; live-delivery into mounted sites is unchanged.
- c85b610: Stream-mounted slot fills now dispose at occurrence unmount (the lifecycle matrix's cleanup gap). A fill invoked from a stream microtask used to render under the boundary's owner, so its `onCleanup` and effects survived a later response dropping the occurrence and only died at boundary dispose — a leak for keyed churn in long sessions. Those fills now render under a per-occurrence owner tied to the frame's occurrence-level cleanup: a response that drops the occurrence (or a morph that destroys its range) disposes the fill's reactive scope right there, and a re-invocation supersedes the previous scope before rendering.

  Live-render invocations — a reveal boundary's content render, the t=0 adoption sync — deliberately keep their ambient owner. The covering render already owns their lifetime, and tying them to frame cleanups is actively wrong: the frame's zombie heuristic reads "mounted nodes without a parent" as a destroyed mount, but a pending fill's nodes are legitimately detached while its covering boundary shows the fallback — disposing there would kill the live pending effect and reveal the segment over a hole.

- af97611: A `<Loading>` inside a server component now reveals on document SSR (#2978). A deferred fragment whose producer ran on the SERVER has no client boundary to ever register as its claimant, so a `$df` settling after hydration completed was held forever by the held-swap policy (#2964) — fallback frozen on screen — while the frames classification gate (#2968) deferred on the very `fr.pending()` answer that hold kept true: a deadlock between two individually-correct policies. The fragment ledger now exposes the claimant contract (`_$HY.fr.claim`/`release`, the same one Loading boundaries use internally), and the frames document adoption — which owns the markup it adopts wholesale — goes on record as the claimant for every `pl-*` placeholder in its region: at adopt time, again for content revealed into the region later (an outer fragment's payload can carry a nested pending one), retiring its claims when the frame disposes. The secondary defect is fixed in the ledger itself: content whose placeholder range was removed (a refetch morphed over the region before the document delivered) can never swap, so it no longer keeps `fr.pending()` reading "in flight" for the rest of the page's life.
- 80970b7: Drain hydration records when a fragment reveals into an adopted server-component region. A slot invoked inside a server `<Loading>` ships its `sc:slot:` record with the deferred fragment — about the async's own delay after the boundary adopted, long after the adopt-time drain ran. That record was then stranded: the classification gate's only other re-drain arms on `_$HY.fr.pending()`, and the very reveal that delivers the record is what flips it false (a revealed fragment is no longer pending). The occurrence stayed recordless, so the next full sync — a refetch's stream apply — classified the region's render prop as a direct-insert value and evaluated it as a zero-arg accessor, whose props read halted the reactive system.
- dc7b5c2: Fix hydration id drift from allocation-capable prop getters in flow controls (#2976)

  A compiled conditional prop (`when={a ? x : b ? y : null}`) allocates a
  condition memo every time the getter is evaluated, under whichever node is
  reading. The server flow controls compensated for the client's internal memo
  slots with bare id burns, but evaluated the getters themselves under a
  different internal node than their client twins — so the getter's allocation
  landed in a different owner's id space on each runtime and drifted every
  hydration id assigned after it (unclaimed nodes, dead bindings).

  The server twins now evaluate each such getter inside a real node at the
  same child slot as the client: Show reads `when` through a mirrored
  conditionValue memo, Switch evaluates each Match's `when` inside per-match
  conditionValue memos under a mirrored switchFunc memo, and mapArray/repeat
  give the row id space its own owner at slot 0 with the memo at slot 1 so
  `each`/`count`/`from` getters evaluate where the client's computed node
  evaluates them (previously the allocation also shifted the row id base).
  Dynamic and boundary fallback getters were audited and already aligned. The
  compiler output is unchanged. Adds parity-harness scenarios for Show
  (dynamic + static), Switch, For, and Loading fallback ternaries.

- 8e148a8: `isPending` holds through a server component's args switch (#2977). An args change on a live site resolves its call at response-HEADER time — the identity split keeps the instance and rebinds the frame to the new address — but the header is not an answer: for exactly as long as the server held the shell on its own unboundaried async, the site read "settled" while the boundary still showed the PREVIOUS call's content, tearing the driving source's pending state against the screen ("count is 1" beside count-0's markup). The shell gate is now re-armable: an address switch re-pends the site until the new address's first apply — its shell content, a server-rendered `<Loading>` fallback (boundaried pends drop `isPending` as readily as a client fallback: the answer is on screen), or its error record (the pending state must never outlive the response). Async-holds-latest keeps the old content in place while the gate pends, and a warm store still answers instantly — arm-then-rebind is self-correcting, since a warm registration's synchronous seed releases the gate before any reader sees it.

  Both faces: the call-driven mount re-pends through its existing gate chain, and the t=0 adopted mount — whose return value is the raw SSR'd element that hydration claims in place, leaving no reader in the render graph to see an armed gate — gets a dedicated pending-observer effect that holds the delivering transition (the notes-search shape: adopted sidebar, then a search param changes the call).

- 595b9e9: RC API-freeze pass over the web surface (rides the matching `@dom-expressions/runtime` pass):
  - **`@solidjs/web/server-functions/rich-args`** ships. `enableRichArguments()` installs the codec's write half (~5 KB gz) as the client transport's `serializeArgs`, replacing the plain-JSON default that throws a directed message on Dates, Maps, Sets, typed arrays, and cycles. Importing the entry is the opt-in at the module-graph level — the serializer ships only when the app asks for it — and it externalizes against the shared `server-functions/client` instance, so the config write lands where the compiled reference proxies read.
  - **`renderToStringAsync` is gone** (server entry and browser mock). It was `renderToStream().then()` in a trench coat; `renderToStream` is now a real `PromiseLike<string>`, so `await renderToStream(code, options)` is the replacement — same options, resolves to the fully settled HTML.
  - **Server-function error sanitization keys on the build variant, not `NODE_ENV`.** The server-functions server entry now builds twice: the copy behind the `development` export condition (what Vite dev resolves) keeps full error fidelity, and every default resolution — production bundles, plain node, deep imports with no bundler signal — gets the sanitizing copy, failing safe. `markSafeError`/`isSafeError`/`SAFE_ERROR` export from the core entry next to the response helpers for intentional client-facing errors.
  - **`@solidjs/web/serialization` is marked integration-facing** — exempt from the 2.0 stability guarantee, per-export — and is now the single home of `createJSONDataTable` (the `/frames` duplicate re-export is removed).
  - **Every `/frames` export carries `@experimental` JSDoc** plus a banner per entry file, matching the changeset-level experimental framing.
  - **The browser mock matches the runtime signatures** (`onHead`, resolver-form `manifest`, `ssrClassName`/`ssrStyleProperty`/`ssrGroup`, `createRequestEvent`'s generic, `createSSRResponse` over `RequestEvent`), with a type-level test so drift can't recur, and compiler-output-only exports and wire plumbing are marked `@internal`.

- 687a993: Re-export the HTTP response-head lifecycle and middleware composition from the runtime (lands with the next `@dom-expressions/runtime` bump): `createRequestEvent` builds the canonical stub-backed request event; `createSSRResponse` derives the outgoing `Response` from a render result — committing the stub at shell flush, turning a pre-flush `Location` into a real redirect (`getExpectedRedirectStatus`), and appending a nonce-aware script fallback for post-flush redirects; `composeMiddleware` composes web-standard `(request, next) => Response` middleware inside the request scope. `@solidjs/web/server-functions` gains the `wrapInvocation` seam: a per-invocation wrap around server function execution (HTTP dispatch and direct SSR calls) with the invocation identity established. Documented in RFC 10 and RFC 12.
- 202acdd: New rxcore hook `ssrAsyncValue`, the reactive half of the document face's value tier (DR-2 at t=0): wraps an async slot arg in a full async-aware server memo so the inline fill's read throws `NotReadyError` until the value settles, then reads as the settled value — the SSR engine's hole machinery catches and re-pulls, so the covering boundary holds exactly as it does for any pending server read. `serialize: false` keeps the memo out of the hydration payload (the arg already ships once, through the slot record). The frame sink pre-taps async iterables down to a promise of their first yield, so the hook only ever sees thenables.
- d657df1: Fresh server-component mounts now shell-gate: the mount's covering `<Loading>` stays open until the frame's first content applies, instead of resolving over an empty `<dx-frame>` at response-header time (the empty-frame flash — the lifecycle matrix's shell-gate gap). The frame notifies before it syncs slots, so a t=0 fill's pending async read registers while the boundary queue is still open and the fallback holds seamlessly from fetch through settlement. Only call-driven mounts gate (the transport begins the address's stream before the binding resolves); placeholder mounts with no call in flight — the exhausted late-boundary waiter, client-only boots — still render their empty frame immediately, ready for a future call's stream.

  A frame `error` record also releases the gate, which requires the runtime's error-apply notification (on dom-expressions next, unpublished); until the runtime dependency bumps past it, a failed stream holds the fallback.

- 43b5aaf: The `asyncArg` docs model the correct authored form for slots with args: JSX (`<props.status …/>` — the compiler wraps each prop in a getter, deferring reads to the slot border), never a call, which evaluates its args eagerly in the component body — a top-level read, an error in most cases. Argless slots remain plain prop access.
- 1c03436: Update dom-expressions to 0.50.0-next.40 — the published runtime for the freeze-gap public API this branch re-exports. The cookie codec lands as core platform-gap primitives (`serializeCookie`/`parseCookieHeader`, dependency-free percent-encoded round-trip; reads via `parseCookieHeader(event.request.headers.get("cookie"))`, writes via `event.response.headers.append("set-cookie", ...)`), with committed-stub write loudness (a post-commit `event.response` header write throws in dev, reports + no-ops in prod) and the multi-`Set-Cookie` portability guarantee (entry-by-entry `getSetCookie()` + append everywhere headers materialize, so multi-cookie responses survive Node/undici, workerd and Deno identically). The server-function handler's commit seam is public as `commitEventResponse(response, event?)` — the second of a handler's two exits, idempotent at handler edges because an already-committed stub passes the response through untouched. The serializer entry re-exports seroval's plugin-authoring API (`createPlugin`, `OpaqueReference`) from the runtime's own seroval instance so custom codec plugins are version-pinned by construction, and `RequestEvent.locals` is typed by the exported, module-augmentable `RequestEventLocals` interface. Also picks up the frames fixes: slot records wait for their `{$ref}` data args' arrival (async ref values compare by identity, so a re-sent pending ref re-suspends instead of freezing the previous value), rebind resets per-stream root affinity so a byte-identical shell still answers an address switch (#2977's stuck `isPending` re-arm), and the ambient hydration gather treats frame regions as opaque.
- bef6da9: Implement the `waitAsset` rxcore seam for client-side CSS reveal gating (dom-expressions `docs/client-css-reveal-gating.md`). During a transition or boundary reveal, the runtime's `useHead` warms a registered stylesheet as `rel="preload"` at discovery (overlapping the fetch with the data wait) and calls `waitAsset(loadPromise)` from the gating compute; the seam throws `NotReadyError` while the sheet is loading so the transition holds — content and its CSS reveal together, client parity with SSR streaming's `$dfs` gate. Loaded, errored, and cached sheets pass through without a wait. One detached async node per promise (WeakMap-shared across readers), created outside the calling compute so the retry it triggers can't dispose it and so it never consumes a hydration id from the calling owner chain.
- 0813a51: `commitEventResponse(response, event?)` is exported from the server entry (with a loud client-side mock, like the other server-only helpers) — handler-lifecycle plumbing completing the response-head choreography's two exits: page results leave through `createSSRResponse`, any other `Response` (a middleware early return, an API result) leaves through `commitEventResponse`; application middleware never calls it. It runs the same fold the server-function handler's responses take — cookies append entry-by-entry, other stub headers gap-fill (minus the protocol-owned family and body metadata on bodiless responses), status never — then commits the stub. Idempotent at handler edges: an already-committed stub (a page response from `createSSRResponse`) passes through untouched, so handlers apply it unconditionally after their middleware chain unwinds. `event` defaults to the ambient `getRequestEvent()`.
- 0813a51: `event.locals` gets its typing augmentation point: `RequestEvent.locals` is typed by the exported, module-augmentable `RequestEventLocals` interface, replacing Start's ambient `App.RequestEventLocals` namespace (a plain exported interface, no global `App.*`). Augment `@solidjs/web` and the merge flows to `getRequestEvent()!.locals` everywhere the event surfaces — the main entry, `createRequestEvent`, the server-functions event — through one shared interface identity:

  ```ts
  declare module "@solidjs/web" {
    interface RequestEventLocals {
      user: User;
    }
  }
  ```

  The interface keeps the index signature the inline `Record` type had, so un-augmented code stays exactly as permissive as before (`event.locals.whatever = x` keeps typechecking); augmentation adds precision for the keys it names. The trade, matching Start's precedent: unaugmented keys read as `any` rather than erroring.

- 0813a51: `@solidjs/web/serialization` exports `createPlugin` and `OpaqueReference` — seroval's plugin-authoring API, re-exported from the runtime's own seroval instance so custom codec plugins are version-pinned by construction (a plugin built against your own `seroval` dependency edge would not fail the build; it would emit nodes the other end of the wire can't interpret — solid-start #1474). This closes the `@solidjs/start/serialization` gap for the Start retirement: author plugins from this subpath and feed them to the server-function `codec` option on both entries. `SerializerPlugin` is now generic (`SerializerPlugin<Value, Info>`; bare use unchanged), and the authoring surface is fully typed under `moduleResolution: "nodenext"` — the types are hand-declared against the pinned seroval line because seroval's own published d.ts degrade to `any` there. Deliberately excluded from Start's export list: seroval's granular context/`Plugin` type names — `createPlugin`'s generics carry the inference, and `SerializerPlugin` stays the one exported plugin type.
- Updated dependencies [af97611]
- Updated dependencies [dc7b5c2]
- Updated dependencies [b6071ba]
- Updated dependencies [3fd0499]
  - solid-js@2.0.0-beta.32

## 2.0.0-beta.31

### Minor Changes

- bcbe7e5: Server components Stage 2 (identity split): `dynamic` now consumes the transport's binding contract — a resolution branded `{ component, address }` whose component matches the mounted instance's keeps the instance and delivers the new address into a per-site live accessor ("same component, new props"), replacing the mount-stealing handoff protocol. The frames client mounts per-function components bound to per-call addresses (`followBinding` drives `frame.rebind`), document adoption binds the call's address from the hydration records, and the transport install drops the `documentComponent` seam — the document placeholder IS the per-function component. Argument changes at a live site, hover preloads, back-navigation re-materialization, and single-flight saves all flow through the one store-keyed-by-address model.

### Patch Changes

- 977b176: Thread the document wire id down as the adopted frame's claim scope. The identity split binds the frame to the call ADDRESS (function id + args hash), but the document producer stamps `_hk` hydration keys and region fids under the bare wire id — so every adopted claim on an args-bearing call (e.g. a note list keyed by search text) derived a `:hash`-suffixed prefix, missed the registry, and re-rendered fresh clones whose inserts moved the server-rendered `{$frame}` regions into a discarded detached tree: streamed content flashed and went blank. `claimScope` is the runtime's existing seam for exactly this (nested region frames already thread the root's scope down); adoptBoundary now passes the wire id through it.
- 70d0da6: frames: keep an adopted boundary's slot range reactive. The claim scope wrapped insert's accessor, so the binding's first read ran inside `runWithOwner`'s untracked window — reactive only by accident, via the re-read of whatever accessor that first read returned. A `<Loading>` answering a still-pending streamed fragment returns fallback NODES instead, leaving the effect with no dependency at all and the range permanently inert: the boundary's own resume still claimed the swapped-in server markup, so the region looked right, but nothing downstream ever re-rendered it (in the notes example, every navigation out of a late-settling note changed the URL and nothing else). The claim now wraps the insert CALL, so the first evaluation is the render effect's own compute — still under the producer's hydration keys, but tracked.
- edb3e36: Fix hydrated `clientOnly` desyncing DOM bookkeeping for following siblings. The client half's post-settle swap was armed with `onSettled`, which registers a tracked effect — an id-consuming owner the server half (whose only owner is the fallback mirror memo) never mints. Every sibling created after a hydrated `clientOnly` therefore derived its hydration id one slot past the server's, its template claim missed the registry, and `insert` tracked a never-inserted phantom node: the sibling's first post-hydration re-render reconciled against the phantom and inserted the new content beside the orphaned server node instead of replacing it (first surfaced as duplicated nodes after an HMR hot-swap of a component following a `clientOnly`). The swap is now armed through `sharedConfig.onHydrationEnd` — the ownerless "all hydration complete" channel — so `clientOnly` consumes exactly one child id on both sides.
- 38e2e72: Make the document boundary's record drain re-drainable and wire the adopt-time record-race seam (#2968). `adoptBoundary` previously absorbed `_$HY.r` slot/region records exactly once, synchronously at adoption — so a record whose data script ran after adoption was never delivered, and the frames client misclassified the invoked slot as argless content (halting the reactive system on the first props read). The drain now applies each key once but can run again, and the frame receives `recordsPending` (parser still running, or fragments still pending) plus `drainRecords`, letting a recordless occurrence wait one macrotask and classify with the record present.
- 40b05e1: One reveal owner for streamed document fragments (DR-4): the hydration
  runtime now keeps a fragment ledger — declarations are the serializer's
  `<id>_fr` records, settlement is seroval's status marks, reveals are the
  inline script's `_$HY.v` marks — published as `_$HY.fr` ({ pending,
  subscribe }). The frames client's document adoption reads "may a boundary
  still arrive" and learns of reveals from the ledger instead of scanning the
  page for `pl-*` templates and monkey-patching `_$HY.fe`. The ledger also
  detects truncation (#2958): a declaration still unsettled when the parser
  finishes is marked rejected with a truncation error, releasing its boundary
  through the normal rejection path instead of hanging on the fallback
  forever, and letting document-adoption waiters give up and mount fresh.
- 70d0da6: frames: keep waiting for a document boundary whose element is still held by a deferred fragment. `_$HY.done` stopped meaning "the page is complete" once post-done swaps became held-until-claimed (#2964) — a boundary rendering in that window mounted a fresh frame, orphaning the markup the replay then delivered, and left the id unclaimed so every later call resolved back to the document placeholder instead of fetching (a server-component region that never updates again). An unresolved `pl-*` placeholder now keeps the answer "not yet"; a reveal that exhausts the page's deferred fragments releases the waiter to mount fresh.
- 3ba6c86: Update dom-expressions to 0.50.0-next.36 (identity split, fragment reveal ledger, identity-first morph grafts, held recordless-occurrence classification) and drop the temporary local runtime link. With the runtime now re-checking a recordless adopted occurrence until records can no longer arrive, the frames integration's `recordsPending` answers the actual question — parser still running (`document.readyState === "loading"`) or fragments still pending — instead of borrowing `boundaryMayArrive()`'s `!_$HY.done` term: holding classification until client hydration completes pushed adopted mounts past the hydrate window, where the claim adopted markup the client's state had already moved past.
- ce60796: Update dom-expressions to 0.50.0-next.37. Serialized server-component references now self-bootstrap the `_$SC` registry — each hydration script's first reference carries it as an idempotent expression — so no integration needs to splice a bootstrap script into `<head>`. The old head-open splice (vite-plugin-solid) put a script ahead of the authored head elements, where the hydration walk claimed it as the first walked child and drifted every positional claim in the head by one (metas claimed as title, title as link), warning in dev and silently drifting in production. The compiler also picks up the directive-DCE fix for type-only import remnants (solid-start #2273): pruning the last value specifier out of a mixed import now removes the whole declaration instead of leaving a bare server-module edge in the client bundle.
- Updated dependencies [a60b288]
- Updated dependencies [40b05e1]
- Updated dependencies [15b512f]
  - solid-js@2.0.0-beta.31

## 2.0.0-beta.30

### Patch Changes

- 8c8b591: Emit early preload hints for `clientOnly` modules. The bundler's module-URL
  pass (the same one that annotates `lazy()`) now also annotates
  `clientOnly(() => import("x"))` calls, and the server half resolves the
  module's client assets through the manifest seam lazy uses, emitting plain
  link hints (`modulepreload` for js, stylesheet links for css) so the browser
  fetch starts on HTML arrival instead of when the client bundle evaluates the
  `clientOnly()` call. Deliberately not filed into the hydration asset map:
  the module is not required for hydration — the fallback is what hydrates —
  so mapping it would make the "preloaded before hydration" contract lie.
  Without an injected module URL (untransformed code) or an asset manifest,
  behavior is unchanged.
- 51f971b: Server-component boundaries that settle after the shell flush now mount (#2964). A boundary waiting on a pending streamed fragment registers as its claimant (`_$HY.fk`), so the fragment swap proceeds — or is held and replayed at registration — even after global hydration completes, instead of being discarded. The frames claim scope now also engages when a slot's server content is a pending fragment placeholder with no hydratable elements (a plain-text `Loading` fallback), so the deferred fragment resumes with hydration rather than falling through to a fresh client mount.
- 9cbdb85: Offer dynamic's previous component to the incoming one so same-function server components hand off the live mount

  When a `dynamic` call site's source resolves to a new server component for the same function under different arguments, the previous value is offered through the `COMPONENT_HANDOFF` contract before the swap: the mounted boundary rebinds to the new call and morphs in place instead of remounting, so client slot state (an expanded sidebar note while typing in search) survives argument changes. Async resolutions transform inside the source promise's own microtask via a transparent thenable — no added resolution hop — and a token guards superseded resolutions from handing off stale content.

- 4533813: Give invoked slot render props live, signal-backed props: the frames binding registers the runtime's `ctx.onUpdate` so a server morph that changes an occurrence's args updates the mounted component's props reactively instead of re-creating it — client state (expansion, focus) follows the entity across morphs and effects over changed args (e.g. a title flash) fire, matching compiled component semantics.
- Hand slot claims over from the enclosing hydration registry. `hydrate()`'s page-wide sweep gathers every `_hk` node including client slot roots inside server component frames, but adoption only ever claims them through its scoped registry — the root registry's copies survived to the end of hydration and every page load warned about "unclaimed" nodes that were claimed and live. The claim scope now removes its keys from the enclosing registry when it takes ownership of a range.
- c3fa949: Update dom-expressions to 0.50.0-next.35. Pulls in: live slot props (args changes rebind the mounted slot instead of re-creating it), call-site handoff for dynamic's live mount when a server component changes arguments, streamed-fragment reveals routed through the runtime reveal policy (`_$HY.f`) so late-arriving fragments are held for their claimant instead of discarded, and the morph fix that restores displaced slot ranges into wholesale-inserted parents (regrown list rows no longer render blank after clearing a search).
- Updated dependencies [51f971b]
- Updated dependencies [40af691]
- Updated dependencies [c3fa949]
  - solid-js@2.0.0-beta.30

## 2.0.0-beta.29

### Patch Changes

- 43039c8: Server-component boundary identity is now the call's intrinsic `(function, arguments)` address — per-args, exactly like the router's query cache, so a cached component always mounts the boundary showing the call it was cached for. Same-args refetches still resolve the identical component and morph in place (no remount through `dynamic`'s equals-gate); a source switching arguments swaps boundaries, re-materialized instantly from the frame host's retained state. This fixes hover preloads for other arguments morphing mounted content, and intermittently blank or stale pages when navigating back and forth between two routes inside the query cache's freshness window.
- 43039c8: The frames client bundle resolves the transport's wire-layer imports (server-function framing, addressing, response headers) to the external `@solidjs/web/server-functions/client` entry instead of bundling private copies — one copy of the framing code in an app, and the transport's flight consumer/codec reads are the shared built instance by construction (the getter-override seam is gone). Shrinks `frames/dist/client.js` by ~2.5 kB minified.
- 43039c8: Wire the frames single-flight protocol through `@solidjs/web/frames`: the server entry re-exports `frameTransformFlightResult` (install as `transformFlightResult` on the server-function handler — a mutation whose invalidated payload includes markup answers with regions + envelope in one frame-stream response), and single-flight delivery on the client reads the shared server-functions client instance by construction, since the frames bundle resolves the transport's wire-layer imports to that external entry.
- 0271a9d: Hoist SolidStart's remaining web-protocol pieces into `@solidjs/web`: `clientOnly`, the response primitives `httpStatus`/`httpHeader`, and the renamed `getServerFunctionInvocation` through the server-functions bridge.
  - **`clientOnly(() => import("./Comp"), { lazy? })`** (named export, both builds) wraps a dynamically imported component so it renders only in the browser: the server renders `props.fallback` and never starts the import, the client shows the fallback until load + mount and then swaps the real component in. Unlike `lazy()`, it avoids Suspense entirely and never server-renders the wrapped component, so it participates in no hydration asset manifest and its code is guaranteed to never run on the server; the mount gate keeps hydration mismatch-free. `{ lazy: true }` defers the import to the component's first render.
  - **`httpStatus(code, text?)` / `httpHeader(name, value, { append? })`** declare response status and headers during SSR for the lifetime of the calling reactive scope, writing to the request event's `response` head (core's `ResponseStub` shape, exposed by the integration via module augmentation — no framework event required). They're scope-tied _declarations_, not mutations — "while this reactive scope is live, the response has this status/header" (Solid reserves `set*` verbs for event-time mutation): call them bare in component/reactive-scope bodies like `createSignal`/`onCleanup`, including behind an `if`, and they un-declare on scope disposal. Retraction semantics fix two SolidStart reference bugs: writes snapshot the prior value at write time and restore it on disposal — a 404 page whose inner boundary recovers stays a 404 instead of being stomped back to 200, and header retraction is an exact revert instead of the reference's broken comma-splitting (split `", "`, join `","`). Both writes and retractions are no-ops once the integration marks the response head `committed` (head derived/sent — `response.committed`, not a flag on the event). On the client the primitives are no-ops. Core ships the functions only — no `<HttpStatusCode>`/`<HttpHeader>` JSX components; Start may provide component wrappers for compatibility, but the primitives are the API.
  - **`getServerFunctionInvocation`** (and its `ServerFunctionInvocation` type) re-export through `@solidjs/web/server-functions`, replacing `getServerFunctionMeta` — the rename resolves the near-collision with `getServerFunctionMetadata(fn)` (static declaration metadata) versus this accessor's info about the call in flight. Clean rename, no back-compat alias.

  Requires the next `@dom-expressions/runtime` release (the `ResponseStub`/`committed` response-head contract and the invocation rename land there).

- 11beaf4: Context barrier at server-component render roots. A server component renders inline in the document at t=0 but standalone on every refetch and mutation region, so an app-context read that resolved a provider at t=0 would silently break on the next response. `runInServerComponentScope` rebuilds the scope owner's context record so both renders agree by construction: user context is severed (default-less `useContext` throws an error explaining the boundary; defaulted contexts read their default), providers rendered inside the server component work normally, and boundary plumbing (`ErrorContext`, `RevealGroupContext`, `NoHydrateContext`) still crosses — Loading/Errored/reveal coordination between server-component content and enclosing boundaries is intentional. Client slot positions are unaffected: they re-enter the zone owner captured outside the barrier, keeping full app context during document SSR.
- 93ea8a1: Update dom-expressions to 0.50.0-next.34. Pulls in: single-flight for frames (`frameTransformFlightResult`, flight codec, per-frame versioning and outcome chunks), per-args boundary identity with host retention so cached server-component calls re-materialize instantly and never collide across argument sets, the server-component context barrier hook, keyed slot ranges relocating correctly across parents during morphs, a frame-client size pass, and the typed `transformFlightResult` seam.
- Updated dependencies [11beaf4]
- Updated dependencies [93ea8a1]
  - solid-js@2.0.0-beta.29

## 2.0.0-beta.28

### Patch Changes

- 8b20c1a: Export a `Slot<P>` type from `@solidjs/web/frames` for typing server-component client positions.

  A server component describes its client positions as props the server renders where client-owned markup belongs. Typing those by hand meant restating the client component's shape and adding `$key` to it, which pushed apps toward wrapper types per component. `Slot<P>` takes the client component's own props and adds the optional `$key`, so the hole is described with the same type that fills it:

  ```ts
  type ToggleSlot = Slot<ComponentProps<typeof Toggle>>;
  ```

  The type is exported from both halves of the subpath — server components are authored in universal code, so it has to resolve under the browser condition too. It is type-only, so nothing crosses into the client bundle.

- Update `@dom-expressions/runtime` to 0.50.0-next.33. The server function handler now pre-digests the single-flight outcome before invoking `collectFlightData` — `targetUrl` (the URL the client will show after the mutation, origin-checked), `revalidateKeys` (the outcome's `X-Revalidate` keys, split), and `foldedHeaders` (request headers with the mutation's `Set-Cookie` effects applied) arrive on the outcome, so integrations only supply the data strategy. Raw body-carrying `Response` values skip collection entirely. Adds `decodeResponsePayload` beside `decodeResponse` for splitting the single-flight envelope on manually opted-in calls.
  - solid-js@2.0.0-beta.28

## 2.0.0-beta.27

### Patch Changes

- 2a38f8a: Adopt @dom-expressions/runtime 0.50.0-next.32, which absorbs the router-agnostic wire protocols from Solid Router. Through the `server-functions` entries this adds: the flash cookie protocol (`FLASH_COOKIE`/`hasFlashCookie`/`clearFlashCookie` on both entries; `encodeFlashCookie`/`decodeFlashCookie` and the `FlashSubmission` shape on the server entry), `foldSetCookies` for replaying a mutation's `Set-Cookie` deltas onto request headers, `REVALIDATE_HEADER` as a named export next to the response helpers that write it, and `createNoJSHandler` — which `handleServerFunctionRequest` now applies to browser form posts by default, so form posts made without the client runtime redirect back with the outcome flashed instead of answering with a serialized payload (configure or disable via `handleNoJS`). Also fixes a thrown bodyless `Response` being nulled before reaching `handleNoJS`, which silently dropped the redirect target.
- 76cb1aa: Fix `dynamic()` and `lazy()` gating the SSR shell flush instead of suspending into their boundary

  Both registered their source promise as a renderer-blocking promise, so the document's first flush waited on it. An enclosing `<Loading>` never rendered its fallback and a slow source stalled the entire document — a 500ms server component pushed the shell from 27ms to 527ms with nothing streamed, and an un-preloaded `lazy()` held the shell for the full module load.

  The pending read now simply suspends, letting the nearest boundary own it and stream the content in behind its placeholder. Where there is no boundary to defer to the read becomes a root hole and the renderer blocks the shell on it as before, so a bare `dynamic()` or `lazy()` still resolves inline. Near-instant sources and preloaded modules continue to inline with no fallback flash.

  For `lazy()` this does not affect asset ordering: `assetsPending` gates the render memo separately, so a fragment still cannot flush before its styles and module map are registered.

  Also adds an internal `serialize: false` option to the server `createMemo`, which keeps a value out of the hydration payload while the subtree still hydrates normally (unlike `NoHydrateContext`, which opts the subtree out entirely and suppresses the id allocation needed for client parity). It carries the contract that the client recomputes the value. This lets the server `dynamic()` drop its hand-rolled promise tracking and mirror the client's two-memo shape, since its resolved value is a component function that must never cross the wire.

- 919a081: Frames: gather hydration-claim registries without descending into nested regions

  `claimRender` built each occurrence's registry with `querySelectorAll("*[_hk]")` over its existing nodes, which descends into nested `<dx-frame>` regions — content that belongs to nested occurrences running their own claims. On a deeply nested adopted tree (an HN comment thread) every level re-collected its entire subtree, making registry gathering O(nodes × depth). The registry is now gathered by a walk that treats region elements as opaque, so the total work across all claims is linear in the tree.

- 137e5ec: Adopt server-component boundaries that arrive after the shell flush. A boundary was looked up in a one-time `[data-fid]` snapshot of `document.body`, and a miss immediately mounted a fresh client frame. That decision is unrecoverable, and it was wrong for every server component whose source settles after the shell flush: the producer emits the resolver script (`$R[n](…, self._$SC.r(id))`) ahead of the markup, so the placeholder mounts while the boundary element is still in flight — on a live feed the shell flushes with a few hundred bytes of body, and the markup follows after `</html>` inside the reveal template. The server's markup then landed owned by nothing, visible but inert, while the stream drove an element outside the page: the boundary never updated again, so every navigation into it fetched correctly and changed nothing, and route changes left the orphan behind, stacking the old route's DOM under the new one.

  A miss while the document is still streaming now means "not yet" rather than "never": the boundary suspends — the enclosing `<Loading>` goes on showing the server's fallback, which is what the page is already displaying — and adopts the element when the reveal delivers it. Reveals are picked up from `_$HY.fe`, which the streaming layer already calls on every swap, wrapped rather than overwritten so other consumers keep working; when the producer passes the revealed fragment's parent, the rescan is scoped to what just arrived. Client-only boots are unchanged (no `_$HY`, or the document is done → mount fresh), and the index now skips nested region ids, which keeps it at a handful of entries instead of one per region.

- Updated dependencies [76cb1aa]
- Updated dependencies [17b0afb]
  - solid-js@2.0.0-beta.27

## 2.0.0-beta.26

### Patch Changes

- 685d597: Bump dom-expressions to 0.50.0-next.30. Picks up the hydration fix for streamed `<Loading>` fallbacks (#2936): a pending boundary's placeholder scaffolding (`<template id="pl-X">` and its `<!--pl-X-->` end comment) is now excluded from hydration claim arrays, so a reactive text hole in the fallback adopts the server-rendered node and updates replace it in place instead of appending debris.
- 144801e: Fix frames types build on fresh installs: map bare `@solidjs/web` in `frames/tsconfig.build.json` paths (alongside the existing server-functions/client mapping). The insert-dedup change imports `insert` from `@solidjs/web`, which fails under NodeNext without the package self-link that only local `link` checkouts have.
- b29ca0a: Adopt the element-based frame seams from `@dom-expressions/runtime`: a server-component boundary is now a client-owned `<dx-frame>` element rather than a branded comment-marker range. `boundaryComponent` uses `createFrameElement` and returns the element (which `insert` places natively in any position, fixing the array/fragment crash class), and `documentBoundary` adopts the SSR'd boundary element via `createFrame(el, { adopt: true })`, located by a single `[data-fid]` attribute query instead of a comment-pair TreeWalk. The occlusion drain, hydration-claim scoping, and stable-component transport policy are unchanged. Requires `@dom-expressions/runtime` with the element seam (`createFrameElement`/`FRAME_ID_ATTR`, `createFrame` adopt option); `createFrameInsertable`/`adoptFrameRange` are gone.
  - solid-js@2.0.0-beta.26

## 2.0.0-beta.25

### Patch Changes

- fc6cbaf: Fix the packaged frames client shipping without its transport half. `frames/dist/client.js` bundled a PRIVATE copy of the server-function client; because the frames entry never calls that copy's readers, rollup concluded the `configureServerFunctionsClient({ responseHandler: ... })` write inside `installServerComponents` was unobservable and tree-shook the entire call out of the artifact — published beta.23/24 could adopt document boundaries but never installed the frame-stream transport (t=0 intercept, refetch morphs, fresh boundaries all dead). The private copy was a correctness hazard even without the shake: its module-scoped config would never be seen by the compiled reference proxies, which call through `@solidjs/web/server-functions`. The frames client now imports `@solidjs/web/server-functions/client` and keeps it external, so the dist configures the same built instance the proxies resolve to, and a build-time assertion (`assertFramesClientTransport` in rollup.config.js) fails the frames build if the transport wiring ever drops out of the emitted chunk again.
- e654a59: Fix the frames types build: `types:copy-frames` expected compiled declarations at `frames/types/` that no step ever generated, breaking `pnpm types` (and CI builds). Frames declarations now compile via a dedicated `frames/tsconfig.build.json` (mirroring the storage submodule), and the published `types/frames` facades get their bundled `@dom-expressions/runtime` specifiers rewritten to relative paths so they resolve against the runtime d.ts files shipped alongside them.
  - solid-js@2.0.0-beta.25

## 2.0.0-beta.24

### Patch Changes

- f9a1e63: Frames: hydration claims are now gated to the adoption attach
  (`ctx.adopted`) — a stream-driven re-call of an adopted occurrence renders
  for real instead of claiming, so content the re-call displaces (moved-out
  `{$frame}` region ranges) is re-placed rather than silently dropped
  (dom-expressions#547).
  - solid-js@2.0.0-beta.24

## 2.0.0-beta.23

### Patch Changes

- 6c95f60: **Experimental — `@solidjs/web/frames`: server components.** Shipping as
  an experimental preview alongside Solid 2.0: the subpath, its API, and the
  underlying wire format are NOT covered by 2.0's stability guarantees and
  may change between prereleases. Expect a separate stabilization
  announcement.

  There is deliberately no new component API. A server component is a
  function returned from a server function, and `dynamic` is how you use it:

  ```tsx
  const getStory = /* "use server" fn returning (props) => JSX */;

  function StoryPage(props) {
    const Story = dynamic(() => getStory(props.storyId));
    return (
      <Story comment={(p) => <CollapsibleComment cid={p.cid}>{p.children}</CollapsibleComment>}>
        <ShareBar />
      </Story>
    );
  }
  ```

  Server content streams as HTML and morphs in place across refetches —
  client components inside it (and their state: focus, inputs, toggles)
  survive navigation. Nothing ships twice: no serialized component trees, no
  hydration data for server content, and at t = 0 the server-rendered
  document is adopted (zero requests at boot; wrappers claim their
  server-rendered DOM by hydration key). Content the client didn't render at
  SSR (e.g. collapsed threads) ships once as data and mounts later with zero
  network.

  Surface:
  - client: `installServerComponents()` (call once in the client entry),
    `getFrameHost`, and the frame/transport primitives routers build on
    (`applyFrameResponse`, `FRAME_APPLIED_EVENT`, `adoptFrameRange`,
    `createServerComponentHandler`). Server-component anchors/forms
    participate in the element-claim contract, so router link state works on
    server content unchanged.
  - server (`@solidjs/web/frames/server`): `frameTransformResult` /
    `frameTransformDirectResult` — install on the server-function handler
    and document SSR respectively — plus `renderServerComponent`,
    `renderToFrameStream`, `serverComponentResponse`, `createFrameSink`, and
    the document-shell pieces (`ServerComponentPlugin`,
    `SERVER_COMPONENT_BOOTSTRAP`).

  See `examples/hackernews` (and its SSR-SPA twin, the measured comparison)
  and dom-expressions' `docs/server-components.md`.

- Updated dependencies [6c95f60]
  - solid-js@2.0.0-beta.23

## 2.0.0-beta.22

### Patch Changes

- solid-js@2.0.0-beta.22

## 2.0.0-beta.21

### Patch Changes

- e88e2de: Bridge the settled server-function extension surface through `@solidjs/web/server-functions`: `GET(fn)`, the declaration-metadata channel (`withMeta`, `getServerFunctionMetadata`, `isServerFunction`), and the `prepareRequest` client hook — and drop the legacy per-reference `.GET`/`.withOptions` escape hatches (beta, no compatibility shims).
  - **`GET(fn)`** declares a server function callable over HTTP GET (arguments codec-encoded in the query string, cacheable URLs). Both environment halves export it: the browser build's returns the GET-transport callable, the server build's is identity-flavored (SSR stays in-process) and records the declaration so the handler answers 405 when the request method contradicts it. Function-level `"use server"` directives round-trip the wrapper call, so `export const getUser = GET(async (id) => { "use server"; ... })` needs no compiler support.
  - **`withMeta(fn, meta)`** attaches arbitrary user-declared transport metadata to a reference through the same channel and returns it, shallow-merging later writes; it composes with `GET` in either order. `getServerFunctionMetadata(fn)` reads the merged bag and `isServerFunction(fn)` is the structural guard — both detect by a registered-symbol brand, so they work across the separately bundled client/server entries; routers use them instead of property sniffing.
  - **`prepareRequest(init, { id, meta })`** on `configureServerFunctionsClient` (with the exported `PrepareRequestHook` type) runs before every outgoing server-function fetch — session-dynamic transport policy like OAuth bearer tokens, keyed per-function through `withMeta` declarations rather than id comparisons.
  - References keep the callable, `url`, and now expose `id` on both sides; `.GET` and `.withOptions` are gone — session-dynamic uses go through `prepareRequest`, and single-flight opt-in is already automatic via `subscribeFlightData`.

- 51de4f3: Bridge the single-flight mutation protocol through `@solidjs/web/server-functions`.

  Pulls in dom-expressions' generic single-flight protocol: on the server, `configureServerFunctionsServer({ collectFlightData })` (or the per-handler `collectFlightData` option on `handleServerFunctionRequest`) registers the hook that produces a data payload from a call's outcome — the handler folds it into the response as the standardized `{ value, data }` payload under the `X-Single-Flight` header. On the client, `subscribeFlightData(consumer)` registers the consumer the fetch transport delivers `data` to (with the response as envelope context — redirect location, revalidation keys) before returning `value` to the caller; the registration is universal, exported from both halves of the subpath, since routers are universal code. The flight-data types (`SingleFlightPayload`, `FlightDataConsumer`, `FlightDataContext`, `CollectFlightDataHook`, `ServerFunctionOutcome`) and `SINGLE_FLIGHT_HEADER` ride the copied type surface. Without a hook or consumer, behavior is byte-identical to before.

- Updated dependencies [b1b2f82]
- Updated dependencies [a79f974]
- Updated dependencies [e3d5fed]
- Updated dependencies [c4fad7a]
  - solid-js@2.0.0-beta.21

## 2.0.0-beta.20

### Patch Changes

- Updated dependencies [729a5e1]
- Updated dependencies [ff5c321]
- Updated dependencies [bbc5ac8]
- Updated dependencies [a24a4de]
- Updated dependencies [c7bb2c8]
- Updated dependencies [9f27cdf]
  - solid-js@2.0.0-beta.20

## 2.0.0-beta.19

### Patch Changes

- 32996e8: Add the server function runtime ABI as `@solidjs/web/server-functions` and the response helpers on the core entry.

  The `server-functions` subpath resolves per environment like the main entry: the browser condition gets the fetch transport (`createServerReference(id)` producing the client callable with the `url`/`GET`/`withOptions` surface, `configureServerFunctionsClient` for the endpoint and codec), while node/worker/deno get registration (`registerServerReference`, `registerServerFunction`, `getServerFunction`), the SSR in-process callable (`createServerReference(reference)`), and the web-standard `handleServerFunctionRequest(request, options) => Response` handler with `createEvent`/`provideEvent`/`transformResult`/`handleNoJS` hooks for integrations. Compiled `"use server"` output (vite-plugin-solid) targets this module as its runtime. Event scoping defaults to the AsyncLocalStorage that `@solidjs/web/storage`'s `provideRequestEvent` parks on `globalThis[RequestContext]` — now a registered symbol so the separately bundled entries agree.

  The response helpers (`redirect`, `reload`, `respond`, plus `ResponseEnvelope`/`isResponseEnvelope`) export from the core `@solidjs/web` entry — both client and server builds, one import site regardless of usage. They construct plain `Response` objects carrying the protocol signals (`Location`, `X-Revalidate`, statuses); client-only actions return them and the integration interprets the Response in memory, while server functions return (or throw) the same objects and the HTTP handler forwards their metadata. `respond(value, init)` — `json()` from SolidStart/Solid Router, renamed for what it actually does: pair a value with the response metadata a naked return can't express. Progressive enhancement stays invisible: the carried response holds a plain JSON body so consumers without the client runtime (no-JS form posts, direct HTTP) get real JSON, while integrations read `value` with no reparse. Envelope detection uses a registered-symbol brand so identity survives the separately bundled entries.

- cded919: Bump dom-expressions to next.22. Beyond the server-functions runtime, the bundles pick up a deduplicated `DOMElements` set (~1 KB minified for consumers that retain it) and hydration-time insert/event behaviors moved behind a runtime slot installed by `hydrate()`, so client-only bundles tree-shake them.
- Updated dependencies [d94d5c3]
- Updated dependencies [d0b9c91]
  - solid-js@2.0.0-beta.19

## 2.0.0-beta.18

### Minor Changes

- 9b4dd76: Add the `@solidjs/web/serialization` subpath exposing the runtime's Seroval serialization primitives: `createSerializer`, `DEFAULT_WEB_PLUGINS`, and `resolveSerializerPlugins` for the shared web plugin configuration, plus the isomorphic JSON codec (`serializeJSON` / `createJSONDeserializer`) for RPC-style transports such as server functions. The entry is opt-in — browser bundles only include it when imported, like `@solidjs/web/storage`. The seroval dependency floor moves to `~1.5.4` (1.5.3 and earlier carry a security issue; the codec also relies on `depthLimit` support).

### Patch Changes

- 9b4dd76: Bump dom-expressions to next.21 with the streamed fragment comment-scan fix and the reusable serializer/JSON-codec module backing the new `serialization` entry
- 43c537a: Emit `@solidjs/web/storage` types at the advertised path (#2873)

  The storage tsbuild used `rootDir: ".."`, so declarations landed at
  `storage/types/storage/src/index.d.ts` while package.json advertised
  `storage/types/index.d.ts`, breaking consumers of `@solidjs/web/storage`
  (e.g. solid-start). The build now resolves `@solidjs/web` against the built
  declarations and emits directly to `storage/types/index.d.ts`.

- 4a1d997: Portal no longer crashes SSR — portals are client-only islands (#2876)

  The server renders nothing for a `<Portal>`: children are never evaluated, no
  async starts, and nothing is serialized. Throwing (as earlier betas did) was
  caught by ancestor `Errored` boundaries and baked the error fallback into the
  streamed HTML for trees that render fine client-side.

  Both sides advance the parent's child-id counter by exactly one slot — the
  client scopes the portal's internals under a dedicated owner and the server
  consumes the matching id — so hydration ids for siblings after a portal stay
  aligned.

  On the client, the portal's content memo and effects are gated with
  `ssrSource: "client"`, so under hydration the children render fresh in the
  settle flush — no evaluation during the hydration walk, no effect-type
  switching (the 1.x timing hack). Async discovered inside a portal after
  settle forwards through already-initialized ancestor boundaries as ordinary
  pending status, so nothing regresses to a fallback; the portal simply attaches
  when its content is ready.

- 8ca127d: Update dom-expressions to 0.50.0-next.19. Pulls in resolver manifests: the
  `manifest` option of `renderToString`/`renderToStream` now also accepts
  `{ resolve(key), resolveSync?(key) }` (or a bare function) as an alternative
  to a static manifest object, so dev servers can answer asset lookups from
  their live module graph. `resolve` may return a promise and may resolve CSS
  entries to inline-style descriptors (`{ id, content, attrs }`) for HMR
  adoption; `resolveSync` is exposed on the render context as
  `resolveAssetsSync` for sync consumers like `lazy()`'s `moduleUrl` getter.
  Also picks up an internal perf refactor of root-level insert cleanup
  (foreign-sibling detection via O(1) pointer checks).
- Updated dependencies [500d484]
- Updated dependencies [7d21226]
- Updated dependencies [1b94264]
- Updated dependencies [9b4dd76]
- Updated dependencies [1561c7e]
- Updated dependencies [4e67d45]
- Updated dependencies [8ca127d]
  - solid-js@2.0.0-beta.18

## 2.0.0-beta.17

### Patch Changes

- Updated dependencies [928ba28]
- Updated dependencies [25a5685]
- Updated dependencies [fe9ed90]
- Updated dependencies [4cc6113]
- Updated dependencies [9b883e0]
  - solid-js@2.0.0-beta.17

## 2.0.0-beta.16

### Patch Changes

- 5dd2949: Update dom-expressions to 0.50.0-next.15 under the new `@dom-expressions` npm scope (`@dom-expressions/runtime`, `@dom-expressions/babel-plugin-jsx`, `@dom-expressions/hyperscript`, `@dom-expressions/tagged-jsx`). Includes the upstream fix where awaited `renderToStream` now waits out blocked root holes (#2779) and the server `mergeProps` sourcing fix (#2815). `@solidjs/html`'s runtime shim follows the upstream SLD → Tagged JSX rename (`createTaggedJSXRuntime` / `TaggedJSXInstance`).
- be9a07a: Server `dynamic()` now supports Promise sources (#2779). A Promise component/tag source previously fell through the sync function/string checks and rendered nothing. It now follows `lazy()`'s SSR contract: block async renderers and throw `NotReadyError` from a sync memo until the promise lands, so the streaming engine captures the position as a retry hole. Requires `@dom-expressions/runtime` 0.50.0-next.15, where awaited `renderToStream` waits out blocked root holes.
- 06e45e8: Fix `Portal` stranding one empty text node in its mount target per unmount: the cleanup removed the nodes in `[startMarker, endMarker)` but never `endMarker` itself, which the same effect run had appended. Toggling a Portal (the modal open/close pattern) accumulated one node per cycle, unbounded — invisible to `innerHTML` checks but breaking `:empty` selectors and `childNodes` counts on the mount target. The removal range is now inclusive of `endMarker`.
- 098876d: Fix hydration key mismatches when async holes defer past eager siblings
  (#2801 bug 2). New `ssrScope` (server): reserves one hydration id slot at
  registration and evaluates the hole — including async retries — under the
  reserved id with a zeroed child counter (a virtual scope in the style of
  mapArray's row-owner elision, so no owner allocation on the hot path). On
  the client, `@solidjs/web`'s `effect` wrapper now honors a `scope: true`
  option (set by the dom-expressions `insert` for compiler-tagged hole
  accessors) that makes the outer insert render effect non-transparent, giving
  the same hole its own id scope. Hole content ids gain one nesting level
  identically on both sides, so deferral timing can no longer shift sibling
  hydration keys.
- f6a3540: Update dom-expressions to 0.50.0-next.16. Pulls in: per-slot insertion markers so adjacent expression slots no longer destroy nodes migrating between them (#2830), delegated events reaching outer roots across nested render roots (#2832), recovery from module preload failures during hydration plus manifest asset URL normalization (#2817), non-destructive style object diffing with explicit-undefined removal (#2828), preserved JS value semantics for wrapped `&&` conditions, and the hole id scope hydration fixes (#2801).
- Updated dependencies [4b5272f]
- Updated dependencies [f8f992d]
- Updated dependencies [f658824]
- Updated dependencies [088f97e]
- Updated dependencies [4608539]
- Updated dependencies [f14e3e3]
- Updated dependencies [8b6c298]
- Updated dependencies [5bc9080]
- Updated dependencies [0e8672a]
- Updated dependencies [1458907]
- Updated dependencies [098876d]
- Updated dependencies [f6a3540]
  - solid-js@2.0.0-beta.16

## 2.0.0-beta.15

### Patch Changes

- a5d15f6: Fix Portal mount timing so earlier sibling refs can be used as Portal targets.
- 2c0a336: Rewrite `Portal` mounting: pass the real mount element to `insert` with the new `host` option instead of a `Proxy` wrapper, and run the insert in an owner-parented root that is disposed on mount change or Portal disposal. Fixes portal content accumulating on keyed swaps (#2757), `NO_OWNER_EFFECT` leaks from scheduled portal effects (#2758), and event retargeting for nodes inserted through replace paths.
- Updated dependencies [8402421]
- Updated dependencies [f083220]
- Updated dependencies [98a7385]
- Updated dependencies [c943c5c]
- Updated dependencies [4f14a34]
- Updated dependencies [bff4c21]
- Updated dependencies [52255dc]
  - solid-js@2.0.0-beta.15

## 2.0.0-beta.14

### Patch Changes

- adbdab3: Bump dom-expressions and babel-plugin-jsx-dom-expressions to 0.50.0-next.12.

  This picks up root-owned delegated event targeting: `render()` and `hydrate()` own delegated listeners for their root containers while compiler-emitted `delegateEvents([...])` declares only the delegated event names needed by compiled JSX.

- 153e80f: Bump dom-expressions and babel-plugin-jsx-dom-expressions to 0.50.0-next.13.

  This picks up the following runtime/compiler updates:
  - **Slot-owned node tagging** (resolves solidjs/solid#2030, solidjs/solid#2357): a single DOM node referenced from multiple JSX slots, or wrapped into a new slot's value between renders, no longer crashes `replaceChild` with "new child contains the parent" or vanishes during sibling-slot cleanup. Each runtime insertion now tags the inserted node with a per-slot symbol; destructive operations are gated on parent-and-tag ownership so foreign refs and migrated nodes are left alone. DOM renderer only.
  - **Init-throw scope cleanup**: when a user's render function (or anything inside `render()` / `hydrate()` init) throws, the partial render scope is now disposed instead of being orphaned, preventing leaked effects and stale subscriptions after a failed mount.
  - **Event-listener helper rename**: the compiler-emitted runtime helper that was previously `addEventListener` is now `addEvent`, avoiding the name collision with the native `EventTarget.addEventListener`. Compiler output reflects the new name automatically; runtime/userland code that imported `addEventListener` from `@solidjs/web` should switch to `addEvent`.
  - **JSX namespace cleanup**: previously tolerated `class:foo` and `style:foo` namespace syntax no longer gets special handling — both fall through to literal HTML attributes. Use `class={{ ... }}` for class toggles and `style={{ ... }}` for style properties.
  - **Static JSX marker**: the `/*@once*/` marker is removed from Solid's public JSX model. The compiler still recognizes a renamed `/*@static*/` marker for low-level cases (e.g. compiler internals), but Solid 2.0 guidance is to use normal reactive JSX, `defaultValue` / `defaultChecked` for DOM initial state, and `untrack` for intentional one-time JavaScript reads — not a marker-based replacement.

- adbdab3: Portal now participates in root-owned delegated events by registering outside-root mount points as listener containers for the owning render root.
- Updated dependencies
  - solid-js@2.0.0-beta.14

## 2.0.0-beta.13

### Patch Changes

- 4404f9f: Add an opt-in `isPending(fn, true)` render guard mode that lets pending reads follow the Loading path.
- 6fec663: Remove `on:` namespace event typings and document ref callbacks for native listener options.
- Updated dependencies [157dfe2]
- Updated dependencies [4404f9f]
- Updated dependencies [6fec663]
  - solid-js@2.0.0-beta.13

## 2.0.0-beta.12

### Patch Changes

- Updated dependencies [b964dc7]
- Updated dependencies [0a7c278]
- Updated dependencies [1c5cc7c]
- Updated dependencies [1833f14]
- Updated dependencies [12f15a2]
  - solid-js@2.0.0-beta.12

## 2.0.0-beta.11

### Patch Changes

- e16371f: Performance: add `CONFIG_SYNC` opt-in for sync-only computeds/effects. New `sync?: boolean` option on `MemoOptions`/`EffectOptions` skips the async-shape probe in `recompute` for nodes that provably never return Promise/AsyncIterable. Compiler-emitted `_$effect` and `_$memo` (via `@solidjs/web`'s `effect`/`memo` wrappers) opt in by default — `01_run1k` mean −0.62 ms and `08_create1k-after1k_x2` mean −0.80 ms in `js-framework-benchmark`. User-authored `createMemo`/`createEffect`/`createRenderEffect` keep full async-aware behavior unless they explicitly pass `sync: true`. Returning a Promise from a `sync: true` node throws `SYNC_NODE_RECEIVED_ASYNC` in dev (production silently stores the unawaited value, by contract).

  Correctness: `flush(fn)` now drains at every nesting level instead of only the outermost. Nested `flush(fn)` calls each honor their own contract — writes inside an inner `flush(fn)` propagate before it returns, rather than being held until the outer `flush(fn)` exits. Microtask scheduling and arg-less `flush()` are unchanged. Code that depended on the old hold-until-outermost behavior should switch to a harness-layer depth counter (see `js-reactivity-benchmark`'s `r3` / `r3-solid-target` adapters for the pattern).

- Updated dependencies [95ca987]
- Updated dependencies [cb04b8e]
- Updated dependencies [b0db6c9]
- Updated dependencies [47c0e6f]
- Updated dependencies [263be3f]
- Updated dependencies [59d84ba]
- Updated dependencies [80b4e8d]
- Updated dependencies [d2529e3]
- Updated dependencies [80b4e8d]
- Updated dependencies [80b4e8d]
  - solid-js@2.0.0-beta.11

## 2.0.0-beta.10

### Patch Changes

- 59dd11f: Docs prep for the 2.0 reference auto-generation pass: backfill JSDoc examples on previously-undocumented public APIs (`getObserver`, `isDisposed`, `createRenderEffect`, `onCleanup`, `createErrorBoundary`, `createLoadingBoundary`, `createRevealOrder`, `flatten`, `enableExternalSource`, `NotReadyError`, `NoHydration`, `Hydration`, `isServer`, `isDev`); normalize inline JSDoc code fences to `@example` tags on the JSX components (`<For>`, `<Repeat>`, `<Switch>`, `<Errored>`, `<Reveal>`, `dynamic`, `<Dynamic>`); and tag cross-package wiring / compiler-emitted exports with `@internal` so the doc generator can hide them from the user-facing surface (`getContext`, `setContext`, `createOwner`, `getNextChildId`, `peekNextChildId`, `enforceLoadingBoundary`, `sharedConfig`, `enableHydration`, `NoHydrateContext`, `$DEVCOMP`, `$PROXY`, `$REFRESH`, `$TRACK`, `$TARGET`, `$DELETED`, `ssr*` helpers, `escape`, `resolveSSRNode`, `mergeProps`, `ssrHandleError`, `ssrRunInScope`). Also extends the `equals` field JSDoc on `SignalOptions` / `MemoOptions` to mention `isEqual` as the default.
- Updated dependencies [59dd11f]
- Updated dependencies [e841f8c]
- Updated dependencies [a93a216]
- Updated dependencies [cf92b55]
- Updated dependencies [2a7c6a5]
  - solid-js@2.0.0-beta.10

## 2.0.0-beta.9

### Patch Changes

- d8d8c95: Reshape `createDynamic` into a `dynamic` factory.

  `createDynamic(source, props): JSX.Element` is replaced by `dynamic(source): Component<P>` — a `lazy`-style factory returning a stable component whose identity is driven by a reactive (and optionally async) source. `source` may return `null | undefined | false` to render nothing, so `() => cond() && Comp` works directly.

  ```tsx
  const Active = dynamic(() => (isEditing() ? Editor : Viewer));
  return <Active value={value()} />;
  ```

  The `<Dynamic component={...}>` JSX wrapper is unchanged at the call site; it now delegates to `dynamic` internally. Direct callers of `createDynamic(source, props)` should use `<Dynamic>` or `createComponent(dynamic(source), props)`.

- d31b3c6: Simplify `render` wrappers and give custom universal renderers deferred top-level mount.

  `@solidjs/web`'s `render()` is now a thin wrapper around `dom-expressions`' `render` — it threads `{ insertOptions: { schedule: true } }` through the new `insertOptions` seam (added in `dom-expressions@0.50.0-next.2`), scopes the `ASYNC_OUTSIDE_LOADING_BOUNDARY` dev window, and tail-flushes the queue. No behavioral change for end users; the local `createRoot` / `flatten` / `insert` plumbing that was inlined in the previous commit has moved back into `dom-expressions`.

  `@solidjs/universal` is no longer a pure re-export of `dom-expressions/src/universal.js`. It wraps `createRenderer` so the returned `render(code, element)` does `createRoot` + `insert(..., { schedule: true })` + tail `flush()`. Every custom universal renderer now inherits the same permissive top-level async semantics as `@solidjs/web`, without having to rewrite its own `render`.

- Updated dependencies [9015b12]
- Updated dependencies [fb2e43b]
- Updated dependencies [845b6bb]
- Updated dependencies [23f7550]
- Updated dependencies [8b9c5bf]
- Updated dependencies [9015b12]
- Updated dependencies [c324d2c]
- Updated dependencies [4620612]
- Updated dependencies [f7d5af6]
- Updated dependencies [c324d2c]
- Updated dependencies [c324d2c]
- Updated dependencies [3ee92f3]
- Updated dependencies [0ef177e]
- Updated dependencies [9015b12]
  - solid-js@2.0.0-beta.9

## 2.0.0-beta.8

### Patch Changes

- 34c65b8: CSR: async reads without a `Loading` ancestor no longer throw. The root mount now participates in transitions — when uncaught async surfaces during initial render, the root DOM attach is withheld until all pending settles and then attaches atomically. On the no-async happy path, `render()` still attaches synchronously before returning (via an internal tail `flush()`).

  **New `schedule` option on effects**

  `@solidjs/signals` exposes a new `schedule?: boolean` option on `EffectOptions`. When `true`, the initial effect callback is enqueued through the effect queue (the same path user effects already take) instead of running synchronously at creation. This lets the initial run participate in transitions — if any source bails during the compute phase, the callback is held until the transition settles.

  ```ts
  createRenderEffect(
    () => source(),
    v => {
      /* runs after flush, deferred by any pending transition */
    },
    { schedule: true }
  );
  ```

  `@solidjs/web`'s `render()` uses this option internally for its top-level insert, which is what enables permissive top-level async in CSR.

  **Dev diagnostic**

  `ASYNC_OUTSIDE_LOADING_BOUNDARY` is now a non-halting `console.warn` (severity downgraded from `error` to `warn`). With deferred-mount the runtime is correct; the diagnostic is an informative FYI rather than a correctness failure. The warning only fires during the synchronous body of `render()` / `hydrate()` — post-mount transitions (including lazy route changes) run under their own transitions with the guard off and do not emit this warning.

  Placing a `Loading` boundary remains the right tool when you want explicit fallback UI or partial progressive mount.

  **Known limitation: multi-phase async**

  Multi-phase async flows — for example, a `lazy()` component whose resolved body reads a second pending async memo — may still reveal partial DOM between waves. This is because the scheduler currently nulls `activeTransition` before running the completing flush's restored queues; a new transition started by recomputes during that phase does not re-stash already-restored callbacks. Single-wave nested async (including static siblings alongside a pending descendant) commits atomically. The multi-phase case is tracked as a follow-up; the recommended workaround today is to place a `Loading` boundary around multi-phase async subtrees.

- Updated dependencies [34c65b8]
- Updated dependencies [ed2079f]
- Updated dependencies [2597a4a]
- Updated dependencies [00c3f78]
- Updated dependencies [d46928f]
- Updated dependencies [000da61]
- Updated dependencies [2e4a924]
- Updated dependencies [ac0067a]
- Updated dependencies [ac0067a]
  - solid-js@2.0.0-beta.8
  - @solidjs/signals@2.0.0-beta.8

## 2.0.0-beta.7

### Patch Changes

- Updated dependencies [76b11b2]
- Updated dependencies [5869c94]
- Updated dependencies [3242e50]
- Updated dependencies [f18780e]
- Updated dependencies [ea7f892]
- Updated dependencies [5acf0ee]
- Updated dependencies [beb419e]
- Updated dependencies [bd563d0]
- Updated dependencies [e855fcb]
- Updated dependencies [5086c21]
- Updated dependencies [8511fc1]
  - solid-js@2.0.0-beta.7
  - @solidjs/signals@2.0.0-beta.7

## 2.0.0-beta.6

### Patch Changes

- Updated dependencies [df3f514]
- Updated dependencies [74ea248]
- Updated dependencies [4a954e7]
- Updated dependencies [159d204]
- Updated dependencies [6a87fb2]
  - solid-js@2.0.0-beta.6

## 2.0.0-beta.5

### Patch Changes

- Updated dependencies [03e2cca]
- Updated dependencies [8ef7ece]
- Updated dependencies [8db4de8]
- Updated dependencies [e6177b4]
- Updated dependencies [8ef7ece]
- Updated dependencies [009d3de]
- Updated dependencies [3bd00d2]
- Updated dependencies [3eed9c1]
- Updated dependencies [d037842]
- Updated dependencies [6b4af47]
  - solid-js@2.0.0-beta.5

## 2.0.0-beta.4

### Patch Changes

- 2922dbb: Add regression coverage for SSR Show hydration placement so Show content hydrates before its following sibling once the dom-expressions runtime fix is published.
- 8d3e093: Update the bundled `dom-expressions`, `hyper-dom-expressions`, and `lit-dom-expressions` baseline to pick up the spread children caching fix, and add regression coverage for intrinsic spread children and `Dynamic component="div"` granularity.
- Updated dependencies [681d6a5]
- Updated dependencies [2922dbb]
  - solid-js@2.0.0-beta.4

## 2.0.0-beta.3

### Patch Changes

- Updated dependencies [284738e]
- Updated dependencies [5c961fa]
- Updated dependencies [284738e]
- Updated dependencies [284738e]
- Updated dependencies [26ea296]
  - solid-js@2.0.0-beta.3

## 2.0.0-beta.2

### Patch Changes

- 8187065: Fix unnecessary sibling re-rendering when Show/conditional children update by wrapping insert accessor in a transparent memo, with reactive accessor detection to skip redundant memoization
- Updated dependencies [8187065]
- Updated dependencies [8187065]
- Updated dependencies [8187065]
- Updated dependencies [8187065]
- Updated dependencies [8187065]
  - solid-js@2.0.0-beta.2

## 2.0.0-beta.1

### Patch Changes

- dadeeeb: Add NoHydration/Hydration components, expose moduleUrl on lazy, fix mapArray hydration ID mismatch, update dependencies

  **NoHydration / Hydration components** — Moved from dom-expressions into solid-js using the owner-tree context API. `NoHydration` suppresses hydration keys and signal serialization for its children. `Hydration` re-enables hydration within a `NoHydration` zone with an `id` prop matching the client's `hydrate({ renderId })`. On the client, `NoHydration` skips rendering during hydration; `Hydration` is a passthrough. Lazy components inside `NoHydration` register CSS but not JS modules, enabling code-split islands without a compiler.

  **lazy().moduleUrl** — Exposed `moduleUrl` as a read-only property on lazy component wrappers (both client and server) to support Islands architectures and advanced asset discovery.

  **mapArray hydration ID fix** — Server-side `mapArray` was constructing owner IDs by decimal string concatenation (`"prefix" + 10 = "prefix10"`), while the client uses base-36 encoding (`"prefixa"`). Refactored to use parent/child `createOwner()` pattern matching the client, ensuring ID parity for lists with 10+ items.

  **Dependency updates** — `@solidjs/signals` ^0.11.3 (fixes strictRead in computations), `dom-expressions` 0.41.0-next.11 (resolveAssets base path prefixing, removed NoHydration/Hydration stubs), `babel-plugin-jsx-dom-expressions` 0.41.0-next.11 (SSR conditional memo alignment).

  **Test fixes** — Updated strict read warning message assertion, fixed SSR streaming test manifests to use relative paths (matching real Vite output), removed stale TODO, added comprehensive test suites for NoHydration/Hydration, mapArray base-36 IDs, ternary conditional ID parity, and Show fallback hydration toggling.

- Updated dependencies [dadeeeb]
  - solid-js@2.0.0-beta.1

## 2.0.0-beta.0

### Major Changes

- 2645436: Update to R3 based signals
- a4c833d: Update to new package layout, signals implementation, compiler

### Patch Changes

- b1646a5: update signals
- c74106f: fix multi insert/removal, ssr wip, async signal render
- 433eae5: Add `runWithOwner` to rxcore shim to support callback refs from updated dom-expressions runtime
- Updated dependencies [512fd5e]
- Updated dependencies [dea16f3]
- Updated dependencies [15dc3c6]
- Updated dependencies [c3e5e78]
- Updated dependencies [874c256]
- Updated dependencies [4cab248]
- Updated dependencies [1122d74]
- Updated dependencies [c78ec9f]
- Updated dependencies [9788bad]
- Updated dependencies [21fff6f]
- Updated dependencies [2645436]
- Updated dependencies [60f2922]
- Updated dependencies [433eae5]
- Updated dependencies [b1646a5]
- Updated dependencies [e8d8403]
- Updated dependencies
- Updated dependencies [1a1a5d4]
- Updated dependencies [5f29f14]
- Updated dependencies [85aa54f]
- Updated dependencies [433eae5]
- Updated dependencies [c74106f]
- Updated dependencies [f4b0956]
- Updated dependencies [3e3c875]
- Updated dependencies [75eebc2]
- Updated dependencies [568ed6f]
- Updated dependencies [75eebc2]
- Updated dependencies [d1e6e29]
- Updated dependencies [a4c833d]
- Updated dependencies [84c80f9]
- Updated dependencies [381d895]
- Updated dependencies [fbbd7e3]
- Updated dependencies [53dcb14]
- Updated dependencies [dea16f3]
  - solid-js@2.0.0-beta.0
