/**
 * @jsxImportSource @solidjs/web
 * @vitest-environment jsdom
 */
// #5192: a row created inside a held transaction pass of `For` / `Repeat` has
// uncommitted held children; a lane pass revealing ahead of that transaction
// must not reuse that row's owner (F-1).
import { test, expect } from "vitest";
import {
  For,
  Loading,
  Repeat,
  action,
  createMemo,
  createOptimistic,
  createSignal,
  flush
} from "solid-js";
import { render } from "../src/index.js";

const tick = async () => {
  for (let i = 0; i < 4; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};

type C = { id: number };

test("#5192 a row moved by a guess renders its text when later guesses and held writes pile on", async () => {
  const asks: { k: string; res: (v: any) => void }[] = [];
  const ask = (k: string) => new Promise<any>(res => asks.push({ k, res }));
  const land = (k: string, v: any) =>
    asks
      .splice(
        asks.findIndex(a => a.k === k),
        1
      )[0]
      .res(v);
  const [truth, setTruth] = createSignal<C[]>(async () => await ask("list"));
  const [list, guess] = createOptimistic(() => truth());
  const toEnd = action(function* (c: C) {
    guess(rs => [...rs.filter(x => x.id != c.id), c]);
    try {
      yield ask(`move:${c.id}`);
      setTruth(rs => [...rs.filter(x => x.id != c.id), c]);
    } catch {}
  });
  const remove = action(function* (id: number) {
    guess(rs => rs.filter(x => x.id != id));
    yield ask(`rm:${id}`);
    setTruth(rs => rs.filter(x => x.id != id));
  });
  const add = action(function* (tmp: number) {
    guess(rs => [...rs, { id: tmp }]);
    const r = yield ask("add");
    setTruth(rs => [...rs.filter(x => x.id != tmp), { id: r.id }]);
  });
  const c = document.body.appendChild(document.createElement("div"));
  const dispose = render(
    () => (
      <Loading fallback="L">
        <ul>
          <For each={list()}>{r => <li>{r.id}</li>}</For>
        </ul>
      </Loading>
    ),
    c
  );
  const steps = [
    () => land("list", [{ id: 1 }, { id: 2 }]),
    () => add(-1),
    () => toEnd({ id: 2 }),
    () => remove(1),
    () => land("add", { id: 6 }),
    () => land("move:2", true),
    () => toEnd({ id: 4 })
  ];
  await tick();
  for (const step of steps) {
    step();
    await tick();
  }
  const held = c.innerHTML;
  land("rm:1", true);
  await tick();
  land("move:4", true);
  await tick();
  expect(held).toBe("<ul><li>-1</li><li>2</li><li>4</li></ul>");
  expect(c.innerHTML).toBe("<ul><li>6</li><li>2</li><li>4</li></ul>");
  dispose();
  c.remove();
});

test("#5192 moved row with createMemo reading another held signal stays non-torn while hold is open", async () => {
  const asks: { k: string; res: (v: any) => void; rej: (e: any) => void }[] = [];
  const ask = (k: string) => new Promise<any>((res, rej) => asks.push({ k, res, rej }));
  const pick = (k: string) =>
    asks.splice(
      asks.findIndex(a => a.k === k),
      1
    )[0];
  const [truth, setTruth] = createSignal<C[]>(async () => await ask("list"));
  const [list, guess] = createOptimistic(() => truth());
  const [tag, setTag] = createSignal("v0");
  const toEnd = action(function* (c: C) {
    guess(rs => [...rs.filter(x => x.id != c.id), c]);
    try {
      yield ask(`move:${c.id}`);
      setTruth(rs => [...rs.filter(x => x.id != c.id), c]);
    } catch {}
  });
  const remove = action(function* (id: number) {
    guess(rs => rs.filter(x => x.id != id));
    yield ask(`rm:${id}`);
    setTruth(rs => rs.filter(x => x.id != id));
    setTag("v1");
  });
  const add = action(function* (tmp: number) {
    guess(rs => [...rs, { id: tmp }]);
    const r = yield ask("add");
    setTruth(rs => [...rs.filter(x => x.id != tmp), { id: r.id }]);
  });
  const c = document.body.appendChild(document.createElement("div"));
  const dispose = render(
    () => (
      <Loading fallback="L">
        <ul>
          <For each={list()}>
            {r => {
              const label = createMemo(() => `${r.id}:${tag()}`);
              return <li>{label()}</li>;
            }}
          </For>
        </ul>
      </Loading>
    ),
    c
  );
  await tick();
  pick("list").res([{ id: 1 }, { id: 2 }]);
  await tick();
  add(-1);
  await tick();
  toEnd({ id: 2 });
  await tick();
  remove(1);
  await tick();
  pick("add").res({ id: 6 });
  await tick();
  pick("move:2").res(true);
  await tick();
  toEnd({ id: 4 });
  await tick();
  expect(c.innerHTML).toBe("<ul><li>-1:v0</li><li>2:v0</li><li>4:v0</li></ul>");

  // D-33: the guess stays on screen until the open hold settles, then reverts cleanly.
  pick("move:4").rej(new Error("fail"));
  await tick();
  expect(c.innerHTML).toBe("<ul><li>-1:v0</li><li>2:v0</li><li>4:v0</li></ul>");

  pick("rm:1").res(true);
  await tick();
  expect(c.innerHTML).toBe("<ul><li>6:v1</li><li>2:v1</li></ul>");
  dispose();
  c.remove();
});

test("#5192 keyed-fn, by-index, and Repeat do not reuse uncommitted held rows in a lane pass", async () => {
  const asks: { k: string; res: (v: any) => void }[] = [];
  const ask = (k: string) => new Promise<any>(res => asks.push({ k, res }));
  const land = (k: string, v: any) =>
    asks
      .splice(
        asks.findIndex(a => a.k === k),
        1
      )[0]
      .res(v);
  const [truth, setTruth] = createSignal<C[]>(async () => await ask("list"));
  const [list, guess] = createOptimistic(() => truth());
  const toEnd = action(function* (c: C) {
    guess(rs => [...rs.filter(x => x.id != c.id), c]);
    try {
      yield ask(`move:${c.id}`);
      setTruth(rs => [...rs.filter(x => x.id != c.id), c]);
    } catch {}
  });
  const remove = action(function* (id: number) {
    guess(rs => rs.filter(x => x.id != id));
    yield ask(`rm:${id}`);
    setTruth(rs => rs.filter(x => x.id != id));
  });
  const add = action(function* (tmp: number) {
    guess(rs => [...rs, { id: tmp }]);
    const r = yield ask("add");
    setTruth(rs => [...rs.filter(x => x.id != tmp), { id: r.id }]);
  });
  const c = document.body.appendChild(document.createElement("div"));
  const dispose = render(
    () => (
      <Loading fallback="L">
        <div>
          <ul class="keyed-fn">
            <For each={list()} keyed={r => r.id}>
              {r => <li>{r().id}</li>}
            </For>
          </ul>
          <ul class="by-index">
            <For each={list()} keyed={false}>
              {r => <li>{r().id}</li>}
            </For>
          </ul>
          <ul class="repeat">
            <Repeat count={list().length}>{i => <li>{i}</li>}</Repeat>
          </ul>
        </div>
      </Loading>
    ),
    c
  );
  await tick();
  land("list", [{ id: 1 }, { id: 2 }]);
  await tick();
  add(-1);
  await tick();
  toEnd({ id: 2 });
  await tick();
  remove(1);
  await tick();
  land("add", { id: 6 });
  await tick();
  land("move:2", true);
  await tick();
  toEnd({ id: 4 });
  await tick();
  expect(c.querySelector(".keyed-fn")!.innerHTML).toBe("<li>-1</li><li>2</li><li>4</li>");
  expect(c.querySelector(".by-index")!.innerHTML).toBe("<li>-1</li><li>2</li><li>4</li>");
  expect(c.querySelector(".repeat")!.innerHTML).toBe("<li>0</li><li>1</li><li>2</li>");

  land("rm:1", true);
  await tick();
  land("move:4", true);
  await tick();
  expect(c.querySelector(".keyed-fn")!.innerHTML).toBe("<li>6</li><li>2</li><li>4</li>");
  expect(c.querySelector(".by-index")!.innerHTML).toBe("<li>6</li><li>2</li><li>4</li>");
  expect(c.querySelector(".repeat")!.innerHTML).toBe("<li>0</li><li>1</li><li>2</li>");
  dispose();
  c.remove();
});
