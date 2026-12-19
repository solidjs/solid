// Case harness: screen printing, expectations, counters.
import * as E from "./engine.mjs";
export const events = [];
let results = [];
let cur = null;
export function comp(key, { body, text } = {}) {
  // a component: an async memo asking `key` and a nested render effect showing it
  const m = E.memo(() => E.ask(key), `c${key}`);
  E.onCleanup(() => events.push(`cleanup ${key}`));
  events.push(`create ${key}`);
  if (body) body();
  const e = E.effect(text || (() => m()), null, `${key}.text`);
  return { comp: key, e };
}
export function show(v) {
  if (v && typeof v === "object" && v.e) return v.e.screen ? show(v.e.screen.value) : "<blank>";
  if (Array.isArray(v)) return v.map(show).join("|");
  return String(v);
}
export function mount(fn, name = "root") {
  let e;
  E.render(() => {
    e = E.effect(fn, null, name);
  });
  return () => (e.screen ? show(e.screen.value) : "<none>");
}
export function test(name, fn) {
  if (process.env.ONLY && !name.includes(process.env.ONLY)) return;
  E.resetAll();
  events.length = 0;
  cur = { name, steps: [], fails: 0 };
  try {
    fn();
  } catch (err) {
    cur.fails++;
    cur.steps.push(`  THROW ${err.stack.split("\n").slice(0, 3).join(" / ")}`);
  }
  cur.stats = JSON.parse(JSON.stringify(E.stats));
  results.push(cur);
  const status = cur.fails ? "FAIL" : "ok";
  console.log(`${status} ${name}`);
  if (cur.fails || process.env.V) for (const s of cur.steps) console.log(s);
  if (process.env.V || process.env.STATS) console.log("  stats", JSON.stringify(compact(E.stats)));
  if (process.env.LOG) console.log("  log", E.log.join(", "));
  return cur;
}
function compact(s) {
  const o = {};
  for (const [k, v] of Object.entries(s)) {
    if (typeof v === "object") {
      const inner = Object.entries(v).filter(([, x]) => x);
      if (inner.length) o[k] = Object.fromEntries(inner);
    } else if (v) o[k] = v;
  }
  return o;
}
// check(label, actual, expected)
export function step(label, screen, expected, extra = {}) {
  const got = screen();
  const esc = E.audit();
  if (esc.length) {
    cur.fails++;
    cur.steps.push(`  X ESCAPE at ${label}: ${esc.slice(0, 4).join("; ")}${esc.length > 4 ? ` (+${esc.length - 4})` : ""}`);
  }
  const asks = E.pendingAsks().join(",");
  const ev = events.splice(0).join(",");
  let ok = expected === undefined || got === expected;
  if (extra.asks !== undefined && extra.asks !== asks) ok = false;
  if (extra.events !== undefined && extra.events !== ev) ok = false;
  if (!ok) cur.fails++;
  const cut = t => (t.length > 400 ? t.slice(0, 400) + "..." : t);
  cur.steps.push(cut(
    `  ${ok ? " " : "X"} ${label}: ${got}${expected !== undefined && got !== expected ? ` (want ${expected})` : ""} asks[${asks}]${
      extra.asks !== undefined && extra.asks !== asks ? ` (want ${extra.asks})` : ""
    } ev[${ev}]${extra.events !== undefined && extra.events !== ev ? ` (want ${extra.events})` : ""}`
  ));
}
export function drain(max = 100000) {
  let n = 0;
  while (E.openAsks.length && n < max) {
    E.answer(E.openAsks[0].key);
    n++;
  }
  return n;
}
export function note(s) {
  cur.steps.push(`    # ${s}`);
}
export function held(fn, name) {
  const h = E.begin(name);
  h.run(fn);
  h.end();
  return h;
}
export function summary() {
  const f = results.filter(r => r.fails);
  console.log(`\n${results.length - f.length}/${results.length} cases pass`);
  return results;
}
export { E };
// several render effects under one root; the screen lists each one's shown value
export function mountMany(spec) {
  const es = {};
  E.render(() => {
    for (const [k, fn] of Object.entries(spec)) es[k] = E.effect(fn, null, k);
  });
  const s = () =>
    Object.entries(es)
      .map(([k, e]) => `${k} ${e.screen ? show(e.screen.value) : "<none>"}`)
      .join(" | ");
  s.effects = es;
  return s;
}
// an async memo answering with the number it asked for (`key:n` -> n)
export function fetchMemo(name, fn) {
  return E.memo(() => {
    const n = fn();
    return E.ask(`${name}:${n}`);
  }, name);
}
export function reply(key) {
  E.answer(key, Number(key.split(":")[1]));
}
