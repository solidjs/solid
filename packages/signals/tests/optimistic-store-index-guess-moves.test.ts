/**
 * D-33: a value guessed at a list index (a plain value, no row) moves with
 * the rows when a later structural write copies the list: the copy carries
 * it, and the index no longer stands over the rows. Before, `shift()` then
 * `unshift("x")` showed "b,a" (one setter) or "b,b" (two actions).
 */
import {
  action,
  createOptimisticStore,
  createRenderEffect,
  createRoot,
  flush,
  refresh
} from "../src/index.js";

const tick = () => new Promise(r => setTimeout(r, 0));
const settle = async () => {
  for (let i = 0; i < 5; i++) {
    flush();
    await tick();
  }
};

for (const shape of ["one setter", "one action", "two actions"] as const)
  it(`shift() then unshift() of plain values (${shape})`, async () => {
    let server = ["a", "b"];
    const log: string[] = [];
    let s!: { list: string[] }, set!: (fn: (d: { list: string[] }) => void) => void;
    const dispose = createRoot(d => {
      [s, set] = createOptimisticStore(async () => (await Promise.resolve(), { list: server }), {
        list: [] as string[]
      });
      createRenderEffect(
        () => s.list.join(),
        v => void log.push(v)
      );
      return d;
    });
    await settle();
    const ends: (() => void)[] = [];
    const ps: Promise<unknown>[] = [];
    const hold = (write: () => void) =>
      ps.push(
        action(function* () {
          write();
          yield new Promise<void>(r => ends.push(r));
          refresh(s);
        })()
      );
    const shift = () => set(d => void d.list.shift());
    const unshift = () => set(d => void d.list.unshift("x"));
    if (shape === "one setter")
      hold(() =>
        set(d => {
          d.list.shift();
          d.list.unshift("x");
        })
      );
    else if (shape === "one action")
      hold(() => {
        shift();
        unshift();
      });
    else {
      hold(shift);
      await settle();
      hold(unshift);
    }
    await settle();
    expect(log.at(-1)).toBe("x,b");
    server = ["x", "b"];
    ends.forEach(e => e());
    await Promise.all(ps);
    await settle();
    expect(log.at(-1)).toBe("x,b");
    expect(log.filter(v => v !== "a,b" && v !== "b" && v !== "x,b")).toEqual([]);
    dispose();
  });
