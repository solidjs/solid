/**
 * @jsxImportSource @solidjs/web
 * @vitest-environment jsdom
 */
// #5623: a selection is held on its request when a guess comes. The guess shows at
// once, in the heading and in the content together, beside the answer still on
// screen (F-6, F-1), also when the content's condition or list reads it.
import { expect, test } from "vitest";
import { For, Show, action, createMemo, createOptimistic, createSignal, flush } from "solid-js";
import { render } from "@solidjs/web";

const tick = async () => {
  for (let i = 0; i < 6; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};

type Reads = { id: () => number; info: () => string; likes: () => number };
const contents: Record<string, (p: Reads) => any> = {
  "one text": p => <b>{`${p.id()} ${p.info()} ${p.likes()}`}</b>,
  "separate texts": p => (
    <>
      {p.id()} {p.info()} {p.likes()}
    </>
  ),
  "a memo": p => {
    const line = createMemo(() => `${p.info()} ${p.likes()}`);
    return (
      <b>
        {p.id()} {line()}
      </b>
    );
  }
};
const frames: Record<string, (p: Reads, body: (p: Reads) => any) => any> = {
  "a condition on both": (p, body) => <Show when={p.id() && p.likes() + 1}>{body(p)}</Show>,
  "a list keyed by the guess": (p, body) => <For each={[p.likes()]}>{() => body(p)}</For>,
  "a condition keyed by the guess": (p, body) => (
    <Show when={p.likes() + 1} keyed>
      {(_: number) => body(p)}
    </Show>
  )
};

for (const frame of Object.keys(frames))
  for (const content of Object.keys(contents)) {
    const setup = async () => {
      let answer: ((v: string) => void)[] = [];
      const ends: (() => void)[] = [];
      let select!: (id: number) => void, like!: () => unknown;
      const el = document.createElement("div");
      const dispose = render(() => {
        const [id, setId] = createSignal(1);
        const [likes, setLikes] = createOptimistic(0);
        const info = createMemo(() => (id(), new Promise<string>(r => answer.push(r))));
        select = setId;
        like = action(function* () {
          setLikes(n => n + 1);
          yield new Promise<void>(r => ends.push(r));
        });
        return (
          <>
            {id()}:{likes()} - {frames[frame]({ id, info, likes }, contents[content])}
          </>
        );
      }, el);
      const land = (v: string) => (answer.splice(0).forEach(r => r(v)), tick());
      await tick();
      await land("one");
      expect(el.textContent).toBe("1:0 - 1 one 0");
      return {
        el,
        dispose,
        land,
        select: (id: number) => (select(id), tick()),
        like: () => (like(), tick()),
        end: () => (ends.splice(0).forEach(r => r()), tick())
      };
    };

    test(`${frame}, ${content}: guesses made while the selection waits show at once`, async () => {
      const t = await setup();
      await t.select(2);
      expect(t.el.textContent).toBe("1:0 - 1 one 0");
      await t.like();
      expect(t.el.textContent).toBe("1:1 - 1 one 1");
      await t.like();
      expect(t.el.textContent).toBe("1:2 - 1 one 2");
      await t.land("two");
      expect(t.el.textContent).toBe("2:2 - 2 two 2");
      await t.end();
      expect(t.el.textContent).toBe("2:0 - 2 two 0");
      t.dispose();
    });

    test(`${frame}, ${content}: a second guess after the selection shows at once`, async () => {
      const t = await setup();
      await t.like();
      expect(t.el.textContent).toBe("1:1 - 1 one 1");
      await t.select(2);
      expect(t.el.textContent).toBe("1:1 - 1 one 1");
      await t.like();
      expect(t.el.textContent).toBe("1:2 - 1 one 2");
      await t.land("two");
      expect(t.el.textContent).toBe("2:2 - 2 two 2");
      await t.end();
      expect(t.el.textContent).toBe("2:0 - 2 two 0");
      t.dispose();
    });
  }
