/**
 * #5240 (X4, F-6): a render effect that reads two guesses only through
 * `latest()` is kept for each hold's landing, not marked pending by the
 * refresh beneath a guess: it holds nothing, so it ties two unrelated actions
 * together nowhere.
 */
import { expect, it } from "vitest";
import {
  action,
  createOptimistic,
  createRenderEffect,
  createRoot,
  flush,
  latest,
  refresh
} from "../src/index.js";
import { transactions } from "../src/core/scheduler.js";

const settle = async () => {
  for (let i = 0; i < 4; i++) {
    await Promise.resolve();
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};

it("two actions stay apart beside a latest() reader of both guesses", async () => {
  let server = "B";
  const shown: string[] = [];
  const h = createRoot(dispose => {
    const [x, setX] = createOptimistic(async () => server);
    const [z, setZ] = createOptimistic(async () => server);
    createRenderEffect(
      () => latest(x) + "/" + latest(z),
      v => void shown.push(v)
    );
    return { x, setX, z, setZ, dispose };
  });
  const endX = Promise.withResolvers<void>(),
    endZ = Promise.withResolvers<void>();
  try {
    await settle();
    const saveX = action(function* () {
      h.setX("GX");
      yield endX.promise;
    })();
    await settle();
    const saveZ = action(function* () {
      h.setZ("GZ");
      yield endZ.promise;
    })();
    await settle();
    server = "S";
    refresh(h.x);
    await settle();
    refresh(h.z);
    await settle();
    expect(shown.at(-1)).toBe("GX/GZ");
    expect(transactions.length).toBe(2);
    endZ.resolve();
    await saveZ;
    await settle();
    expect(shown.at(-1)).toBe("GX/S");
    expect(transactions.length).toBe(1);
    endX.resolve();
    await saveX;
    await settle();
    expect(shown.at(-1)).toBe("S/S");
    expect(transactions.length).toBe(0);
  } finally {
    h.dispose();
  }
});
