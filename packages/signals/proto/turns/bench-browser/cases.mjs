// Render-effect benchmarks that run unchanged on @solidjs/signals and on the prototype (through ../adapter).
// Every binding is a createRenderEffect(compute, apply), as compiled JSX produces. apply writes into a plain object.
export function cases(S) {
  const { createSignal, createMemo, createRenderEffect, createRoot, flush, createOptimistic, action } = S;
  const never = () => new Promise(() => {});
  const text = (fn, o, k) => createRenderEffect(fn, v => { o[k] = v; });
  const root = build => { let step; createRoot(() => { step = build(); }); flush(); return step; };

  // --- ordinary applications -------------------------------------------------------------------------------------
  // a table: 1,000 rows, each with a label binding, a derived binding and a "selected" class binding
  const table = op => () => root(() => {
    const rows = [], [selected, setSelected] = createSignal(-1);
    for (let i = 0; i < 1000; i++) {
      const [label, setLabel] = createSignal("row " + i), el = {};
      const upper = createMemo(() => label().toUpperCase());
      text(label, el, "label"); text(() => upper().length, el, "len"); text(() => (selected() === i ? "danger" : ""), el, "cls");
      rows.push(setLabel);
    }
    if (op === "one") return i => { rows[i % 1000]("row " + i); flush(); };
    if (op === "tenth") return i => { for (let r = 0; r < 1000; r += 10) rows[r]("row " + i + " " + r); flush(); };
    return i => { setSelected(i % 1000); flush(); }; // every row's class binding re-evaluates
  });
  // a dashboard: 50 inputs, 3 layers of 200 memos, 600 bindings; 5 inputs change per update
  const dashboard = () => root(() => {
    const inputs = [], out = {};
    for (let i = 0; i < 50; i++) inputs.push(createSignal(i));
    let layer = inputs.map(s => s[0]);
    for (let l = 0; l < 3; l++) { const prev = layer; layer = []; for (let i = 0; i < 200; i++) { const a = prev[(i * 7 + l) % prev.length], b = prev[(i * 13 + 3) % prev.length]; layer.push(createMemo(() => a() + b())); } }
    for (let i = 0; i < 600; i++) { const m = layer[i % 200]; text(() => "v" + m(), out, i); }
    return i => { for (let k = 0; k < 5; k++) inputs[(i * 3 + k * 11) % 50][1](i + k); flush(); };
  });

  // --- content creation ------------------------------------------------------------------------------------------
  const row = (i, v) => { const el = {}; const m = createMemo(() => v() + i); text(m, el, "a"); text(() => "#" + i, el, "b"); return el; };
  // one render effect builds 1,000 rows (a memo and two bindings each); every update rebuilds all of them
  const rebuild = () => root(() => {
    const [gen, setGen] = createSignal(0), [v] = createSignal(1), screen = {};
    createRenderEffect(() => { const g = gen(), list = []; for (let i = 0; i < 1000; i++) list.push(row(i + g, v)); return list; }, l => { screen.rows = l; });
    return i => { setGen(i + 1); flush(); };
  });
  // 1,000 conditional pieces; one is replaced per update
  const toggle = () => root(() => {
    const sets = [], screen = [], [v] = createSignal(1);
    for (let i = 0; i < 1000; i++) { const [k, setK] = createSignal(0); createRenderEffect(() => row(k(), v), el => { screen[i] = el; }); sets.push(setK); }
    return i => { sets[i % 1000](i + 1); flush(); };
  });

  // --- other work waiting ----------------------------------------------------------------------------------------
  const cells = () => { const sets = [], el = {}; for (let i = 0; i < 1000; i++) { const [s, set] = createSignal(0); const m = createMemo(() => s() * 2); text(m, el, i); sets.push(set); } return i => { sets[i % 1000](i + 1); flush(); }; };
  // k changes wait on requests that never answer; the measured writes have nothing to do with them
  const waiting = k => () => root(() => {
    const el = {};
    for (let i = 0; i < k; i++) { const [q, setQ] = createSignal(0); const r = createMemo(() => (q() ? never() : 0)); text(r, el, "w" + i); queueMicrotask(() => {}); setQ; waiting.starts.push(() => setQ(1)); }
    const step = cells();
    return step;
  });
  waiting.starts = [];
  // k actions each hold a guess and a write that meet at one memo (in the prototype: a turn outstanding at that memo)
  const turns = k => () => root(() => {
    const el = {};
    for (let i = 0; i < k; i++) {
      const [src, setSrc] = createSignal(0), [g, setG] = createOptimistic(null);
      const m = createMemo(() => g() ?? src()), r = createMemo(() => (m() ? never() : 0));
      text(r, el, "t" + i);
      waiting.starts.push(() => action(function* () { setG(1); setSrc(5); yield never(); })());
    }
    return cells();
  });
  const started = make => () => { waiting.starts = []; const step = make(); for (const f of waiting.starts) { f(); flush(); } return step; };

  return {
    "table: change one label": [table("one"), 200000],
    "table: change every tenth label": [table("tenth"), 5000],
    "table: select a row (1,000 bindings re-evaluate)": [table("select"), 3000],
    "dashboard: 5 of 50 inputs change": [dashboard, 5000],
    "content: rebuild 1,000 rows": [rebuild, 300],
    "content: replace one piece of 1,000": [toggle, 100000],
    "unrelated write, nothing waiting": [started(waiting(0)), 200000],
    "unrelated write, 100 changes waiting": [started(waiting(100)), 200000],
    "unrelated write, 1,000 changes waiting": [started(waiting(1000)), 100000],
    "unrelated write, 100 actions with a guess and a held write": [started(turns(100)), 200000],
    "unrelated write, 1,000 actions with a guess and a held write": [started(turns(1000)), 100000],
  };
}
export async function run(S, name, scale = 1) {
  const [make, rounds0] = cases(S)[name], rounds = Math.max(20, Math.round(rounds0 * scale));
  const step = make();
  await new Promise(r => setTimeout(r, 0)); S.flush();
  for (let i = 0; i < Math.min(rounds, 2000); i++) step(i); // warm up
  const t0 = performance.now();
  for (let i = 0; i < rounds; i++) step(i + 5000);
  return (performance.now() - t0) * 1000 / rounds; // microseconds per update
}
