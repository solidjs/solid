/**
 * @jsxImportSource @solidjs/web
 * @vitest-environment jsdom
 */
import { expect, test } from "vitest";
import {
  Loading,
  Show,
  createMemo,
  createOptimistic,
  createSignal,
  flush,
  latest,
  refresh
} from "solid-js";
import { render } from "@solidjs/web";

// F-1: the direct and derived views of the answer agree when the final input commits.
test("a visible optimistic derivation updates after a refresh and superseded requests", async () => {
  const [input, setInput] = createSignal(0);
  const replies: (() => void)[] = [];
  let revision = 0;
  let reload!: () => void;
  const el = document.body.appendChild(document.createElement("div"));
  const settle = async () => {
    flush();
    for (let i = 0; i < 5; i++) {
      await new Promise(resolve => setTimeout(resolve));
      flush();
    }
  };
  const answerRequests = async () => {
    for (const reply of replies.splice(0)) reply();
    await settle();
  };

  const App = () => {
    const answer = createMemo(() => {
      const value = `${latest(input)}@${revision}`;
      return new Promise<string>(resolve => replies.push(() => resolve(value)));
    });
    reload = () => {
      revision++;
      void refresh(answer);
    };
    const [derived] = createOptimistic(() => answer());
    return (
      <>
        <b title={String(input())} lang={answer()}>
          {input()}
        </b>{" "}
        <Show when={derived().endsWith("@1")} fallback="none">
          <i>{derived()}</i>
        </Show>
      </>
    );
  };
  const dispose = render(
    () => (
      <Loading fallback="loading">
        <App />
      </Loading>
    ),
    el
  );

  try {
    await settle();
    await answerRequests();
    expect(el.textContent).toBe("0 none");

    reload();
    await settle();
    await answerRequests();
    expect(el.textContent).toBe("0 0@1");

    for (const value of [3, 0, 5]) {
      setInput(value);
      await settle();
    }
    expect(el.textContent).toBe("0 0@1");

    for (let i = 0; replies.length && i < 5; i++) await answerRequests();
    expect(replies).toHaveLength(0);
    expect(el.querySelector("b")?.lang).toBe("5@1");
    expect(el.textContent).toBe("5 5@1");
  } finally {
    dispose();
    el.remove();
  }
});
