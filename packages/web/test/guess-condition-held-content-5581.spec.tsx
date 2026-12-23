/**
 * @jsxImportSource @solidjs/web
 * @vitest-environment jsdom
 */
import { describe, expect, test } from "vitest";
import {
  Loading,
  Match,
  Show,
  Switch,
  action,
  createMemo,
  createOptimistic,
  createOptimisticStore,
  createSignal,
  flush
} from "solid-js";
import { render } from "@solidjs/web";

const tick = async () => {
  for (let i = 0; i < 5; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};

interface Reads {
  open: () => boolean;
  busy: () => boolean;
  flag: { busy: boolean };
  data: () => string;
}

/** The same panel, its condition reading a guess beside the held `open`. */
const forms: Record<string, (r: Reads) => any> = {
  Show: r => (
    <Show when={r.open() && { busy: r.busy() }} fallback="closed">
      <b>[{r.data()}]</b>
    </Show>
  ),
  "Show, guess read first": r => (
    <Show when={r.busy() !== undefined && r.open()} fallback="closed">
      <b>[{r.data()}]</b>
    </Show>
  ),
  Switch: r => (
    <Switch fallback="closed">
      <Match when={r.open() && { busy: r.busy() }}>
        <b>[{r.data()}]</b>
      </Match>
    </Switch>
  ),
  ternary: r => <>{r.open() && { busy: r.busy() } ? <b>[{r.data()}]</b> : "closed"}</>,
  "optimistic store": r => (
    <Show when={r.open() && { busy: r.flag.busy }} fallback="closed">
      <b>[{r.data()}]</b>
    </Show>
  )
};

/** When the panel's data is asked for: with the held write, before it, or by
 * the first load. */
const timings = ["with open", "before open", "first load"] as const;

function setup(form: string, inLoading: boolean, showData: boolean) {
  let land!: (v: string) => void;
  let endSave!: () => void;
  let api!: { setOpen(v: boolean): void; setKey(v: number): void; save(): void };
  const el = document.createElement("div");
  const dispose = render(() => {
    const [open, setOpen] = createSignal(false);
    const [key, setKey] = createSignal(1);
    const [busy, setBusy] = createOptimistic(false);
    const [flag, setFlag] = createOptimisticStore({ busy: false });
    const data = createMemo(() => (key(), new Promise<string>(r => (land = r))));
    const save = action(function* () {
      setBusy(true);
      setFlag(s => {
        s.busy = true;
      });
      yield new Promise<void>(r => (endSave = r));
    });
    api = { setOpen, setKey, save };
    const app = () => (
      <p>
        {open() ? "open" : "shut"} {showData ? `(${data()}) ` : ""}
        {forms[form]({ open, busy, flag, data })}
      </p>
    );
    return inLoading ? <Loading fallback="loading">{app()}</Loading> : app();
  }, el);
  return { el, dispose, api, land: (v: string) => land(v), endSave: () => endSave() };
}

describe("a guess read by a condition whose held change waits on its content (#5581)", () => {
  for (const form of Object.keys(forms))
    for (const timing of timings)
      for (const inLoading of [false, true])
        test(`${form}, asked ${timing}${inLoading ? ", in Loading" : ""}`, async () => {
          const t = setup(form, inLoading, false);
          await tick();
          if (timing !== "first load") {
            t.land("a");
            await tick();
          }
          if (timing === "before open") t.api.setKey(2);
          await tick();
          t.api.setOpen(true);
          if (timing === "with open") t.api.setKey(2);
          await tick();
          expect(t.el.textContent).toBe("shut closed");

          // The guess neither lands `open` without its content nor mounts the
          // content over old data.
          t.api.save();
          await tick();
          expect(t.el.textContent).toBe("shut closed");

          t.land("b");
          await tick();
          expect(t.el.textContent).toBe("open [b]");
          t.endSave();
          await tick();
          expect(t.el.textContent).toBe("open [b]");
          t.dispose();
        });

  test("the data is also on screen outside the condition", async () => {
    const t = setup("Show", false, true);
    await tick();
    t.land("a");
    await tick();
    t.api.setOpen(true);
    t.api.setKey(2);
    await tick();
    t.api.save();
    await tick();
    expect(t.el.textContent).toBe("shut (a) closed");
    t.land("b");
    await tick();
    expect(t.el.textContent).toBe("open (b) [b]");
    t.endSave();
    await tick();
    t.dispose();
  });
});
