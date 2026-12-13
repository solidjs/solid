/** @jsxImportSource @solidjs/web */
import { Loading, Show, createMemo, createSignal, latest, onSettled } from "solid-js";
import { isServer } from "@solidjs/web";

function live<T>(value: T, ready?: Promise<void>) {
  async function* values() {
    await ready;
    yield value;
    await new Promise(() => {});
  }
  return Object.assign(values(), { [Symbol.for("solid.LiveSource")]: true });
}

export function App(props: {
  listReady?: Promise<void>;
  overviewReady?: Promise<void>;
  inbox?: () => Promise<string[]>;
}) {
  const list = createMemo(() => live(["a"], props.listReady));
  const id = createMemo(() => latest(list)?.[0]);
  const overview = createMemo(() => (id() ? live(5, props.overviewReady) : undefined));
  const inbox = createMemo(() => (id() ? props.inbox!() : []), {
    ssrSource: "client",
    lazy: true
  });
  const [hydrated, setHydrated] = createSignal(false);
  onSettled(() => {
    if (!isServer) setHydrated(true);
  });

  return (
    <main>
      <i id="hydrated">{hydrated() ? "yes" : "no"}</i>
      <Show when={hydrated()}>
        <Loading fallback={null}>
          <span id="inbox">{inbox().length}</span>
        </Loading>
      </Show>
      <Show when={overview()}>
        <Show when={overview()! > 1}>
          <b id="overview">{overview()}</b>
        </Show>
      </Show>
    </main>
  );
}
