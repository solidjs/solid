# RFC: Signals, derived primitives, ownership, and context

> **Frozen design record (2.0.0, 2026-11-17).** This RFC is history: it records why 2.0 is shaped this way, and later changes are not folded back in. Current behavior is on the docs site (https://docs.solidjs.com), in [`MIGRATION.md`](MIGRATION.md) and, for async semantics, in `packages/signals/docs/RULES-FUNDAMENTALS.md` / `RULES-DERIVED.md`.

**Start here:** If you’re migrating an app, read the migration guide first: [MIGRATION.md](MIGRATION.md)

## Summary

This RFC groups the “core runtime ergonomics” changes that are tightly coupled: **ownership defaults**, **context provider ergonomics**, and **derived (function-form) primitives**. The goal is to make reactive lifetime more predictable (fewer unowned graphs), reduce API surface (`Context.Provider`, `createComputed`), and make “derived state” patterns use consistent primitives with clearer semantics.

## Motivation

- **Ownership as the default:** In 1.x it’s easy to accidentally create unowned reactive graphs (especially in library code), which leads to leaks and confusing cleanup. In 2.0 we want ownership to be the default and detaching to be explicit.
- **Context ergonomics:** `Context.Provider` is boilerplate and a special-case surface. Using the context value directly as the provider component reduces ceremony and aligns with how it’s used.
- **Derived primitives:** Patterns that previously relied on `createComputed` (or ad-hoc “write-back” computations) should move to primitives that are composable with async and with split effects. “Function-form” `createSignal` / `createStore` offer a single consistent place for “derived but writable” shapes.

## Detailed design

### Ownership: `createRoot` is owned by the parent by default

In 2.0, a root created inside an existing owned scope is itself owned by that parent (and will be disposed when the parent is disposed). You still get a `dispose` callback for manual cleanup.

```js
function Widget() {
  createRoot(dispose => {
    const [count, setCount] = createSignal(0);
    const id = setInterval(() => setCount(c => c + 1), 1000);
    onCleanup(() => clearInterval(id));
  });
  return null;
}
// When Widget is disposed, the nested root is disposed too.
```

#### Disposal order is unwind

Cleanups run in unwind order: an owner's children are disposed before its own cleanups, and within one owner later registrations run before earlier ones (the same LIFO rule 1.x had). In production a component body shares its enclosing owner rather than getting one of its own, so a parent that registers `onCleanup` before rendering its children tears down after them — the same order the dev build's per-component owner gives. Register cleanup before creating children when the order between them matters; a parent that registers `onCleanup` _after_ creating its children runs before them in production (and after them in dev).

#### Detaching is explicit: `runWithOwner(null, ...)`

If you really want “no owner” (module singletons, external integrations), detach explicitly:

```js
// A truly detached singleton
export const singleton = runWithOwner(null, () => {
  const [value, setValue] = createSignal(0);
  return { value, setValue };
});
```

This makes “global lifetime” an explicit opt-in rather than the accidental default.

#### Lazy work gets its own owner, made up front

`runWithOwner(owner, fn)` re-enters a captured owner from code that runs outside any computation: an event handler, a timer, an async continuation. A running computation (a memo, an effect, a render pass) may not use it to create nodes on its own ancestors. The node would belong to the ancestor, so disposing or re-running the code that made it would leave it behind, and it would take the ancestor's next child slot at the moment of the read. While hydrating, that slot is an id the server spent on a sibling, and every later sibling misses its claim (#5280). Dev reports it as `RUN_WITH_ANCESTOR_OWNER`.

For work created lazily on first read, make the owner when the component runs and create under it later, the way `mapArray` does with its rows:

```js
function useLazyClass() {
  const scope = createRoot(() => getOwner()); // owned by the component, made in render order
  let cls;
  return () => (cls ??= runWithOwner(scope, () => createMemo(() => "active")))();
}
```

### Context: context value is the provider component

Context creation still looks the same, but usage becomes simpler: the context itself is a component that takes a `value` prop and provides it to descendants.

```js
// 2.0
const ThemeContext = createContext("light");

function App() {
  return (
    <ThemeContext value="dark">
      <Page />
    </ThemeContext>
  );
}

function Page() {
  const theme = useContext(ThemeContext);
  return <div class={theme}>...</div>;
}
```

### Context: default-less form throws on missing Provider

In 2.0, `createContext<T>()` (no default) is typed `Context<T>` — `useContext` returns `T` directly and throws `ContextNotFoundError` at runtime if no Provider is mounted. The runtime already behaved this way in 1.x, but the type signature was `T | undefined`, which is why ecosystem code is full of `useX`-with-throw wrapper hooks. They are no longer needed.

```ts
// 1.x boilerplate — the wrapper exists only to narrow the type
const TodosContext = createContext<TodosCtx>();
const useTodos = () => {
  const ctx = useContext(TodosContext);
  if (!ctx) throw new Error("missing TodosContext.Provider");
  return ctx;
};

// 2.0 — direct call, no wrapper. Throws if no Provider; type is TodosCtx, not TodosCtx | undefined.
const TodosContext = createContext<TodosCtx>();
const [todos, { addTodo }] = useContext(TodosContext);
```

The default form `createContext<T>(defaultValue)` is unchanged: `useContext` falls back to `defaultValue` outside any Provider. Reserved for primitive fallbacks (theme, locale, frozen config). For any context carrying reactive state, prefer the default-less form.

> Context is for state that belongs to a subtree, which includes app-wide state in an app that renders on the server: a value created inside a component is created once per request, and the Provider owns and disposes it. **Module scope is shared by every request in the same process, so reserve it for constants** (and the `createContext` call itself). That's why a Provider is mandatory in the default-less form.

`undefined` is never a context value: it means "not provided", on either side. `createContext<T | undefined>(undefined)` is still default-less, and a Provider passing `value={undefined}` counts as no Provider, so both throw `ContextNotFoundError`. The dev message names the context and which case it hit. For an optional context, use `null` as the explicit empty value:

```ts
const Session = createContext<Session | null>(null);
useContext(Session); // null outside a Provider; a Provider may pass null too
```

**Migration:** drop `useX`-with-throw wrappers and call `useContext` directly. If you actively relied on `useContext(ctx)` returning `undefined` for a default-less context, either pass an explicit default to `createContext` (`null` for "empty", not `undefined`) or wrap the call in a try/catch.

### Derived primitives: function-form `createSignal` and `createStore`

2.0 supports function overloads for `createSignal` and `createStore` to represent “derived state” using the same primitives users already know.

#### Function-form `createSignal` (“writable memo”)

`createSignal(fn, options?)` creates a signal whose value is computed by `fn(prev)` and can also be written through its setter. This replaces many `createComputed` “write-back” use cases with an explicit primitive.

```js
// Example: derived signal
const [value, setValue] = createSignal(() => props.something);
// If you want a first-run default for prev, use a default parameter:
const [cached, setCached] = createSignal((prev = props.something) => prev);
// setValue(...) writes like a normal signal; the compute receives prev on recompute.
```

A write to a writable derived value (`createSignal(fn)`, `createStore(fn)`) lands immediately. When one of its sources changes, in the same update or later, the function runs again and receives your write as `prev` (or as the draft for `createStore(fn)`), and it decides what to keep. A write on its own never re-runs the function.

To keep a local value across source changes, keep it in the data, as a flag the function honors:

```ts
const [cards, setCards] = createStore<Card[]>(
  draft => {
    const previous = new Map(draft.map(card => [card.id, card]));
    return serverCards().map(remote => {
      const old = previous.get(remote.id);
      return old?.moveFailed ? { ...remote, column: old.column, moveFailed: true } : remote;
    });
  },
  []
);

const [card, setCard] = createSignal<Card>(prev => {
  const next = source(); // read unconditionally so the dependency survives while pinned
  return prev?.pinned ? prev : next;
});
```

Setting `moveFailed` (or `pinned`) keeps the local value through later updates. Clearing it lets the next source change take over, even when both happen in the same update.

This is the same inside an action and across async holds: a hold changes when the result is shown, not what it is.

A held derivation is not a write: while a transaction holds a value the compute derived (an async dependent of the source is still in flight), a write from outside that transaction joins it and becomes the `prev` of the transaction's re-derivation instead of replacing it — the frame that reveals is `fn(inputs)`, never a value the writer computed against the old frame. A second write to the same value still replaces the first. The same holds for the derived `createStore` below.

#### Function-form `createStore` (derived/projection store)

`createStore(fn, seed, options?)` creates a derived store driven by mutation in `fn(draft)` (and may also return a value / Promise / async iterable). It’s the store analogue for derived shapes and underpins patterns like “selector-like” updates without notifying everything.

Unlike memo/effect `prev`, the second argument here is a real backing host object/array for the derived store. Treat it as an explicit `seed`, not as the old memo-style “initial value”.

```js
// Example: derived store that only flips the active key
const [selected, setSelected] = createStore(draft => {
  const id = selectedId();
  draft[id] = true;
  if (draft._prev != null) delete draft[draft._prev];
  draft._prev = id;
}, {});
```

## Migration / replacement

### `Context.Provider` → context-as-provider

```jsx
// 1.x
<ThemeContext.Provider value="dark">
  <Page />
</ThemeContext.Provider>

// 2.0
<ThemeContext value="dark">
  <Page />
</ThemeContext>
```

### Unowned roots → explicit detachment

- If you relied on roots living “forever,” wrap them in `runWithOwner(null, ...)`.
- Otherwise, prefer creating roots under an existing owner so disposal is automatic.

### `createComputed` removal

If you used `createComputed` to “write back”:

- Prefer split `createEffect(compute, effect)` (RFC 01) when the intent is “react to X and do side effects”.
- Prefer function-form `createSignal` / `createStore` when the intent is “derived state with a setter”.
- Prefer `createMemo` for readonly derived values.

## Removals

| Removed            | Replacement                                                                         |
| ------------------ | ----------------------------------------------------------------------------------- |
| `createComputed`   | `createEffect` (split), function-form `createSignal`/`createStore`, or `createMemo` |
| `Context.Provider` | Use the context directly as the provider component (`<Context value={...}>`)        |

## Alternatives considered

- Keeping `createRoot` detached by default: rejected because it makes leaks and “forever lifetime” accidental.
- Keeping `Context.Provider`: rejected as needless boilerplate and special casing.
- Keeping `createComputed`: rejected because “write-back computations” are harder to reason about in an async/split-effects model.

## Open questions

- Should we provide an explicit “detached root” helper (sugar over `runWithOwner(null, ...)`) for readability?
