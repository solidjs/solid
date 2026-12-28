/**
 * @jsxImportSource solid-js
 * @vitest-environment jsdom
 */
import {
  createEffect,
  createMemo,
  createResource,
  createSignal,
  For,
  onCleanup,
  onMount,
  Show,
  startTransition,
  Suspense,
  type JSX
} from "../../src/index.js";
import { render } from "../src/index.js";
import { afterEach, describe, expect, it, vi } from "vitest";

const container = document.createElement("div");
const reader = document.createElement("div");
let dispose = () => {};
afterEach(() => dispose());

const settle = () => new Promise(resolve => setTimeout(resolve, 10));

/** Counts what a view has set up and what it has cleaned up again. */
const createCounter = () => ({ start: vi.fn(), stop: vi.fn() });
type Counter = ReturnType<typeof createCounter>;

const track = ({ start, stop }: Counter) => {
  start();
  onCleanup(stop);
};
const expectNothingLeft = ({ start, stop }: Counter) =>
  expect(stop).toHaveBeenCalledTimes(start.mock.calls.length);

/** Data that arrives when the spec says so. */
const createPending = () => {
  let finish = () => {};
  const promise = new Promise<string>(resolve => {
    finish = () => resolve("loaded");
  });
  const Data = () => {
    const [data] = createResource(() => promise);
    return <p>{data()}</p>;
  };
  return { Data, finish: () => finish() };
};

/** Starts a navigation to a view that is still loading. */
const navigateTo = async (View: () => JSX.Element) => {
  const { Data, finish } = createPending();
  const [page, setPage] = createSignal("old");
  const [signedIn, setSignedIn] = createSignal(true);
  dispose = render(
    () => (
      <Show when={signedIn()} fallback="login">
        <Suspense fallback="loading">
          <Show when={page() === "new"} fallback={page()}>
            <View />
            <Data />
          </Show>
        </Suspense>
      </Show>
    ),
    container
  );
  void startTransition(() => setPage("new"));
  await settle();
  expect(container.textContent).toBe("old");
  return { finish, signOut: () => setSignedIn(false) };
};

const views: [string, (counter: Counter) => void][] = [
  ["an effect", counter => createEffect(() => track(counter))],
  ["onMount", counter => onMount(() => track(counter))]
];

describe.each(views)("%s of a view that is still loading", (_, setUp) => {
  it("runs once the view is shown, and is cleaned up with it", async () => {
    const counter = createCounter();
    const { finish, signOut } = await navigateTo(() => {
      setUp(counter);
      return null;
    });
    expect(counter.start).not.toHaveBeenCalled();

    finish();
    await settle();
    expect(container.textContent).toBe("loaded");
    expect(counter.start).toHaveBeenCalledTimes(1);
    expect(counter.stop).not.toHaveBeenCalled();

    signOut();
    expect(counter.stop).toHaveBeenCalledTimes(1);
  });

  it("never runs when an update removes the view first", async () => {
    const counter = createCounter();
    const { finish, signOut } = await navigateTo(() => {
      setUp(counter);
      return null;
    });
    signOut();
    finish();
    await settle();
    expect(container.textContent).toBe("login");
    expect(counter.start).not.toHaveBeenCalled();
  });

  it("never runs when its root is disposed first and another view opens later", async () => {
    const counter = createCounter();
    await navigateTo(() => {
      setUp(counter);
      return null;
    });
    dispose();

    const { finish } = await navigateTo(() => null);
    finish();
    await settle();
    expect(container.textContent).toBe("loaded");
    expect(counter.start).not.toHaveBeenCalled();
  });
});

it("does not run a memo again after its view was removed", async () => {
  const counter = createCounter();
  const [source, setSource] = createSignal(0);
  const { finish, signOut } = await navigateTo(() => {
    createMemo(() => {
      source();
      track(counter);
    });
    return null;
  });
  // The transition repeats the memo in a microtask, after the view is gone.
  setSource(1);
  signOut();
  const runs = counter.start.mock.calls.length;
  await settle();
  finish();
  await settle();
  expect(counter.start).toHaveBeenCalledTimes(runs);
  expectNothingLeft(counter);
});

it("does not run the effects of a row that was removed while its boundary was loading", async () => {
  const counter = createCounter();
  const { Data, finish } = createPending();
  const [rows, setRows] = createSignal(["a", "b"]);
  dispose = render(
    () => (
      <Suspense fallback="loading">
        <For each={rows()}>
          {() => {
            // Not in a component, which would have an owner of its own.
            createEffect(() => track(counter));
            return null;
          }}
        </For>
        <Data />
      </Suspense>
    ),
    container
  );
  await settle();
  expect(counter.start).not.toHaveBeenCalled();

  void startTransition(() => setRows(["a"]));
  await settle();
  finish();
  await settle();
  expect(container.textContent).toBe("loaded");
  expect(counter.start).toHaveBeenCalledTimes(1);
  dispose();
  expectNothingLeft(counter);
});

it("does not run an effect again when its cleanup writes a signal", async () => {
  const counter = createCounter();
  const [id, setId] = createSignal(1);
  const [open, setOpen] = createSignal(false);
  const { Data, finish } = createPending();
  const disposeReader = render(() => <p>{String(open())}</p>, reader);
  dispose = render(
    () => (
      <Suspense>
        {(() => {
          createEffect(() => {
            id();
            track(counter);
            setOpen(true);
            onCleanup(() => setOpen(false));
          });
          return null;
        })()}
        <Show when={id() > 1}>
          <Data />
        </Show>
      </Suspense>
    ),
    container
  );
  void startTransition(() => setId(2));
  await settle();
  expect(counter.start).toHaveBeenCalledTimes(1);

  // Disposing the pending data ends the transition inside the cleanup.
  dispose();
  setId(3);
  finish();
  await settle();
  expect(counter.start).toHaveBeenCalledTimes(1);
  expectNothingLeft(counter);
  disposeReader();
});
