/**
 * Content is cleaned up by the frame that stops showing it: not before (a
 * removal that is only staged, or never published, cleans up nothing) and not
 * later (a guess on screen that replaces content disposes it then, whatever
 * becomes of the guess). What a guess replaced is built again when it ends.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type * as Signals from "../src/index.js";

// Its own copy of the library for each case: a case that fails leaves holds open.
let S = {} as typeof Signals;
beforeEach(async () => {
  vi.resetModules();
  S = await import("../src/index.js");
});

const tick = async () => {
  for (let i = 0; i < 5; i++) {
    await new Promise(r => setTimeout(r, 0));
    S.flush();
  }
};

type Kind = "list" | "memo" | "effect";
/** Items a, b, c; `b` is content of its own: a row, or what a memo or an effect
 * makes. Read `b2` as: b, the second made. */
function app(kind: Kind, more?: (id: string) => void) {
  const log: string[] = [],
    live = new Set<string>(),
    owners: Record<string, any> = {},
    asks: Record<string, () => void> = {};
  let made = 0,
    now: any,
    setTick!: (f: (n: number) => number) => void,
    set!: (v: string[]) => void,
    guess!: (v: string[]) => void,
    setQ!: (v: number) => void,
    heard: string[] = [],
    stop!: () => void;
  S.createRoot(d => {
    stop = d;
    const [list, s] = S.createSignal(["a", "b", "c"], { equals: false });
    const [g, sg] = S.createOptimistic(list);
    const [t, st] = S.createSignal(0);
    const [q, sq] = S.createSignal(0);
    set = s;
    guess = sg;
    setTick = st;
    setQ = sq;
    const m = S.createMemo(() => {
      const k = "q" + q();
      return new Promise(r => (asks[k] = () => r(k)));
    });
    S.createRenderEffect(m, () => {});
    const make = (name: string) => {
      const id = name + ++made;
      live.add(id);
      S.onCleanup(() => {
        log.push("-" + id);
        live.delete(id);
      });
      // An owner of its own: the one around it is the list's or the memo's.
      S.createRenderEffect(
        () => ((owners[id] = S.getOwner()), t()),
        () => void heard.push(id)
      );
      more?.(id);
      return id;
    };
    if (kind === "list") {
      const rows = S.mapArray(g, x => make(x));
      S.createRenderEffect(rows, v => void (now = v.join(" ")));
    } else {
      const has = S.createMemo(() => g().includes("b"));
      const content = () => (has() ? make("b") : "none");
      if (kind === "memo") {
        const m = S.createMemo(content);
        S.createRenderEffect(m, v => void (now = v));
      } else S.createRenderEffect(content, v => void (now = v));
    }
  });
  S.flush();
  return {
    owners,
    log,
    live,
    set: (v: string[]) => set(v),
    guess: (v: string[]) => guess(v),
    setQ: (v: number) => setQ(v),
    stop: () => stop(),
    screen: () => now as string,
    /** What was cleaned up since. */
    cleaned: () => log.splice(0).join(" "),
    /** Whose effects still hear a signal. */
    hears(name = "b") {
      heard = [];
      setTick(n => n + 1);
      S.flush();
      return heard.filter(x => x.startsWith(name)).join(" ");
    },
    async answer(k: string) {
      asks[k]();
      await tick();
    }
  };
}
type App = ReturnType<typeof app>;
function act(before: () => void, after?: () => void) {
  let end!: () => void;
  S.action(function* () {
    before();
    yield new Promise<void>(r => (end = r));
    after?.();
  })();
  S.flush();
  return async () => {
    end();
    await tick();
  };
}

for (const kind of ["list", "memo", "effect"] as Kind[]) {
  const whole = kind === "list" ? "a1 b2 c3" : "b1",
    b = kind === "list" ? "b2" : "b1",
    without = kind === "list" ? "a1 c3" : "none",
    again = kind === "list" ? "a1 b4 c3" : "b2",
    b2 = kind === "list" ? "b4" : "b2";
  const boot = async (more?: (id: string) => void): Promise<App> => {
    const k = app(kind, more);
    await k.answer("q0");
    expect(k.screen()).toBe(whole);
    return k;
  };

  describe(`a removal a guess shows: ${kind}`, () => {
    it("cleans up in the frame that shows it; taken back, it is built again", async () => {
      const k = await boot();
      const old = k.owners[b];
      const end = act(() => k.guess(["a", "c"]));
      expect(k.screen()).toBe(without);
      expect(k.cleaned()).toBe("-" + b);
      expect(S.isDisposed(old)).toBe(true);
      expect(k.hears()).toBe("");
      await end();
      expect(k.screen()).toBe(again);
      expect(k.cleaned()).toBe("");
      expect(S.isDisposed(old)).toBe(true);
      expect(S.isDisposed(k.owners[b2])).toBe(false);
      expect(k.hears()).toBe(b2);
      // Ordinary content again: a write removes it, once.
      k.set(["a", "c"]);
      S.flush();
      expect(k.screen()).toBe(without);
      expect(k.cleaned()).toBe("-" + b2);
      expect(k.hears()).toBe("");
      k.stop();
      expect(k.live.size).toBe(0);
    });

    it("confirmed: nothing more is cleaned up or built", async () => {
      const k = await boot();
      const end = act(
        () => k.guess(["a", "c"]),
        () => k.set(["a", "c"])
      );
      expect(k.cleaned()).toBe("-" + b);
      await end();
      expect(k.screen()).toBe(without);
      expect(k.cleaned()).toBe("");
      expect(k.hears()).toBe("");
      expect(Object.keys(k.owners).length).toBe(kind === "list" ? 3 : 1);
    });

    it("over the held real removal: once, at the guess", async () => {
      const k = await boot();
      const end = act(() => {
        k.guess(["a", "c"]);
        k.set(["a", "c"]);
        k.setQ(1);
      });
      expect(k.screen()).toBe(without);
      expect(k.cleaned()).toBe("-" + b);
      await end();
      expect(k.screen()).toBe(without);
      await k.answer("q1");
      expect(k.screen()).toBe(without);
      expect(k.cleaned()).toBe("");
      expect(Object.keys(k.owners).length).toBe(kind === "list" ? 3 : 1);
    });

    it("two guesses in turn, taken back together", async () => {
      const k = await boot();
      const end = act(() => k.guess(["a", "c"]));
      expect(k.cleaned()).toBe("-" + b);
      const end2 = act(() => k.guess(["a", "b", "c"]));
      expect(k.screen()).toBe(again);
      expect(k.cleaned()).toBe("");
      await end2();
      await end();
      // The content on screen stays: it is what the list gives.
      expect(k.screen()).toBe(again);
      expect(k.cleaned()).toBe("");
      expect(k.hears()).toBe(b2);
    });

    it("disposed under the guess: everything once", async () => {
      const k = await boot();
      const end = act(() => k.guess(["a", "c"]));
      k.stop();
      S.flush();
      expect(k.live.size).toBe(0);
      await end();
      expect(k.live.size).toBe(0);
      expect(new Set(k.log).size).toBe(k.log.length);
    });

    it("listeners, timers and requests of it stop then", async () => {
      vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
      try {
        const target = new EventTarget();
        let beats = 0,
          clicks = 0;
        const signals: Record<string, AbortSignal> = {},
          returned: string[] = [];
        const k = await boot(id => {
          if (id[0] !== "b") return;
          const on = () => void clicks++,
            timer = setInterval(() => beats++, 10),
            stop = new AbortController();
          target.addEventListener("click", on);
          signals[id] = stop.signal;
          S.onCleanup(() => {
            target.removeEventListener("click", on);
            clearInterval(timer);
            stop.abort();
          });
          // A request of its own, never answered, which nothing on screen waits on.
          S.createMemo(
            () =>
              ({
                [Symbol.asyncIterator]: () => ({
                  next: () => new Promise(() => {}),
                  return: () => (returned.push(id), Promise.resolve({ done: true, value: 0 }))
                })
              }) as any
          );
        });
        const fire = () => {
          beats = clicks = 0;
          vi.advanceTimersByTime(10);
          target.dispatchEvent(new Event("click"));
          return beats + "/" + clicks;
        };
        expect(fire()).toBe("1/1");
        const end = act(() => k.guess(["a", "c"]));
        expect(fire()).toBe("0/0");
        expect(signals[b].aborted).toBe(true);
        expect(returned).toEqual([b]);
        await end();
        expect(fire()).toBe("1/1");
        expect(signals[b2].aborted).toBe(false);
        expect(returned).toEqual([b]);
      } finally {
        vi.useRealTimers();
      }
    });
  });

  describe(`a removal that never shows: ${kind}`, () => {
    it("staged, then landed: cleaned up as it lands", async () => {
      const k = await boot();
      k.set(["a", "c"]);
      k.setQ(1);
      S.flush();
      expect(k.screen()).toBe(whole);
      expect(k.cleaned()).toBe("");
      expect(k.hears()).toBe(b);
      await k.answer("q1");
      expect(k.screen()).toBe(without);
      expect(k.cleaned()).toBe("-" + b);
    });

    it("guessed and taken back in one flush: nothing", async () => {
      const k = await boot();
      const end = act(() => {
        k.guess(["a", "c"]);
        k.guess(["a", "b", "c"]);
      });
      expect(k.screen()).toBe(whole);
      await end();
      expect(k.screen()).toBe(whole);
      expect(k.cleaned()).toBe("");
      expect(k.hears()).toBe(b);
    });
  });

  describe(`content a hold prepared: ${kind}`, () => {
    it("stands under a guess that hides it, and shows when the hold lands", async () => {
      const k = await boot();
      // Off screen, then on its way back under a hold: made, not shown.
      k.set(["a", "c"]);
      S.flush();
      expect(k.cleaned()).toBe("-" + b);
      k.set(["a", "b", "c"]);
      k.setQ(1);
      S.flush();
      expect(k.screen()).toBe(without);
      const owner = k.owners[b2];
      expect(owner).toBeDefined();
      const end = act(() => k.guess(["a"]));
      expect(k.screen()).toBe(kind === "list" ? "a1" : without);
      expect(k.cleaned()).toBe(kind === "list" ? "-c3" : "");
      await end();
      await k.answer("q1");
      expect(k.screen()).toBe(kind === "list" ? "a1 b4 c5" : b2);
      expect(S.isDisposed(owner)).toBe(false);
      expect(k.cleaned()).toBe("");
    });

    it("made for a guess: the write that confirms it takes it over", async () => {
      const k = await boot();
      k.set(["a", "c"]);
      S.flush();
      k.cleaned();
      const end = act(
        () => k.guess(["a", "b", "c"]),
        () => k.set(["a", "b", "c"])
      );
      expect(k.screen()).toBe(again);
      const owner = k.owners[b2];
      await end();
      expect(k.screen()).toBe(again);
      expect(k.cleaned()).toBe("");
      expect(S.isDisposed(owner)).toBe(false);
      expect(k.hears()).toBe(b2);
    });

    it("made for a guess, taken over by a hold that is written again", async () => {
      const k = await boot();
      k.set(["a", "c"]);
      S.flush();
      k.cleaned();
      const end = act(() => k.guess(["a", "b", "c"]));
      expect(k.screen()).toBe(again);
      k.set(["a", "b", "c"]);
      k.setQ(1);
      S.flush();
      k.set(["a", "c"]);
      S.flush();
      // On screen all the while.
      expect(k.screen()).toBe(again);
      expect(k.cleaned()).toBe("");
      expect(k.hears()).toBe(b2);
      await end();
      await k.answer("q1");
      expect(k.screen()).toBe(without);
      expect(k.cleaned()).toBe("-" + b2);
      expect(k.live.has(b2)).toBe(false);
    });
  });
}

describe("content behind a boundary", () => {
  /** A boundary whose content reads a request, `on` its input or not. */
  function page(on: boolean) {
    const log: string[] = [],
      asks: Record<string, () => void> = {};
    let made = 0,
      now: any,
      go!: (n: number) => void,
      guess!: (n: number) => void;
    S.createRoot(() => {
      const [id, set] = S.createSignal(0);
      const [g, sg] = S.createOptimistic(id);
      go = set;
      guess = sg;
      const make = (name: string) => {
        const me = name + ++made;
        S.onCleanup(() => log.push("-" + me));
        return me;
      };
      const view = S.createLoadingBoundary(
        () => {
          const me = make("content");
          const data = S.createMemo(() => {
            const k = "r" + g();
            return new Promise<string>(r => (asks[k] = () => r(k)));
          });
          return S.createMemo(() => me + ":" + data()) as any;
        },
        () => make("fallback"),
        on ? { on: g } : undefined
      );
      S.createRenderEffect(view, v => void (now = v));
    });
    S.flush();
    return {
      go: (n: number) => go(n),
      guess: (n: number) => guess(n),
      screen: () => String(now),
      cleaned: () => log.splice(0).join(" "),
      async answer(k: string) {
        asks[k]();
        await tick();
      }
    };
  }

  it("hidden by a guess that arms it: kept, and back when the guess ends", async () => {
    const k = page(true);
    expect(k.screen()).toBe("fallback2");
    await k.answer("r0");
    expect(k.screen()).toBe("content1:r0");
    expect(k.cleaned()).toBe("-fallback2");
    const end = act(() => k.guess(1));
    expect(k.screen()).toBe("fallback3");
    expect(k.cleaned()).toBe("");
    await end();
    expect(k.screen()).toBe("content1:r0");
    expect(k.cleaned()).toBe("-fallback3");
  });

  it("not armed: the content stays on screen while the guess's request is out (F-5)", async () => {
    const k = page(false);
    await k.answer("r0");
    expect(k.cleaned()).toBe("-fallback2");
    const end = act(() => k.guess(1));
    expect(k.screen()).toBe("content1:r0");
    await k.answer("r1");
    expect(k.screen()).toBe("content1:r1");
    await end();
    expect(k.cleaned()).toBe("");
  });

  it("not armed: content a guess would replace stays until the new content is ready (F-5)", async () => {
    const log: string[] = [],
      asks: Record<string, () => void> = {};
    let now: any, guess!: (n: number) => void;
    S.createRoot(() => {
      const [id] = S.createSignal(0);
      const [g, sg] = S.createOptimistic(id);
      guess = sg;
      const view = S.createLoadingBoundary(
        () => {
          const branch = S.createMemo(() => {
            const n = g();
            S.onCleanup(() => log.push("-p" + n));
            const data = S.createMemo(
              () => new Promise<string>(r => (asks["r" + n] = () => r("r" + n)))
            );
            let v: any;
            S.createRenderEffect(data, x => void (v = x));
            return { toString: () => "p" + n + ":" + v } as any;
          });
          return branch;
        },
        () => "fallback"
      );
      S.createRenderEffect(view, v => void (now = v));
    });
    S.flush();
    const screen = () => String(now);
    asks.r0();
    await tick();
    expect(screen()).toBe("p0:r0");
    const end = act(() => guess(1));
    expect(screen()).toBe("p0:r0");
    expect(log).toEqual([]);
    asks.r1();
    await tick();
    expect(screen()).toBe("p1:r1");
    expect(log).toEqual(["-p0"]);
    // Built again, and asked again, only now; the screen keeps p1 until it is ready.
    delete asks.r0;
    await end();
    expect(screen()).toBe("p1:r1");
    expect(log).toEqual(["-p0"]);
    asks.r0();
    await tick();
    expect(screen()).toBe("p0:r0");
    expect(log).toEqual(["-p0", "-p1"]);
  });
});

describe("found by random runs", () => {
  /** Content `k#n` of a key, with a request of its own. */
  function keyed(start: number) {
    const live = new Set<string>(),
      asked: number[] = [];
    let made = 0,
      now: any;
    let set!: (v: number) => void, guess!: (v: number) => void, mount!: (v: boolean) => void;
    S.createRoot(() => {
      const [k, sk] = S.createSignal(start);
      const [g, sg] = S.createOptimistic(k);
      const [on, setOn] = S.createSignal(false);
      set = sk;
      guess = sg;
      mount = setOn;
      const view = S.createMemo(() => {
        if (!on()) return null;
        return S.createMemo(() => {
          const id = `${g()}#${++made}`;
          asked.push(g());
          live.add(id);
          S.onCleanup(() => live.delete(id));
          return id;
        }) as any;
      });
      S.createRenderEffect(
        () => {
          const v = view() as any;
          return v && v();
        },
        v => void (now = v)
      );
    });
    S.flush();
    return { live, asked, set, guess, mount, screen: () => now };
  }

  it("what a mount under a guess prepared for its end is used then, not made again", async () => {
    const x = keyed(0);
    const end = act(() => x.guess(1));
    x.mount(true);
    S.flush();
    expect(x.screen()).toMatch(/^1#/);
    const before = x.asked.length;
    await end();
    expect(x.screen()).toMatch(/^0#/);
    expect(x.asked.length).toBe(before);
    expect([...x.live]).toEqual([x.screen()]);
  });

  // A row the hold let go hears nothing while it is off its graph.
  it.each(["with the removal", "after it", "outside the hold"])(
    "a held removal taken back misses no write made %s",
    async when => {
      let set!: (v: string[]) => void, setX!: (v: number) => void, now: any;
      S.createRoot(() => {
        const [list, s] = S.createSignal(["a", "b"]);
        const [x, sx] = S.createSignal(0);
        // The engine under test comes with it.
        S.createOptimistic(0);
        set = s;
        setX = sx;
        S.createRenderEffect(
          S.mapArray(list, v => {
            const row = { v, x: -1 };
            S.createRenderEffect(x, y => void (row.x = y));
            return row;
          }),
          v => void (now = v)
        );
      });
      S.flush();
      let next!: () => void, end!: () => void;
      S.action(function* () {
        set(["a"]);
        if (when === "with the removal") setX(1);
        yield new Promise<void>(r => (next = r));
        if (when === "after it") {
          setX(1);
          yield Promise.resolve();
        }
        set(["a", "b"]);
        yield new Promise<void>(r => (end = r));
      })();
      S.flush();
      if (when === "outside the hold") {
        setX(1);
        S.flush();
      }
      const b = now[1];
      next();
      await tick();
      end();
      await tick();
      expect(now.map((r: any) => r.v + r.x)).toEqual(["a1", "b1"]);
      expect(now[1]).toBe(b);
    }
  );

  it("an effect that read one hold's screen keeps it as a guess it read ends", async () => {
    const out: string[] = [];
    let setK!: (v: number) => void, setJ!: (v: number) => void, setQ!: (v: number) => void;
    let guess!: (v: any) => void;
    const asks: (() => void)[] = [];
    S.createRoot(() => {
      const [k, a] = S.createSignal(0),
        [j, b] = S.createSignal(0),
        [q, c] = S.createSignal(0),
        [g, d] = S.createOptimistic("");
      [setK, setJ, setQ, guess] = [a, b, c, d] as any;
      const m = S.createMemo(() => {
        const v = q();
        return new Promise<number>(r => asks.push(() => r(v)));
      });
      S.createRenderEffect(m, () => {});
      S.createRenderEffect(
        () => `${k()}${j()}${g()}`,
        v => void out.push(v)
      );
    });
    S.flush();
    asks.splice(0).forEach(f => f());
    await tick();
    setK(2);
    setQ(1);
    S.flush();
    setJ(1);
    S.flush();
    await act(() => guess("g"))();
    expect(out.at(-1)).toBe("01");
    asks.splice(0).forEach(f => f());
    await tick();
    expect(out.at(-1)).toBe("21");
    expect(out).not.toContain("21g");
  });

  it("content inside content a guess replaced: each once, and only what shows is live", async () => {
    const live = new Set<string>();
    let made = 0,
      now: any,
      outer!: (v: number) => void,
      inner!: (v: number) => void;
    S.createRoot(() => {
      const [a, sa] = S.createOptimistic(0),
        [b, sb] = S.createOptimistic(0);
      outer = sa;
      inner = sb;
      const make = (n: string) => {
        const id = n + ++made;
        live.add(id);
        S.onCleanup(() => {
          if (!live.delete(id)) throw new Error("twice");
        });
        return id;
      };
      const view = S.createMemo(() => {
        const o: any = { id: make("o" + a() + "#") };
        S.createRenderEffect(
          S.createMemo(() => make("i" + b() + "#")),
          v => void (o.kid = v)
        );
        return o;
      });
      S.createRenderEffect(view, v => void (now = v));
    });
    S.flush();
    const shown = () => [now.id, now.kid];
    const endInner = act(() => inner(1));
    const endOuter = act(() => outer(1));
    expect(shown().map(x => x.split("#")[0])).toEqual(["o1", "i1"]);
    await endOuter();
    expect(shown().map(x => x.split("#")[0])).toEqual(["o0", "i1"]);
    const o = now.id;
    await endInner();
    expect(shown().map(x => x.split("#")[0])).toEqual(["o0", "i0"]);
    // Only what the inner guess replaced is made again.
    expect(now.id).toBe(o);
    expect([...live].sort()).toEqual(shown().sort());
  });
});
