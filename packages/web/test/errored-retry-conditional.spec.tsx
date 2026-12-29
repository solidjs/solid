/**
 * @jsxImportSource @solidjs/web
 * @vitest-environment jsdom
 */
import { expect, test } from "vitest";
import { render } from "@solidjs/web";
import { createMemo, createSignal, Errored, flush, Loading, Show } from "solid-js";

test.each(["show", "ternary", "and"])(
  "a %s child that refetches after recovery mounts once for equal answers (D-10, D-41)",
  async kind => {
    const root = document.createElement("div");
    document.body.append(root);
    const [version, write] = createSignal(0, { ownedWrite: true });
    const requests: PromiseWithResolvers<string>[] = [];
    let mounts = 0;
    function Child() {
      if (++mounts < 4) write(n => n + 1);
      return <p>loaded</p>;
    }
    function App() {
      const data = createMemo(() => {
        version();
        const request = Promise.withResolvers<string>();
        requests.push(request);
        return request.promise;
      });
      const content = () => {
        if (kind === "show")
          return (
            <Loading fallback="waiting">
              <Show when={data()}>
                <Child />
              </Show>
            </Loading>
          );
        if (kind === "and") return <Loading fallback="waiting">{data() && <Child />}</Loading>;
        return <Loading fallback="waiting">{data() ? <Child /> : null}</Loading>;
      };
      return (
        <Errored fallback={(_, reset) => <button onClick={reset}>retry</button>}>
          {content()}
        </Errored>
      );
    }
    const dispose = render(() => <App />, root);
    const tick = async () => {
      await new Promise<void>(resolve => setTimeout(resolve, 0));
      flush();
    };
    try {
      requests[0].reject(new Error("offline"));
      await tick();
      expect(root.textContent).toBe("retry");
      root.querySelector("button")!.click();
      await tick();
      requests[1].resolve("answer");
      await tick();
      requests[2].resolve("answer");
      await tick();
      expect(mounts).toBe(1);
      expect(requests).toHaveLength(3);
      expect(root.textContent).toBe("loaded");
      write(n => n + 1);
      await tick();
      requests[3].resolve("");
      await tick();
      expect(root.textContent).toBe("");
    } finally {
      dispose();
      root.remove();
    }
  }
);
