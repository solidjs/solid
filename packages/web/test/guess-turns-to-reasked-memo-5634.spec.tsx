/**
 * @jsxImportSource @solidjs/web
 * @vitest-environment jsdom
 */
// From claude/project-thread-pa6tia-combined (40947eeb), without its fixes.
// #5634: a guess turns a condition to a list that is only being asked again: a
// re-ask holds nothing new (D-34), so the condition shows the guess beside the
// list (F-6, F-1), whether it reads the list through a memo or not.
import { afterEach, expect, test } from "vitest";
import {
  Show,
  action,
  createMemo,
  createOptimistic,
  createSignal,
  flush,
  refresh,
  type Accessor
} from "solid-js";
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

const readers: Record<string, (done: Accessor<number[]>) => Accessor<boolean>> = {
  "a memo": done => createMemo(() => done().includes(4)),
  "a memo over a memo": done => {
    const ids = createMemo(() => done().slice());
    return createMemo(() => ids().includes(4));
  },
  "a function": done => () => done().includes(4)
};

for (const [name, reader] of Object.entries(readers))
  for (const listed of [true, false])
    // A memo over a source being asked again counts as having no answer: the
    // guess waits for it.
    (name === "a function" && listed ? test : test.fails)(
      `${name} of the list being re-asked, the list ${listed ? "on" : "off"} screen`,
      async () => {
        const waits: Record<string, (v?: unknown) => void> = {};
        const ask = (k: string) =>
          new Promise<any>(r => {
            waits[k] = r;
          });
        const land = async (k: string, v?: unknown) => {
          waits[k](v);
          await tick();
        };
        let reload!: () => void;
        let remove!: (id: number) => unknown;
        let open!: () => void;
        const el = document.body.appendChild(document.createElement("div"));
        dispose = render(() => {
          const done = createMemo<number[]>(() => ask("done"));
          const [doing, setDoing] = createOptimistic<number[]>(() => ask("doing"));
          const [shown, setShown] = createSignal(false);
          open = () => setShown(true);
          reload = () => void refresh(done);
          remove = action(function* (id: number) {
            setDoing(l => l.filter(x => x !== id));
            yield ask("remove");
            refresh(doing);
          });
          const Detail = () => {
            const inDoing = createMemo(() => doing().includes(4));
            const inDone = reader(done);
            return (
              <Show when={inDoing() || inDone()} fallback="gone">
                here
              </Show>
            );
          };
          return (
            <main>
              <b>{doing().join()} </b>
              <Show when={listed}>
                <i>{done().join()} </i>
              </Show>
              <Show when={shown()}>
                <Detail />
              </Show>
            </main>
          );
        }, el);
        const screen = (doing: string, done: string, detail: string) =>
          [doing, ...(listed ? [done] : []), detail].join(" ");
        await tick();
        await land("done", [5]);
        await land("doing", [3, 4]);
        reload();
        await tick();
        open();
        await tick();
        expect(el.textContent).toBe(screen("3,4", "5", "here"));

        remove(4);
        await tick();
        expect(el.textContent).toBe(screen("3", "5", "gone"));

        // The re-ask's own answer still reaches the condition.
        await land("done", [5, 4]);
        await land("remove");
        await land("doing", [3]);
        expect(el.textContent).toBe(screen("3", "5,4", "here"));
      }
    );
