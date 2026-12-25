import { afterEach, expect, it } from "vitest";
import {
  action,
  createDeferred,
  createMemo,
  createOptimistic,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  latest
} from "../src/index.js";

// #5118: a guess on an async node whose request reads `latest(s)`, while that
// request is out. The next write to `s` replaces the request, which returned the
// node to the frame and took its lane but not its guess: the next pass crashed
// in `resolveTx`. The guess stays on screen (F-6) until the answer to the
// newest question (F-2), as it does when the request reads `s` plainly.
const tick = async () => {
  for (let i = 0; i < 4; i++) {
    await new Promise(r => setTimeout(r));
    flush();
  }
};

let dispose = () => {};
afterEach(() => dispose());

const readers = {
  direct: (o: () => string) => o,
  memo: (o: () => string) => createMemo(() => o()),
  deferred: (o: () => string) => createDeferred(() => o())
};

for (const reader of ["direct", "memo", "deferred"] as const)
  for (const read of ["latest", "plain"] as const)
    for (const loaded of [false, true])
      for (const open of [false, true])
        it(`a guess stays until the newest answer: ${read} input, read ${reader}, ${loaded ? "after" : "before"} the first answer, action ${open ? "open" : "done"}`, async () => {
          const asks: (() => void)[] = [];
          const shown: string[] = [];
          const [s, setS] = createSignal(0);
          let setO!: (v: string) => void;
          let finish = () => {};
          createRoot(d => {
            dispose = d;
            const [o, set] = createOptimistic(() => {
              const answer = `o:${read === "latest" ? latest(s) : s()}`;
              return new Promise<string>(r => asks.push(() => r(answer)));
            });
            setO = set as any;
            createRenderEffect(readers[reader](o as () => string), v => {
              if (shown.at(-1) !== v) shown.push(v);
            });
          });
          const land = async () => {
            while (asks.length) {
              asks.shift()!();
              await tick();
            }
          };
          flush();
          if (loaded) await land();
          setS(2);
          await tick();
          action(function* () {
            setO("G");
            if (open) yield new Promise<void>(r => (finish = r));
          })();
          await tick();
          setS(3);
          flush();
          await tick();
          expect(shown.at(-1)).toBe("G");
          await land();
          if (open) expect(shown.at(-1)).toBe("G");
          finish();
          await tick();
          await land();
          expect(shown).toEqual([...(loaded ? ["o:0"] : []), "G", "o:3"]);
        });
