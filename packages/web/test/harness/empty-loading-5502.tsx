/** @jsxImportSource @solidjs/web */
import { createMemo, createSignal, Loading } from "solid-js";

export const shapes = ["siblings", "fallback"] as const;
export type Shape = (typeof shapes)[number];

export function createApp(shape: Shape) {
  let next!: () => void;
  function App() {
    const [id, setId] = createSignal(1);
    const name = createMemo(async () => {
      const current = id();
      if (current === 1) await new Promise(resolve => setTimeout(resolve, 15));
      return "Ada" + current;
    });
    next = () => setId(2);
    if (shape === "sole")
      return (
        <main>
          <Loading>Hello {name()}!</Loading>
        </main>
      );
    return (
      <main>
        <h1>Profile</h1>
        <Loading fallback={shape === "fallback" ? "loading" : undefined}>{name()}</Loading>
        <p>End</p>
      </main>
    );
  }
  return { App, next: () => next() };
}
