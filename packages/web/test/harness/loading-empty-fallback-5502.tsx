/**
 * @jsxImportSource @solidjs/web
 *
 * #5502: a streamed `<Loading>` whose fallback renders nothing, with content
 * that is text outside any element. The client hydrates from the shell (the
 * fragment still out) or after every chunk is in; either way the page must
 * show the server's text once, on the server's node, and a later write must
 * replace that text in place.
 *
 * Compiled with both generates: test/server/loading-empty-fallback-5502.gen.spec.tsx
 * writes the chunks test/hydration/loading-empty-fallback-5502.spec.tsx replays.
 */
import { createMemo, createSignal, Loading } from "solid-js";
import { isServer } from "@solidjs/web";

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const RealPromise = Promise;

export type EmptyFallback = undefined | null | "" | "empty-fragment";
export const emptyFallbacks: { name: string; fallback: EmptyFallback }[] = [
  { name: "omitted", fallback: undefined },
  { name: "null", fallback: null },
  { name: "empty-string", fallback: "" },
  { name: "empty-fragment", fallback: "empty-fragment" }
];

export type Shape =
  | "siblings"
  | "sole"
  | "mixed-siblings"
  | "mixed-sole"
  | "wrapped"
  | "text-fallback";
export const shapes: Shape[] = [
  "siblings",
  "sole",
  "mixed-siblings",
  "mixed-sole",
  "wrapped",
  "text-fallback"
];

export const artifactName = (shape: Shape, fallback: string) =>
  `loading-empty-fallback-5502-${shape}-${fallback}`;

function fallbackProp(fallback: EmptyFallback) {
  if (fallback === "empty-fragment") return <></>;
  return fallback;
}

export function createApp(shape: Shape, fallback: EmptyFallback = undefined) {
  const [id, setId] = createSignal(1);
  let asks = 0;
  function App() {
    const name = createMemo(async () => {
      const current = id();
      if (!isServer && Promise === RealPromise) asks++;
      await sleep(10);
      return "Ada" + current;
    });
    const fb = fallbackProp(fallback);
    const loading =
      shape === "text-fallback" ? (
        <Loading fallback="loading">{name()}</Loading>
      ) : shape === "wrapped" ? (
        <Loading fallback={fb}>
          <b>{name()}</b>
        </Loading>
      ) : shape === "mixed-siblings" || shape === "mixed-sole" ? (
        <Loading fallback={fb}>Hello {name()}!</Loading>
      ) : (
        <Loading fallback={fb}>{name()}</Loading>
      );
    if (shape === "sole" || shape === "mixed-sole" || shape === "wrapped")
      return <main>{loading}</main>;
    return (
      <main>
        <h1>Profile</h1>
        {loading}
        <p>end</p>
      </main>
    );
  }
  return { App, write: (v: number) => setId(v), asks: () => asks };
}

export function servedText(shape: Shape) {
  if (shape === "text-fallback") return "Profileloadingend";
  return shape === "siblings" || shape === "mixed-siblings" ? "Profileend" : "";
}

export function contentText(shape: Shape, id = 1) {
  const name = "Ada" + id;
  if (shape === "mixed-siblings") return "ProfileHello " + name + "!end";
  if (shape === "mixed-sole") return "Hello " + name + "!";
  if (shape === "siblings" || shape === "text-fallback") return "Profile" + name + "end";
  return name;
}
