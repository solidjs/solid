import { expect, it } from "vitest";
import { createMemo, createRenderEffect, createRoot, flush, refresh } from "../src/index.js";

async function settle() {
  for (let i = 0; i < 12; i++) await Promise.resolve();
  flush();
}

it.each(["Ann", "Bob"])(
  "a first render waiting for two answers runs when a refresh returns %s (D-6, F-9)",
  async name => {
    const initial = Promise.withResolvers<string>();
    const again = Promise.withResolvers<string>();
    const rows = Promise.withResolvers<string>();
    const log: string[] = [];
    const { user, dispose } = createRoot(dispose => {
      let calls = 0;
      const user = createMemo(() => (calls++ ? again.promise : initial.promise));
      const list = createMemo(() => rows.promise);
      createRenderEffect(
        () => `${user()} ${list()}`,
        value => void log.push(value)
      );
      return { user, dispose };
    });

    try {
      initial.resolve("Ann");
      await settle();
      refresh(user);
      await settle();
      rows.resolve("one");
      await settle();
      expect(log).toEqual([]);

      again.resolve(name);
      await settle();
      expect(log).toEqual([`${name} one`]);
    } finally {
      dispose();
    }
  }
);
