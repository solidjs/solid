/**
 * @jsxImportSource @solidjs/web
 * @vitest-environment jsdom
 */
import { expect, test } from "vitest";
import { Errored, Loading, Show, createMemo, createSignal, flush } from "solid-js";
import { render } from "../src/index.js";

const Gate = Show;

test.each([true, false])(
  "mounts the child once when it writes the async source (prior error: %s)",
  async failFirst => {
    let childCreated = 0;

    function Child(props: { onCreate: () => void }) {
      // Bound the loop on a broken runtime while still observing extra mounts.
      if (++childCreated <= 2) props.onCreate();
      return <span>loaded</span>;
    }

    function App() {
      const [source, setSource] = createSignal(0, { ownedWrite: true });
      const bump = () => setSource(value => value + 1);
      let value: true | undefined;
      const load = () => Promise.resolve().then(() => (value = true as const));
      let request = failFirst
        ? Promise.resolve().then(() => {
            throw new Error("first load failed");
          })
        : load();
      const data = createMemo(() => {
        source();
        return value ?? request;
      });
      const retry = (reset: () => void) => {
        request = load();
        bump();
        reset();
      };

      return (
        <Errored
          fallback={(_error, reset) => (
            <button ref={button => button.addEventListener("click", () => retry(reset))}>
              retry
            </button>
          )}
        >
          <Loading fallback="loading">
            <Gate when={data()}>
              <Child onCreate={bump} />
            </Gate>
          </Loading>
        </Errored>
      );
    }

    const container = document.createElement("div");
    const dispose = render(() => <App />, container);
    const settle = async () => {
      for (let i = 0; i < 8; i++) {
        await Promise.resolve();
        flush();
      }
    };
    try {
      await settle();
      if (failFirst) {
        expect(container.textContent).toBe("retry");
        expect(childCreated).toBe(0);
        container.querySelector("button")!.click();
        await settle();
      }
      expect(container.textContent).toBe("loaded");
      expect(childCreated).toBe(1);
    } finally {
      dispose();
    }
  }
);
