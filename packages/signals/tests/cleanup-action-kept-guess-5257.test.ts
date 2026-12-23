import { expect, it } from "vitest";
import {
  action,
  createEffect,
  createMemo,
  createOptimistic,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  refresh
} from "../src/index.js";

const settle = async () => {
  for (let i = 0; i < 4; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};

it("a corrected guess leaves the screen when its action ends, not when a cleanup's waiting action does (#5257)", async () => {
  let server = "Server A";
  const [open, setOpen] = createSignal(true);
  const [name, setName] = createOptimistic(async () => server);
  let release!: () => void, finish!: () => void;
  const wait = action(function* () {
    yield new Promise<void>(r => (release = r));
  });
  const save = action(function* () {
    setName("Guess");
    setOpen(false);
    yield new Promise<void>(r => (finish = r));
  });
  let screen: unknown;
  const dispose = createRoot(dispose => {
    const panel = createMemo(() => {
      if (open())
        createEffect(
          () => 1,
          () => () => void wait()
        );
      return open();
    });
    createRenderEffect(panel, () => {});
    createRenderEffect(name, v => void (screen = v));
    return dispose;
  });
  await settle();
  expect(screen).toBe("Server A");

  save();
  await settle();
  expect(screen).toBe("Guess");
  server = "Server B";
  refresh(name);
  await settle();
  expect(screen).toBe("Guess");

  finish(); // the panel closes and its cleanup starts `wait`
  await settle();
  expect(screen).toBe("Server B");
  release();
  await settle();
  expect(screen).toBe("Server B");
  dispose();
});
