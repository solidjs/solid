// #5261 (D-38, F-12): an outer error boundary recording a nested pending reader
// behind its fallback must not keep waiting once the inner source rejects with
// an error handled by the inner error boundary.
import {
  createErrorBoundary,
  createMemo,
  createRenderEffect,
  createRoot,
  createSignal,
  flush
} from "../src/index.js";

class NotFound extends Error {}
class TooLong extends Error {}
class Fatal extends Error {}

const wait = (ms = 30) => new Promise(r => setTimeout(r, ms));

type Host = string | { child: Host | string };
function textOf(h: Host): string {
  return typeof h === "string" ? h : textOf(h.child);
}

it("sync: outer recovers to inner fallback when inner handles TooLong after rethrowing NotFound", () => {
  const [id, setId] = createSignal("1");
  let screen: Host = "";

  const dispose = createRoot(d => {
    const user = createMemo(() => {
      const cur = id();
      if (cur === "missing") throw new NotFound();
      if (cur === "long") throw new TooLong();
      return "user " + cur;
    });

    const outer = createErrorBoundary(
      () => {
        const inner = createErrorBoundary(
          () => {
            const p = { child: "" };
            createRenderEffect(user, v => {
              p.child = v;
            });
            return p;
          },
          err => {
            const e = err();
            if (!(e instanceof TooLong)) throw e;
            return "inner:TooLong";
          }
        );
        const wrapper: Host = { child: "" };
        createRenderEffect(inner, v => {
          wrapper.child = v;
        });
        return wrapper;
      },
      err => "outer:" + (err() as Error).constructor.name
    );

    createRenderEffect(outer, v => {
      screen = v;
    });
    return d;
  });

  flush();
  expect(textOf(screen)).toBe("user 1");

  setId("missing");
  flush();
  expect(textOf(screen)).toBe("outer:NotFound");

  setId("long");
  flush();
  expect(textOf(screen)).toBe("inner:TooLong");

  setId("2");
  flush();
  expect(textOf(screen)).toBe("user 2");

  dispose();
});

it("async: outer recovers to inner fallback across rethrow -> handled -> rethrow -> recovery", async () => {
  const [id, setId] = createSignal("1");
  let screen: Host = "";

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

    const outer = createErrorBoundary(
      () => {
        const inner = createErrorBoundary(
          () => {
            const p = { child: "" };
            createRenderEffect(user, v => {
              p.child = v;
            });
            return p;
          },
          err => {
            const e = err();
            if (!(e instanceof TooLong)) throw e;
            return "inner:TooLong";
          }
        );
        const wrapper: Host = { child: "" };
        createRenderEffect(inner, v => {
          wrapper.child = v;
        });
        return wrapper;
      },
      err => "outer:" + (err() as Error).constructor.name
    );

    createRenderEffect(outer, v => {
      screen = v;
    });
    return d;
  });

  flush();
  await wait();
  expect(textOf(screen)).toBe("user 1");

  // Inner rethrows NotFound -> outer catches it
  setId("missing");
  flush();
  await wait();
  expect(textOf(screen)).toBe("outer:NotFound");

  // Async rejection with TooLong (handled by inner) -> outer clears, inner shows
  setId("long");
  flush();
  await wait();
  expect(textOf(screen)).toBe("inner:TooLong");

  // Async switch back to unthrown error -> outer catches again
  setId("fatal");
  flush();
  await wait();
  expect(textOf(screen)).toBe("outer:Fatal");

  // Back to handled error, then full recovery
  setId("long");
  flush();
  await wait();
  expect(textOf(screen)).toBe("inner:TooLong");

  setId("2");
  flush();
  await wait();
  expect(textOf(screen)).toBe("user 2");

  dispose();
});

it("async: outer waits while sibling under outer is pending, then reveals inner fallback once sibling settles", async () => {
  const flights = new Map<string, { resolve: (v: string) => void; reject: (e: Error) => void }>();
  const ask = (key: string) =>
    new Promise<string>((resolve, reject) => flights.set(key, { resolve, reject }));
  const [step, setStep] = createSignal(0);
  let screen: Host = "";
  let sibText = "";

  const dispose = createRoot(d => {
    const user = createMemo(() => ask("u:" + step()));
    const sibling = createMemo(() => ask("s:" + step()));

    const outer = createErrorBoundary(
      () => {
        const inner = createErrorBoundary(
          () => {
            const p = { child: "" };
            createRenderEffect(user, v => {
              p.child = v;
            });
            return p;
          },
          err => {
            const e = err();
            if (!(e instanceof TooLong)) throw e;
            return "inner:TooLong";
          }
        );
        createRenderEffect(sibling, v => {
          sibText = v;
        });
        const wrapper: Host = { child: "" };
        createRenderEffect(inner, v => {
          wrapper.child = v;
        });
        return wrapper;
      },
      err => "outer:" + (err() as Error).constructor.name
    );

    createRenderEffect(outer, v => {
      screen = v;
    });
    return d;
  });

  flush();
  flights.get("u:0")!.resolve("ok0");
  flights.get("s:0")!.resolve("sib0");
  await wait(10);
  expect(textOf(screen)).toBe("ok0");

  // u:1 rethrows NotFound -> outer shows fallback
  setStep(1);
  flush();
  flights.get("s:1")!.resolve("sib1");
  flights.get("u:1")!.reject(new NotFound());
  await wait(10);
  expect(textOf(screen)).toBe("outer:NotFound");

  // step=2: both pending -> u:2 handles TooLong while s:2 still pending (#4592 keeps outer fallback)
  setStep(2);
  flush();
  flights.get("u:2")!.reject(new TooLong());
  await wait(10);
  expect(textOf(screen)).toBe("outer:NotFound");

  // s:2 resolves -> outer reveals inner:TooLong
  flights.get("s:2")!.resolve("sib2");
  await wait(10);
  expect(textOf(screen)).toBe("inner:TooLong");
  expect(sibText).toBe("sib2");

  dispose();
});
