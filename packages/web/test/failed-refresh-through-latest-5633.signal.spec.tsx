/**
 * @jsxImportSource @solidjs/web
 * @vitest-environment jsdom
 */
// From claude/project-thread-pa6tia-combined (40947eeb), without its fixes: signals only.
// #5633: a list's refresh fails while guesses are out. The section that reads
// it shows the error (D-41), through `latest()` as through a plain read, and no
// guess outlives its hold (F-11).
import { afterEach, expect, test } from "vitest";
import { Errored, action, createOptimistic, flush, latest, refresh } from "solid-js";
import { render } from "@solidjs/web";

const tick = async () => {
  for (let i = 0; i < 6; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};
let dispose: (() => void) | undefined;
afterEach(() => {
  dispose?.();
  document.body.textContent = "";
});

for (const ahead of [true, false])
  for (const inside of [true, false])
    for (const order of [
      ["issues", "rename"],
      ["rename", "issues"]
    ])
      test(`${ahead ? "latest()" : "a plain read"}, the title ${inside ? "inside" : "outside"}, ${order[0]} first`, async () => {
        const waits: Record<string, [(v?: any) => void, (e: Error) => void]> = {};
        const ask = (k: string) =>
          new Promise<any>((land, fail) => {
            waits[k] = [land, fail];
          });
        const land = async (k: string, v?: unknown) => {
          waits[k][0](v);
          await tick();
        };
        let rename!: () => unknown;
        let close!: () => unknown;
        let retry!: () => void;
        const el = document.body.appendChild(document.createElement("div"));
        dispose = render(() => {
          const [issues, setIssues] = createOptimistic<number[]>(() => ask("issues"));
          const [title, setTitle] = createOptimistic("Old");
          close = action(function* () {
            setIssues(() => []);
            yield ask("close");
            refresh(issues);
          });
          rename = action(function* () {
            setTitle("New");
            yield ask("rename");
          });
          retry = () => void refresh(issues);
          const count = () => (ahead ? latest(() => issues().length) : issues().length);
          return (
            <main>
              {inside ? "" : title()}
              <Errored fallback="error">
                <h2>{inside ? title() : ""} </h2>
                <i>{count()}</i>
              </Errored>
            </main>
          );
        }, el);
        await tick();
        await land("issues", [1]);
        expect(el.textContent).toBe("Old 1");
        void close();
        await tick();
        void rename();
        await tick();
        expect(el.textContent).toBe("New 0");

        await land("close");
        for (const k of order) {
          if (k === "rename") await land(k);
          else {
            waits.issues[1](new Error("no"));
            await tick();
          }
        }
        expect(el.textContent).toBe(inside ? "error" : "Olderror");

        retry();
        await tick();
        await land("issues", [1, 2]);
        expect(el.textContent).toBe("Old 2");
      });
