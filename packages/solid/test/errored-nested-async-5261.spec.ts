/**
 * #5261 (D-38, F-12): nested `<Errored>` boundaries over async work recover to
 * the inner fallback when the inner boundary handles a subsequent error after
 * previously rethrowing to the outer boundary.
 */
import { expect, test } from "vitest";
import {
  createMemo,
  createRenderEffect,
  createRoot,
  createSignal,
  Errored,
  flush
} from "../src/index.js";

class NotFound extends Error {}
class TooLong extends Error {}
class Fatal extends Error {}

const wait = (ms = 30) => new Promise(r => setTimeout(r, ms));

type Host = { child: unknown };
function textOf(node: unknown): string {
  return typeof node === "string" ? node : textOf((node as Host).child);
}

test("nested Errored boundaries recover to inner fallback across async errors (#5261)", async () => {
  const [id, setId] = createSignal("1");
  let screen: unknown = "";

  const dispose = createRoot(d => {
    const user = createMemo(
      () =>
        new Promise<string>((res, rej) => {
          const cur = id();
          setTimeout(() => {
            if (cur === "missing") rej(new NotFound());
            else if (cur === "fatal") rej(new Fatal());
            else if (cur === "long") rej(new TooLong());
            else res("user " + cur);
          }, 5);
        })
    );

    const outer = Errored({
      get children() {
        const inner = Errored({
          get children() {
            const p: Host = { child: "" };
            createRenderEffect(user, v => {
              p.child = v;
            });
            return p as any;
          },
          fallback: err => {
            const e = err();
            if (!(e instanceof TooLong)) throw e;
            return "inner:TooLong";
          }
        });
        const wrapper: Host = { child: "" };
        createRenderEffect(inner as unknown as () => unknown, v => {
          wrapper.child = v;
        });
        return wrapper as any;
      },
      fallback: err => "outer:" + (err() as Error).constructor.name
    });

    createRenderEffect(outer as unknown as () => unknown, v => {
      screen = v;
    });
    return d;
  });

  flush();
  await wait();
  expect(textOf(screen)).toBe("user 1");

  setId("missing");
  flush();
  await wait();
  expect(textOf(screen)).toBe("outer:NotFound");

  setId("long");
  flush();
  await wait();
  expect(textOf(screen)).toBe("inner:TooLong");

  setId("fatal");
  flush();
  await wait();
  expect(textOf(screen)).toBe("outer:Fatal");

  setId("2");
  flush();
  await wait();
  expect(textOf(screen)).toBe("user 2");

  dispose();
});
