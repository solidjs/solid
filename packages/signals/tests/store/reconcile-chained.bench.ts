import { afterAll, bench } from "vitest";
import { createRoot, createStore, flush, reconcile } from "../../src/index.js";

// A local editable view over a source record. Each refresh replaces all the
// field values, so the source keys and the local overrides fully overlap.
for (const width of [8, 500, 2000]) {
  const record = (offset: number): Record<string, number> =>
    Object.fromEntries(Array.from({ length: width }, (_, i) => [`field${i}`, i + offset]));
  const frames = [record(1), record(2)];
  const { dispose, setView } = createRoot(dispose => {
    const [source] = createStore(record(0));
    const [, setView] = createStore(() => source);
    return { dispose, setView };
  });
  flush();
  let frame = 0;
  setView(reconcile(frames[frame], null));
  flush();
  bench(`reconcile chained record: ${width} overridden fields`, () => {
    frame ^= 1;
    setView(reconcile(frames[frame], null));
    flush();
  });
  afterAll(dispose);
}
