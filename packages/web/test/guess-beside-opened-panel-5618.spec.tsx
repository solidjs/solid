/**
 * @jsxImportSource @solidjs/web
 * @vitest-environment jsdom
 */
// #5618: a panel opens on a request while a guess is out, and its condition also
// reads the guess. The change that opens it waits for that request whichever
// came first (F-1, F-2): "open" never shows beside the closed panel. The guess
// shows at once (F-6).
import { expect, test } from "vitest";
import {
  Match,
  Show,
  Switch,
  action,
  createMemo,
  createOptimistic,
  createSignal,
  flush
} from "solid-js";
import { render } from "@solidjs/web";

const tick = async () => {
  for (let i = 0; i < 6; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};

type Reads = { open: () => boolean; busy: () => boolean; data: () => string };
const panels: Record<string, (p: Reads) => any> = {
  show: p => (
    <Show when={p.open() && { busy: p.busy() }} fallback="closed">
      <b>[{p.data()}]</b>
    </Show>
  ),
  ternary: p => <>{p.open() && { busy: p.busy() } ? <b>[{p.data()}]</b> : "closed"}</>,
  switch: p => (
    <Switch fallback="closed">
      <Match when={p.open() && { busy: p.busy() }}>
        <b>[{p.data()}]</b>
      </Match>
    </Switch>
  ),
  "nested show": p => (
    <Show when={p.open()} fallback="closed">
      <Show when={{ busy: p.busy() }}>
        <b>[{p.data()}]</b>
      </Show>
    </Show>
  ),
  "one expression": p => <>{p.open() && (p.busy() || true) ? `[${p.data()}]` : "closed"}</>,
  "object memo": p => {
    const state = createMemo(() => ({ open: p.open(), busy: p.busy() }));
    return (
      <Show when={state().open} fallback="closed">
        <b>[{p.data()}]</b>
      </Show>
    );
  }
};
// Opened first, a condition held in one object with the guess still lets the panel's
// change show before its request is back.
const late = (name: string) => (name === "object memo" ? test.fails : test);
const before = ["never loaded", "loaded for another key", "asked again before it opens"] as const;

function setup(panel: (p: Reads) => any) {
  let land!: (v: string) => void, end!: () => void, api!: any;
  const el = document.createElement("div");
  const dispose = render(() => {
    const [open, setOpen] = createSignal(false);
    const [key, setKey] = createSignal(1);
    const [title, setTitle] = createSignal("");
    const [busy, setBusy] = createOptimistic(false);
    const data = createMemo(() => (key(), new Promise<string>(r => (land = r))));
    const save = action(function* () {
      setBusy(true);
      yield new Promise<void>(r => (end = r));
    });
    api = { setOpen, setKey, setTitle, save };
    return (
      <p title={title()}>
        {busy() ? "saving" : "idle"} {open() ? "open" : "shut"} {panel({ open, busy, data })}
      </p>
    );
  }, el);
  return {
    screen: () => el.textContent,
    title: (v?: string) => (v ? api.setTitle(v) : el.querySelector("p")!.getAttribute("title")),
    land: (v: string) => (land(v), tick()),
    end: () => (end(), tick()),
    save: () => (api.save(), tick()),
    open: (key?: number) => (api.setOpen(true), key && api.setKey(key), tick()),
    shut: () => (api.setOpen(false), tick()),
    key: (k: number) => (api.setKey(k), tick()),
    dispose
  };
}

for (const name of Object.keys(panels))
  for (const data of before) {
    const start = async () => {
      const t = setup(panels[name]);
      await tick();
      if (data !== "never loaded") {
        await t.land("a");
        await t.open();
        await t.shut();
      }
      if (data === "asked again before it opens") await t.key(2);
      expect(t.screen()).toBe("idle shut closed");
      return t;
    };
    const key = data === "loaded for another key" ? 2 : undefined;

    test(`${name}, ${data}: a panel opened under a guess waits for its request`, async () => {
      const t = await start();
      await t.save();
      expect(t.screen()).toBe("saving shut closed");
      await t.open(key);
      expect(t.screen()).toBe("saving shut closed");
      await t.land("b");
      expect(t.screen()).toBe("saving open [b]");
      await t.end();
      expect(t.screen()).toBe("idle open [b]");
      t.dispose();
    });

    late(name)(
      `${name}, ${data}: a guess made while the panel waits does not open it`,
      async () => {
        const t = await start();
        await t.open(key);
        expect(t.screen()).toBe("idle shut closed");
        await t.save();
        expect(t.screen()).toBe("saving shut closed");
        await t.land("b");
        expect(t.screen()).toBe("saving open [b]");
        await t.end();
        expect(t.screen()).toBe("idle open [b]");
        t.dispose();
      }
    );
  }

test("the panel's request made by the action's own flush: the guess shows, the panel waits", async () => {
  const t = setup(panels.show);
  await tick();
  t.save();
  await t.open();
  expect(t.screen()).toBe("saving shut closed");
  await t.land("b");
  expect(t.screen()).toBe("saving shut closed");
  await t.end();
  expect(t.screen()).toBe("idle open [b]");
  t.dispose();
});

for (const name of Object.keys(panels))
  for (const guess of ["before", "after"])
    (guess === "after" ? late(name) : test)(
      `${name}, guess ${guess}: closing the panel while it waits ends the wait`,
      async () => {
        const t = setup(panels[name]);
        await tick();
        if (guess === "before") await t.save();
        t.title("new");
        await t.open();
        if (guess === "after") await t.save();
        expect(t.screen()).toBe("saving shut closed");
        expect(t.title()).toBe("");
        await t.shut();
        expect(t.screen()).toBe("saving shut closed");
        expect(t.title()).toBe("new");
        t.dispose();
      }
    );
