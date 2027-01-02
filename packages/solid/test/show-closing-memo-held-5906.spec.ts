// #5906: A memo inside a closing non-keyed <Show> or <Match> branch must read
// the committed accessor value while the close is held on an async read,
// rather than reading the held condition and throwing "Stale read from <Show>."
import { test, expect } from "vitest";
import {
  createSignal,
  createMemo,
  createRenderEffect,
  createRoot,
  Show,
  Switch,
  Match,
  flush,
  flatten
} from "../src/index.js";

const tick = async (n = 8) => {
  for (let i = 0; i < n; i++) await Promise.resolve();
  flush();
};

test("#5906 memo in closing non-keyed <Show> keeps reading committed value while close is held", async () => {
  let resolveAsync!: (v: string) => void;
  const lateLog: boolean[] = [];
  const textLog: string[] = [];
  const listLog: string[] = [];

  const [task, setTask] = createSignal<{ title: string; due: number } | null>({
    title: "Write report",
    due: 100
  });
  const [now, setNow] = createSignal(50);

  const dispose = createRoot(d => {
    const list = createMemo(() =>
      task() ? "task open" : new Promise<string>(r => (resolveAsync = r))
    );

    const shown = Show({
      get when() {
        return task();
      },
      children: (t: () => { title: string; due: number }) => {
        const late = createMemo(() => t().due < now());
        createRenderEffect(
          () => late(),
          v => void lateLog.push(v)
        );
        createRenderEffect(
          () => `${t().title}:${t().due - now()}`,
          v => void textLog.push(v)
        );
        return "child";
      }
    } as any);

    createRenderEffect(
      () => flatten(shown as any),
      () => {}
    );
    createRenderEffect(
      () => list(),
      v => void listLog.push(v)
    );
    return d;
  });

  flush();
  expect(lateLog).toEqual([false]);
  expect(textLog).toEqual(["Write report:50"]);
  expect(listLog).toEqual(["task open"]);

  // Closing the task starts an async hold; the Show child stays on screen.
  setTask(null);
  flush();

  // While the close is held, now() ticks: both the memo and render effect must
  // keep updating without throwing "Stale read from <Show>." or halting.
  setNow(120);
  flush();
  expect(lateLog).toEqual([false, true]);
  expect(textLog).toEqual(["Write report:50", "Write report:-20"]);

  // Once the async read resolves, the hold settles and the page updates.
  resolveAsync("task closed");
  await tick();
  expect(listLog).toEqual(["task open", "task closed"]);

  // Further ticks after disposal must not re-run the closed branch.
  setNow(150);
  flush();
  expect(lateLog).toEqual([false, true]);
  expect(textLog).toEqual(["Write report:50", "Write report:-20"]);

  dispose();
});

test("#5906 memo in closing non-keyed <Match> keeps reading committed value while close is held", async () => {
  let resolveAsync!: (v: string) => void;
  const lateLog: boolean[] = [];
  const listLog: string[] = [];

  const [task, setTask] = createSignal<{ title: string; due: number } | null>({
    title: "Review PR",
    due: 100
  });
  const [now, setNow] = createSignal(50);

  const dispose = createRoot(d => {
    const list = createMemo(() =>
      task() ? "open" : new Promise<string>(r => (resolveAsync = r))
    );

    const switched = Switch({
      get children() {
        return Match({
          get when() {
            return task();
          },
          children: (t: () => { title: string; due: number }) => {
            const late = createMemo(() => t().due < now());
            createRenderEffect(
              () => late(),
              v => void lateLog.push(v)
            );
            return "matched";
          }
        } as any);
      }
    } as any);

    createRenderEffect(
      () => flatten(switched as any),
      () => {}
    );
    createRenderEffect(
      () => list(),
      v => void listLog.push(v)
    );
    return d;
  });

  flush();
  expect(lateLog).toEqual([false]);

  setTask(null);
  flush();

  setNow(120);
  flush();
  expect(lateLog).toEqual([false, true]);

  resolveAsync("closed");
  await tick();
  expect(listLog).toEqual(["open", "closed"]);

  dispose();
});
