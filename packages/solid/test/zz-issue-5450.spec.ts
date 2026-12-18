import { describe, expect, it } from "vitest";
import {
  Suspense,
  createComponent,
  createEffect,
  createMemo,
  createResource,
  createRoot,
  createSignal,
  onCleanup,
  startTransition
} from "../src/index.js";

import "./MessageChannel";

const tick = () => new Promise(resolve => setTimeout(resolve));
const read = (value: any): any => {
  while (typeof value === "function") value = value();
  return Array.isArray(value) ? value.map(read) : value;
};

async function run(writeOutside: boolean) {
  let mounted = 0;
  let answer: (v: string) => void = () => {};
  const [page, setPage] = createSignal("old");
  const [online, setOnline] = createSignal(true);

  const NewPage = () => {
    const [data] = createResource<string>(() => new Promise<string>(resolve => (answer = resolve)));
    createEffect(() => {
      mounted += 1;
      onCleanup(() => (mounted -= 1));
    });
    return createMemo(() => data());
  };

  const dispose = createRoot(dispose => {
    const app = createComponent(Suspense, {
      get children() {
        return createMemo(() => {
          online();
          return page() === "old" ? "old" : createComponent(NewPage as any, {});
        }) as any;
      }
    });
    createEffect(() => read(app));
    return dispose;
  });

  const navigation = startTransition(() => setPage("new"));
  await tick();
  if (writeOutside) setOnline(false);
  await tick();
  answer("ready");
  await navigation;
  await tick();
  const afterCommit = mounted;
  dispose();
  return { afterCommit, afterDispose: mounted };
}

describe("issue 5450: effects disposed while a transition is pending", () => {
  it("runs the new page effect once when nothing is written outside the transition", async () => {
    expect(await run(false)).toEqual({ afterCommit: 1, afterDispose: 0 });
  });

  it("does not run an effect that was disposed while the transition was pending", async () => {
    expect(await run(true)).toEqual({ afterCommit: 1, afterDispose: 0 });
  });
});
