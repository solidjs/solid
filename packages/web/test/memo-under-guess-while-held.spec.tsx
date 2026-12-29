/**
 * @jsxImportSource @solidjs/web
 * @vitest-environment jsdom
 */
import { afterEach, describe, expect, test } from "vitest";
import { Show, action, createMemo, createOptimistic, createSignal, flush } from "solid-js";
import { render } from "@solidjs/web";

const tick = async () => {
  for (let i = 0; i < 4; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};

let dispose: () => void;
afterEach(() => dispose());

type Reads = { sel: () => number; details: () => string; likes: () => number };

/** A selection whose details load, and a like count guessed by an action.
 * The screen reads `selection|likes|content`. */
async function mount(content: (r: Reads) => any) {
  const waits: Record<string, (v?: string) => void> = {};
  const ask = (k: string) => new Promise<any>(r => (waits[k] = r));
  const el = document.createElement("div");
  let like!: (i: number) => void, select!: (n: number) => void;
  dispose = render(() => {
    const [sel, setSel] = createSignal(1);
    const details = createMemo(() => ask("details" + sel()));
    const [likes, setLikes] = createOptimistic(0);
    select = setSel;
    like = action(function* (i: number) {
      setLikes(n => n + 1);
      yield ask("like" + i);
    });
    return (
      <>
        <i>{sel()}</i>|<i>{likes()}</i>|<b>{content({ sel, details, likes })}</b>
      </>
    );
  }, el);
  const after = async (fn: () => void) => {
    fn();
    await tick();
    return el.textContent;
  };
  await tick();
  expect(await after(() => waits.details1("one"))).toBe("1|0|one,0");
  return {
    select: (n: number) => after(() => select(n)),
    like: (i: number) => after(() => like(i)),
    land: (k: string, v?: string) => after(() => waits[k](v))
  };
}

const memos: Record<string, (r: Reads) => any> = {
  "reads the request, then the guess": r => {
    const m = createMemo(() => `${r.details()},${r.likes()}`);
    return <>{m()}</>;
  },
  "reads the selection, the request, then the guess": r => {
    const m = createMemo(() => r.sel() && `${r.details()},${r.likes()}`);
    return <>{m()}</>;
  },
  "reads the request through another memo": r => {
    const d = createMemo(() => r.details());
    const m = createMemo(() => `${d()},${r.likes()}`);
    return <>{m()}</>;
  }
};

describe("a memo waiting on a held request follows a guess (F-6, F-1)", () => {
  for (const name in memos) {
    test(`${name}: the guess shows beside the old answer`, async () => {
      const app = await mount(memos[name]);
      expect(await app.select(2)).toBe("1|0|one,0");
      expect(await app.like(0)).toBe("1|1|one,1");
      expect(await app.land("details2", "two")).toBe("2|1|two,1");
      expect(await app.land("like0")).toBe("2|0|two,0");
    });

    test(`${name}: so does a second guess`, async () => {
      const app = await mount(memos[name]);
      await app.select(2);
      expect(await app.like(0)).toBe("1|1|one,1");
      expect(await app.like(1)).toBe("1|2|one,2");
      expect(await app.land("details2", "two")).toBe("2|2|two,2");
    });
  }

  test("a memo that asks its own question asks it once, for the new input", async () => {
    const asked: string[] = [];
    const app = await mount(r => {
      const m = createMemo(async () => {
        const q = `${r.details()},${r.likes()}`;
        asked.push(q);
        return q;
      });
      return <>{m()}</>;
    });
    await app.select(2);
    await app.like(0);
    asked.length = 0;
    expect(await app.land("details2", "two")).toBe("2|1|two,1");
    expect(asked).toEqual(["two,1"]);
  });
});

describe("content built by the binding that shows it (F-1)", () => {
  const contents: Record<string, (r: Reads) => any> = {
    "a function in the hole": r => () => (
      <>
        {r.details()},{r.likes()}
      </>
    ),
    "a ternary on the request": r => (
      <>
        {r.details() ? (
          <>
            {r.details()},{r.likes()}
          </>
        ) : null}
      </>
    ),
    "a keyed Show on the request": r => (
      <Show when={r.details()} keyed>
        {(_: string) => (
          <>
            {r.details()},{r.likes()}
          </>
        )}
      </Show>
    )
  };
  for (const name in contents)
    test(`${name} shows the new answer under a guess`, async () => {
      const app = await mount(contents[name]);
      expect(await app.like(0)).toBe("1|1|one,1");
      expect(await app.select(2)).toBe("1|1|one,1");
      expect(await app.land("details2", "two")).toBe("2|1|two,1");
      expect(await app.land("like0")).toBe("2|0|two,0");
    });
});
