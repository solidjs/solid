/**
 * @jsxImportSource @solidjs/web
 * @vitest-environment jsdom
 *
 * #5579: rows a hold replaces publish the error they had staged as it lands. The
 * boundary's content has already read the new rows, so that error is not its
 * own: it recovers (D-41).
 */
import { afterEach, expect, test } from "vitest";
import { action, createSignal, Errored, flush, For, refresh, Show } from "solid-js";
import { render } from "@solidjs/web";
import { createSignalStore } from "./signal-store.js";

let dispose: (() => void) | undefined;
afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.textContent = "";
});

const tick = async () => {
  for (let i = 0; i < 6; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};

type Row = { id: number | string };

function setup() {
  const waits: Record<string, [(v: any) => void, (e: any) => void][]> = {};
  const ask = (k: string) =>
    new Promise<any>((yes, no) => {
      (waits[k] ??= []).push([yes, no]);
    });
  const land = async (k: string, v?: unknown) => {
    for (const [yes] of waits[k].splice(0)) yes(v);
    await tick();
  };
  const fail = async (k: string) => {
    for (const [, no] of waits[k].splice(0)) no(new Error("declined"));
    await tick();
  };
  let save!: (k: string) => unknown;
  const el = document.body.appendChild(document.createElement("div"));
  dispose = render(() => {
    const col = (k: string) => {
      const [answer] = createSignal<Row[] | null>(() => ask(k), { loadingValue: null } as any);
      const [rows, setRows] = createSignalStore<Row[]>(() => answer() ?? [], [], { key: "id" });
      return { answer, rows, setRows };
    };
    const list = col("list");
    const other = col("other");
    save = action(function* (k: string) {
      other.setRows(d => [...d, { id: k }]);
      yield ask(k);
      refresh(other.answer);
      refresh(list.answer);
    });
    return (
      <>
        <b>{other.rows.length}</b>
        <i>
          <Errored fallback="error">
            <Show when={list.answer() !== null} fallback="loading">
              <For each={list.rows}>{r => <>#{r.id}</>}</For>
            </Show>
          </Errored>
        </i>
      </>
    );
  }, el);
  return {
    land,
    fail,
    save: (k: string) => save(k),
    section: () => el.querySelector("i")!.textContent,
    inFlight: () => Object.values(waits).flat().length
  };
}

async function twoSaves() {
  const s = setup();
  await tick();
  await s.land("list", [{ id: 1 }]);
  await s.land("other", []);
  s.save("a");
  await tick();
  s.save("b");
  await tick();
  await s.land("b");
  await s.land("other", []);
  return s;
}

test("a re-ask that succeeds clears the error an earlier one staged", async () => {
  const s = await twoSaves();
  await s.fail("list");
  expect(s.section()).toBe("#1");
  await s.land("a");
  await s.land("other", []);
  await s.land("list", [{ id: 1 }]);
  expect(s.inFlight()).toBe(0);
  expect(s.section()).toBe("#1");
});

test("the recovered section shows the new rows, and a later failure still shows the error", async () => {
  const s = await twoSaves();
  await s.fail("list");
  await s.land("a");
  await s.land("other", []);
  await s.land("list", [{ id: 1 }, { id: 2 }]);
  expect(s.section()).toBe("#1#2");
  s.save("c");
  await tick();
  await s.land("c");
  await s.land("other", []);
  await s.fail("list");
  expect(s.section()).toBe("error");
});

test("a re-ask that fails last shows the error", async () => {
  const s = await twoSaves();
  await s.land("a");
  await s.land("other", []);
  await s.fail("list");
  expect(s.inFlight()).toBe(0);
  expect(s.section()).toBe("error");
});
