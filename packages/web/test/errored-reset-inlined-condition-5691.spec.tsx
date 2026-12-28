/**
 * @jsxImportSource @solidjs/web
 * @vitest-environment jsdom
 *
 * #5691: after an async memo's first load fails and `<Errored>` is reset, a
 * child that writes one of the memo's dependencies while it mounts is
 * re-created endlessly under a compiler-inlined condition (a lowered `<Show>`,
 * a ternary or `&&`) when the memo starts a new request on every pass.
 */
import { expect, test } from "vitest";
import { Errored, Loading, Show, createMemo, createSignal, flush } from "solid-js";
import { render, type JSX } from "../src/index.js";

function createHarness() {
  let childCreated = 0;
  let requests = 0;
  const pending: { resolve: (value: string) => void; reject: (error: Error) => void }[] = [];
  const [version, setVersion] = createSignal(0, { ownedWrite: true });

  function Child() {
    childCreated++;
    // Bound a broken runtime while still observing extra mounts.
    if (childCreated <= 100) setVersion(v => v + 1);
    return <p>loaded</p>;
  }

  const load = () =>
    new Promise<string>((resolve, reject) => {
      requests++;
      pending.push({ resolve, reject });
    });

  const settle = async () => {
    for (let i = 0; i < 8; i++) {
      await Promise.resolve();
      flush();
    }
  };

  const run = async (App: () => JSX.Element, failFirst: boolean) => {
    const container = document.body.appendChild(document.createElement("div"));
    const dispose = render(() => <App />, container);
    await settle();
    if (failFirst) {
      pending.shift()!.reject(new Error("offline"));
      await settle();
      expect(container.textContent).toBe("retry");
      container.querySelector("button")!.click();
      await settle();
    }
    // Every request answers the same value. A runtime that remounts on each
    // answer starts another request, so the bound leaves it pending.
    for (let i = 0; i < 10 && pending.length; i++) {
      pending.shift()!.resolve("answer");
      await settle();
    }
    return { container, dispose };
  };

  return {
    Child,
    version,
    load,
    run,
    childCreated: () => childCreated,
    requests: () => requests,
    pending
  };
}

function expectOnce(h: ReturnType<typeof createHarness>, container: HTMLElement) {
  expect(h.childCreated()).toBe(1);
  expect(container.textContent).toBe("loaded");
  expect(h.requests()).toBeLessThanOrEqual(4);
  expect(h.pending.length).toBe(0);
}

test("an inlined ternary mounts the child once after an Errored reset", async () => {
  const h = createHarness();
  function App() {
    const data = createMemo(() => {
      h.version();
      return h.load();
    });
    return (
      <Errored
        fallback={(_error, reset) => (
          <button ref={button => button.addEventListener("click", () => reset())}>retry</button>
        )}
      >
        <Loading fallback={<p>loading</p>}>{data() ? <h.Child /> : null}</Loading>
      </Errored>
    );
  }
  const { container, dispose } = await h.run(App, true);
  try {
    expectOnce(h, container);
  } finally {
    dispose();
    container.remove();
  }
});

test("an inlined && mounts the child once after an Errored reset", async () => {
  const h = createHarness();
  function App() {
    const data = createMemo(() => {
      h.version();
      return h.load();
    });
    return (
      <Errored
        fallback={(_error, reset) => (
          <button ref={button => button.addEventListener("click", () => reset())}>retry</button>
        )}
      >
        <Loading fallback={<p>loading</p>}>{data() && <h.Child />}</Loading>
      </Errored>
    );
  }
  const { container, dispose } = await h.run(App, true);
  try {
    expectOnce(h, container);
  } finally {
    dispose();
    container.remove();
  }
});

test("a plain Show mounts the child once after an Errored reset", async () => {
  const h = createHarness();
  function App() {
    const data = createMemo(() => {
      h.version();
      return h.load();
    });
    return (
      <Errored
        fallback={(_error, reset) => (
          <button ref={button => button.addEventListener("click", () => reset())}>retry</button>
        )}
      >
        <Loading fallback={<p>loading</p>}>
          <Show when={data()}>
            <h.Child />
          </Show>
        </Loading>
      </Errored>
    );
  }
  const { container, dispose } = await h.run(App, true);
  try {
    expectOnce(h, container);
  } finally {
    dispose();
    container.remove();
  }
});

test("controls: Gate = Show, keyed Show and a first load that succeeds mount once", async () => {
  const Gate = Show;

  const gate = createHarness();
  function GateApp() {
    const data = createMemo(() => {
      gate.version();
      return gate.load();
    });
    return (
      <Errored
        fallback={(_error, reset) => (
          <button ref={button => button.addEventListener("click", () => reset())}>retry</button>
        )}
      >
        <Loading fallback={<p>loading</p>}>
          <Gate when={data()}>
            <gate.Child />
          </Gate>
        </Loading>
      </Errored>
    );
  }
  const gateRun = await gate.run(GateApp, true);
  try {
    expectOnce(gate, gateRun.container);
  } finally {
    gateRun.dispose();
    gateRun.container.remove();
  }

  const keyed = createHarness();
  function KeyedApp() {
    const data = createMemo(() => {
      keyed.version();
      return keyed.load();
    });
    return (
      <Errored
        fallback={(_error, reset) => (
          <button ref={button => button.addEventListener("click", () => reset())}>retry</button>
        )}
      >
        <Loading fallback={<p>loading</p>}>
          <Show when={data()} keyed>
            {(value: unknown) => <keyed.Child />}
          </Show>
        </Loading>
      </Errored>
    );
  }
  const keyedRun = await keyed.run(KeyedApp, true);
  try {
    expectOnce(keyed, keyedRun.container);
  } finally {
    keyedRun.dispose();
    keyedRun.container.remove();
  }

  const first = createHarness();
  function FirstApp() {
    const data = createMemo(() => {
      first.version();
      return first.load();
    });
    return (
      <Errored
        fallback={(_error, reset) => (
          <button ref={button => button.addEventListener("click", () => reset())}>retry</button>
        )}
      >
        <Loading fallback={<p>loading</p>}>{data() ? <first.Child /> : null}</Loading>
      </Errored>
    );
  }
  const firstRun = await first.run(FirstApp, false);
  try {
    expectOnce(first, firstRun.container);
  } finally {
    firstRun.dispose();
    firstRun.container.remove();
  }
});

test("a memo the retried content created stays live for a reader outside it", async () => {
  const pending: { resolve: (value: string) => void; reject: (error: Error) => void }[] = [];
  const [view, setView] = createSignal(0);
  const [price, setPrice] = createSignal(1);
  let doubled: (() => number) | undefined;
  let retry!: () => void;
  const settle = async () => {
    for (let i = 0; i < 8; i++) {
      await Promise.resolve();
      flush();
    }
  };
  const container = document.body.appendChild(document.createElement("div"));
  const dispose = render(() => {
    const data = createMemo(
      () => new Promise<string>((resolve, reject) => pending.push({ resolve, reject }))
    );
    return (
      <>
        <Errored fallback={(_error, reset) => ((retry = reset), (<p>retry</p>))}>
          <Loading fallback={<p>loading</p>}>
            {(() => {
              view();
              doubled ??= createMemo(() => 2 * price());
              return data() ? <p>answer</p> : null;
            })()}
          </Loading>
        </Errored>
        <output>
          {price()}:{doubled!()}
        </output>
      </>
    );
  }, container);
  const summary = () => container.querySelector("output")!.textContent;
  try {
    await settle();
    pending.shift()!.reject(new Error("offline"));
    await settle();
    retry();
    await settle();
    setView(1);
    await settle();
    setPrice(3);
    await settle();
    expect(summary()).toBe("3:6");
    pending.shift()!.resolve("answer");
    await settle();
    expect(container.textContent).toBe("answer3:6");
  } finally {
    dispose();
    container.remove();
  }
});
