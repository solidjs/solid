import { expect, test } from "vitest";
import {
  addEvent,
  delegateEvents,
  getNextElement,
  hydrate,
  runHydrationEvents
} from "@solidjs/web";

test.each([
  { removed: true, name: "removed", afterFirstHydration: ["b"] },
  { removed: false, name: "still mounted", afterFirstHydration: [] }
])("an unclaimed event from a root that is $name", async ({ removed, afterFirstHydration }) => {
  const rootA = document.createElement("div");
  const rootB = document.createElement("div");
  rootA.innerHTML = '<button _hk="a0">A</button>';
  rootB.innerHTML = '<button _hk="b0">B</button>';
  document.body.append(rootA, rootB);

  const events: [HTMLButtonElement, Event, EventTarget | null][] = [];
  const hydration = { events, completed: new WeakSet(), r: {} };
  const globals = globalThis as typeof globalThis & { _$HY?: typeof hydration };
  globals._$HY = hydration;

  for (const root of [rootA, rootB]) {
    const button = root.querySelector("button")!;
    button.addEventListener("click", event => events.push([button, event, event.target]), {
      capture: true,
      once: true
    });
    button.click();
  }
  if (removed) rootA.remove();

  const order: string[] = [];
  const disposers: (() => void)[] = [];
  const hydrateRoot = (root: HTMLDivElement, renderId: string) =>
    hydrate(
      () => {
        const button = getNextElement();
        addEvent(button, "click", () => order.push(renderId), true);
        runHydrationEvents();
        return button;
      },
      root,
      { renderId }
    );

  delegateEvents(["click"]);
  try {
    disposers.push(hydrateRoot(rootB, "b"));
    await Promise.resolve();
    expect(order).toEqual(afterFirstHydration);

    if (!removed) {
      disposers.push(hydrateRoot(rootA, "a"));
      await Promise.resolve();
      expect(order).toEqual(["a", "b"]);
    }
  } finally {
    for (const dispose of disposers) dispose();
    rootA.remove();
    rootB.remove();
    delete globals._$HY;
  }
});
