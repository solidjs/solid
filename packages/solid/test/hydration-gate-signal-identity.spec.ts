/** @vitest-environment jsdom */
// A client-source facade (`ssrSource: "client"`) gates its first compute on
// an internal signal the server never creates. Under deferred hydration's
// plain-signal identities that signal must not take a name under the
// caller's owner: the next user signal would be `<id>~1` on the client
// against `<id>~0` on the server, and a write to it would miss its reader
// (solid-primitives#1183).
import { afterEach, describe, expect, test } from "vitest";
import { setSignalIdentities, setWriteHook, signalName } from "@solidjs/signals";
import {
  enableHydration,
  sharedConfig,
  createEffect,
  createMemo,
  createRoot,
  createSignal,
  createStore
} from "../src/client/hydration.js";

enableHydration();

afterEach(() => {
  sharedConfig.hydrating = false;
  sharedConfig.has = undefined;
  sharedConfig.load = undefined;
  setWriteHook(null);
  setSignalIdentities(false);
});

function nextSignalName(before: () => void): string | undefined {
  sharedConfig.hydrating = true;
  sharedConfig.has = () => false;
  sharedConfig.load = () => undefined;
  setSignalIdentities(true);
  let name: string | undefined;
  setWriteHook(node => (name = signalName(node)));
  const set = createRoot(
    () => {
      before();
      return createSignal(0)[1];
    },
    { id: "t" }
  );
  set(1);
  return name;
}

describe("client-source gates take no signal identity", () => {
  test("control: nothing before", () => {
    expect(nextSignalName(() => {})).toBe("t~0");
  });
  test("memo", () => {
    expect(nextSignalName(() => createMemo(() => true, { ssrSource: "client" } as any))).toBe(
      "t~0"
    );
  });
  test("async memo with loadingValue", () => {
    expect(
      nextSignalName(() =>
        createMemo(async () => 1, { ssrSource: "client", loadingValue: undefined } as any)
      )
    ).toBe("t~0");
  });
  test("store", () => {
    expect(nextSignalName(() => createStore(() => ({ a: 1 }), null, { ssrSource: "client" }))).toBe(
      "t~0"
    );
  });
  test("effect", () => {
    expect(
      nextSignalName(() =>
        createEffect(
          () => 1,
          () => {},
          { ssrSource: "client" } as any
        )
      )
    ).toBe("t~0");
  });
});

// solid-primitives#1183 casts around this: `transparent` is honored at
// runtime on `createTrackedEffect` (and so on a client-only `onSettled`
// built from it), and is now in its option type.
describe("createTrackedEffect transparent", () => {
  test("takes no child id", async () => {
    const { createTrackedEffect, createOwner } = await import("@solidjs/signals");
    const idAfter = (before: () => void) =>
      createRoot(
        () => {
          before();
          return createOwner().id;
        },
        { id: "t" }
      );
    const plain = idAfter(() => {});
    expect(idAfter(() => createTrackedEffect(() => {}, { transparent: true }))).toBe(plain);
    expect(idAfter(() => createTrackedEffect(() => {}))).not.toBe(plain);
  });
});
