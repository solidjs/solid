/**
 * @jsxImportSource @solidjs/web
 * @vitest-environment jsdom
 */
import { expect, test } from "vitest";
import { action, createMemo, createOptimistic, createSignal, flush } from "solid-js";
import { render } from "../src/index.js";

// A guess of the id is out and its data has not loaded: the screen still shows the
// saved id and its data. The only pass of `data` is the guess's, and it does not
// read the saved id, so a write of that id waited for nothing and landed beside
// the old data (F-1, F-2).

const settle = async () => {
  for (let i = 0; i < 5; i++) {
    await new Promise(r => setTimeout(r));
    flush();
  }
};

const mount = async (memo: boolean) => {
  let requests: [id: number, answer: () => void][] = [];
  const [saved, setSaved] = createSignal(1);
  const [guessed, setGuessed] = createOptimistic<number | null>(null);
  const div = document.createElement("div");
  const dispose = render(() => {
    const read = () => guessed() ?? saved();
    const id = memo ? createMemo(read) : read;
    const data = createMemo(
      () => new Promise<string>(r => requests.push([id(), r.bind(null, "data" + id())]))
    );
    return (
      <p>
        {id()} <i>{data()}</i>
      </p>
    );
  }, div);
  const answer = async () => {
    const all = requests;
    requests = [];
    all.forEach(r => r[1]());
    await settle();
    return div.textContent;
  };
  flush();
  await answer();
  let end!: () => void;
  const guess = action(function* (id: number) {
    setGuessed(id);
    yield new Promise<void>(r => (end = r));
  });
  return {
    dispose,
    answer,
    asked: () => requests.map(r => r[0]),
    guess: async (id: number) => (guess(id), await settle(), div.textContent),
    write: async (id: number) => (setSaved(id), await settle(), div.textContent),
    end: async () => (end(), await settle(), div.textContent)
  };
};

for (const memo of [false, true]) {
  const name = memo ? "id in a memo" : "id in a function";

  test(`${name}: a write under a waiting guess shows with its own data`, async () => {
    const app = await mount(memo);
    expect(await app.guess(2)).toBe("1 data1");
    expect(await app.write(3)).toBe("1 data1");
    expect(await app.answer()).toBe("2 data2");
    expect(await app.end()).toBe("2 data2");
    expect(app.asked()).toEqual([3]);
    expect(await app.answer()).toBe("3 data3");
    app.dispose();
  });

  test(`${name}: the guess ends before its data loads`, async () => {
    const app = await mount(memo);
    await app.guess(2);
    await app.write(3);
    expect(await app.end()).toBe("1 data1");
    expect(await app.answer()).toBe("3 data3");
    app.dispose();
  });

  test(`${name}: the write confirms the guess`, async () => {
    const app = await mount(memo);
    await app.guess(2);
    expect(await app.write(2)).toBe("1 data1");
    expect(await app.answer()).toBe("2 data2");
    expect(await app.end()).toBe("2 data2");
    expect(await app.answer()).toBe("2 data2");
    app.dispose();
  });

  test(`${name}: the write is taken back`, async () => {
    const app = await mount(memo);
    await app.guess(2);
    await app.write(3);
    expect(await app.write(1)).toBe("1 data1");
    expect(await app.answer()).toBe("2 data2");
    // The saved id's data has to load again.
    expect(await app.end()).toBe("2 data2");
    expect(await app.answer()).toBe("1 data1");
    app.dispose();
  });
}
