/**
 * #5203 — `Loading` with `on={subject()}` must not report
 * ASYNC_OUTSIDE_LOADING_BOUNDARY when an effect in the mount flush writes
 * the underlying signal and content sits one hop closer to it than `on`.
 */
import { afterEach, describe, expect, test, vi } from "vitest";
import {
  createEffect,
  createMemo,
  createRenderEffect,
  createRoot,
  createSignal,
  enforceLoadingBoundary,
  flush,
  Loading,
  OBSERVE
} from "../src/index.js";

describe("#5203 Loading with on prop and mount-flush effect write", () => {
  afterEach(() => {
    enforceLoadingBoundary(false);
    vi.restoreAllMocks();
    flush();
  });

  for (const contentReads of ["the signal", "the memo"] as const) {
    test(`content reads ${contentReads} cleanly`, async () => {
      vi.spyOn(console, "warn").mockImplementation(() => {});
      const capture = OBSERVE!.diagnostics.capture();

      let resolveAnswer!: (v: string) => void;
      const ask = () =>
        new Promise<string>(r => {
          resolveAnswer = r;
        });

      let shown: unknown;
      let dispose!: () => void;

      enforceLoadingBoundary(true);
      try {
        createRoot(d => {
          dispose = d;
          const [picked, setPicked] = createSignal<string | undefined>(undefined);
          const subject = createMemo(() => picked());

          createEffect(
            () => picked(),
            one => {
              if (one === undefined) setPicked("claude");
            }
          );

          const Asked = (props: { subject: string | undefined }) => {
            const answer = createMemo(() => (props.subject === undefined ? undefined : ask()));
            const chosen = contentReads === "the signal" ? picked : subject;
            const offer = createMemo(() =>
              chosen() === undefined ? "choose one first" : (answer() ?? "asking...")
            );
            const out = { text: "" };
            createRenderEffect(offer, v => {
              out.text = String(v);
            });
            return out;
          };

          const boundary = Loading({
            get on() {
              return subject();
            },
            fallback: { text: "LOADING" } as any,
            get children() {
              return Asked({
                get subject() {
                  return subject();
                }
              });
            }
          }) as unknown as () => unknown;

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
});
