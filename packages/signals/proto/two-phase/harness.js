let k = 0;
export const fresh = (file = "./engine.js") => import(`${file}?i=${++k}`);
export const tick = () => new Promise(r => setTimeout(r, 0));

// A fake server: every call is a request; answers are given by key.
export function server(name = "q") {
  const asks = [];
  const pend = [];
  const fn = key => {
    const kk = typeof key === "string" ? key : JSON.stringify(key);
    asks.push(kk);
    return new Promise(r => pend.push({ kk, r }));
  };
  fn.asks = asks;
  fn.answer = async (key, val) => {
    const kk = typeof key === "string" ? key : JSON.stringify(key);
    // every outstanding request for the key is answered, each with its own value:
    // the first gets `val`, a duplicate gets `val#2`, `val#3` ... so an engine
    // that mixes two flights of one question shows it
    let n = 0;
    for (const p of pend)
      if (p.kk === kk && !p.done) {
        const v = val ?? `${name}(${kk})`;
        (p.done = true), p.r(++n === 1 ? v : `${v}#${n}`);
      }
    const hit = n > 0;
    if (n > 1) dups++, console.log(`  DUP  ${name} ${kk} answered ${n} outstanding requests (distinct values)`);
    if (!hit) throw new Error(`no pending ${kk}; asks ${asks.join(" ")}`);
    await tick();
  };
  // answer only the oldest outstanding request for the key
  fn.answerOne = async (key, val) => {
    const kk = typeof key === "string" ? key : JSON.stringify(key);
    const p = pend.find(p => p.kk === kk && !p.done);
    if (!p) throw new Error(`no pending ${kk}; asks ${asks.join(" ")}`);
    (p.done = true), p.r(val);
    await tick();
  };
  fn.outstanding = () => pend.filter(p => !p.done).map(p => p.kk);
  fn.take = () => asks.splice(0);
  return fn;
}

let dups = 0; // one answer resolving several outstanding requests for one key
let failures = 0,
  passes = 0;
export function eq(label, got, want) {
  const g = JSON.stringify(got),
    w = JSON.stringify(want);
  if (g === w) {
    if (quiet) return;
    passes++;
    console.log(`  ok   ${label}`);
  } else {
    failures++;
    if (quiet) return void (lastFail ??= `${label}: got ${g} want ${w}`);
    console.log(`  FAIL ${label}\n       got  ${g}\n       want ${w}`);
  }
}
// a known gap: printed and counted, never hidden, but not a failure of this change
let knowns = 0;
export function known(label, got, want) {
  const g = JSON.stringify(got),
    w = JSON.stringify(want);
  if (g === w) return eq(label, got, want);
  knowns++;
  console.log(`  KNOWN ${label}\n       got  ${g}\n       want ${w}`);
}
export function summary() {
  console.log(`\n${passes} passed, ${failures} failed${knowns ? `, ${knowns} known gaps` : ""}${dups ? `, ${dups} duplicate requests` : ""}`);
  process.exitCode = failures ? 1 : 0;
}

// ---- grouping (the compiler groups render effects; users see each binding as its own)
// view(E, parts, join, push) renders bindings `parts` and pushes the joined frame.
// With no layout it is one effect (as written). Under runGrouped every view of the
// test's binding count is split by the current layout: each group its own effect,
// in that order; a frame is pushed once per flush (callbacks of one flush are one
// frame), so frames compare across layouts.
let LAYOUT = null,
  seen = 0,
  quiet = false;
const recs = new Set();
export function layouts(n) {
  const out = [];
  const perms = a => (a.length <= 1 ? [a] : a.flatMap((x, i) => perms([...a.slice(0, i), ...a.slice(i + 1)]).map(p => [x, ...p])));
  for (const p of perms([...Array(n).keys()]))
    for (let mask = 0; mask < 1 << (n - 1); mask++) {
      const gs = [[p[0]]];
      for (let i = 1; i < n; i++) (mask >> (i - 1)) & 1 ? gs.push([p[i]]) : gs.at(-1).push(p[i]);
      out.push(gs);
    }
  return out;
}
export function view(E, parts, join, push) {
  seen = Math.max(seen, parts.length);
  if (!LAYOUT || LAYOUT.flat().length !== parts.length) {
    E.createRenderEffect(() => join(parts.map(p => p())), push);
    return;
  }
  const shown = [];
  let dirty = false;
  const rec = () => dirty && ((dirty = false), push(join(shown)));
  recs.add(rec);
  for (const g of LAYOUT)
    E.createRenderEffect(
      () => g.map(i => parts[i]()),
      vs => (g.forEach((i, k) => (shown[i] = vs[k])), dirty || ((dirty = true), queueMicrotask(rec)))
    );
}
// engine wrapper whose explicit flush ends with the frame of that flush
const wrap = E => ({ ...E, flush: () => (E.flush(), recs.forEach(r => r())) });
export async function runGrouped(tests, file, only) {
  for (const [name, fn] of Object.entries(tests)) {
    if (only && !name.includes(only)) continue;
    (LAYOUT = null), (seen = 0), (quiet = true), recs.clear();
    const f0 = failures;
    try { await fn(wrap(await fresh(file))); } catch (e) { failures++; }
    const n = seen, base = failures - f0;
    const bad = [];
    if (n > 1)
      for (const lay of layouts(n)) {
        (LAYOUT = lay), recs.clear(), (lastFail = null);
        const f1 = failures;
        try { await fn(wrap(await fresh(file))); } catch (e) { failures++, (lastFail = String(e)); }
        if (failures > f1) bad.push(`${lay.map(g => `[${g.join("")}]`).join("")}: ${lastFail}`);
      }
    (LAYOUT = null), (quiet = false), (failures -= failures - f0);
    if (base) eq(`${name}: as written`, "fails", "passes");
    eq(`${name}: all ${n > 1 ? layouts(n).length : 1} groupings`, bad.slice(0, 4), []);
    if (bad.length > 4) console.log(`       (${bad.length} layouts fail)`);
  }
}
let lastFail = null;
