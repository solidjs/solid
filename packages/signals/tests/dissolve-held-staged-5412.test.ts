import { expect, it } from "vitest";
import {
  action,
  createMemo,
  createOptimistic,
  createRoot,
  createSignal,
  flush
} from "../src/index.js";

// #5412: dissolving a held guess lane on correction must not drop staging a
// derivation built from the overlay transaction. Without re-enqueue after
// wiping `_pendingValue`, the memo stays stuck on the pre-overlay value even
// after that transaction commits.

function defer<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>(r => {
    resolve = r;
  });
  return { promise, resolve: (v: T) => resolve(v) };
}

const tick = async () => {
  await Promise.resolve();
  await Promise.resolve();
  flush();
};

it("held-lane correction re-derives a memo whose overlay staging was voided (#5412)", async () => {
  const dT2 = defer<void>();
  const dT4 = defer<void>();
  const dAsync = defer<string>();

  let combined!: () => string;
  let routeView!: () => string;
  let dismissAction!: () => Promise<unknown>;
  let t4Action!: () => Promise<unknown>;
  let setServerDismissed!: (v: boolean) => void;

  createRoot(() => {
    const [serverMarks] = createSignal(0);
    const [marks, setMarks] = createOptimistic(() => serverMarks());
    const [serverDismissed, setDismissed] = createSignal(false);
    setServerDismissed = setDismissed;
    const showDialog = createMemo(() => !serverDismissed() && marks() === 0);

    dismissAction = action(function* () {
      setMarks(1);
      yield dT2.promise;
    });

    const [routeId, setRouteId] = createSignal<"account" | "new">("account");
    routeView = createMemo(() => (routeId() === "account" ? "ACCOUNT_VIEW" : dAsync.promise));
    t4Action = action(function* () {
      setRouteId("new");
      yield dT4.promise;
    });

    combined = createMemo(
      () => `${showDialog() ? "DIALOG+" : ""}${routeId()}:${routeView()}`
    );
  });
  flush();

  void dismissAction();
  flush();

  void t4Action();
  flush();

  dAsync.resolve("EDITOR_VIEW");
  await tick();

  setServerDismissed(true);
  dT2.resolve();
  await tick();

  dT4.resolve();
  await tick();

  expect(routeView()).toBe("EDITOR_VIEW");
  expect(combined()).toBe("new:EDITOR_VIEW");
});
