# @solidjs/html

## 2.0.5

### Patch Changes

- 613da76: A static `value` on a `<select>` or `<textarea>` now applies, as it does in JSX (#3167). A template like `<select value="pro">` set a `value` attribute, which browsers ignore, so the first option was selected and a `<textarea value="Hello" />` was empty.
- b442408: Static `xlink:` and `xml:` attributes on SVG and MathML elements now get their namespaces, as the HTML parser gives them. A template like `<svg><use xlink:href="#icon" /></svg>` set a plain `xlink:href` attribute, which browsers ignore, so the icon never rendered.
- 348742e: A valueless `prop:` attribute (`<input prop:checked />`) now sets the property to `true`, as JSX does since #4180, instead of writing a literal `prop:checked` attribute and leaving the property unset.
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

## 2.0.4

### Patch Changes

- 5ae3491: Treat falsy spread values as empty on tagged template elements and components.
- Updated dependencies [b9091d3]
- Updated dependencies [7b1137d]
- Updated dependencies [195d110]
- Updated dependencies [011d6ee]
- Updated dependencies [0e792f7]
- Updated dependencies [f614c7a]
- Updated dependencies [ff37cc0]
- Updated dependencies [b280f4d]
- Updated dependencies [fa884d4]
- Updated dependencies [9c6d07c]
- Updated dependencies [408c353]
- Updated dependencies [ef969a3]
- Updated dependencies [9e93444]
- Updated dependencies [21e6722]
- Updated dependencies [be3ef37]
- Updated dependencies [2633c18]
- Updated dependencies [447c46b]
- Updated dependencies [b96b723]
  - @solidjs/web@2.0.6

## 2.0.3

### Patch Changes

- 7aed9cb: Preserve nested children when a tagged component copies its props with object spread or `Object.assign`.
- Updated dependencies [caba92a]
- Updated dependencies [91260dc]
- Updated dependencies [5a729a9]
- Updated dependencies [97d54b0]
- Updated dependencies [7de4595]
- Updated dependencies [cbc14c8]
- Updated dependencies [e77da6f]
- Updated dependencies [185a5c2]
- Updated dependencies [6e6963b]
- Updated dependencies [8fa0476]
- Updated dependencies [cf3006c]
- Updated dependencies [185a5c2]
- Updated dependencies [623a4f6]
- Updated dependencies [cc3575f]
- Updated dependencies [4752ff1]
- Updated dependencies [d92fc73]
- Updated dependencies [8fa0476]
- Updated dependencies [b72a531]
- Updated dependencies [6e69108]
- Updated dependencies [c787ec8]
- Updated dependencies [0df6d19]
  - @solidjs/web@2.0.5

## 2.0.2

### Patch Changes

- c74567a: Clarify how to write a literal less-than sign in tagged JSX text when a tag start is invalid.
- ebe4cf3: Render spread and explicit children props on native elements with no template children.
- eca83db: Keep nested template renders from interrupting traversal of the outer template.
- 4805dea: Let nested component children override an explicit children prop, including function-valued props.
- 41b4b7e: Preserve whitespace-only content and normalize an initial newline in pre and textarea elements.
- bab8a53: Preserve character references literally in HTML script and style raw text.
- cad0143: Preserve literal markup in textarea and title text while decoding character references.
- 4238d2d: Reject table rows directly under a table, matching the JSX compiler's malformed HTML validation.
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

## 2.0.1

### Patch Changes

- 2e4d7aa: fix(html): tags HTML and SVG share (`title`, `a`, `style`, `script`) take their static parent's namespace, so they are SVG inside `<svg>` and HTML again inside `<foreignObject>` (#5057)
  - @solidjs/web@2.0.3

## 2.0.0

### Major Changes

- 2645436: Update to R3 based signals
- a4c833d: Update to new package layout, signals implementation, compiler

### Minor Changes

- 89a0531: Absorb the 0.50 expressions snapshot into this repo: lift compilers as `@solidjs/babel-plugin` and `@solidjs/compiler`, dump runtimes into `@solidjs/web` / `h` / `html` / `universal`. Origin: ryansolid/dom-expressions@e97e4290 (0.50.0-next.44).
- 89a0531: Collapse the expressions dump: drop the rxcore seam, flatten runtimes into package `src/`, delete `babel-preset-solid`, and publish compiler natives as `@solidjs/compiler-*`.

### Patch Changes

- 5dd2949: Update dom-expressions to 0.50.0-next.15 under the new `@dom-expressions` npm scope (`@dom-expressions/runtime`, `@dom-expressions/babel-plugin-jsx`, `@dom-expressions/hyperscript`, `@dom-expressions/tagged-jsx`). Includes the upstream fix where awaited `renderToStream` now waits out blocked root holes (#2779) and the server `mergeProps` sourcing fix (#2815). `@solidjs/html`'s runtime shim follows the upstream SLD → Tagged JSX rename (`createTaggedJSXRuntime` / `TaggedJSXInstance`).
- a1ed7f3: Support `{/* ... */}` style comments in tagged JSX templates, in addition to `<!-- ... -->` HTML comments. They are skipped at tokenize time, can contain template expressions, and may span string chunks.
- a5d0e76: Zero-argument functions passed to component props named `on`, `only`, `once`, etc. are now wrapped in getters like any other dynamic prop (#3728). The `on*` exemption on components now covers only `onXxx` handler names (an uppercase letter after `on`), so `<${Loading} on=${() => key()}>` re-keys the boundary when `key()` changes. Native elements are unchanged: every `on*` prop is still passed through as an event handler. A lowercase `onclick` passed to a component is now wrapped in a getter; name it `onClick` or give the handler a parameter.
- 22d3ea1: Fix the tokenizer treating the first attribute of a dynamic tag as its tag name. `<${Comp} title="...">` or `<${Comp} style=${...}>` entered raw text mode, so the children were read as text and parsing failed with "Unclosed tag".
- 59fe5a7: Wire `claimElement` into the tagged-jsx runtime so anchors and forms with static `href`/`action` in `html` templates reach element-claim consumers (e.g. a router's link-state layer), matching compiled JSX. Dynamic and spread attributes were already claimed through the attribute-write recheck.
- 6be8486: Fix the tokenizer staying in raw text mode after a self-closing raw text element such as `<textarea />`, which swallowed the rest of the template as text.
- 916e0eb: Decode character references in static attribute values. `placeholder="Search&hellip;"` rendered the literal `&hellip;`, an `href` with `&amp;` kept it in the URL, and components received static props like `"a &amp; b"` undecoded. Values are now decoded once with the HTML parser's quoted-attribute rules, as text children already were.
- b1646a5: update signals
- 4f67697: **Breaking:** only `on` followed by an uppercase letter (`onClick`, `onPointerDown`) is an event handler. Lowercase `on*` names (`onclick`, `onmouseover`) are plain attributes everywhere:
  - Both compilers compile `onclick={expr}` like any other attribute (`setAttribute`, reactive when `expr` is dynamic) instead of binding a delegated or native event, and SSR renders it as an escaped attribute instead of dropping it. A leftover 1.x `on:click={fn}` is likewise a plain namespaced attribute (it previously compiled to `addEventListener(":click", fn)`).
  - `@solidjs/web` `spread`/`assign` set lowercase `on*` keys as attributes, the server spread walk renders them, and `useHead` applies lowercase `on*` attributes (camelCase handler names stay skipped). `ssrAttribute` escapes a function value instead of interpolating its source raw.
  - `@solidjs/html` and `@solidjs/h` elements wrap a function passed to a lowercase `on*` in a getter like any other attribute; only `onXxx` and `ref` are exempt.
  - `@solidjs/html` components follow `@solidjs/h`'s rule: every zero-argument function prop, `onXxx` handlers and `ref` included, is a getter, so a component handler must declare its event argument (`onClick=${e => …}`).
  - New dev-only check `LOWERCASE_EVENT_ATTRIBUTE` (added to the `DiagnosticCode` union): warns once per attribute name when a function is set on a lowercase `on*` (or `on:`) attribute, naming the camelCase handler to use.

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

- a39415c: **Breaking:** all runtime packages are ESM only and declare `engines.node >= 22.12`.

  Every `.cjs` artifact, every `require` branch in the exports maps, and the `types-cjs/` declaration mirrors are gone. Node 22.12+ loads ESM through `require()` natively, so a CommonJS host resolves the same files through the same export conditions it always did (`browser`, `node`, `development`, `observe`, …) — there is one module graph per tier rather than two to keep in step. `main` now points at the ESM server entry.

  For consumers:
  - ESM apps, Vite, Vitest, Bun, Deno, workers: no change.
  - CommonJS Node apps: require Node 22.12 or later. `require("solid-js")` keeps working.
  - TypeScript CommonJS projects: use `module: "NodeNext"` (TS 5.8+), which type-checks `require()` of ESM packages; `module: "Node16"` will report TS1479.
  - Jest: needs Node 22.12+ for `require(esm)`; any preset that maps specifiers to `.cjs` paths (as `solid-jest` does for Solid 1.x) has nothing to map to and must be updated.

  `@solidjs/signals` drops its flat `dist/node*.cjs` builds; its ESM entries (`dist/prod/`, `dist/observe/`, `dist/dev.js`) are the only ones. `@solidjs/babel-plugin` and `@solidjs/compiler` (build-time tooling loaded by Babel/Node) are unchanged.

- 7b405e9: Add `setTrustedTypesPolicy(policy)`, so Solid renders on pages that enforce `require-trusted-types-for 'script'`. The app passes a Trusted Types policy it created, and the runtime assigns the `TrustedHTML` that policy returns, for compiled template markup, for the server HTML the frames client parses, and for the `html` tagged template's text decoding. On the server it is a no-op, so an isomorphic entry can call it. Nothing changes for apps that do not call it.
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

- 7b405e9: Add `setTrustedTypesPolicy(policy)`, so Solid renders on pages that enforce `require-trusted-types-for 'script'`. The app passes a Trusted Types policy it created, and the runtime assigns the `TrustedHTML` that policy returns, for compiled template markup, for the server HTML the frames client parses, and for the `html` tagged template's text decoding. On the server it is a no-op, so an isomorphic entry can call it. Nothing changes for apps that do not call it.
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

- 916e0eb: Decode character references in static attribute values. `placeholder="Search&hellip;"` rendered the literal `&hellip;`, an `href` with `&amp;` kept it in the URL, and components received static props like `"a &amp; b"` undecoded. Values are now decoded once with the HTML parser's quoted-attribute rules, as text children already were.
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

- 22d3ea1: Fix the tokenizer treating the first attribute of a dynamic tag as its tag name. `<${Comp} title="...">` or `<${Comp} style=${...}>` entered raw text mode, so the children were read as text and parsing failed with "Unclosed tag".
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

- a5d0e76: Zero-argument functions passed to component props named `on`, `only`, `once`, etc. are now wrapped in getters like any other dynamic prop (#3728). The `on*` exemption on components now covers only `onXxx` handler names (an uppercase letter after `on`), so `<${Loading} on=${() => key()}>` re-keys the boundary when `key()` changes. Native elements are unchanged: every `on*` prop is still passed through as an event handler. A lowercase `onclick` passed to a component is now wrapped in a getter; name it `onClick` or give the handler a parameter.
- 6be8486: Fix the tokenizer staying in raw text mode after a self-closing raw text element such as `<textarea />`, which swallowed the rest of the template as text.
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

- a1ed7f3: Support `{/* ... */}` style comments in tagged JSX templates, in addition to `<!-- ... -->` HTML comments. They are skipped at tokenize time, can contain template expressions, and may span string chunks.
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

- 59fe5a7: Wire `claimElement` into the tagged-jsx runtime so anchors and forms with static `href`/`action` in `html` templates reach element-claim consumers (e.g. a router's link-state layer), matching compiled JSX. Dynamic and spread attributes were already claimed through the attribute-write recheck.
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
