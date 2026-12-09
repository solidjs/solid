/**
 * #5162: a first load an open action's write re-asked reveals at its answer
 * when the screen already shows that write: through a guess the heading
 * shows (11-26: a guess reads ahead as `latest` does), or when what is held
 * is only a new render of the fallback the screen shows (F-3).
 */
import { expect, test } from "vitest";
import {
  action,
  createLoadingBoundary,
  createMemo,
  createOptimistic,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  untrack
} from "../src/index.js";

const tick = async () => {
  for (let i = 0; i < 2; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};

type Screen = { head: string; content: string };
type Build = (id: () => number, ask: (key: string) => Promise<string>, screen: Screen) => void;

const loading = (content: () => string, screen: Screen) => {
  const out = untrack(() =>
    createLoadingBoundary(
      () => "content=" + content(),
      () => "loading"
    )
  );
  createRenderEffect(out, v => void (screen.content = String(v)));
};

function mount(build: Build, guess = false) {
  const flights = new Map<string, (v: string) => void>();
  const ask = (key: string) => new Promise<string>(r => flights.set(key, r));
  const [id, setId] = guess ? createOptimistic(0) : createSignal(0);
  const screen: Screen = { head: "", content: "" };
  const frames: string[] = [];
  let release!: () => void;
  const navigate = action(function* () {
    setId(1);
    yield new Promise<void>(r => (release = r));
  });
  const dispose = createRoot(d => (build(id, ask, screen), d));
  return {
    answer: (key: string, v: string) => flights.get(key)!(v),
    frame: async () => (await tick(), frames.push(`${screen.head} ${screen.content}`)),
    frames,
    navigate,
    release: () => release(),
    dispose
  };
}

/** The write, then page 1's answer while the action is open, then its end. */
async function answerThenRelease(build: Build, guess = false) {
  const t = mount(build, guess);
  flush();
  await t.frame();
  t.navigate();
  flush();
  await t.frame();
  t.answer("c:1", "page1");
  await t.frame();
  t.release();
  await t.frame();
  t.dispose();
  return t.frames;
}

test("a guessed selection shows in the heading, the content reveals at its answer", async () => {
  const frames = await answerThenRelease((id, ask, screen) => {
    const content = createMemo(() => ask("c:" + id()));
    createRenderEffect(id, v => void (screen.head = "id=" + v));
    loading(content, screen);
  }, true);
  expect(frames.slice(0, 3)).toEqual(["id=0 loading", "id=1 loading", "id=1 content=page1"]);
});

test("the fallback reads the selection: the content reveals at its answer (F-3)", async () => {
  expect(
    await answerThenRelease((id, ask, screen) => {
      const content = createMemo(() => ask("c:" + id()));
      const out = untrack(() =>
        createLoadingBoundary(
          () => "content=" + content(),
          () => "loading " + id()
        )
      );
      createRenderEffect(out, v => void (screen.content = String(v)));
    })
  ).toEqual([" loading 0", " loading 0", " content=page1", " content=page1"]);
});
