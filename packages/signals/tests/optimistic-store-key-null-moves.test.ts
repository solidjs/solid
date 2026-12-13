/**
 * `key: null`: a row's identity is its index, as the truth reconciles it
 * (D-33). A guess that moves rows rewrites the rows at their new indexes, so
 * a truth landing beneath the guess never writes one index's fields onto a
 * row the guess shows at another (a tear: "c" alone, a list nobody had).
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
type Row = { id: string; n: { v: string } };
const rows = (ids: string) => ids.split("").map(id => ({ id, n: { v: id.toUpperCase() } }));

async function run(guess: (d: Row[]) => void, outside?: string, final = "abc") {
  let server = rows("abc");
  const log: string[] = [];
  let s!: Row[], set!: (fn: (d: Row[]) => void) => void;
  const dispose = createRoot(d => {
    [s, set] = createOptimisticStore(async () => (await Promise.resolve(), server), [] as Row[], {
      key: null
    });
    createRenderEffect(
      () => s.map(r => r.id + r.n.v).join(),
      v => void log.push(v)
    );
    return d;
  });
  await settle();
  let end!: () => void;
  const p = action(function* () {
    set(guess);
    yield new Promise<void>(r => (end = r));
    refresh(s);
  })();
  await settle();
  if (outside) {
    server = rows(outside);
    refresh(s);
    await settle();
  }
  server = rows(final);
  end();
  await p;
  await settle();
  dispose();
  return log;
}

it("a removal, the truth landing beneath it with another row", async () => {
  expect(await run(d => void d.shift(), "bcd", "bcd")).toEqual([
    "aA,bB,cC",
    "bB,cC",
    "bB,cC,dD"
  ]);
});

it("reverse, swap and unshift read every moved row before writing", async () => {
  expect(await run(d => void d.reverse())).toEqual(["aA,bB,cC", "cC,bB,aA", "aA,bB,cC"]);
  expect(
    await run(d => {
      const t = d[0];
      d[0] = d[2];
      d[2] = t;
    })
  ).toEqual(["aA,bB,cC", "cC,bB,aA", "aA,bB,cC"]);
  expect(await run(d => void d.unshift({ id: "x", n: { v: "X" } }))).toEqual([
    "aA,bB,cC",
    "xX,aA,bB,cC",
    "aA,bB,cC"
  ]);
});
