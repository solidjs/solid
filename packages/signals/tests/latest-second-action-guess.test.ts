/**
 * A guess written by a second action, while the first action's guess on the
 * same node is still held, shows at once beside a `latest()` reader (F-10).
 * `latest` reads the node's companion; a lane's pass of the companion is the
 * node's newest value, not an answer that waits under the companion's guess.
 */
import {
  action,
  createOptimistic,
  createOptimisticStore,
  createRenderEffect,
  createRoot,
  flush,
  latest
} from "../src/index.js";

const tick = () => new Promise(r => setTimeout(r, 0));
const settle = async () => {
  for (let i = 0; i < 5; i++) {
    flush();
    await tick();
  }
};
const hold = (write: () => void) => {
  let end!: () => void;
  const p = action(function* () {
    write();
    yield new Promise<void>(r => (end = r));
  })();
  return { end: () => end(), p };
};

it("createOptimistic: the second action's guess shows on screen and in latest()", async () => {
  const log: unknown[] = [];
  let setX!: (v: string) => void;
  const dispose = createRoot(d => {
    const [x, set] = createOptimistic(async () => "S");
    setX = set;
    createRenderEffect(x, v => void log.push(v));
    createRenderEffect(
      () => latest(x),
      v => void log.push("latest " + v)
    );
    return d;
  });
  await settle();
  const a = hold(() => setX("G1"));
  await settle();
  const b = hold(() => setX("G2"));
  await settle();
  expect(log).toEqual(["S", "latest S", "G1", "latest G1", "G2", "latest G2"]);
  a.end();
  b.end();
  await Promise.all([a.p, b.p]);
  dispose();
});

it("a keyed optimistic store: a row the second action adds shows", async () => {
  const log: unknown[] = [];
  let set!: (fn: (d: { id: string }[]) => void) => void;
  const dispose = createRoot(d => {
    let rows: { id: string }[];
    [rows, set] = createOptimisticStore(
      async () => {
        await Promise.resolve();
        return [{ id: "a" }, { id: "b" }];
      },
      [] as { id: string }[],
      { key: "id" }
    );
    const show = () => rows.map(r => r.id).join();
    createRenderEffect(show, v => void log.push(v));
    createRenderEffect(
      () => latest(show),
      v => void log.push("latest " + v)
    );
    return d;
  });
  await settle();
  const a = hold(() => set(d => void d.shift()));
  await settle();
  const b = hold(() => set(d => void d.unshift({ id: "x" })));
  await settle();
  expect(log).toEqual(["a,b", "latest a,b", "b", "latest b", "x,b", "latest x,b"]);
  a.end();
  b.end();
  await Promise.all([a.p, b.p]);
  dispose();
});
