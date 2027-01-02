/**
 * @jsxImportSource @solidjs/web
 * @vitest-environment jsdom
 */
import { describe, expect, test } from "vitest";
import { createMemo, createSignal, flush, Show } from "solid-js";
import { render } from "@solidjs/web";

type User = { name: string };

describe("#5869: Show with a sibling memo in the same text binding", () => {
  test("closing the branch skips the old binding and the next toggle still works", () => {
    const [user, setUser] = createSignal<User | null>(null);
    const Profile = () => {
      const status = createMemo(() => (user() ? "signed in" : "signed out"));
      const current = createMemo(() => user());
      return <Show when={current()}>{value => <p>{`${value().name} is ${status()}`}</p>}</Show>;
    };
    const App = () => (
      <>
        <button onClick={() => setUser(user() ? null : { name: "Ada" })}>Toggle</button>
        <Profile />
      </>
    );
    const root = document.body.appendChild(document.createElement("div"));
    const dispose = render(() => <App />, root);
    try {
      const button = root.querySelector("button")!;
      expect(root.textContent).toBe("Toggle");
      for (const expected of ["ToggleAda is signed in", "Toggle", "ToggleAda is signed in"]) {
        button.click();
        flush();
        expect(root.textContent).toBe(expected);
      }
    } finally {
      dispose();
      root.remove();
    }
  });

  test.each([false, true])("fallback and truthy replacements (keyed = %s)", keyed => {
    const [user, setUser] = createSignal<User | null>({ name: "Ada" });
    const Profile = () => {
      const status = createMemo(() => (user() ? "signed in" : "signed out"));
      const current = createMemo(() => user());
      if (keyed)
        return (
          <Show keyed when={current()} fallback={<i>{status()}</i>}>
            {value => <p>{`${value.name} is ${status()}`}</p>}
          </Show>
        );
      return (
        <Show when={current()} fallback={<i>{status()}</i>}>
          {value => <p>{`${value().name} is ${status()}`}</p>}
        </Show>
      );
    };
    const root = document.createElement("div");
    const dispose = render(() => <Profile />, root);
    try {
      const first = root.querySelector("p");
      expect(root.innerHTML).toBe("<p>Ada is signed in</p>");
      setUser({ name: "Grace" });
      flush();
      expect(root.innerHTML).toBe("<p>Grace is signed in</p>");
      expect(root.querySelector("p") === first).toBe(!keyed);
      setUser(null);
      flush();
      expect(root.innerHTML).toBe("<i>signed out</i>");
      setUser({ name: "Ada" });
      flush();
      expect(root.innerHTML).toBe("<p>Ada is signed in</p>");
    } finally {
      dispose();
    }
  });
});
