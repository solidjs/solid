import { expect, test } from "vitest";
import {
  action,
  createMemo,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  isPending
} from "../src/index.js";

const settle = async () => {
  for (let i = 0; i < 5; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};

/** A panel over documents 1 and 2; document 1's score loads. `probe` asks about
 * the picked document's score, or about something settled. */
function panel(o: {
  gate: "memo" | "effect";
  content: "inline" | "nested";
  how: "action" | "setter";
  probe: "picked" | "other";
  asked: "before" | "by the switch";
}) {
  const paints: string[] = [];
  let doc = 0,
    label = "",
    finish!: (v: number) => void,
    queued = false;
  const paint = () => {
    if (queued) return;
    queued = true;
    queueMicrotask(() => ((queued = false), paints.push(doc + " " + label)));
  };
  const api = createRoot(dispose => {
    const [checking, setChecking] = createSignal(false);
    const [picked, setPicked] = createSignal(2);
    const other = createMemo(() => 7);
    const first = createMemo<any>(() =>
      (o.asked === "before" ? checking() : picked() === 1)
        ? new Promise<number>(r => (finish = r))
        : 0
    );
    const second = createMemo(() => 0);
    const result = () => {
      const id = picked();
      return "score of " + id + ": " + (id === 1 ? first() : second());
    };
    const body = (): any => {
      const id = picked();
      const pending = isPending(o.probe === "other" ? other : id === 1 ? first : second);
      return pending ? "checking" : o.content === "inline" ? result() : createMemo(result);
    };
    const show = (x: any) => (typeof x === "function" ? x() : x);
    createRenderEffect(picked, v => ((doc = v), paint()));
    const shown = o.gate === "memo" ? createMemo(body) : body;
    createRenderEffect(
      () => show(shown()),
      v => ((label = v), paint())
    );
    return {
      dispose,
      check: () => void setChecking(true),
      pick:
        o.how === "setter"
          ? () => void setPicked(1)
          : action(function* () {
              setPicked(1);
            })
    };
  });
  return { ...api, paints, finish: () => finish(81) };
}

for (const how of ["action", "setter"] as const)
  for (const gate of ["memo", "effect"] as const)
    for (const content of ["inline", "nested"] as const)
      for (const asked of ["before", "by the switch"] as const) {
        const name = `${how}, ${gate} gate, ${content} content, asked ${asked}`;
        // The gate reads ahead of the switch and never holds it (F-1, D-25), and an
        // action that has ended is no different from the setter in it.
        test(`a switch shows at once beside "checking": ${name}`, async () => {
          const p = panel({ how, gate, content, asked, probe: "picked" });
          await settle();
          p.check();
          await settle();
          p.paints.length = 0;
          p.pick();
          await settle();
          expect(p.paints).toEqual(["1 checking"]);
          p.finish();
          await settle();
          expect(p.paints).toEqual(["1 checking", "1 score of 1: 81"]);
          p.dispose();
        });
        // Its own probe says nothing of the request, so the content holds the switch,
        // and both show together (F-1, F-2).
        test(`a switch waits with content no probe covers: ${name}`, async () => {
          const p = panel({ how, gate, content, asked, probe: "other" });
          await settle();
          p.check();
          await settle();
          p.paints.length = 0;
          p.pick();
          await settle();
          expect(p.paints).toEqual([]);
          p.finish();
          await settle();
          expect(p.paints).toEqual(["1 score of 1: 81"]);
          p.dispose();
        });
      }

test("a request made before the probe holds a switch made in an action", async () => {
  const paints: string[] = [];
  let pick!: () => unknown, finish!: (v: string) => void;
  const dispose = createRoot(dispose => {
    const [picked, setPicked] = createSignal(2);
    const other = createMemo(() => 7);
    const text = createMemo<any>(() =>
      picked() === 1 ? new Promise<string>(r => (finish = r)) : "two"
    );
    createRenderEffect(
      () => picked() + " " + text(),
      v => void paints.push(v)
    );
    createRenderEffect(
      () => picked() + (isPending(other) ? " pending" : " settled"),
      v => void paints.push(v)
    );
    pick = action(function* () {
      setPicked(1);
    });
    return dispose;
  });
  await settle();
  paints.length = 0;
  pick();
  await settle();
  expect(paints).toEqual([]);
  finish("one");
  await settle();
  expect(paints.sort()).toEqual(["1 one", "1 settled"]);
  dispose();
});
