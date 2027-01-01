# Solid 2.0 — Cheatsheet

One-page reference for Solid 2.0. Every API exists in `solid-js` unless noted. DOM APIs are in `@solidjs/web`.

> **AI codegen warning.** Solid is **not React**, and 2.0 is **not 1.x**. Both priors are dominant bug sources here — distrust pattern-matching from either. The bottom of this file lists 2.0-specific corrections; read them before generating code.

---

## Imports

```ts
import {
  createSignal,
  createMemo,
  createEffect,
  createRoot,
  For,
  Show,
  Switch,
  Match,
  Loading,
  Errored,
  Repeat,
  Reveal,
  createStore,
  createProjection,
  snapshot,
  reconcile,
  merge,
  omit,
  action,
  createOptimistic,
  createOptimisticStore,
  isPending,
  latest,
  createDeferred,
  resolve,
  until,
  from,
  refresh,
  affects,
  untrack,
  flush,
  onSettled,
  onFlush,
  createContext,
  useContext,
  children,
  lazy,
  createUniqueId
} from "solid-js";

import { render, hydrate, Portal, dynamic, Dynamic } from "@solidjs/web";
```

Web projects should configure TypeScript with `"jsxImportSource": "@solidjs/web"`.
`solid-js` no longer provides `solid-js/jsx-runtime`; renderer packages own JSX types.

Old subpaths are gone:
`solid-js/web` → `@solidjs/web`. `solid-js/store` → `solid-js`. `solid-js/h` → `@solidjs/h`. `solid-js/html` → `@solidjs/html`. `solid-js/universal` → `@solidjs/universal`.

---

## Signals & memos

```ts
// Plain signal
const [count, setCount] = createSignal(0);
count(); // read (call it!)
setCount(1); // queues; read returns last committed until flush
setCount(c => c + 1); // updater form

// Readonly derived
const doubled = createMemo(() => count() * 2);
doubled();

// Writable derived ("writable memo")
const [value, setValue] = createSignal(() => props.initial);

// Options
createSignal(0, { ownedWrite: true }); // allow writes from inside owned scope
createSignal(0, { unobserved: () => cleanup() }); // fires when no subscribers
createMemo(fn, { lazy: true }); // defer first compute until read; autodispose when unobserved
createMemo(fn, { equals: (a, b) => a.id === b.id });
```

**Reads update only after flush.** `setX(v); x()` returns the _previous_ value until the next microtask or `flush()`.

```ts
setCount(1);
count(); // still 0
flush();
count(); // 1
```

---

## Effects

```ts
// Two-arg form is the only form. Compute tracks; apply runs side effects.
createEffect(
  () => count(), // compute (tracks)
  (value, prev) => {
    // apply (untracked)
    el.title = value;
    return () => {
      /* cleanup */
    }; // optional cleanup
  }
);

// With error handling
createEffect(() => fetchData(id()), {
  effect: data => render(data),
  error: (err, cleanup) => console.error(err)
});

// Effects never compare: apply (and the previous cleanup) runs every time
// compute re-runs, even if it returned an equal value. To skip unchanged
// values, read a memo in compute; its `equals` (default ===) stops the re-run.
const active = createMemo(() => status() === "active");
createEffect(
  () => active(),
  isActive => {
    /* runs only when `active` flips */
  }
);

// Run on next change only (skip initial)
createEffect(
  () => count(),
  v => log(v),
  { defer: true }
);

// Schedule once after the current activity settles — the canonical
// "do this once and clean it up on dispose" primitive (replaces 1.x
// onMount + onCleanup for component-level lifecycle).
onSettled(() => {
  const id = setInterval(tick, 1000);
  return () => clearInterval(id);
});
```

`onSettled` works in component bodies (after first reactive settle) **and** in event handlers (defer work until the triggered transition settles).

```ts
// Keep a write out of another update's hold: runs once right after the
// pending flush, never waits on async. For event handlers and effect
// callbacks (dev warns ON_FLUSH_IN_OWNED_SCOPE in a body or computation).
const select = (id: string) => {
  onFlush(() => setOpen(false)); // closes now even if onSelect navigates
  props.onSelect?.(id);
};
```

For component-level setup-and-teardown, **use `onSettled` with a returned cleanup, not `onCleanup` directly** — `onCleanup` is reserved for reactive cleanup inside computations (see Advanced).

---

## Reactive control utilities

```ts
untrack(() => count()); // read without subscribing (not a fix for STRICT_READ_UNTRACKED, see Diagnostics)
flush(); // drain queued updates synchronously
isEqual(a, b); // default equality
```

---

## Stores

```ts
const [store, setStore] = createStore({ user: { name: "A" }, list: [] });

// Draft-first setter (canonical)
setStore(s => {
  s.user.name = "B";
  s.list.push("x");
});

// Return a value when mutation is awkward (filter/remove most often).
// Arrays replace by index + length; objects shallow-diff at the top level.
// No keyed reconciliation here — for that, use createProjection / createStore(fn).
setStore(s => s.list.filter(x => x !== "x"));
setStore(s => ({ ...s, list: [] }));

// Reconcile new data into a sub-tree (preserve identity)
setStore(s => {
  reconcile(serverTodos, "id")(s.todos);
});

// Derived stores (mirror signal/memo split)
const items = createProjection(async () => api.list(), [], { key: "id" }); // readonly
const [cache, setCache] = createStore(
  draft => {
    draft.x = compute();
  },
  { x: 0 }
); // writable
```

`undefined` is a real value in `merge` / setters — it overrides, not "skip".

---

## Props

**Props are reactive values, not accessors.** Two rules, one underlying model — and together the most common AI-generated bug class in Solid.

```jsx
const [count, setCount] = createSignal(0);

// 1. At the call site: pass the VALUE. Call accessors at the JSX boundary.
<Counter value={count()} />            // ✅
<Counter value={count} />              // ❌ child receives a function, not a number

// 2. In the child: read via `props.x`. The *property access* is what tracks.
function Counter(props) {
  return <div>{props.value}</div>;     // ✅ re-reads on each render
}
function Counter({ value }) {          // ❌ destructure unwraps once, reactivity is dead
  return <div>{value}</div>;
}
```

The rules are two sides of the same boundary: the parent collapses its accessors to values when handing off; the JSX runtime re-wraps `props` so that `props.value` re-reads on each access. Skip step 1 and the child gets a function; skip step 2 and the child reads once.

If you genuinely need to forward a getter (rare — render props, lazy slots), pass `getValue={() => count()}` and document it. Default to values.

### Helpers

```ts
const merged = merge(defaults, props, overrides); // replaces mergeProps
const rest = omit(props, "class", "style"); // replaces splitProps
```

---

## Async

```ts
// Async is just "any computation that returns a Promise / AsyncIterable"
const user = createMemo(() => fetchUser(id()));
// Reading user() is not ready at first; wrap in <Loading>.

// True while a value CHANGE is in flight for this read (e.g. id() changed and
// the refetch hasn't landed). Place under the Loading boundary that owns it.
<Loading fallback={<Spinner />}>{isPending(() => user()) ? "Updating..." : user()}</Loading>;
// isPending can live outside Loading when it only reads upstream state that cannot be not ready.

// Peek at the in-flight value during a transition
latest(id);

// A memo that may lag but never leads (React's useDeferredValue): after its
// first answer, a refetch keeps the last value on screen instead of holding
// the change; isPending(() => rows()) reports the refetch.
const rows = createDeferred(() => fetchRows(period()));

// Opening a view that reads a pending memo can hold the click that opens it.
// If the last reading is useful, create this memo alongside the sensor's
// temperature memo so it has a reading before the chart opens.
// The first reading still waits. During updates even a new reader gets the
// previous reading immediately. Other views can still read temperature().
const chartReading = createDeferred(() => temperature());
// Keep this memo per sensor. Choose among deferred readings when switching
// sensors. Deferring the selection could show a value under the wrong name.
// If temperature() returns null synchronously on reset, chartReading()
// also clears in that commit.

// In an async handler, await a captured promise to follow that request.
// For one reading, resolve follows the memo even if a newer request
// takes over while you wait. Both 0 and null count as answers.
const reading = await resolve(temperature);
// resolve sees what an ordinary read sees, including optimistic values
// and the previous reading if you pass chartReading.

// For a condition, until waits for an authoritative truthy result.
// An optimistic guess or a stale deferred reading cannot satisfy it.
await until(() => temperature() > 0);

// External push source -> memo: from() takes a subscribe fn
// ((next, error, complete) => unsubscribe), an Observable (RxJS, Symbol.observable)
// or an AsyncIterable (streamed as is). A subscription keeps the latest value;
// a re-run or disposal closes the source at once. Transform in a downstream
// memo, not in a for-await body; if you must for-await a stream inside an
// async compute, wrap it in from() so a re-run stops it. SSR: a subscription
// renders its first value, then the client resubscribes after hydration.
const price = createMemo(() => from(ticker(symbol())));
const label = createMemo(() => format(price()));

// Force recompute of a derived read after a server write.
// Action: call from handlers/effects/actions, not pure reads.
// A bare refresh() re-asks the SAME question — it is quiet (isPending stays
// false; the fresh value reveals silently). To make a reload read as pending,
// declare it:
affects(user);
refresh(user);
```

---

## Actions & optimistic

```ts
const [todos, setOptimisticTodos] = createOptimisticStore(() => api.list(), []);

const addTodo = action(function* (todo) {
  setOptimisticTodos(s => {
    s.push(todo);
  }); // optimistic write — shows the expected value; never reads as pending itself
  yield api.add(todo); // async work
  refresh(todos); // reconcile with source of truth (quiet — same question)
});

// Declare data the in-flight work WILL change (reads as pending until settle):
const rename = action(function* (todo, text) {
  setOptimisticTodos(() => {
    todo.text = text;
  });
  affects(todo, "updatedAt"); // server changes this slot too — pend it
  yield api.rename(todo.id, text);
  refresh(todos);
});

// Optimistic signal
const [name, setName] = createOptimistic("Alice");
```

Optimistic writes revert when the transition completes. Division of labor: optimistic writes _show_ the expected value, `affects` _pends_ data you know is changing but can't show yet, and process affordances ("saving…") are a co-written `createOptimistic(false)` flag — not `isPending`.

---

## Control-flow components

```tsx
// List, keyed by identity (default)
<For each={items()}>
  {(item, i) => <Row item={item} index={i()} />}
</For>

// List, non-keyed (replaces <Index>)
// item is an accessor: read it in JSX / a memo, not at the top of the
// callback — the callback body is an owner, not a tracking scope.
<For each={items()} keyed={false}>
  {(item, i) => <Row item={item()} index={i} />}
</For>

// List with custom key
<For each={items()} keyed={t => t.id} fallback={<Empty />}>
  {item => <Row todo={item()} />}
</For>

// Range / count (no diffing) — i is a plain number, not an accessor
<Repeat count={store.items.length} fallback={<Empty />}>
  {i => <Row name={store.items[i].name} />}
</Repeat>

// Conditional (function child receives narrowed accessor — call it!)
<Show when={user()} fallback={<Login />}>
  {u => <Profile user={u()} />}
</Show>

// Branching
<Switch fallback={<NotFound />}>
  <Match when={route() === "home"}><Home /></Match>
  <Match when={route() === "profile"}>{() => <Profile />}</Match>
</Switch>

// Async boundary (replaces <Suspense>)
<Loading fallback={<Spinner />} on={id()}>
  <Profile />
</Loading>

// Error boundary (replaces <ErrorBoundary>)
// reset is an action for retrying the errored branch.
<Errored fallback={(err, reset) => <button onClick={reset}>retry {String(err())}</button>}>
  <Page />
</Errored>

// Coordinate sibling Loadings (replaces <SuspenseList>).
// Default order is "sequential" — siblings reveal in registration order
// as each resolves. `collapsed` (sequential only) suppresses tail-sibling
// fallbacks past the frontier. Other orders: "together" | "natural".
<Reveal collapsed>
  <Loading fallback={<S/>}><A/></Loading>
  <Loading fallback={<S/>}><B/></Loading>
</Reveal>

// Dynamic component — factory form (canonical). Stable Component identity;
// composes with lazy(), routing, polymorphic patterns.
import { dynamic } from "@solidjs/web";

const Active = dynamic(() => isEditing() ? Editor : Viewer);
return <Active value={value()} />;

// JSX-wrapper convenience form. Use when the source is inline and you don't
// need to capture the component identity.
import { Dynamic } from "@solidjs/web";
<Dynamic component={isEditing() ? Editor : Viewer} value={value()} />
```

`<For>` non-keyed: `item` is an **accessor** and `i` is a plain number.
`<For>` default/keyed-by-identity: `item` is a **plain value** and `i` is an accessor.
`<Repeat>`: `i` is a **plain number**.

Whichever argument is the accessor, read it **in JSX, a memo, or an effect** —
the callback body itself is an owner, **not a tracking scope**. `let x = item().x`
at the top of the callback freezes at the initial value (dev warns
`STRICT_READ_UNTRACKED`). The same holds for `<Show>` / `<Match>` function children.

---

## Context, components, lazy

Context is for state that belongs to a subtree, which includes app-wide
state in an app that renders on the server: a value created inside a
component is created once per request, and the Provider owns and disposes
it. **Module scope is shared by every request in the same process, so
reserve it for constants** (and the `createContext` call itself). A
client-only app can get away with a module-scope store, but it becomes
shared server state the day SSR is turned on, so creating state in a
Provider is the portable choice. That's why the default-less form requires
a Provider.

```tsx
// Default-less — the canonical form. No Provider → ContextNotFoundError.
type TodosCtx = readonly [Store<Todo[]>, TodoActions];
const TodosContext = createContext<TodosCtx>();

function App() {
  return (
    <TodosContext value={createTodos()}>
      {" "}
      {/* the context IS the provider */}
      <TodoList />
    </TodosContext>
  );
}

function TodoList() {
  const [todos, { addTodo }] = useContext(TodosContext); // typed as TodosCtx
  // ...
}
```

```tsx
// Default form — only for primitive fallbacks (theme, locale, frozen config).
// Outside any Provider, useContext returns the default.
const Theme = createContext<"light" | "dark">("light");

function Page() {
  const theme = useContext(Theme); // "light" | "dark"
  return <div class={theme}>...</div>;
}
```

`undefined` means "not provided": `createContext<T | undefined>(undefined)`
is still default-less, and `<Ctx value={undefined}>` counts as no Provider —
both throw `ContextNotFoundError`. For an optional context use `null`:
`createContext<T | null>(null)` (and a Provider may pass `null`).

Don't write a `useTodos`-style wrapper that re-throws on missing Provider —
the default-less form already throws, and `useContext` is typed `T` (no
`| undefined`). The wrapper is React-flavored boilerplate that no longer
earns its keep.

```tsx
// Resolve children once
const list = children(() => props.children);
list.toArray();

// Async component
const Heavy = lazy(() => import("./Heavy"));
```

Component types:

```ts
type Basic = Component<P>; // no implicit children
type Empty = VoidComponent<P>; // forbids children
type WithChildren = ParentComponent<P>; // optional renderer-neutral Element children
type Flow = FlowComponent<P, C>; // requires children of type C
```

---

## DOM rendering

```ts
import { render, hydrate, Portal } from "@solidjs/web";

const dispose = render(() => <App />, document.getElementById("root")!);
hydrate(() => <App />, document.getElementById("root")!);

<Portal mount={document.body}><Modal /></Portal>
```

### Refs and directives

```jsx
// Element access
<button ref={el => (myButton = el)} />

// Directive factory (replaces use:)
<input ref={autofocus} />
<button ref={tooltip({ content: "Save" })} />

// Compose multiple
<button ref={[autofocus, tooltip({ content: "Save" })]} />
```

A ref runs before the element is attached: `el.isConnected` is `false`, and unless its template contains a custom element, `el.ownerDocument.defaultView` is `null`. Use the global `window`/`document`, or do layout-dependent work in `onSettled`.

Two-phase directive (recommended):

```ts
function titleDirective(source) {
  // Setup phase (owned): create primitives.
  let el;
  createEffect(source, value => {
    if (el) el.title = value;
  });
  // Apply phase (unowned): DOM writes only.
  return nextEl => {
    el = nextEl;
    el.title = source();
  };
}
```

### Attributes

```jsx
<video muted={true} />              // boolean = presence/absence
<video muted={false} />
<some-element enabled="true" />     // when platform requires the string
```

Lowercase HTML attribute names. No `attr:` / `bool:` / `on:` / `oncapture:` namespaces (or `use:` / `classList`): on native elements they are compile errors. Event handlers stay camelCase (`onClick`).

For native listener options, use a ref callback:

```jsx
const on = (type, handler, options) => el => el.addEventListener(type, handler, options);

<button ref={on("click", handleClick, { capture: true })} />;
```

### Form inputs

`value={x()}` / `checked={x()}` write the DOM property each time the binding re-runs, not by comparing with the DOM. Typing is not reverted when the signal doesn't change, and a re-run overwrites uncommitted text.

```jsx
// Editable field: draft signal from onInput, commit on change/submit
const [draft, setDraft] = createSignal(props.name);
<input
  value={draft()}
  onInput={e => setDraft(e.currentTarget.value)}
  onChange={() => props.onCommit(draft())}
/>;

// Rejecting/transforming input: write the result back yourself
<input
  value={digits()}
  onInput={e => {
    const next = e.currentTarget.value.replace(/\D/g, "");
    e.currentTarget.value = next; // setDigits(next) alone won't revert an equal value
    setDigits(next);
  }}
/>;

// Uncontrolled: no reactive value; initial state + read on submit
<input name="title" defaultValue={initialTitle} />;
```

Don't bind `value` to a committed value while the typed text lives only in the DOM: a change to any other dynamic attribute in the same template re-runs the binding (stateful props share the template's grouped effect), and so does a spread re-evaluating any prop. Dev warns `UNCOMMITTED_INPUT_OVERWRITTEN` when that write erases uncommitted input.

### Conditional classes — always use the array/object form

```jsx
<div class="card" />                                          // static string
<div class={{ active: isActive(), invalid: !valid() }} />     // object: toggle by truthiness
<div class={["card", props.class, { active: isActive() }]} /> // array: merge entries
```

Array entries are always-on (or further nested arrays/objects). Object entries toggle by truthiness. There is no `classList` prop — the array+object form replaces it.

**Don't build class strings manually.** String concatenation, template literals, and `.join(" ")` over conditionals are the React/`classnames` reflex. Use the array+object form so conditions compose:

```jsx
<li class={["todo", { completed: props.todo.completed, errored: !!err() }]} />; // ✅

const cls = [
  "todo", // ❌
  props.todo.completed && "completed",
  err() && "errored"
]
  .filter(Boolean)
  .join(" ");
return <li class={cls} />;
```

---

## SSR (server entry)

```ts
import { renderToString, renderToStream, isServer, isDev } from "@solidjs/web";
```

Hydration adopts each async read the server answered (value or error) and never asks again; a hydrated `<Errored>` keeps the server's fallback until an input changes or `reset()`. Adopted computes still run once to track reads, with the global `Promise` and `fetch` faked (never settle): don't cache promises or `import()`s created in a compute.

`Portal` throws on the server. `Reveal` `order="together"` and `collapsed` require streaming (`renderToStream` — awaiting it yields the fully settled HTML string).

---

## Server functions

Place `"use server"` at the start of a function body in an app configured for Solid server functions. Import the declaration helpers from `@solidjs/web/server-functions`.

- `GET(fn)` allows HTTP GET for a safe read.
- `live(fn)` declares a read that yields successive values of the same query and reconnects after a dropped connection.
- `broadcast(fn)` shares one live producer across callers with the same arguments. Use it when the answer is the same for every viewer with those arguments.

On a page render, Solid reads the first value of a live iterable and closes its iterator. Each SSR call to a broadcast uses its own producer. With streaming SSR, an enclosing `<Loading>` can send its fallback in the initial HTML when the first value is still pending.

[Server functions guide](https://docs.solidjs.com/building-apps/server-functions/) · [Reads, streams, and live data](https://docs.solidjs.com/building-apps/server-functions/reads-and-live-data/)

---

## Diagnostics (dev mode)

Common dev-mode warnings/errors you may hit:

- **Top-level reactive read in component body** (`STRICT_READ_UNTRACKED`) — move the read to where the value is used: JSX, a function or `createMemo`, an effect's compute, inside the event handler, or an accessor handed to the hook (`useThing(() => props.id)`). Seed local state with `createSignal(() => props.initial)`. **Never wrap the read in `untrack` to silence it**: the value still never updates, and the warning was the only sign. Hooks and adapters take accessors and read them in their own memos and effects.
- **Write under owned scope** — move setters into event handlers / `onSettled` (`untrack` does NOT exempt writes: the guard is owner-based, and untrack only stops tracking), or opt in with `{ ownedWrite: true }`.
- **Strict read untracked** — extract values in the compute phase; don't read store proxies inside the effect callback.
- **Multiple Solid instances** — single `solid-js` install required.

Each diagnostic has a code (see RFC 08 / runtime error message) — search the docs by code.

---

## Advanced / escape hatches

Reach for these only when the named situation applies. **If you're not sure, you don't need them** — the common-path APIs above are the answer.

```ts
// Reactive cleanup inside a computation — runs before the next compute and
// on disposal. For component-level setup-and-teardown, use onSettled and
// return a cleanup; onCleanup is for library/primitive internals where the
// cleanup is tied to a reactive run, not a component lifecycle.
// Timing: a run that never committed cleans up when superseded (so an
// AbortController aborted here, registered before the first await, cancels an
// unfinished fetch); the run on screen stays live until its replacement lands.
// Never await that cleanup inside the transition that replaces it (deadlock).
onCleanup(() => disposeReactiveResource());

// Deep tracking — only when an effect needs to react to *any* nested store change.
// Default store tracking is property-level (preferred).
createEffect(
  () => deep(store),
  snap => save(snap)
);

// Plain (non-reactive) deep copy of a store. For serialization (JSON.stringify,
// localStorage, sending over the wire) and tests that need a plain-object
// assertion target. Inside reactive scopes, prefer reading individual values.
JSON.stringify(snapshot(store));

// Render-phase synchronous effect — for DOM bindings that must run during render
// (the runtime's own attribute/property bindings). For app code, use createEffect.
createRenderEffect(
  () => props.title,
  v => {
    el.title = v;
  }
);

// Single-callback effect that may re-run in async situations.
// Rare; prefer createEffect.
createTrackedEffect(() => log(count()));

// One-shot tracked callback (advanced reactive patterns).
const track = createReaction(() => doWork());
track(() => count());

// Manually create an owned reactive scope. App code uses render(); reach for
// createRoot in tests, library setup, and other non-render entry points where
// you need an owner so reactive primitives can dispose properly.
createRoot(dispose => {
  const [count, setCount] = createSignal(0);
  // ...
  dispose();
});

// Detach a root from its parent (module singletons, external integrations only).
runWithOwner(null, () => {
  /* ... */
});

// Get the current owner. Mostly used to capture and restore an owner across an
// async boundary inside library code.
const owner = getOwner();
runWithOwner(owner, () => {
  /* ... */
});

// Wait for a reactive expression to settle (imperative code / tests).
const v = await resolve(() => user());

// Throw to signal "not ready" through the reactive graph (library authors).
throw new NotReadyError();

// 1.x path setters (setStore("user", "address", "city", "Paris")) become draft writes.
setStore(s => {
  s.user.address.city = "Paris";
});
```

---

## What changed from 1.x (the AI footgun list)

If your training data is 1.x, these are the corrections. **Read this before generating Solid 2.0 code.**

### Imports moved

- `solid-js/web` → `@solidjs/web`
- `solid-js/store` → `solid-js` (store APIs moved into core)
- `solid-js/h` / `solid-js/html` / `solid-js/universal` → `@solidjs/h` / `@solidjs/html` / `@solidjs/universal`
- `jsxImportSource: "solid-js"` → `"@solidjs/web"` for web JSX (`@solidjs/h` for hyperscript JSX)

### Renames

| 1.x                 | 2.0                                                       |
| ------------------- | --------------------------------------------------------- |
| `Suspense`          | `Loading`                                                 |
| `SuspenseList`      | `Reveal`                                                  |
| `ErrorBoundary`     | `Errored`                                                 |
| `mergeProps`        | `merge`                                                   |
| `splitProps`        | `omit`                                                    |
| `unwrap`            | `snapshot`                                                |
| `onMount`           | `onSettled`                                               |
| `createSelector`    | `createProjection` (or `createStore(fn)`)                 |
| `equalFn`           | `isEqual`                                                 |
| `getListener`       | `getObserver`                                             |
| `Context.Provider`  | `<Context value={...}>` (context value _is_ the provider) |
| `classList={{...}}` | `class={{...}}` (object/array forms)                      |

### Removed (with replacements)

| Removed                            | Use instead                                                         |
| ---------------------------------- | ------------------------------------------------------------------- |
| `batch`                            | Default microtask batching; `flush()` to apply now                  |
| `createComputed`                   | `createMemo` / split `createEffect` / function-form `createSignal`  |
| `createResource`                   | Async computations + `<Loading>` (`createMemo(() => fetchX(id()))`) |
| `startTransition`, `useTransition` | Built-in transitions; `isPending` / `<Loading>` / optimistic APIs   |
| `on(...)` helper                   | Split effects (compute phase = explicit deps)                       |
| `onError` / `catchError`           | `<Errored>` or effect `error` option                                |
| `produce`                          | Default — store setters are draft-first                             |
| `createMutable` / `modifyMutable`  | `createStore` with draft setters                                    |
| `observable`                       | `createEffect` to push out; `from`: `createMemo(() => from(src))`   |
| `Index`                            | `<For keyed={false}>`                                               |
| `indexArray`                       | `mapArray` (handles non-keyed too)                                  |
| `use:foo={x}` directives           | `ref={foo(x)}` (or array `ref={[a, b(x)]}`)                         |
| `attr:` / `bool:` namespaces       | Standard attribute behavior                                         |
| `on:` / `oncapture:`               | `onClick` for Solid events; ref callbacks for native listener opts  |
| `resetErrorBoundaries`             | Boundaries heal automatically                                       |

### Behavior changes

- **`createEffect` takes two arguments now**: `(compute, apply)`. The single-arg form is gone — using it is an error.
- **Setters don't update reads immediately** — values become visible after the microtask flushes (or via `flush()`).
- **No writes inside owned scope** — writing a signal/store from inside a memo, effect compute, or component body throws in dev. Move writes to event handlers or `onSettled`. (`untrack` does not help: the guard fires on the ambient OWNER, which untrack never touches — component bodies already run untracked and are exactly where the guard fires.) Opt in narrowly with `{ ownedWrite: true }` for internal state.
- **No top-level reactive reads in component body** — reading signals/props directly at the top of a component warns. Read inside JSX, a memo, an effect's compute, or pass an accessor. Wrapping the read in `untrack` is not a fix: it keeps the stale value and hides the warning.
- **Props are values, not accessors** — at the call site call accessors (`<X v={count()} />`, not `<X v={count} />`). The single most common AI-generated bug.
- **Don't destructure props** — `function Comp({ name })` warns; use `props.name` to keep reactivity. (Same root cause as above; see the Props section.)
- **`<For>` callback shape follows keying** — default/keyed-by-identity receives a raw item and index accessor; `keyed={false}` receives an item accessor and stable numeric index; custom keys receive accessors.
- **`<Show>` / `<Match>` function children narrow values** — non-keyed children receive accessors; keyed children receive raw values.
- **Flow-component callback bodies are not tracking scopes** — they are owners. Reading an item/index accessor at the top of a `<For>` / `<Show>` / `<Match>` callback freezes it at the initial value; read it in JSX, a memo, or an effect.
- **Stores: setters take a draft callback** — mutate the draft in place by default. Returning a new value is shallow (array index-replace, object top-level diff); reach for it for filter/remove. Keyed reconcile is a _projection-fn_ feature, not a setter feature.
- **`undefined` is a real value in `merge`** — it overrides rather than "skip this key".
- **Async lives in computations** — return a Promise/AsyncIterable from `createMemo`/`createStore(fn)`/`createProjection`. Pending reads participate in `<Loading>`.
- **`Loading` covers unresolved branches** — once content has rendered, revalidation keeps it visible. Use `isPending(() => x())` for in-flight-change indicators or render guards; it reads `x` and participates in Loading like that read. `<Loading on={id()}>` is a dependency list, not a key: its value is never compared; a change to anything it reads makes the boundary stop waiting on its current content and show the fallback if something under it is pending (nothing otherwise). The fallback _follows the frame_: it lands with the change that caused it — immediately when nothing else holds that frame, together with the rest of the new page during a held navigation (never a spinner beside a page the change has not reached). `on={[a(), b()]}` for several. If the same data is also read outside the boundary, the frame waits on it and the fallback can never be seen — DEV warns `LOADING_ON_OUTSIDE_HOLD`; fix the structure (move the outside read under the boundary so one hold owns the data). A frame held past the content's landing by something else (the write's action, other pending data) shows no fallback either — a race, not reported; show the wait with `isPending()`. A display-ahead read in `on` (`on={latest(id)}`) shows the fallback _now_, beside the still-held frame — a capability, not the recommended shape. A fallback that names what is loading should read `latest(id)`, since `id()` is still the committed value while the new one loads. (2026-10-06: how a re-armed boundary treats data an earlier change still holds is deferred to a separate change; the above stands until then.)
- **`isPending` ≠ 1.x `.loading`** — it fires while a value _change_ is in flight (an input changed, or `affects()` declared one), not for every fetch. A bare `refresh()`/poll re-asks the same question and is silent. For a reload that should read as pending: `affects(x); refresh(x)`. For a "saving…" affordance: a co-written optimistic flag.
- **No `Suspense.Provider` or single error path** — async errors flow to `<Errored>` (or effect `error`); no inline `resource.error` branching.
- **`createRoot` is owned by parent by default** — disposed when parent disposes. To detach: `runWithOwner(null, fn)`.
- **Refs are functions** — `ref={el => ...}`. No `useRef`-style ref objects. Compose with arrays: `ref={[a, b]}` — entries are callbacks; a bare `let el` inside an array is never assigned (that rewrite is single-`ref` only).
- **Boolean attributes are presence/absence** — `<video muted={false} />` removes the attribute.
- **Built-in attributes are lowercase** — `tabindex` not `tabIndex`. Event handlers stay camelCase (`onClick`).
- **Event handlers bind once — the binding expression is not reactive** — `onClick={cond() ? a : b}` picks a handler at mount and never re-evaluates. Put the decision inside a stable handler: `onClick={e => (cond() ? a : b)(e)}`. (Spread is the one exception: it must re-apply changed props, handlers included — that's forced, not a pattern.)
- **In tests, `flush()` before asserting on signals** — `setCount(1); flush(); expect(count()).toBe(1)`.
- **Reactive primitives need an owner** — wrap test code in `createRoot(dispose => { ... })` or you'll leak.

---

## See also

- [`MIGRATION.md`](https://github.com/solidjs/solid/blob/main/documentation/solid-2.0/MIGRATION.md) — full migration guide.
- [Solid 2.0 RFCs](https://github.com/solidjs/solid/tree/main/documentation/solid-2.0) — the design record by subsystem, frozen at 2.0.0.
