# @solidjs/h

## 2.0.4

### Patch Changes

- 677d3e5: Keep a single function child reactive in hyperscript and automatic JSX fragments.
- Updated dependencies [1151069]
- Updated dependencies [2d1ae78]
- Updated dependencies [fe60578]
- Updated dependencies [f790b0b]
- Updated dependencies [4151b59]
- Updated dependencies [f5f413e]
- Updated dependencies [e71dffc]
- Updated dependencies [5699300]
- Updated dependencies [768682a]
- Updated dependencies [ffd5493]
- Updated dependencies [21e727f]
- Updated dependencies [7f2adf9]
  - @solidjs/web@2.0.7

## 2.0.3

### Patch Changes

- 87d3711: Keep sibling children when a reactive child is the first item of a nested child array in `h()`.
- c66e1cc: The JSX types for MathML attributes whose values are the strings `"true"` and `"false"` (`displaystyle`, `stretchy`, `largeop`, `movablelimits`, `symmetric`, `fence`, `separator`, `accent`, `accentunder`) now accept those strings and reject `{true}`, the bare attribute and `""`, which write an empty value that MathML ignores, as well as `boolean`-typed values. `{false}` still removes the attribute.
- 28a8c93: fix(h): resolve tagged `h()` thunks in a component's multi-child array. Before, `componentProps` passed the raw thunk array through, and `insert` read its elements as accessors and re-invoked them on every signal change, re-creating child components. The children array is now exposed through a getter that resolves thunks in the consumer's scope, matching the single-child getter path. Note: `h.Fragment` with multiple children now returns resolved DOM nodes instead of the original thunks (#5072).
- b7d939f: Ship the MIT `LICENSE` file in every published package (#5106).
- Updated dependencies [c66e1cc]
- Updated dependencies [21822b2]
- Updated dependencies [0791152]
- Updated dependencies [6d3cdef]
- Updated dependencies [f353760]
- Updated dependencies [898af32]
- Updated dependencies [c075f02]
- Updated dependencies [e847ed1]
- Updated dependencies [b7d939f]
- Updated dependencies [e2e6ffd]
- Updated dependencies [ef08c1e]
  - @solidjs/web@2.0.4

## 2.0.2

### Patch Changes

- 180d6f1: fix(h): a Text or DocumentFragment child is inserted as a node instead of read as props (#5056)
  - @solidjs/web@2.0.3

## 2.0.1

### Patch Changes

- 28b046a: Forward every argument to hyperscript component callbacks, including arguments accepted through default or rest parameters.
- Updated dependencies [323d00c]
- Updated dependencies [b884d6e]
  - @solidjs/web@2.0.2

## 2.0.0

### Major Changes

- 2645436: Update to R3 based signals
- a4c833d: Update to new package layout, signals implementation, compiler

### Minor Changes

- 89a0531: Absorb the 0.50 expressions snapshot into this repo: lift compilers as `@solidjs/babel-plugin` and `@solidjs/compiler`, dump runtimes into `@solidjs/web` / `h` / `html` / `universal`. Origin: ryansolid/dom-expressions@e97e4290 (0.50.0-next.44).
- 89a0531: Collapse the expressions dump: drop the rxcore seam, flatten runtimes into package `src/`, delete `babel-preset-solid`, and publish compiler natives as `@solidjs/compiler-*`.

### Patch Changes

- 5ab6c61: Add the `selectedcontent` HTML element to the JSX intrinsic element types.
- ce17c29: Type the anchor's scroll opt-out as `noscroll`, not `noScroll` (solidjs/solid-router#605). The client-navigation contract on plain `<a>` elements is spelled lowercase — `link`, `state`, `replace`, `preload` — like every other HTML attribute in these types (`novalidate`, `autofocus`, `crossorigin`), and the router documents and reads the lowercase form (`a.hasAttribute("noscroll")`); `noScroll` was the one camelCase outlier, so the spelling the router README shows was a type error. Runtime is unchanged: `setAttribute` and the HTML parser already lowercase the name, so existing `<a noScroll>` markup keeps working and only needs the spelling updated to type-check.
- ecb68a1: Binding slots: the fill runs once per occurrence, untracked, under the occurrence's owner — as a component body and a template-slot fill do. State created in the fill lives as long as the occurrence; a top-level read is a one-time read (dev: `STRICT_READ_UNTRACKED`, naming the fill); getters are the reactive form. Handlers and refs are read once when an element binds and go through `assign`, so events delegate, tuples bind and interactions wrap as in client JSX. On the server an array at a handler position is a dev finding (reason `tuple`) instead of being flattened; only `ref` merges arrays. Template-slot fills are untracked on every render path and carry the same labelled warning.

  Breaking: `AttributeSlot` is renamed `BindingSlot`, with no alias, and its return is constrained (`SlotOutput<J>` / `SlotError<M>`, both exported) so an array, DOM node, function, async value or `$`-prefixed key is a type error on both sides. The diagnostic code `ATTRIBUTE_SLOT_POSITION` is renamed `BINDING_SLOT_POSITION`. The fill-shape finding also names async values.

- 86cf504: `data-*` attributes type-check in props objects (`ComponentProps<"div">`, `JSX.HTMLAttributes<T>`), not only in JSX: a template-literal index signature on `ElementAttributes` (#4082).
- 5dd2949: Update dom-expressions to 0.50.0-next.15 under the new `@dom-expressions` npm scope (`@dom-expressions/runtime`, `@dom-expressions/babel-plugin-jsx`, `@dom-expressions/hyperscript`, `@dom-expressions/tagged-jsx`). Includes the upstream fix where awaited `renderToStream` now waits out blocked root holes (#2779) and the server `mergeProps` sourcing fix (#2815). `@solidjs/html`'s runtime shim follows the upstream SLD → Tagged JSX rename (`createTaggedJSXRuntime` / `TaggedJSXInstance`).
- a497d4b: Remove `state`, `noscroll`, `replace`, and `preload` from core anchor JSX types. They are not standard `<a>` attributes; a routing integration declares them by augmenting `AnchorHTMLAttributes`. `link` stays — it is the shared explicit-links opt-in, and the SSR claim bag already copies that name. Media and webview `preload` attributes are unchanged. Types only.
- c452850: `dynamic()` / `Dynamic` with a tag-name source honor an `xmlns` prop when creating the element (#3386)

  The compiler resolves a tag's namespace from its parent at build time; the `dynamic()` runtime path creates the element before it has a parent, so a tag that exists in both HTML and SVG (`a`, `script`, `style`, `title`) was always created as an HTML element — `<svg><Link href=…/></svg>` with `Link = dynamic(() => "a")` produced an HTML anchor inside the SVG tree. The instance can now say which one it means with the same attribute compiled JSX uses for the same purpose: `<Link xmlns="http://www.w3.org/2000/svg" href=…/>`. Like `is`, `xmlns` is read once, untracked, at creation (the DOM can't re-namespace a node) and then applied as an ordinary attribute, so a client-rendered element carries the same attribute the server serializes. Without `xmlns` the namespace is still inferred from the tag name. Hydration is unaffected: it claims the parser-namespaced node.

  Types: `xmlns` is now accepted on the four tags that exist in both HTML and SVG (`a`, `script`, `style`, `title`) in addition to the SVG/MathML attribute sets that already had it — those are the only tags where the attribute changes what gets created, and the compiler has honored `<a xmlns=…>` on them all along. Unambiguous HTML tags (`div`, `span`, …) still reject it. `dynamic()`'s tag-name components inherit it through their intrinsic attribute types. Also syncs `@solidjs/h`'s generated JSX types.

- 829f981: Fix `class` object values rejecting `undefined` at the type level. `ClassValue`'s record form was `Record<string, boolean>`, so `class={{ active: props.active }}` with an optional prop did not type-check, which 1.x `classList` allowed. The runtime already treats `undefined` as off.
- 4fba79d: Fold render/hydrate policy into the runtime implementations, drop the duplicate `mergeProps` re-export, keep JSX type sources in `packages/web/jsx/`, and colocate the SSR package entry at `src/index.server.ts`.
- 9e85a09: `h()` no longer writes to the caller's props object, so an element can be materialized again (a `Show` re-showing children whose own children are `h()` elements threw "Cannot set property children … which has only a getter"). An `h()` element returned from an accessor child is now created in the insert's tracking pass rather than re-created whenever its output changes (an accessor returning `h(Loading, …)` over async children never settled). A function `class` on a tag with static classes (`h("span.a", { class: () => … })`) keeps the static classes. `h(...)` with element/component arguments is typed as `HyperElement`, so `render(h(App), el)` — the documented root form, now corrected in the README — type-checks.
- 480f522: A getter `class` on a tag with static classes no longer throws "Invalid property descriptor". A component that forwards its props to a selector-class element (`props => h("button.btn", props)`) and is given a reactive `class` received it as a getter, and merging it with the static classes built a descriptor with both `get` and `value`. The getter is now read through the props object, so the merged class keeps the static classes and stays reactive.
- ad1ecc5: JSX typings: `$key?: string | number` is declared on intrinsic elements (`JSX.CustomAttributes`), the entity identity the frame morph matches keyed server elements by. Both compilers already handled it (SSR → `_key`, DOM strips it); TypeScript rejected it.
- b1646a5: update signals
- 4f67697: **Breaking:** only `on` followed by an uppercase letter (`onClick`, `onPointerDown`) is an event handler. Lowercase `on*` names (`onclick`, `onmouseover`) are plain attributes everywhere:
  - Both compilers compile `onclick={expr}` like any other attribute (`setAttribute`, reactive when `expr` is dynamic) instead of binding a delegated or native event, and SSR renders it as an escaped attribute instead of dropping it. A leftover 1.x `on:click={fn}` is likewise a plain namespaced attribute (it previously compiled to `addEventListener(":click", fn)`).
  - `@solidjs/web` `spread`/`assign` set lowercase `on*` keys as attributes, the server spread walk renders them, and `useHead` applies lowercase `on*` attributes (camelCase handler names stay skipped). `ssrAttribute` escapes a function value instead of interpolating its source raw.
  - `@solidjs/html` and `@solidjs/h` elements wrap a function passed to a lowercase `on*` in a getter like any other attribute; only `onXxx` and `ref` are exempt.
  - `@solidjs/html` components follow `@solidjs/h`'s rule: every zero-argument function prop, `onXxx` handlers and `ref` included, is a getter, so a component handler must declare its event argument (`onClick=${e => …}`).
  - New dev-only check `LOWERCASE_EVENT_ATTRIBUTE` (added to the `DiagnosticCode` union): warns once per attribute name when a function is set on a lowercase `on*` (or `on:`) attribute, naming the camelCase handler to use.

- a39415c: **Breaking:** all runtime packages are ESM only and declare `engines.node >= 22.12`.

  Every `.cjs` artifact, every `require` branch in the exports maps, and the `types-cjs/` declaration mirrors are gone. Node 22.12+ loads ESM through `require()` natively, so a CommonJS host resolves the same files through the same export conditions it always did (`browser`, `node`, `development`, `observe`, …) — there is one module graph per tier rather than two to keep in step. `main` now points at the ESM server entry.

  For consumers:
  - ESM apps, Vite, Vitest, Bun, Deno, workers: no change.
  - CommonJS Node apps: require Node 22.12 or later. `require("solid-js")` keeps working.
  - TypeScript CommonJS projects: use `module: "NodeNext"` (TS 5.8+), which type-checks `require()` of ESM packages; `module: "Node16"` will report TS1479.
  - Jest: needs Node 22.12+ for `require(esm)`; any preset that maps specifiers to `.cjs` paths (as `solid-jest` does for Solid 1.x) has nothing to map to and must be updated.

  `@solidjs/signals` drops its flat `dist/node*.cjs` builds; its ESM entries (`dist/prod/`, `dist/observe/`, `dist/dev.js`) are the only ones. `@solidjs/babel-plugin` and `@solidjs/compiler` (build-time tooling loaded by Babel/Node) are unchanged.

- 6fec663: Remove `on:` namespace event typings and document ref callbacks for native listener options.
- b8c4534: Use Solid-native names for internal development markers and experimental frame protocol identifiers.
- 07471da: Add typed preload links to the server asset pipeline.

  Static manifests can attach `preloads: PreloadLink[]`, resolver results can carry the same shape for framework integrations, and any integration can register a link with `registerAsset("preload", link)`. The runtime preserves `as`, MIME type, CORS mode, integrity, referrer policy, fetch priority, and media attributes across string, streaming, embedded-head, custom-sink, and frame renders.

  `lazy()` and `clientOnly()` forward resolver-provided preload links alongside their JS and CSS.

  `JSX.HTMLPreloadAs` and `JSX.HTMLFetchPriority` are now exported for reuse.

  Preload links are explicit: manifest `assets` are not preloaded automatically. Existing stylesheet and modulepreload APIs are unchanged.

  Development builds warn when font or fetch preloads omit `crossorigin`, because a different eventual request mode cannot reuse that preload.

  Frame clients also retain and consume every late root asset record instead of dropping earlier records that reuse the same transport key.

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
- 93fa11a: fix: `csstype` is declared by the packages whose published JSX types import it (#4922). `@solidjs/web` (#4923) and `@solidjs/h` now depend on it, and `solid-js`, whose types no longer use it, drops it.
- 7182195: Move frames, server-functions, and serialization implementations into their subpath folders. Bind `@solidjs/h` and `@solidjs/html` directly to `@solidjs/web` instead of taking a runtime argument.
- Updated dependencies [366c0eb]
- Updated dependencies [2c9fdd9]
- Updated dependencies [89a0531]
- Updated dependencies [ee73e05]
- Updated dependencies [475744c]
- Updated dependencies [5ab6c61]
- Updated dependencies [9b4dd76]
- Updated dependencies [bacfb34]
- Updated dependencies [32996e8]
- Updated dependencies [977b176]
- Updated dependencies [2a38f8a]
- Updated dependencies [f9a1e63]
- Updated dependencies [70d0da6]
- Updated dependencies [3d8a8a9]
- Updated dependencies [59dd11f]
- Updated dependencies [34c65b8]
- Updated dependencies [ce17c29]
- Updated dependencies [32163a9]
- Updated dependencies [bb51da6]
- Updated dependencies [b160a5f]
- Updated dependencies [2a0da2f]
- Updated dependencies [311cc4e]
- Updated dependencies [3cffd86]
- Updated dependencies [fd36d37]
- Updated dependencies [fd36d37]
- Updated dependencies [fd36d37]
- Updated dependencies [7c14e23]
- Updated dependencies [8d249c7]
- Updated dependencies [3878001]
- Updated dependencies [515ff56]
- Updated dependencies [1226381]
- Updated dependencies [ecb68a1]
- Updated dependencies [d4b10b5]
- Updated dependencies [7009adf]
- Updated dependencies [51392f3]
- Updated dependencies [5bef430]
- Updated dependencies [f5ad065]
- Updated dependencies [3c47d06]
- Updated dependencies [90d1a51]
- Updated dependencies [a40b6cd]
- Updated dependencies [cded919]
- Updated dependencies [adbdab3]
- Updated dependencies [153e80f]
- Updated dependencies [9b4dd76]
- Updated dependencies [685d597]
- Updated dependencies [5e46732]
- Updated dependencies [2eb6e00]
- Updated dependencies [617d195]
- Updated dependencies [54506e0]
- Updated dependencies [3ce08e9]
- Updated dependencies [ef2b02c]
- Updated dependencies [d826cd3]
- Updated dependencies [8c8b591]
- Updated dependencies [edb3e36]
- Updated dependencies [56918c6]
- Updated dependencies [fd36d37]
- Updated dependencies [fd36d37]
- Updated dependencies [02e0ebf]
- Updated dependencies [ec52360]
- Updated dependencies [f3accb3]
- Updated dependencies [61bb177]
- Updated dependencies [8923ac6]
- Updated dependencies [1212095]
- Updated dependencies [86cf504]
- Updated dependencies [a14c138]
- Updated dependencies [cdf4542]
- Updated dependencies [8506dbf]
- Updated dependencies [bd38a8f]
- Updated dependencies [6d2bdeb]
- Updated dependencies [76e9094]
- Updated dependencies [17b0bda]
- Updated dependencies [bd22ac8]
- Updated dependencies [721eb06]
- Updated dependencies [711b557]
- Updated dependencies [7599885]
- Updated dependencies [da50a36]
- Updated dependencies [6717d35]
- Updated dependencies [6c8c956]
- Updated dependencies [4a99c84]
- Updated dependencies [56c309c]
- Updated dependencies [83aa07c]
- Updated dependencies [c08e974]
- Updated dependencies [9e6c867]
- Updated dependencies [3bcce84]
- Updated dependencies [663031d]
- Updated dependencies [dd163c5]
- Updated dependencies [8fec5a3]
- Updated dependencies [5dd2949]
- Updated dependencies [a497d4b]
- Updated dependencies [96b615d]
- Updated dependencies [1d3ec5d]
- Updated dependencies [1d3ec5d]
- Updated dependencies [4afc662]
- Updated dependencies [d8d8c95]
- Updated dependencies [e999401]
- Updated dependencies [1af28a1]
- Updated dependencies [365f37d]
- Updated dependencies [d2a36f5]
- Updated dependencies [c452850]
- Updated dependencies [7302320]
- Updated dependencies [2f18c56]
- Updated dependencies [fbe5bef]
- Updated dependencies [292bdc5]
- Updated dependencies [c7c0ffb]
- Updated dependencies [53280e7]
- Updated dependencies [f5cf675]
- Updated dependencies [542ff6f]
- Updated dependencies [a964f03]
- Updated dependencies [6c7f186]
- Updated dependencies [0043643]
- Updated dependencies [c85b610]
- Updated dependencies [2f7dc84]
- Updated dependencies [a14c18b]
- Updated dependencies [38e2e72]
- Updated dependencies [3dbf12b]
- Updated dependencies [af97611]
- Updated dependencies [80970b7]
- Updated dependencies [372005f]
- Updated dependencies [0932c89]
- Updated dependencies [67bf03d]
- Updated dependencies [829f981]
- Updated dependencies [a360ad0]
- Updated dependencies [8710b78]
- Updated dependencies [817b4d1]
- Updated dependencies [929642b]
- Updated dependencies [ecfee20]
- Updated dependencies [bfc320c]
- Updated dependencies [285a717]
- Updated dependencies [30f9387]
- Updated dependencies [7d559bf]
- Updated dependencies [ad1ecc5]
- Updated dependencies [8f26066]
- Updated dependencies [3af4696]
- Updated dependencies [76cb1aa]
- Updated dependencies [3c357fb]
- Updated dependencies [8f11ea7]
- Updated dependencies [d0ca3a4]
- Updated dependencies [cf22713]
- Updated dependencies [dc7b5c2]
- Updated dependencies [919a081]
- Updated dependencies [fc6cbaf]
- Updated dependencies [469733e]
- Updated dependencies [43039c8]
- Updated dependencies [78523bf]
- Updated dependencies [e654a59]
- Updated dependencies [144801e]
- Updated dependencies [af4cfc8]
- Updated dependencies [cbf47d5]
- Updated dependencies [8187065]
- Updated dependencies [e9ae1d2]
- Updated dependencies [51f971b]
- Updated dependencies [137e5ec]
- Updated dependencies [b6a90f9]
- Updated dependencies [7f9bd7a]
- Updated dependencies [be7bcd2]
- Updated dependencies [6164667]
- Updated dependencies [a5d15f6]
- Updated dependencies [2c0a336]
- Updated dependencies [51a1a49]
- Updated dependencies [a8d56dc]
- Updated dependencies [08b4d1c]
- Updated dependencies [43570f8]
- Updated dependencies [c9b4f2a]
- Updated dependencies [be9a07a]
- Updated dependencies [848d25a]
- Updated dependencies [93adc02]
- Updated dependencies [e220cfa]
- Updated dependencies [19fa8b0]
- Updated dependencies [1a95943]
- Updated dependencies [5be07a8]
- Updated dependencies [a1a68a7]
- Updated dependencies [2922dbb]
- Updated dependencies [495db9c]
- Updated dependencies [1ad0be0]
- Updated dependencies [5b31076]
- Updated dependencies [7d985b6]
- Updated dependencies [1365d31]
- Updated dependencies [3b4db21]
- Updated dependencies [f41c6a4]
- Updated dependencies [8963843]
- Updated dependencies [98d35b9]
- Updated dependencies [084e621]
- Updated dependencies [b64071c]
- Updated dependencies [bbff5e0]
- Updated dependencies [43c537a]
- Updated dependencies [c21b0a4]
- Updated dependencies [8e148a8]
- Updated dependencies [8c48a2e]
- Updated dependencies [fd8b3df]
- Updated dependencies [b3586e8]
- Updated dependencies [8d34af1]
- Updated dependencies [f21e060]
- Updated dependencies [ded39d2]
- Updated dependencies [a429b44]
- Updated dependencies [62745f6]
- Updated dependencies [2645436]
- Updated dependencies [4fba79d]
- Updated dependencies [40b05e1]
- Updated dependencies [b57eb2e]
- Updated dependencies [1d3ec5d]
- Updated dependencies [06c7717]
- Updated dependencies [1d3ec5d]
- Updated dependencies [3c1d512]
- Updated dependencies [3c1d512]
- Updated dependencies [3c1d512]
- Updated dependencies [3c1d512]
- Updated dependencies [3c1d512]
- Updated dependencies [9d89df7]
- Updated dependencies [7233451]
- Updated dependencies [ad1ecc5]
- Updated dependencies [7233451]
- Updated dependencies [3c1d512]
- Updated dependencies [3c1d512]
- Updated dependencies [8092282]
- Updated dependencies [3c1d512]
- Updated dependencies [43039c8]
- Updated dependencies [1d3ec5d]
- Updated dependencies [8163bc3]
- Updated dependencies [9d89df7]
- Updated dependencies [1bcee91]
- Updated dependencies [47a217f]
- Updated dependencies [7233451]
- Updated dependencies [9cbdb85]
- Updated dependencies [b29ca0a]
- Updated dependencies [9d89df7]
- Updated dependencies [9d89df7]
- Updated dependencies [abe12fc]
- Updated dependencies [bcbe7e5]
- Updated dependencies [7ad2342]
- Updated dependencies [2722022]
- Updated dependencies [1d3ec5d]
- Updated dependencies [5bc0e5e]
- Updated dependencies [4533813]
- Updated dependencies [7233451]
- Updated dependencies [2aa9e86]
- Updated dependencies [3c1d512]
- Updated dependencies [f64fcfe]
- Updated dependencies [1b9ceb6]
- Updated dependencies [9c8930c]
- Updated dependencies [e4edd34]
- Updated dependencies [203ab1a]
- Updated dependencies [7233451]
- Updated dependencies [7233451]
- Updated dependencies [7233451]
- Updated dependencies [7233451]
- Updated dependencies [7233451]
- Updated dependencies [7233451]
- Updated dependencies [10b3f55]
- Updated dependencies [6c95f60]
- Updated dependencies [ad1ecc5]
- Updated dependencies [43039c8]
- Updated dependencies [3c7631a]
- Updated dependencies
- Updated dependencies [8b20c1a]
- Updated dependencies [7233451]
- Updated dependencies [7233451]
- Updated dependencies [7233451]
- Updated dependencies [1f3b5b4]
- Updated dependencies [ecdfc3a]
- Updated dependencies [2c9fdd9]
- Updated dependencies [fc5d079]
- Updated dependencies [5cee0f7]
- Updated dependencies [1d2d1e5]
- Updated dependencies [2320bc9]
- Updated dependencies [c927463]
- Updated dependencies [4ba1731]
- Updated dependencies [ccd9948]
- Updated dependencies [0271a9d]
- Updated dependencies [549f482]
- Updated dependencies [e5a4c8e]
- Updated dependencies [e0e4224]
- Updated dependencies [3154ed6]
- Updated dependencies [e44b2e4]
- Updated dependencies [01e80a6]
- Updated dependencies [d5fbfa3]
- Updated dependencies [3740fde]
- Updated dependencies [fe1eb68]
- Updated dependencies [fda29a4]
- Updated dependencies [be82cf3]
- Updated dependencies [fb4e637]
- Updated dependencies [b298154]
- Updated dependencies [803d269]
- Updated dependencies [4404f9f]
- Updated dependencies [8d249c7]
- Updated dependencies [ad1ecc5]
- Updated dependencies [6bb51c9]
- Updated dependencies [2f6d8cc]
- Updated dependencies [70d0da6]
- Updated dependencies [56ca647]
- Updated dependencies [fe3ab92]
- Updated dependencies [122797e]
- Updated dependencies [551ef0d]
- Updated dependencies [eb31c86]
- Updated dependencies [b1646a5]
- Updated dependencies [7742b28]
- Updated dependencies [0e0c043]
- Updated dependencies [54456c9]
- Updated dependencies [7742b28]
- Updated dependencies [0a49dd8]
- Updated dependencies [6232d18]
- Updated dependencies [347f242]
- Updated dependencies [c5da908]
- Updated dependencies [b972757]
- Updated dependencies [09e2d3b]
- Updated dependencies [9f64ca9]
- Updated dependencies [fe4bfa0]
- Updated dependencies [7742b28]
- Updated dependencies [02f87fe]
- Updated dependencies [7742b28]
- Updated dependencies [c50abb6]
- Updated dependencies [ec4483d]
- Updated dependencies [7742b28]
- Updated dependencies [8e2590e]
- Updated dependencies [5230666]
- Updated dependencies [6b6b4da]
- Updated dependencies [4f67697]
- Updated dependencies [b1b0667]
- Updated dependencies [899c2c4]
- Updated dependencies [7182195]
- Updated dependencies [2f01f23]
- Updated dependencies [8fbadfd]
- Updated dependencies [e1bf2af]
- Updated dependencies [5601848]
- Updated dependencies [653dd41]
- Updated dependencies [3173a14]
- Updated dependencies [e43e22f]
- Updated dependencies [5d75ed8]
- Updated dependencies [8d17083]
- Updated dependencies [dadeeeb]
- Updated dependencies [3c47d06]
- Updated dependencies [235173e]
- Updated dependencies [b8ac688]
- Updated dependencies [0bf5758]
- Updated dependencies [3ae9e92]
- Updated dependencies [644eaf3]
- Updated dependencies [1807f7f]
- Updated dependencies [328580f]
- Updated dependencies [384a631]
- Updated dependencies [8d249c7]
- Updated dependencies [57e3178]
- Updated dependencies [ff2ecf1]
- Updated dependencies [c0bc9ba]
- Updated dependencies [89a0531]
- Updated dependencies [8d249c7]
- Updated dependencies [8d249c7]
- Updated dependencies [8d249c7]
- Updated dependencies [8d249c7]
- Updated dependencies [8d249c7]
- Updated dependencies [8d249c7]
- Updated dependencies [8d249c7]
- Updated dependencies [8d249c7]
- Updated dependencies [8d249c7]
- Updated dependencies [8d249c7]
- Updated dependencies [e040dae]
- Updated dependencies [8d249c7]
- Updated dependencies [86ac6da]
- Updated dependencies [da6ed76]
- Updated dependencies [fd36d37]
- Updated dependencies [fd36d37]
- Updated dependencies [fd36d37]
- Updated dependencies [ed13427]
- Updated dependencies [fd36d37]
- Updated dependencies [fd36d37]
- Updated dependencies [757d1eb]
- Updated dependencies [8a44c9e]
- Updated dependencies [f675c66]
- Updated dependencies [b656418]
- Updated dependencies [4a1d997]
- Updated dependencies [5a05b21]
- Updated dependencies [246a491]
- Updated dependencies [06e45e8]
- Updated dependencies [90fcbd0]
- Updated dependencies [32b4294]
- Updated dependencies [ace227e]
- Updated dependencies [5f688a6]
- Updated dependencies [c2d4571]
- Updated dependencies [b73635b]
- Updated dependencies [8d249c7]
- Updated dependencies [e900893]
- Updated dependencies [1f9d41a]
- Updated dependencies [595b9e9]
- Updated dependencies [b7b17ab]
- Updated dependencies [a71e42e]
- Updated dependencies [218fe4a]
- Updated dependencies [dfb1812]
- Updated dependencies [b38d592]
- Updated dependencies [8e2446f]
- Updated dependencies [da59aea]
- Updated dependencies [006a115]
- Updated dependencies [e637272]
- Updated dependencies [74a11e3]
- Updated dependencies [9c917ea]
- Updated dependencies [7230c08]
- Updated dependencies [7f8ab2d]
- Updated dependencies [0b9d69a]
- Updated dependencies [ed6b605]
- Updated dependencies [6c9f8f4]
- Updated dependencies [3393fb6]
- Updated dependencies [3f36f77]
- Updated dependencies [f22d6e7]
- Updated dependencies [a39415c]
- Updated dependencies [6fec663]
- Updated dependencies [d601119]
- Updated dependencies [c66130d]
- Updated dependencies [dd53561]
- Updated dependencies [36db287]
- Updated dependencies [88ea86c]
- Updated dependencies [41fdf96]
- Updated dependencies [536dec5]
- Updated dependencies [8cfa272]
- Updated dependencies [8e2590e]
- Updated dependencies [49bed5c]
- Updated dependencies [687a993]
- Updated dependencies [ace227e]
- Updated dependencies [d2b50e9]
- Updated dependencies [777916a]
- Updated dependencies [8d249c7]
- Updated dependencies [c74106f]
- Updated dependencies [202acdd]
- Updated dependencies [f739ec3]
- Updated dependencies [0a2fcf0]
- Updated dependencies [84a94bc]
- Updated dependencies [4eb570e]
- Updated dependencies [43570f8]
- Updated dependencies [45ef757]
- Updated dependencies [b749474]
- Updated dependencies [4645cff]
- Updated dependencies [0f6a978]
- Updated dependencies [61a114c]
- Updated dependencies [11beaf4]
- Updated dependencies [234cfc9]
- Updated dependencies [8bd7a5b]
- Updated dependencies [80ff52e]
- Updated dependencies [0d8347a]
- Updated dependencies [7623ce1]
- Updated dependencies [9ac1481]
- Updated dependencies [56858e7]
- Updated dependencies [fb35efb]
- Updated dependencies [3e94215]
- Updated dependencies [b883323]
- Updated dependencies [ab0674c]
- Updated dependencies [9522945]
- Updated dependencies [e88e2de]
- Updated dependencies [45f6b5f]
- Updated dependencies [f4e490b]
- Updated dependencies [258c76a]
- Updated dependencies [79b96cf]
- Updated dependencies [fe4bfa0]
- Updated dependencies [0222d68]
- Updated dependencies [1d3ec5d]
- Updated dependencies [537faea]
- Updated dependencies [82b4e14]
- Updated dependencies [e6d64f6]
- Updated dependencies [af94f67]
- Updated dependencies [042b540]
- Updated dependencies [8d249c7]
- Updated dependencies [a61c929]
- Updated dependencies [8d249c7]
- Updated dependencies [839c05e]
- Updated dependencies [bed865a]
- Updated dependencies [be845cb]
- Updated dependencies [36039e2]
- Updated dependencies [d657df1]
- Updated dependencies [46db1cf]
- Updated dependencies [d31b3c6]
- Updated dependencies [21a5122]
- Updated dependencies [51de4f3]
- Updated dependencies [53ef0e6]
- Updated dependencies [a26ee62]
- Updated dependencies [43b5aaf]
- Updated dependencies [ee4963a]
- Updated dependencies [3d8a8a9]
- Updated dependencies [b8c4534]
- Updated dependencies [4e730a9]
- Updated dependencies [7f6332a]
- Updated dependencies [e10a4ba]
- Updated dependencies [a732d2b]
- Updated dependencies [6262453]
- Updated dependencies [40977c9]
- Updated dependencies [34287d8]
- Updated dependencies [098876d]
- Updated dependencies [22f942d]
- Updated dependencies [c8c5eb1]
- Updated dependencies [2656284]
- Updated dependencies [9338c00]
- Updated dependencies [eabc4c5]
- Updated dependencies [7742b28]
- Updated dependencies [7addcc6]
- Updated dependencies [6f77b1b]
- Updated dependencies [ad1ecc5]
- Updated dependencies [537e945]
- Updated dependencies [8d4a285]
- Updated dependencies [5c0d190]
- Updated dependencies [5ae39fc]
- Updated dependencies [f06f7b1]
- Updated dependencies [48f007e]
- Updated dependencies [ccfc7ea]
- Updated dependencies [ccfc7ea]
- Updated dependencies [a4e9d10]
- Updated dependencies [e8b0b15]
- Updated dependencies [8a6de0f]
- Updated dependencies [56eb192]
- Updated dependencies [c42fc3f]
- Updated dependencies [ca13ed1]
- Updated dependencies [e16371f]
- Updated dependencies [7b405e9]
- Updated dependencies [b3731b0]
- Updated dependencies [a4c833d]
- Updated dependencies [8268cfd]
- Updated dependencies [2a6567d]
- Updated dependencies [ab4c40c]
- Updated dependencies [a1ff286]
- Updated dependencies [c07edcb]
- Updated dependencies [07471da]
- Updated dependencies [6cca8b5]
- Updated dependencies [5ae39fc]
- Updated dependencies [f6a3540]
- Updated dependencies [8ca127d]
- Updated dependencies [93ea8a1]
- Updated dependencies [c3fa949]
- Updated dependencies [3ba6c86]
- Updated dependencies [ce60796]
- Updated dependencies [1c03436]
- Updated dependencies [3b97432]
- Updated dependencies [57194d8]
- Updated dependencies [8d3e093]
- Updated dependencies [433eae5]
- Updated dependencies [b7e4f16]
- Updated dependencies [39411bd]
- Updated dependencies [70a6180]
- Updated dependencies [7f5f902]
- Updated dependencies [bef6da9]
- Updated dependencies [0813a51]
- Updated dependencies [93fa11a]
- Updated dependencies [7233451]
- Updated dependencies [7182195]
- Updated dependencies [6b317b2]
- Updated dependencies [38a8b51]
- Updated dependencies [da5646b]
- Updated dependencies [b7701b5]
- Updated dependencies [adbdab3]
- Updated dependencies [234cfc9]
- Updated dependencies [0813a51]
- Updated dependencies [0813a51]
- Updated dependencies [57611e8]
- Updated dependencies [8d66ae5]
  - @solidjs/web@2.0.0

## 2.0.0-rc.23

### Patch Changes

- 93fa11a: fix: `csstype` is declared by the packages whose published JSX types import it (#4922). `@solidjs/web` (#4923) and `@solidjs/h` now depend on it, and `solid-js`, whose types no longer use it, drops it.
- Updated dependencies [cdf4542]
- Updated dependencies [7302320]
- Updated dependencies [6c7f186]
- Updated dependencies [eb31c86]
- Updated dependencies [0f6a978]
- Updated dependencies [bed865a]
- Updated dependencies [93fa11a]
- Updated dependencies [6b317b2]
  - @solidjs/web@2.0.0-rc.23

## 2.0.0-rc.22

### Patch Changes

- Updated dependencies [366c0eb]
- Updated dependencies [90d1a51]
- Updated dependencies [3ce08e9]
- Updated dependencies [1212095]
- Updated dependencies [8506dbf]
- Updated dependencies [bd38a8f]
- Updated dependencies [c927463]
- Updated dependencies [4ba1731]
- Updated dependencies [803d269]
- Updated dependencies [54456c9]
- Updated dependencies [c50abb6]
- Updated dependencies [f675c66]
- Updated dependencies [5a05b21]
- Updated dependencies [246a491]
- Updated dependencies [32b4294]
- Updated dependencies [218fe4a]
- Updated dependencies [dfb1812]
- Updated dependencies [b38d592]
- Updated dependencies [9c917ea]
- Updated dependencies [7230c08]
- Updated dependencies [c8c5eb1]
- Updated dependencies [eabc4c5]
- Updated dependencies [8a6de0f]
- Updated dependencies [7b405e9]
- Updated dependencies [b3731b0]
  - @solidjs/web@2.0.0-rc.22

## 2.0.0-rc.21

### Patch Changes

- 480f522: A getter `class` on a tag with static classes no longer throws "Invalid property descriptor". A component that forwards its props to a selector-class element (`props => h("button.btn", props)`) and is given a reactive `class` received it as a getter, and merging it with the static classes built a descriptor with both `get` and `value`. The getter is now read through the props object, so the merged class keeps the static classes and stays reactive.
- Updated dependencies [32163a9]
- Updated dependencies [bb51da6]
- Updated dependencies [3c47d06]
- Updated dependencies [61bb177]
- Updated dependencies [62745f6]
- Updated dependencies [551ef0d]
- Updated dependencies [6b6b4da]
- Updated dependencies [3c47d06]
- Updated dependencies [b656418]
- Updated dependencies [6262453]
- Updated dependencies [5ae39fc]
- Updated dependencies [ccfc7ea]
- Updated dependencies [ccfc7ea]
- Updated dependencies [5ae39fc]
- Updated dependencies [b7e4f16]
  - @solidjs/web@2.0.0-rc.21

## 2.0.0-rc.20

### Patch Changes

- Updated dependencies [122797e]
- Updated dependencies [56eb192]
  - @solidjs/web@2.0.0-rc.20

## 2.0.0-rc.19

### Patch Changes

- Updated dependencies [2c9fdd9]
- Updated dependencies [2a0da2f]
- Updated dependencies [76e9094]
- Updated dependencies [f5cf675]
- Updated dependencies [542ff6f]
- Updated dependencies [2f7dc84]
- Updated dependencies [2c9fdd9]
- Updated dependencies [e0e4224]
- Updated dependencies [b1b0667]
- Updated dependencies [5601848]
- Updated dependencies [88ea86c]
- Updated dependencies [4eb570e]
- Updated dependencies [e8b0b15]
  - @solidjs/web@2.0.0-rc.19

## 2.0.0-rc.18

### Patch Changes

- Updated dependencies [f5ad065]
- Updated dependencies [ec4483d]
- Updated dependencies [4645cff]
- Updated dependencies [b883323]
- Updated dependencies [a4e9d10]
  - @solidjs/web@2.0.0-rc.18

## 2.0.0-rc.17

### Patch Changes

- Updated dependencies [a40b6cd]
- Updated dependencies [9f64ca9]
- Updated dependencies [0222d68]
- Updated dependencies [ee4963a]
- Updated dependencies [5c0d190]
- Updated dependencies [6cca8b5]
  - @solidjs/web@2.0.0-rc.17

## 2.0.0-rc.16

### Patch Changes

- 86cf504: `data-*` attributes type-check in props objects (`ComponentProps<"div">`, `JSX.HTMLAttributes<T>`), not only in JSX: a template-literal index signature on `ElementAttributes` (#4082).
- Updated dependencies [3d8a8a9]
- Updated dependencies [3cffd86]
- Updated dependencies [86cf504]
- Updated dependencies [4a99c84]
- Updated dependencies [96b615d]
- Updated dependencies [8092282]
- Updated dependencies [8163bc3]
- Updated dependencies [1bcee91]
- Updated dependencies [47a217f]
- Updated dependencies [7ad2342]
- Updated dependencies [5bc0e5e]
- Updated dependencies [2aa9e86]
- Updated dependencies [9c8930c]
- Updated dependencies [e4edd34]
- Updated dependencies [10b3f55]
- Updated dependencies [1f3b5b4]
- Updated dependencies [ccd9948]
- Updated dependencies [fda29a4]
- Updated dependencies [0e0c043]
- Updated dependencies [0a49dd8]
- Updated dependencies [347f242]
- Updated dependencies [c5da908]
- Updated dependencies [b972757]
- Updated dependencies [8e2590e]
- Updated dependencies [8fbadfd]
- Updated dependencies [e1bf2af]
- Updated dependencies [e43e22f]
- Updated dependencies [8e2446f]
- Updated dependencies [7f8ab2d]
- Updated dependencies [3f36f77]
- Updated dependencies [8e2590e]
- Updated dependencies [8bd7a5b]
- Updated dependencies [9ac1481]
- Updated dependencies [3e94215]
- Updated dependencies [a61c929]
- Updated dependencies [36039e2]
- Updated dependencies [46db1cf]
- Updated dependencies [3d8a8a9]
- Updated dependencies [8d4a285]
- Updated dependencies [8268cfd]
  - @solidjs/web@2.0.0-rc.16

## 2.0.0-rc.15

### Patch Changes

- a497d4b: Remove `state`, `noscroll`, `replace`, and `preload` from core anchor JSX types. They are not standard `<a>` attributes; a routing integration declares them by augmenting `AnchorHTMLAttributes`. `link` stays — it is the shared explicit-links opt-in, and the SSR claim bag already copies that name. Media and webview `preload` attributes are unchanged. Types only.
- Updated dependencies [617d195]
- Updated dependencies [56c309c]
- Updated dependencies [a497d4b]
- Updated dependencies [4afc662]
- Updated dependencies [a14c18b]
- Updated dependencies [372005f]
- Updated dependencies [469733e]
- Updated dependencies [43570f8]
- Updated dependencies [1365d31]
- Updated dependencies [06c7717]
- Updated dependencies [abe12fc]
- Updated dependencies [f64fcfe]
- Updated dependencies [e5a4c8e]
- Updated dependencies [6232d18]
- Updated dependencies [3173a14]
- Updated dependencies [5d75ed8]
- Updated dependencies [86ac6da]
- Updated dependencies [c2d4571]
- Updated dependencies [49bed5c]
- Updated dependencies [43570f8]
- Updated dependencies [b749474]
- Updated dependencies [234cfc9]
- Updated dependencies [be845cb]
- Updated dependencies [a26ee62]
- Updated dependencies [22f942d]
- Updated dependencies [39411bd]
- Updated dependencies [234cfc9]
  - @solidjs/web@2.0.0-rc.15

## 2.0.0-rc.14

### Patch Changes

- ecb68a1: Binding slots: the fill runs once per occurrence, untracked, under the occurrence's owner — as a component body and a template-slot fill do. State created in the fill lives as long as the occurrence; a top-level read is a one-time read (dev: `STRICT_READ_UNTRACKED`, naming the fill); getters are the reactive form. Handlers and refs are read once when an element binds and go through `assign`, so events delegate, tuples bind and interactions wrap as in client JSX. On the server an array at a handler position is a dev finding (reason `tuple`) instead of being flattened; only `ref` merges arrays. Template-slot fills are untracked on every render path and carry the same labelled warning.

  Breaking: `AttributeSlot` is renamed `BindingSlot`, with no alias, and its return is constrained (`SlotOutput<J>` / `SlotError<M>`, both exported) so an array, DOM node, function, async value or `$`-prefixed key is a type error on both sides. The diagnostic code `ATTRIBUTE_SLOT_POSITION` is renamed `BINDING_SLOT_POSITION`. The fill-shape finding also names async values.

- 9e85a09: `h()` no longer writes to the caller's props object, so an element can be materialized again (a `Show` re-showing children whose own children are `h()` elements threw "Cannot set property children … which has only a getter"). An `h()` element returned from an accessor child is now created in the insert's tracking pass rather than re-created whenever its output changes (an accessor returning `h(Loading, …)` over async children never settled). A function `class` on a tag with static classes (`h("span.a", { class: () => … })`) keeps the static classes. `h(...)` with element/component arguments is typed as `HyperElement`, so `render(h(App), el)` — the documented root form, now corrected in the README — type-checks.
- 4f67697: **Breaking:** only `on` followed by an uppercase letter (`onClick`, `onPointerDown`) is an event handler. Lowercase `on*` names (`onclick`, `onmouseover`) are plain attributes everywhere:
  - Both compilers compile `onclick={expr}` like any other attribute (`setAttribute`, reactive when `expr` is dynamic) instead of binding a delegated or native event, and SSR renders it as an escaped attribute instead of dropping it. A leftover 1.x `on:click={fn}` is likewise a plain namespaced attribute (it previously compiled to `addEventListener(":click", fn)`).
  - `@solidjs/web` `spread`/`assign` set lowercase `on*` keys as attributes, the server spread walk renders them, and `useHead` applies lowercase `on*` attributes (camelCase handler names stay skipped). `ssrAttribute` escapes a function value instead of interpolating its source raw.
  - `@solidjs/html` and `@solidjs/h` elements wrap a function passed to a lowercase `on*` in a getter like any other attribute; only `onXxx` and `ref` are exempt.
  - `@solidjs/html` components follow `@solidjs/h`'s rule: every zero-argument function prop, `onXxx` handlers and `ref` included, is a getter, so a component handler must declare its event argument (`onClick=${e => …}`).
  - New dev-only check `LOWERCASE_EVENT_ATTRIBUTE` (added to the `DiagnosticCode` union): warns once per attribute name when a function is set on a lowercase `on*` (or `on:`) attribute, naming the camelCase handler to use.

- Updated dependencies [ecb68a1]
- Updated dependencies [d4b10b5]
- Updated dependencies [2eb6e00]
- Updated dependencies [721eb06]
- Updated dependencies [365f37d]
- Updated dependencies [98d35b9]
- Updated dependencies [b57eb2e]
- Updated dependencies [3c1d512]
- Updated dependencies [3c1d512]
- Updated dependencies [3c1d512]
- Updated dependencies [3c1d512]
- Updated dependencies [3c1d512]
- Updated dependencies [9d89df7]
- Updated dependencies [7233451]
- Updated dependencies [7233451]
- Updated dependencies [3c1d512]
- Updated dependencies [3c1d512]
- Updated dependencies [3c1d512]
- Updated dependencies [9d89df7]
- Updated dependencies [7233451]
- Updated dependencies [9d89df7]
- Updated dependencies [9d89df7]
- Updated dependencies [7233451]
- Updated dependencies [3c1d512]
- Updated dependencies [1b9ceb6]
- Updated dependencies [203ab1a]
- Updated dependencies [7233451]
- Updated dependencies [7233451]
- Updated dependencies [7233451]
- Updated dependencies [7233451]
- Updated dependencies [7233451]
- Updated dependencies [7233451]
- Updated dependencies [3c7631a]
- Updated dependencies [7233451]
- Updated dependencies [7233451]
- Updated dependencies [7233451]
- Updated dependencies [e44b2e4]
- Updated dependencies [01e80a6]
- Updated dependencies [be82cf3]
- Updated dependencies [4f67697]
- Updated dependencies [41fdf96]
- Updated dependencies [53ef0e6]
- Updated dependencies [2656284]
- Updated dependencies [9338c00]
- Updated dependencies [7addcc6]
- Updated dependencies [6f77b1b]
- Updated dependencies [537e945]
- Updated dependencies [7233451]
- Updated dependencies [8d66ae5]
  - @solidjs/web@2.0.0-rc.14

## 2.0.0-rc.13

### Patch Changes

- Updated dependencies [1f9d41a]
  - @solidjs/web@2.0.0-rc.13

## 2.0.0-rc.12

### Patch Changes

- 829f981: Fix `class` object values rejecting `undefined` at the type level. `ClassValue`'s record form was `Record<string, boolean>`, so `class={{ active: props.active }}` with an optional prop did not type-check, which 1.x `classList` allowed. The runtime already treats `undefined` as off.
- ad1ecc5: JSX typings: `$key?: string | number` is declared on intrinsic elements (`JSX.CustomAttributes`), the entity identity the frame morph matches keyed server elements by. Both compilers already handled it (SSR → `_key`, DOM strips it); TypeScript rejected it.
- Updated dependencies [5bef430]
- Updated dependencies [829f981]
- Updated dependencies [ad1ecc5]
- Updated dependencies [cbf47d5]
- Updated dependencies [7f9bd7a]
- Updated dependencies [51a1a49]
- Updated dependencies [1ad0be0]
- Updated dependencies [ad1ecc5]
- Updated dependencies [ad1ecc5]
- Updated dependencies [fe1eb68]
- Updated dependencies [fb4e637]
- Updated dependencies [ad1ecc5]
- Updated dependencies [0bf5758]
- Updated dependencies [644eaf3]
- Updated dependencies [e040dae]
- Updated dependencies [ad1ecc5]
  - @solidjs/web@2.0.0-rc.12

## 2.0.0-rc.11

### Patch Changes

- @solidjs/web@2.0.0-rc.11

## 2.0.0-rc.10

### Patch Changes

- ce17c29: Type the anchor's scroll opt-out as `noscroll`, not `noScroll` (solidjs/solid-router#605). The client-navigation contract on plain `<a>` elements is spelled lowercase — `link`, `state`, `replace`, `preload` — like every other HTML attribute in these types (`novalidate`, `autofocus`, `crossorigin`), and the router documents and reads the lowercase form (`a.hasAttribute("noscroll")`); `noScroll` was the one camelCase outlier, so the spelling the router README shows was a type error. Runtime is unchanged: `setAttribute` and the HTML parser already lowercase the name, so existing `<a noScroll>` markup keeps working and only needs the spelling updated to type-check.
- Updated dependencies [ce17c29]
- Updated dependencies [fd36d37]
- Updated dependencies [fd36d37]
- Updated dependencies [fd36d37]
- Updated dependencies [5e46732]
- Updated dependencies [56918c6]
- Updated dependencies [fd36d37]
- Updated dependencies [fd36d37]
- Updated dependencies [7599885]
- Updated dependencies [6717d35]
- Updated dependencies [663031d]
- Updated dependencies [1d3ec5d]
- Updated dependencies [1d3ec5d]
- Updated dependencies [a360ad0]
- Updated dependencies [bfc320c]
- Updated dependencies [3af4696]
- Updated dependencies [cf22713]
- Updated dependencies [78523bf]
- Updated dependencies [495db9c]
- Updated dependencies [f41c6a4]
- Updated dependencies [fd8b3df]
- Updated dependencies [1d3ec5d]
- Updated dependencies [1d3ec5d]
- Updated dependencies [1d3ec5d]
- Updated dependencies [1d3ec5d]
- Updated dependencies [7742b28]
- Updated dependencies [7742b28]
- Updated dependencies [7742b28]
- Updated dependencies [7742b28]
- Updated dependencies [7742b28]
- Updated dependencies [235173e]
- Updated dependencies [b8ac688]
- Updated dependencies [384a631]
- Updated dependencies [fd36d37]
- Updated dependencies [fd36d37]
- Updated dependencies [fd36d37]
- Updated dependencies [ed13427]
- Updated dependencies [fd36d37]
- Updated dependencies [fd36d37]
- Updated dependencies [757d1eb]
- Updated dependencies [dd53561]
- Updated dependencies [777916a]
- Updated dependencies [fb35efb]
- Updated dependencies [1d3ec5d]
- Updated dependencies [e10a4ba]
- Updated dependencies [7742b28]
- Updated dependencies [b7701b5]
  - @solidjs/web@2.0.0-rc.10

## 2.0.0-rc.9

### Patch Changes

- c452850: `dynamic()` / `Dynamic` with a tag-name source honor an `xmlns` prop when creating the element (#3386)

  The compiler resolves a tag's namespace from its parent at build time; the `dynamic()` runtime path creates the element before it has a parent, so a tag that exists in both HTML and SVG (`a`, `script`, `style`, `title`) was always created as an HTML element — `<svg><Link href=…/></svg>` with `Link = dynamic(() => "a")` produced an HTML anchor inside the SVG tree. The instance can now say which one it means with the same attribute compiled JSX uses for the same purpose: `<Link xmlns="http://www.w3.org/2000/svg" href=…/>`. Like `is`, `xmlns` is read once, untracked, at creation (the DOM can't re-namespace a node) and then applied as an ordinary attribute, so a client-rendered element carries the same attribute the server serializes. Without `xmlns` the namespace is still inferred from the tag name. Hydration is unaffected: it claims the parser-namespaced node.

  Types: `xmlns` is now accepted on the four tags that exist in both HTML and SVG (`a`, `script`, `style`, `title`) in addition to the SVG/MathML attribute sets that already had it — those are the only tags where the attribute changes what gets created, and the compiler has honored `<a xmlns=…>` on them all along. Unambiguous HTML tags (`div`, `span`, …) still reject it. `dynamic()`'s tag-name components inherit it through their intrinsic attribute types. Also syncs `@solidjs/h`'s generated JSX types.

- Updated dependencies [d826cd3]
- Updated dependencies [6d2bdeb]
- Updated dependencies [17b0bda]
- Updated dependencies [1af28a1]
- Updated dependencies [d2a36f5]
- Updated dependencies [c452850]
- Updated dependencies [53280e7]
- Updated dependencies [5b31076]
- Updated dependencies [084e621]
- Updated dependencies [a429b44]
- Updated dependencies [549f482]
- Updated dependencies [3154ed6]
- Updated dependencies [b298154]
- Updated dependencies [899c2c4]
- Updated dependencies [3ae9e92]
- Updated dependencies [328580f]
- Updated dependencies [da6ed76]
- Updated dependencies [5f688a6]
- Updated dependencies [c66130d]
- Updated dependencies [36db287]
- Updated dependencies [61a114c]
- Updated dependencies [0d8347a]
- Updated dependencies [7623ce1]
- Updated dependencies [56858e7]
- Updated dependencies [537faea]
- Updated dependencies [af94f67]
- Updated dependencies [042b540]
- Updated dependencies [7f6332a]
- Updated dependencies [a732d2b]
- Updated dependencies [40977c9]
- Updated dependencies [34287d8]
- Updated dependencies [48f007e]
- Updated dependencies [7f5f902]
  - @solidjs/web@2.0.0-rc.9

## 2.0.0-rc.8

### Patch Changes

- a39415c: **Breaking:** all runtime packages are ESM only and declare `engines.node >= 22.12`.

  Every `.cjs` artifact, every `require` branch in the exports maps, and the `types-cjs/` declaration mirrors are gone. Node 22.12+ loads ESM through `require()` natively, so a CommonJS host resolves the same files through the same export conditions it always did (`browser`, `node`, `development`, `observe`, …) — there is one module graph per tier rather than two to keep in step. `main` now points at the ESM server entry.

  For consumers:
  - ESM apps, Vite, Vitest, Bun, Deno, workers: no change.
  - CommonJS Node apps: require Node 22.12 or later. `require("solid-js")` keeps working.
  - TypeScript CommonJS projects: use `module: "NodeNext"` (TS 5.8+), which type-checks `require()` of ESM packages; `module: "Node16"` will report TS1479.
  - Jest: needs Node 22.12+ for `require(esm)`; any preset that maps specifiers to `.cjs` paths (as `solid-jest` does for Solid 1.x) has nothing to map to and must be updated.

  `@solidjs/signals` drops its flat `dist/node*.cjs` builds; its ESM entries (`dist/prod/`, `dist/observe/`, `dist/dev.js`) are the only ones. `@solidjs/babel-plugin` and `@solidjs/compiler` (build-time tooling loaded by Babel/Node) are unchanged.

- Updated dependencies [711b557]
- Updated dependencies [9e6c867]
- Updated dependencies [7d985b6]
- Updated dependencies [3b4db21]
- Updated dependencies [ded39d2]
- Updated dependencies [fe3ab92]
- Updated dependencies [1807f7f]
- Updated dependencies [a71e42e]
- Updated dependencies [a39415c]
- Updated dependencies [8cfa272]
- Updated dependencies [839c05e]
- Updated dependencies [4e730a9]
- Updated dependencies [ab4c40c]
  - @solidjs/web@2.0.0-rc.8

## 2.0.0-rc.7

### Patch Changes

- Updated dependencies [7c14e23]
- Updated dependencies [1226381]
- Updated dependencies [7009adf]
- Updated dependencies [ef2b02c]
- Updated dependencies [a14c138]
- Updated dependencies [bd22ac8]
- Updated dependencies [6c8c956]
- Updated dependencies [c08e974]
- Updated dependencies [fbe5bef]
- Updated dependencies [292bdc5]
- Updated dependencies [285a717]
- Updated dependencies [8f11ea7]
- Updated dependencies [d0ca3a4]
- Updated dependencies [b6a90f9]
- Updated dependencies [6164667]
- Updated dependencies [b64071c]
- Updated dependencies [b3586e8]
- Updated dependencies [f21e060]
- Updated dependencies [ecdfc3a]
- Updated dependencies [5cee0f7]
- Updated dependencies [6bb51c9]
- Updated dependencies [ff2ecf1]
- Updated dependencies [c0bc9ba]
- Updated dependencies [ace227e]
- Updated dependencies [b7b17ab]
- Updated dependencies [ed6b605]
- Updated dependencies [6c9f8f4]
- Updated dependencies [3393fb6]
- Updated dependencies [d601119]
- Updated dependencies [ace227e]
- Updated dependencies [d2b50e9]
- Updated dependencies [84a94bc]
- Updated dependencies [80ff52e]
- Updated dependencies [a1ff286]
  - @solidjs/web@2.0.0-rc.7

## 2.0.0-rc.6

### Patch Changes

- Updated dependencies [ee73e05]
- Updated dependencies [c7c0ffb]
- Updated dependencies [a964f03]
- Updated dependencies [67bf03d]
- Updated dependencies [7d559bf]
- Updated dependencies [8f26066]
- Updated dependencies [3c357fb]
- Updated dependencies [e220cfa]
- Updated dependencies [a1a68a7]
- Updated dependencies [bbff5e0]
- Updated dependencies [c21b0a4]
- Updated dependencies [d5fbfa3]
- Updated dependencies [57e3178]
- Updated dependencies [b73635b]
- Updated dependencies [74a11e3]
- Updated dependencies [f22d6e7]
- Updated dependencies [0a2fcf0]
- Updated dependencies [f4e490b]
- Updated dependencies [c42fc3f]
- Updated dependencies [ca13ed1]
- Updated dependencies [2a6567d]
- Updated dependencies [70a6180]
  - @solidjs/web@2.0.0-rc.6

## 2.0.0-rc.5

### Patch Changes

- 5ab6c61: Add the `selectedcontent` HTML element to the JSX intrinsic element types.
- 07471da: Add typed preload links to the server asset pipeline.

  Static manifests can attach `preloads: PreloadLink[]`, resolver results can carry the same shape for framework integrations, and any integration can register a link with `registerAsset("preload", link)`. The runtime preserves `as`, MIME type, CORS mode, integrity, referrer policy, fetch priority, and media attributes across string, streaming, embedded-head, custom-sink, and frame renders.

  `lazy()` and `clientOnly()` forward resolver-provided preload links alongside their JS and CSS.

  `JSX.HTMLPreloadAs` and `JSX.HTMLFetchPriority` are now exported for reuse.

  Preload links are explicit: manifest `assets` are not preloaded automatically. Existing stylesheet and modulepreload APIs are unchanged.

  Development builds warn when font or fetch preloads omit `crossorigin`, because a different eventual request mode cannot reuse that preload.

  Frame clients also retain and consume every late root asset record instead of dropping earlier records that reuse the same transport key.

- Updated dependencies [5ab6c61]
- Updated dependencies [bacfb34]
- Updated dependencies [51392f3]
- Updated dependencies [02e0ebf]
- Updated dependencies [ec52360]
- Updated dependencies [da50a36]
- Updated dependencies [2f18c56]
- Updated dependencies [0932c89]
- Updated dependencies [817b4d1]
- Updated dependencies [929642b]
- Updated dependencies [ecfee20]
- Updated dependencies [30f9387]
- Updated dependencies [af4cfc8]
- Updated dependencies [be7bcd2]
- Updated dependencies [08b4d1c]
- Updated dependencies [93adc02]
- Updated dependencies [19fa8b0]
- Updated dependencies [1a95943]
- Updated dependencies [5be07a8]
- Updated dependencies [8963843]
- Updated dependencies [8d34af1]
- Updated dependencies [fc5d079]
- Updated dependencies [1d2d1e5]
- Updated dependencies [2320bc9]
- Updated dependencies [2f6d8cc]
- Updated dependencies [fe4bfa0]
- Updated dependencies [02f87fe]
- Updated dependencies [5230666]
- Updated dependencies [653dd41]
- Updated dependencies [8d17083]
- Updated dependencies [006a115]
- Updated dependencies [e637272]
- Updated dependencies [0b9d69a]
- Updated dependencies [f739ec3]
- Updated dependencies [9522945]
- Updated dependencies [45f6b5f]
- Updated dependencies [fe4bfa0]
- Updated dependencies [21a5122]
- Updated dependencies [f06f7b1]
- Updated dependencies [07471da]
  - @solidjs/web@2.0.0-rc.5

## 2.0.0-rc.4

### Patch Changes

- Updated dependencies [475744c]
- Updated dependencies [8d249c7]
- Updated dependencies [54506e0]
- Updated dependencies [0043643]
- Updated dependencies [c9b4f2a]
- Updated dependencies [8c48a2e]
- Updated dependencies [8d249c7]
- Updated dependencies [2f01f23]
- Updated dependencies [8d249c7]
- Updated dependencies [8d249c7]
- Updated dependencies [8d249c7]
- Updated dependencies [8d249c7]
- Updated dependencies [8d249c7]
- Updated dependencies [8d249c7]
- Updated dependencies [8d249c7]
- Updated dependencies [8d249c7]
- Updated dependencies [8d249c7]
- Updated dependencies [8d249c7]
- Updated dependencies [8d249c7]
- Updated dependencies [8d249c7]
- Updated dependencies [8d249c7]
- Updated dependencies [8d249c7]
- Updated dependencies [258c76a]
- Updated dependencies [79b96cf]
- Updated dependencies [82b4e14]
- Updated dependencies [8d249c7]
- Updated dependencies [8d249c7]
- Updated dependencies [c07edcb]
  - @solidjs/web@2.0.0-rc.4

## 2.0.0-rc.3

### Minor Changes

- 89a0531: Absorb the 0.50 expressions snapshot into this repo: lift compilers as `@solidjs/babel-plugin` and `@solidjs/compiler`, dump runtimes into `@solidjs/web` / `h` / `html` / `universal`. Origin: ryansolid/dom-expressions@e97e4290 (0.50.0-next.44).
- 89a0531: Collapse the expressions dump: drop the rxcore seam, flatten runtimes into package `src/`, delete `babel-preset-solid`, and publish compiler natives as `@solidjs/compiler-*`.

### Patch Changes

- 4fba79d: Fold render/hydrate policy into the runtime implementations, drop the duplicate `mergeProps` re-export, keep JSX type sources in `packages/web/jsx/`, and colocate the SSR package entry at `src/index.server.ts`.
- b8c4534: Use Solid-native names for internal development markers and experimental frame protocol identifiers.
- 7182195: Move frames, server-functions, and serialization implementations into their subpath folders. Bind `@solidjs/h` and `@solidjs/html` directly to `@solidjs/web` instead of taking a runtime argument.
- Updated dependencies [89a0531]
- Updated dependencies [8710b78]
- Updated dependencies [e9ae1d2]
- Updated dependencies [848d25a]
- Updated dependencies [4fba79d]
- Updated dependencies [7182195]
- Updated dependencies [89a0531]
- Updated dependencies [da59aea]
- Updated dependencies [b8c4534]
- Updated dependencies [7182195]
  - @solidjs/web@2.0.0-rc.3

## 2.0.0-rc.2

### Patch Changes

- Updated dependencies [3878001]
- Updated dependencies [515ff56]
- Updated dependencies [3dbf12b]
- Updated dependencies [8a44c9e]
- Updated dependencies [e900893]
- Updated dependencies [ab0674c]
- Updated dependencies [e6d64f6]
  - @solidjs/web@2.0.0-rc.2

## 2.0.0-rc.1

### Patch Changes

- Updated dependencies [8fec5a3]
- Updated dependencies [56ca647]
  - @solidjs/web@2.0.0-rc.1

## 2.0.0-rc.0

### Patch Changes

- @solidjs/web@2.0.0-rc.0

## 2.0.0-beta.34

### Patch Changes

- Updated dependencies [57194d8]
  - @solidjs/web@2.0.0-beta.34

## 2.0.0-beta.33

### Patch Changes

- Updated dependencies [f3accb3]
- Updated dependencies [8923ac6]
- Updated dependencies [3bcce84]
- Updated dependencies [dd163c5]
- Updated dependencies [a8d56dc]
- Updated dependencies [2722022]
- Updated dependencies [3740fde]
- Updated dependencies [09e2d3b]
- Updated dependencies [536dec5]
- Updated dependencies [45ef757]
- Updated dependencies [3b97432]
- Updated dependencies [38a8b51]
- Updated dependencies [da5646b]
- Updated dependencies [57611e8]
  - @solidjs/web@2.0.0-beta.33

## 2.0.0-beta.32

### Patch Changes

- Updated dependencies [b160a5f]
- Updated dependencies [311cc4e]
- Updated dependencies [e999401]
- Updated dependencies [c85b610]
- Updated dependencies [af97611]
- Updated dependencies [80970b7]
- Updated dependencies [dc7b5c2]
- Updated dependencies [8e148a8]
- Updated dependencies [595b9e9]
- Updated dependencies [687a993]
- Updated dependencies [202acdd]
- Updated dependencies [d657df1]
- Updated dependencies [43b5aaf]
- Updated dependencies [1c03436]
- Updated dependencies [bef6da9]
- Updated dependencies [0813a51]
- Updated dependencies [0813a51]
- Updated dependencies [0813a51]
  - @solidjs/web@2.0.0-beta.32

## 2.0.0-beta.31

### Patch Changes

- Updated dependencies [977b176]
- Updated dependencies [70d0da6]
- Updated dependencies [edb3e36]
- Updated dependencies [38e2e72]
- Updated dependencies [40b05e1]
- Updated dependencies [bcbe7e5]
- Updated dependencies [70d0da6]
- Updated dependencies [3ba6c86]
- Updated dependencies [ce60796]
  - @solidjs/web@2.0.0-beta.31

## 2.0.0-beta.30

### Patch Changes

- c3fa949: Update dom-expressions to 0.50.0-next.35. Pulls in: live slot props (args changes rebind the mounted slot instead of re-creating it), call-site handoff for dynamic's live mount when a server component changes arguments, streamed-fragment reveals routed through the runtime reveal policy (`_$HY.f`) so late-arriving fragments are held for their claimant instead of discarded, and the morph fix that restores displaced slot ranges into wholesale-inserted parents (regrown list rows no longer render blank after clearing a search).
- Updated dependencies [8c8b591]
- Updated dependencies [51f971b]
- Updated dependencies [9cbdb85]
- Updated dependencies [4533813]
- Updated dependencies
- Updated dependencies [c3fa949]
  - @solidjs/web@2.0.0-beta.30

## 2.0.0-beta.29

### Patch Changes

- 93ea8a1: Update dom-expressions to 0.50.0-next.34. Pulls in: single-flight for frames (`frameTransformFlightResult`, flight codec, per-frame versioning and outcome chunks), per-args boundary identity with host retention so cached server-component calls re-materialize instantly and never collide across argument sets, the server-component context barrier hook, keyed slot ranges relocating correctly across parents during morphs, a frame-client size pass, and the typed `transformFlightResult` seam.
- Updated dependencies [43039c8]
- Updated dependencies [43039c8]
- Updated dependencies [43039c8]
- Updated dependencies [0271a9d]
- Updated dependencies [11beaf4]
- Updated dependencies [93ea8a1]
  - @solidjs/web@2.0.0-beta.29

## 2.0.0-beta.28

### Patch Changes

- Updated dependencies [8b20c1a]
- Updated dependencies
  - @solidjs/web@2.0.0-beta.28

## 2.0.0-beta.27

### Patch Changes

- Updated dependencies [2a38f8a]
- Updated dependencies [76cb1aa]
- Updated dependencies [919a081]
- Updated dependencies [137e5ec]
  - @solidjs/web@2.0.0-beta.27

## 2.0.0-beta.26

### Patch Changes

- Updated dependencies [685d597]
- Updated dependencies [144801e]
- Updated dependencies [b29ca0a]
  - @solidjs/web@2.0.0-beta.26

## 2.0.0-beta.25

### Patch Changes

- Updated dependencies [fc6cbaf]
- Updated dependencies [e654a59]
  - @solidjs/web@2.0.0-beta.25

## 2.0.0-beta.24

### Patch Changes

- Updated dependencies [f9a1e63]
  - @solidjs/web@2.0.0-beta.24

## 2.0.0-beta.23

### Patch Changes

- Updated dependencies [6c95f60]
  - @solidjs/web@2.0.0-beta.23

## 2.0.0-beta.22

### Patch Changes

- @solidjs/web@2.0.0-beta.22

## 2.0.0-beta.21

### Patch Changes

- Updated dependencies [e88e2de]
- Updated dependencies [51de4f3]
  - @solidjs/web@2.0.0-beta.21

## 2.0.0-beta.20

### Patch Changes

- @solidjs/web@2.0.0-beta.20

## 2.0.0-beta.19

### Patch Changes

- Updated dependencies [32996e8]
- Updated dependencies [cded919]
  - @solidjs/web@2.0.0-beta.19

## 2.0.0-beta.18

### Patch Changes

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
- Updated dependencies [9b4dd76]
- Updated dependencies [9b4dd76]
- Updated dependencies [43c537a]
- Updated dependencies [4a1d997]
- Updated dependencies [8ca127d]
  - @solidjs/web@2.0.0-beta.18

## 2.0.0-beta.17

### Patch Changes

- @solidjs/web@2.0.0-beta.17

## 2.0.0-beta.16

### Patch Changes

- 5dd2949: Update dom-expressions to 0.50.0-next.15 under the new `@dom-expressions` npm scope (`@dom-expressions/runtime`, `@dom-expressions/babel-plugin-jsx`, `@dom-expressions/hyperscript`, `@dom-expressions/tagged-jsx`). Includes the upstream fix where awaited `renderToStream` now waits out blocked root holes (#2779) and the server `mergeProps` sourcing fix (#2815). `@solidjs/html`'s runtime shim follows the upstream SLD → Tagged JSX rename (`createTaggedJSXRuntime` / `TaggedJSXInstance`).
- f6a3540: Update dom-expressions to 0.50.0-next.16. Pulls in: per-slot insertion markers so adjacent expression slots no longer destroy nodes migrating between them (#2830), delegated events reaching outer roots across nested render roots (#2832), recovery from module preload failures during hydration plus manifest asset URL normalization (#2817), non-destructive style object diffing with explicit-undefined removal (#2828), preserved JS value semantics for wrapped `&&` conditions, and the hole id scope hydration fixes (#2801).
- Updated dependencies [5dd2949]
- Updated dependencies [be9a07a]
- Updated dependencies [06e45e8]
- Updated dependencies [098876d]
- Updated dependencies [f6a3540]
  - @solidjs/web@2.0.0-beta.16

## 2.0.0-beta.15

### Patch Changes

- Updated dependencies [a5d15f6]
- Updated dependencies [2c0a336]
  - @solidjs/web@2.0.0-beta.15

## 2.0.0-beta.14

### Patch Changes

- Updated dependencies [adbdab3]
- Updated dependencies [153e80f]
- Updated dependencies [adbdab3]
  - @solidjs/web@2.0.0-beta.14

## 2.0.0-beta.13

### Patch Changes

- 6fec663: Remove `on:` namespace event typings and document ref callbacks for native listener options.
- Updated dependencies [4404f9f]
- Updated dependencies [6fec663]
  - @solidjs/web@2.0.0-beta.13

## 2.0.0-beta.12

### Patch Changes

- @solidjs/web@2.0.0-beta.12

## 2.0.0-beta.11

### Patch Changes

- Updated dependencies [e16371f]
  - @solidjs/web@2.0.0-beta.11

## 2.0.0-beta.10

### Patch Changes

- Updated dependencies [59dd11f]
  - @solidjs/web@2.0.0-beta.10

## 2.0.0-beta.9

### Patch Changes

- Updated dependencies [d8d8c95]
- Updated dependencies [d31b3c6]
  - @solidjs/web@2.0.0-beta.9

## 2.0.0-beta.8

### Patch Changes

- Updated dependencies [34c65b8]
  - @solidjs/web@2.0.0-beta.8

## 2.0.0-beta.7

### Patch Changes

- @solidjs/web@2.0.0-beta.7

## 2.0.0-beta.6

### Patch Changes

- @solidjs/web@2.0.0-beta.6

## 2.0.0-beta.5

### Patch Changes

- @solidjs/web@2.0.0-beta.5

## 2.0.0-beta.4

### Patch Changes

- Updated dependencies [2922dbb]
- Updated dependencies [8d3e093]
  - @solidjs/web@2.0.0-beta.4

## 2.0.0-beta.3

### Patch Changes

- @solidjs/web@2.0.0-beta.3

## 2.0.0-beta.2

### Patch Changes

- Updated dependencies [8187065]
  - @solidjs/web@2.0.0-beta.2

## 2.0.0-beta.1

### Patch Changes

- Updated dependencies [dadeeeb]
  - @solidjs/web@2.0.0-beta.1

## 2.0.0-beta.0

### Major Changes

- 2645436: Update to R3 based signals
- a4c833d: Update to new package layout, signals implementation, compiler

### Patch Changes

- b1646a5: update signals
- Updated dependencies [2645436]
- Updated dependencies [b1646a5]
- Updated dependencies [c74106f]
- Updated dependencies [a4c833d]
- Updated dependencies [433eae5]
  - @solidjs/web@2.0.0-beta.0
