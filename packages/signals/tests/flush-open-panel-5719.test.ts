import { expect, it } from "vitest";
import {
  action,
  createMemo,
  createOptimistic,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  latest
} from "../src/index.js";

// #5719: flush() after an action opens a panel with a guess and writes a signal
// the panel reads never returned (regression from #5619). The memo the lane
// pass made is born held on the action's write (D-1); its staged read marked
// the panel a staged reader every seam round (F-2), which re-derived it forever.
const never = () => new Promise<void>(() => {});
const render = (fn: () => unknown) => createRenderEffect(fn, () => {});

it("#5719: an action that opens a panel and writes a signal it reads settles flush()", () => {
  const [id, setId] = createSignal(0);
  const [open, setOpen] = createOptimistic(false);

  createRoot(() => {
    const data = createMemo(never);
    const panel = createMemo(() => {
      if (!latest(open)) return;
      render(createMemo(() => id()));
      render(data);
    });
    render(panel);
  });
  flush();

  action(function* () {
    setOpen(true);
    setId(1);
    yield never();
  })();
  flush();

  // The action is still in flight: the guess shows, its held write does not.
  expect(open()).toBe(true);
  expect(id()).toBe(0);
});
