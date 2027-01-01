// Adversarial orders: random writes, guesses, held writes, answers in any order (some never),
// and action ends, over the nested page/item app of the guess-group cases.
// After every step the screen must be whole. At the end, with everything answered and every
// action over, the screen must show the real values and nothing may be left waiting.
// usage: node fuzz.mjs [runs] [steps] [seed]
import { createEngine } from "./engine.mjs";
const tick = async () => { for (let i = 0; i < 4; i++) await new Promise(r => setTimeout(r)); };
const rng = seed => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);

async function one(seed, steps, opts) {
  const rand = rng(seed), pick = n => Math.floor(rand() * n);
  const t = createEngine({ trace: !!process.env.TRACE });
  let out = [], text = "", shown, asked = 0;
  const ends = [];
  const ask = v => { asked++; return new Promise(r => out.push(() => r(v))); };
  const piece = key => { const p = { key, live: true }; t.onCleanup(() => (p.live = false)); return p; };
  let api, hold;
  const real = { page: 1, item: 1 };
  t.createRoot(() => {
    const input = (v, name) => {
      const [r, set] = t.createSignal(v, name);
      const [g, guess] = t.createOptimistic(null, name + "-guess");
      return { read: () => g() ?? r(), set, guess };
    };
    const page = input(real.page, "page"), item = input(real.item, "item");
    api = { page, item };
    const [q, setQ] = t.createSignal(0, "q");
    const other = t.createMemo(() => ask(q()), "other");
    t.createEffect(other, () => {});
    hold = () => setQ(n => n + 1);
    const makeItem = () => {
      const p = piece(item.read());
      if (opts.request) { const a = t.createMemo(() => ask(item.read()), "answer"); t.createEffect(a, v => void (p.answer = v)); }
      return p;
    };
    const makePage = key => { const p = piece(key); t.createEffect(t.createMemo(makeItem, "item-content"), v => void (p.item = v)); return p; };
    if (opts.show) {
      const open = t.createMemo(() => page.read() > 0, "open");
      t.createEffect(t.createMemo(() => (open() ? t.untrack(() => makePage("open")) : undefined), "page-content"), v => void (shown = v));
    } else t.createEffect(t.createMemo(() => { const k = page.read(); return t.untrack(() => makePage(k)); }, "page-content"), v => void (shown = v));
    t.createEffect(() => [page.read(), item.read()], ([p, i]) => void (text = `page ${p} item ${i}`));
  });
  const screen = () => {
    if (!shown) return `${text} | nothing`;
    const i = shown.item, dead = p => (p.live ? "" : " (cleaned up)");
    const answer = opts.request ? `, answer ${i?.answer ?? "missing"}` : "";
    return `${text} | page ${shown.key}${dead(shown)}, item ${i?.key}${i ? dead(i) : ""}${answer}`;
  };
  const whole = (page, item) => {
    const answer = opts.request ? `, answer ${item}` : "";
    const tx = `page ${page} item ${item} | `;
    if (opts.show) return tx + (page > 0 ? `page open, item ${item}${answer}` : "nothing");
    return `${tx}page ${page}, item ${item}${answer}`;
  };
  const log = [];
  const check = where => {
    if (t.debug.tentative()) throw new Error(`a third evaluation outlived its pass ${where}\n  ${log.join("\n  ")}`);
    const m = /page (\d+) item (\d+)/.exec(text);
    if (!m || screen() !== whole(+m[1], +m[2])) throw new Error(`torn ${where}: ${screen()}\n  ${log.join("\n  ")}`);
  };
  const settle = async () => { await tick(); t.flush(); await tick(); };
  for (let i = 0; i < 3; i++) { out.splice(0).forEach(f => f()); await settle(); }
  check("start");
  const hung = [];
  for (let s = 0; s < steps; s++) {
    const op = pick(8), what = pick(2) ? "page" : "item", v = pick(3);
    if (op === 0) { log.push(`set ${what} ${v}`); real[what] = v; api[what].set(v); }
    else if (op === 1) { log.push(`heldSet ${what} ${v}`); real[what] = v; api[what].set(v); hold(); }
    else if (op === 2 || op === 3) { log.push(`guess ${what} ${v}`); t.action(function* () { api[what].guess(v); yield new Promise(r => ends.push(r)); })(); }
    else if (op === 4 && out.length) { const i = pick(out.length); log.push(`answer #${i} of ${out.length}`); out.splice(i, 1)[0](); }
    else if (op === 5 && out.length) { log.push("answer all"); out.splice(0).forEach(f => f()); }
    else if (op === 6 && ends.length) { const i = pick(ends.length); log.push(`end #${i} of ${ends.length}`); ends.splice(i, 1)[0](); }
    else if (op === 7 && out.length && opts.hang) { const i = pick(out.length); log.push(`hang #${i} of ${out.length}`); hung.push(out.splice(i, 1)[0]); }
    else continue;
    if (process.env.TRACE) console.log(">>", log[log.length - 1]);
    t.flush(); if (process.env.TRACE) console.log("   screen:", screen()); check("after flush"); await settle(); check("after settle");
  }
  // a hung request is superseded only by a later write; give every input one more so the end is reachable
  if (hung.length) { for (const what of ["page", "item"]) { real[what] = 5 + pick(2); api[what].set(real[what]); } hold(); t.flush(); await settle(); check("after last writes"); }
  for (let i = 0; i < 8; i++) { out.splice(0).forEach(f => f()); ends.splice(0).forEach(f => f()); t.flush(); await settle(); check("finishing"); }
  if (screen() !== whole(real.page, real.item)) throw new Error(`wrong end: ${screen()} expected ${whole(real.page, real.item)}\n  ${log.join("\n  ")}`);
  if (t.debug.owed() || t.debug.open()) throw new Error(`left waiting: owed ${t.debug.owed()} open ${t.debug.open()}\n  ${log.join("\n  ")}`);
  return asked;
}
const runs = +process.argv[2] || 2000, steps = +process.argv[3] || 8, first = +process.argv[4] || 1;
const only = process.env.V;
const variants = [{ request: true }, { request: false }, { request: true, show: true }, { request: true, hang: true }];
let bad = 0, total = 0, asked = 0; const examples = [];
for (const opts of variants.filter((_, i) => only === undefined || +only === i)) {
  let vb = 0;
  for (let seed = first; seed < first + runs; seed++) {
    total++;
    try { asked += await one(seed, steps, opts); } catch (e) { bad++; vb++; if (examples.length < 3) examples.push(`seed ${seed} ${JSON.stringify(opts)}: ${e.message.split("\n").slice(0, 14).join("\n")}`); }
  }
  console.log(JSON.stringify(opts), "wrong:", vb, "of", runs);
}
console.log(`total wrong ${bad} of ${total}; requests ${asked}`);
for (const e of examples) console.log("\n" + e);
process.exit(bad ? 1 : 0);
