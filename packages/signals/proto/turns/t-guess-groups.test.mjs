// Port of guess-failure-groups-2026-12-28/guess-groups.test.ts (project files): eight short
// cases that main failed. After every step the screen must be whole: the text, the page and
// the item agree, the item has its own answer, and nothing on screen has been cleaned up.
// One modelling difference: a render effect that builds content is a memo here.
import { test } from "node:test";
import assert from "node:assert/strict";
import { setup as base, tick } from "./h.mjs";

function setup(start, opts = {}) {
  const t = base();
  let out = [], text = "", shown;
  const ends = [];
  const ask = v => new Promise(r => out.push(() => r(v)));
  const piece = key => { const p = { key, live: true }; t.onCleanup(() => (p.live = false)); return p; };
  let api, hold;
  const root = t.createRoot(() => {
    const input = (v, name) => {
      const [real, set] = t.createSignal(v, name);
      const [guessed, guess] = t.createOptimistic(null, name + "-guess");
      return { read: () => guessed() ?? real(), set, guess };
    };
    const page = input(start.page, "page"), item = input(start.item, "item");
    api = { page, item };
    const [q, setQ] = t.createSignal(0, "q");
    const other = t.createMemo(() => ask(q()), "other");
    t.createEffect(other, () => {});
    hold = () => setQ(n => n + 1);
    const makeItem = () => {
      const p = piece(item.read());
      if (opts.request !== false) {
        const a = t.createMemo(() => ask(item.read()), "answer");
        t.createEffect(a, v => void (p.answer = v));
      }
      return p;
    };
    const makePage = key => {
      const p = piece(key);
      t.createEffect(t.createMemo(makeItem, "item-content"), v => void (p.item = v));
      return p;
    };
    if (opts.show) {
      const open = t.createMemo(() => page.read() > 0, "open");
      t.createEffect(t.createMemo(() => (open() ? t.untrack(() => makePage("open")) : undefined), "page-content"), v => void (shown = v));
    } else t.createEffect(t.createMemo(() => { const k = page.read(); return t.untrack(() => makePage(k)); }, "page-content"), v => void (shown = v));
    t.createEffect(() => [page.read(), item.read()], ([p, i]) => void (text = `page ${p} item ${i}`));
  });
  const screen = () => {
    if (!shown) return `${text} | nothing`;
    const i = shown.item, dead = p => (p.live ? "" : " (cleaned up)");
    const answer = opts.request === false ? "" : `, answer ${i?.answer ?? "missing"}`;
    return `${text} | page ${shown.key}${dead(shown)}, item ${i?.key}${i ? dead(i) : ""}${answer}`;
  };
  const whole = (page, item) => {
    const answer = opts.request === false ? "" : `, answer ${item}`;
    const tx = `page ${page} item ${item} | `;
    if (opts.show) return tx + (page > 0 ? `page open, item ${item}${answer}` : "nothing");
    return `${tx}page ${page}, item ${item}${answer}`;
  };
  const check = () => { const [, p, i] = /page (\d+) item (\d+)/.exec(text); assert.equal(screen(), whole(+p, +i)); };
  const settle = async () => { await tick(); t.flush(); await tick(); };
  return {
    check, screen, whole, t,
    async step(f) { f(); t.flush(); check(); await settle(); check(); },
    set: (what, v) => api[what].set(v),
    heldSet: (what, v) => (api[what].set(v), hold()),
    guess: (what, v) => void t.action(function* () { api[what].guess(v); yield new Promise(r => ends.push(r)); })(),
    answer: () => out.splice(0).forEach(f => f()),
    end: () => ends.splice(0).forEach(f => f()),
    async start() { t.flush(); for (let i = 0; i < 3; i++) { this.answer(); await settle(); } assert.equal(screen(), whole(start.page, start.item)); },
    dispose: root.dispose
  };
}
async function finish(t, page, item) {
  for (let i = 0; i < 5; i++) await t.step(() => (t.answer(), t.end()));
  assert.equal(t.screen(), t.whole(page, item));
}

test("G1. a guess ends before its content was ever shown", async () => {
  const t = setup({ page: 0, item: 1 }); await t.start();
  await t.step(() => t.guess("item", 0));
  await t.step(() => t.end());
  await finish(t, 0, 1);
});
test("G2. a write waits for its request, then a guess rebuilds the content around it", async () => {
  const t = setup({ page: 1, item: 2 }); await t.start();
  await t.step(() => t.set("item", 1));
  await t.step(() => t.guess("page", 2));
  await finish(t, 1, 1);
});
test("G3. a guess rebuilds content, then a write changes something inside it", async () => {
  const t = setup({ page: 2, item: 1 }); await t.start();
  await t.step(() => t.guess("page", 1));
  await t.step(() => t.set("item", 2));
  await finish(t, 2, 2);
});
test("G4. a guess over a value that a waiting write is changing", async () => {
  const t = setup({ page: 1, item: 0 }); await t.start();
  await t.step(() => t.set("item", 1));
  await t.step(() => t.guess("item", 0));
  await finish(t, 1, 1);
});
test("G5. a write under a guess that is still waiting", async () => {
  const t = setup({ page: 0, item: 1 }); await t.start();
  await t.step(() => t.guess("item", 2));
  await t.step(() => t.set("item", 2));
  await finish(t, 0, 2);
});
test("G6. a waiting write rebuilds content inside a page a guess is showing", async () => {
  const t = setup({ page: 2, item: 1 }, { request: false }); await t.start();
  await t.step(() => t.guess("page", 0));
  await t.step(() => t.heldSet("item", 2));
  await finish(t, 2, 2);
});
test("G7. a guess opens content that a waiting write is also opening", async () => {
  const t = setup({ page: 0, item: 0 }, { request: false, show: true }); await t.start();
  await t.step(() => t.heldSet("page", 2));
  await t.step(() => t.guess("page", 1));
  await finish(t, 2, 0);
});
test("G8. two guesses, one inside the content the other rebuilds", async () => {
  const t = setup({ page: 2, item: 2 }); await t.start();
  await t.step(() => t.guess("item", 1));
  await t.step(() => t.guess("page", 2));
  await finish(t, 2, 2);
});
