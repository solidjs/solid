/**
 * #5203 — `<Loading on={subject()}>`: a pending read started by an effect's
 * write (or a lower-height computation reading an upstream signal directly)
 * must not bypass `on` and forward to the root (or an enclosing boundary) just
 * because `on` sits at a greater heap height through a memo.
 */
import { afterEach, describe, expect, test, vi } from "vitest";
import {
  createEffect,
  createLoadingBoundary,
  createMemo,
  createRenderEffect,
  createRoot,
  createSignal,
  enforceLoadingBoundary,
  flush,
  OBSERVE,
  untrack
} from "../src/index.js";

describe("#5203 Loading `on` behind a memo when content sits closer to the write", () => {
  afterEach(() => {
    enforceLoadingBoundary(false);
    vi.restoreAllMocks();
    flush();
  });

  for (const contentReads of ["the signal", "the memo"] as const) {
    test(`mount-flush effect write: content reads ${contentReads} without ASYNC_OUTSIDE_LOADING_BOUNDARY`, async () => {
      vi.spyOn(console, "warn").mockImplementation(() => {});
      const capture = OBSERVE!.diagnostics.capture();
      let resolveAnswer!: (v: string) => void;
      const ask = () =>
        new Promise<string>(r => {
          resolveAnswer = r;
        });

      const [picked, setPicked] = createSignal<string | undefined>(undefined);
      let shown: unknown;
      let dispose!: () => void;

      enforceLoadingBoundary(true);
      try {
        createRoot(d => {
          dispose = d;
          const subject = createMemo(() => picked());

          createEffect(
            () => picked(),
            one => {
              if (one === undefined) setPicked("claude");
            }
          );

          const boundary = untrack(() =>
            createLoadingBoundary(
              () => {
                const answer = createMemo(() => (subject() === undefined ? undefined : ask()));
                const chosen = contentReads === "the signal" ? picked : subject;
                const offer = createMemo(() =>
                  chosen() === undefined ? "choose one first" : (answer() ?? "asking...")
                );
                const out = { text: "" };
                createRenderEffect(offer, v => {
                  out.text = String(v);
                });
                return out;
              },
              () => ({ text: "LOADING" }),
              { on: subject }
            )
          );

          createRenderEffect(boundary, v => {
            shown = v;
          });
        });
        flush();
      } finally {
        enforceLoadingBoundary(false);
      }

      const codes = capture.events.map(e => e.code);
      capture.stop();

      expect(codes).toEqual([]);
      expect((shown as { text: string }).text).toBe("LOADING");

      resolveAnswer("models of claude");
      for (let i = 0; i < 4; i++) {
        await Promise.resolve();
        flush();
      }
      expect((shown as { text: string }).text).toBe("models of claude");
      dispose();
    });
  }

  test("enclosing fresh Loading does not catch when inner Loading `on` sits at a greater heap height", async () => {
    const [picked, setPicked] = createSignal<string | undefined>(undefined);
    let resolveAnswer!: (v: string) => void;
    let outerFallbacks = 0;
    let shown: unknown;
    let dispose!: () => void;

    createRoot(d => {
      dispose = d;
      const subject = createMemo(() => picked());

      createEffect(
        () => picked(),
        one => {
          if (one === undefined) setPicked("claude");
        }
      );

      const outer = untrack(() =>
        createLoadingBoundary(
          () => {
            const inner = untrack(() =>
              createLoadingBoundary(
                () => {
                  const answer = createMemo(
                    () =>
                      new Promise<string>(r => {
                        resolveAnswer = r;
                      })
                  );
                  const offer = createMemo(() => (picked() === undefined ? "choose" : answer()));
                  const out = { text: "" };
                  createRenderEffect(offer, v => {
                    out.text = String(v);
                  });
                  return out;
                },
                () => ({ text: "INNER_LOADING" }),
                { on: subject }
              )
            );
            const shell = { inner: null as unknown };
            createRenderEffect(inner, v => {
              shell.inner = v;
            });
            return shell;
          },
          () => {
            outerFallbacks++;
            return { inner: { text: "OUTER_LOADING" } };
          },
          { on: picked }
        )
      );

      createRenderEffect(outer, v => {
        shown = v;
      });
    });

    flush();
    expect(outerFallbacks).toBe(0);
    expect((shown as { inner: { text: string } }).inner.text).toBe("INNER_LOADING");

    resolveAnswer("models of claude");
    for (let i = 0; i < 4; i++) {
      await Promise.resolve();
      flush();
    }
    expect((shown as { inner: { text: string } }).inner.text).toBe("models of claude");
    dispose();
  });

  test("deep `on` chain higher than boundary output catches directly in output without forwarding to root", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const capture = OBSERVE!.diagnostics.capture();
    const [picked, setPicked] = createSignal<string | undefined>(undefined);
    let resolveAnswer!: (v: string) => void;
    let shown: unknown;
    let dispose!: () => void;

    enforceLoadingBoundary(true);
    try {
      createRoot(d => {
        dispose = d;
        const h1 = createMemo(() => picked());
        const h2 = createMemo(() => h1());
        const h3 = createMemo(() => h2());

        createEffect(
          () => picked(),
          one => {
            if (one === undefined) setPicked("claude");
          }
        );

        const boundary = untrack(() =>
          createLoadingBoundary(
            () => {
              const answer = createMemo(
                () =>
                  new Promise<string>(r => {
                    resolveAnswer = r;
                  })
              );
              return () => (picked() === undefined ? "choose" : answer());
            },
            () => "LOADING",
            { on: h3 }
          )
        );

        createRenderEffect(boundary, v => {
          shown = v;
        });
      });
      flush();
    } finally {
      enforceLoadingBoundary(false);
    }

    const codes = capture.events.map(e => e.code);
    capture.stop();

    expect(codes).toEqual([]);
    expect(shown).toBe("LOADING");

    resolveAnswer("done");
    for (let i = 0; i < 4; i++) {
      await Promise.resolve();
      flush();
    }
    expect(shown).toBe("done");
    dispose();
  });

  test("mount-flush effect write still warns ASYNC_OUTSIDE_LOADING_BOUNDARY when a read sits outside every Loading", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const capture = OBSERVE!.diagnostics.capture();
    const [picked, setPicked] = createSignal<string | undefined>(undefined);
    let dispose!: () => void;

    enforceLoadingBoundary(true);
    try {
      createRoot(d => {
        dispose = d;
        const subject = createMemo(() => picked());

        createEffect(
          () => picked(),
          one => {
            if (one === undefined) setPicked("claude");
          }
        );

        const insideBoundary = untrack(() =>
          createLoadingBoundary(
            () => {
              const answer = createMemo(() =>
                subject() === undefined ? undefined : new Promise<string>(() => {})
              );
              const offer = createMemo(() => (picked() === undefined ? "choose" : answer()));
              const out = { text: "" };
              createRenderEffect(offer, v => {
                out.text = String(v);
              });
              return out;
            },
            () => ({ text: "LOADING" }),
            { on: subject }
          )
        );
        createRenderEffect(insideBoundary, () => {});

        const outsideAnswer = createMemo(
          () => (picked() === undefined ? undefined : new Promise<string>(() => {})),
          undefined,
          { name: "outsideAnswer" }
        );
        createRenderEffect(outsideAnswer, () => {}, { name: "outsideEffect" });
      });
      flush();
    } finally {
      enforceLoadingBoundary(false);
    }

    const asyncWarnings = capture.events.filter(e => e.code === "ASYNC_OUTSIDE_LOADING_BOUNDARY");
    capture.stop();

    expect(asyncWarnings).toHaveLength(1);
    expect(asyncWarnings[0].ownerName).toBe("outsideEffect");
    dispose();
  });
});
