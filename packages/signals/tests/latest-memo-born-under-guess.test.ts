/**
 * D-34: `latest` of a guessed node is the guess until its hold lands, also
 * after a truth landed beneath it. A memo over that node, born while the
 * guess shows, agrees: its staging over the truth beneath is not its newest.
 */
import {
  action,
  createMemo,
  createOptimistic,
  createRoot,
  flush,
  latest,
  refresh
} from "../src/index.js";

const tick = () => new Promise(r => setTimeout(r, 0));
const settle = async () => {
  for (let i = 0; i < 5; i++) {
    flush();
    await tick();
  }
};

it("an unowned memo born under a guess reads the guess through latest()", async () => {
  let server = 3;
  let x!: () => number, setX!: (v: number) => void;
  const dispose = createRoot(d => {
    [x, setX] = createOptimistic(async () => (await Promise.resolve(), server));
    return d;
  });
  await settle();
  let end!: () => void;
  const p = action(function* () {
    setX(2);
    yield new Promise<void>(r => (end = r));
  })();
  await settle();
  const len = createRoot(() => createMemo(() => x()));
  expect([latest(len), latest(x)]).toEqual([2, 2]);
  server = 4;
  refresh(x);
  await settle();
  expect([latest(len), latest(x)]).toEqual([2, 2]);
  end();
  await p;
  await settle();
  expect([latest(len), latest(x)]).toEqual([4, 4]);
  dispose();
});
