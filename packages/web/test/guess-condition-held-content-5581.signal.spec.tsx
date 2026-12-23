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
  createRenderEffect,
  createSignal,
  flush
} from "solid-js";
import { render } from "@solidjs/web";
import { createSignalStore } from "./signal-store.js";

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
  ownAsk?: () => Promise<string>;
}

function Panel(r: Reads) {
  const data = r.ownAsk ? createMemo(r.ownAsk) : r.data;
  return <b>[{data()}]</b>;
}

/** The same panel, its condition reading a guess beside the held `open`. */
const forms: Record<string, (r: Reads) => any> = {
  Show: r => (
    <Show when={r.open() && { busy: r.busy() }} fallback="closed">
      <Panel {...r} />
    </Show>
  ),
  "Show, guess read first": r => (
    <Show when={r.busy() !== undefined && r.open()} fallback="closed">
      <Panel {...r} />
    </Show>
  ),
  Switch: r => (
    <Switch fallback="closed">
      <Match when={r.open() && { busy: r.busy() }}>
        <Panel {...r} />
      </Match>
    </Switch>
  ),
  ternary: r => <>{r.open() && { busy: r.busy() } ? <Panel {...r} /> : "closed"}</>,
  "optimistic store": r => (
    <Show when={r.open() && { busy: r.flag.busy }} fallback="closed">
      <Panel {...r} />
    </Show>
  )
};

/** When the panel's data is asked for: with the held write, before it, or by
 * the first load. */
const timings = ["with open", "before open", "first load"] as const;

function setup(
  form: string,
  inLoading: boolean,
  showData: boolean,
  ownAsk?: () => Promise<string>
) {
  let shownOther = "";
  let land!: (v: string) => void;
  let endSave!: () => void;
  let api!: {
    setOpen(v: boolean): void;
    setKey(v: number): void;
    setOther(v: string): void;
    save(): void;
  };
  const el = document.createElement("div");
  const dispose = render(() => {
    const [open, setOpen] = createSignal(false);
    const [key, setKey] = createSignal(1);
    const [busy, setBusy] = createOptimistic(false);
    const [flag, setFlag] = createSignalStore({ busy: false });
    const data = createMemo(() => (key(), new Promise<string>(r => (land = r))));
    const save = action(function* () {
      setBusy(true);
      setFlag(s => {
        s.busy = true;
      });
      yield new Promise<void>(r => (endSave = r));
    });
    const [other, setOther] = createSignal("");
    createRenderEffect(other, v => {
      shownOther = v;
    });
    api = { setOpen, setKey, setOther, save };
    const app = () => (
      <p>
        {busy() ? "saving " : ""}
        {open() ? "open" : "shut"} {showData ? `(${data()}) ` : ""}
        {forms[form]({ open, busy, flag, data, ownAsk })}
      </p>
    );
    return inLoading ? <Loading fallback="loading">{app()}</Loading> : app();
  }, el);
  return {
    el,
    dispose,
    api,
    other: () => shownOther,
    land: (v: string) => land(v),
    endSave: () => endSave()
  };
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

          // The guess shows at once; it neither lands `open` without its
          // content nor mounts the content over old data.
          t.api.save();
          await tick();
          expect(t.el.textContent).toBe("saving shut closed");

          t.land("b");
          await tick();
          expect(t.el.textContent).toBe("saving open [b]");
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
    expect(t.el.textContent).toBe("saving shut (a) closed");
    t.land("b");
    await tick();
    expect(t.el.textContent).toBe("saving open (b) [b]");
    t.endSave();
    await tick();
    expect(t.el.textContent).toBe("open (b) [b]");
    t.dispose();
  });

  test("closing the panel again stops waiting for its content", async () => {
    const t = setup("Show", false, false);
    await tick();
    t.api.setOpen(true);
    t.api.setOther("changed");
    await tick();
    t.api.save();
    await tick();
    expect(t.el.textContent).toBe("saving shut closed");
    expect(t.other()).toBe("");
    t.api.setOpen(false);
    await tick();
    expect(t.el.textContent).toBe("saving shut closed");
    expect(t.other()).toBe("changed");
    t.dispose();
  });

  for (const form of ["Show", "Switch", "ternary"])
    test(`${form}, the content starts its own request`, async () => {
      const lands: ((v: string) => void)[] = [];
      const t = setup(form, false, false, () => new Promise<string>(r => lands.push(r)));
      await tick();
      t.api.setOpen(true);
      await tick();
      expect(lands.length).toBe(1);
      t.api.save();
      await tick();
      expect(t.el.textContent).toBe("saving shut closed");
      lands[0]("own");
      await tick();
      expect(t.el.textContent).toBe("saving open [own]");
      expect(lands.length).toBe(1);
      t.endSave();
      await tick();
      expect(t.el.textContent).toBe("open [own]");
      t.dispose();
    });

  // Content already on screen shows the guess at once, beside the held switch.
  for (const [name, body] of Object.entries({
    "keyed <Show>": (key: () => number, busy: () => boolean, data: () => string) => (
      <Show keyed when={{ key: key(), busy: busy() }}>
        {v => (
          <>
            {v.key}
            {v.busy ? "*" : ""} [{data()}]
          </>
        )}
      </Show>
    ),
    "<Show> with a function child": (
      key: () => number,
      busy: () => boolean,
      data: () => string
    ) => (
      <Show when={{ key: key(), busy: busy() }}>
        {v => (
          <>
            {v().key}
            {v().busy ? "*" : ""} [{data()}]
          </>
        )}
      </Show>
    )
  }))
    test(`${name}, open and switching`, async () => {
      const lands: (() => void)[] = [];
      let setKey!: (k: number) => void;
      let save!: () => void;
      let endSave!: () => void;
      const el = document.createElement("div");
      const dispose = render(() => {
        const [key, set] = createSignal(1);
        const [busy, setBusy] = createOptimistic(false);
        const data = createMemo(() => {
          const k = key();
          return new Promise<string>(r => lands.push(() => r(`d${k}`)));
        });
        setKey = set;
        save = action(function* () {
          setBusy(true);
          yield new Promise<void>(r => (endSave = r));
        });
        return body(key, busy, data);
      }, el);
      const land = async () => {
        for (const l of lands.splice(0)) l();
        await tick();
      };
      await tick();
      await land();
      setKey(2);
      await tick();
      expect(el.textContent).toBe("1 [d1]");
      save();
      await tick();
      expect(el.textContent).toBe("1* [d1]");
      await land();
      expect(el.textContent).toBe("2* [d2]");
      endSave();
      await tick();
      expect(el.textContent).toBe("2 [d2]");
      dispose();
    });
});
