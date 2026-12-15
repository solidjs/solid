// Minimal reproductions, written once against main's public API and run on
// both builds: LIB=<main bundle> or LIB=<v20 adapter>. Each is cut down from
// the named failing test of main's suite (59c0ad9c), keeping the failing step.
const S = await import(process.env.LIB);
const { action, createMemo, createRenderEffect, createRoot, createSignal, createOptimistic, flush, isPending, latest, onCleanup } = S;
const only = process.env.ONLY;
const timer = () => new Promise(r => setTimeout(r, 0));
const ticks = async (n = 4) => { for (let i = 0; i < n; i++) { await timer(); flush(); } };
const att = f => { try { return f(); } catch (e) { return "throws " + (e?.name || e); } };
const out = (name, got) => console.log(`${name}: ${JSON.stringify(got)}`);
const rep = async (name, fn) => { if (only && !name.startsWith(only)) return; try { out(name, await fn()); } catch (e) { out(name, "ERROR " + (e?.message || e).split("\n")[0]); } };

// C1 / C2 / ORDER: async-reads-ahead-matrix, one row each. id held by an
// action; m = async(`${id()}/${v()}`), v = memo(latest(id) | isPending(id)).
async function matrix(shape, kind) {
  const asks = [], screen = {}, frames = [], reqs = [];
  let go, done = () => {};
  const dispose = createRoot(dispose => {
    const [id, setId] = createSignal(0);
    const ahead = () => (kind === "latest" ? latest(id) : isPending(id));
    const v = shape === "inline" ? null : createMemo(() => `${ahead()}`);
    const m = createMemo(() => {
      const k = shape === "inline" ? `${id()}/${ahead()}` : `${id()}/${v()}`;
      asks.push(k);
      return new Promise(r => reqs.push(() => r(k)));
    });
    createRenderEffect(id, x => void (screen.id = x));
    createRenderEffect(m, x => void (screen.m = x));
    go = action(function* () { setId(1); yield new Promise(r => (done = r)); });
    return dispose;
  });
  const snap = () => { const s = `${screen.id}|${screen.m}`; if (frames.at(-1) !== s) frames.push(s); };
  const landAll = async () => { for (let n = 0; reqs.length && n < 10; n++) { reqs.shift()(); await ticks(6); snap(); } };
  flush(); await landAll();
  asks.length = frames.length = 0; snap();
  go(); flush(); await ticks(6); snap();
  await landAll(); done(); await ticks(6); snap(); await landAll();
  dispose();
  return { asks, frames };
}
await rep("ORDER matrix inline latest", () => matrix("inline", "latest"));
await rep("C2 matrix plainPlusMemo latest", () => matrix("plainPlusMemo", "latest"));
await rep("C1 matrix plainPlusMemo isPending", () => matrix("plainPlusMemo", "isPending"));

// C3: latest-between-plain-reads-4777. A memo that starts reading ahead
// (branch switch by an unheld write) while an action already holds id = 1.
await rep("C3 4777", async () => {
  const requests = [];
  let run, enable;
  createRoot(() => {
    const [id, setId] = createSignal(0);
    const [enabled, setEnabled] = createSignal(false);
    enable = setEnabled;
    const data = createMemo(() => {
      if (!enabled()) return "off";
      const r = `before=${id()}, latest=${latest(id)}, after=${id()}`;
      requests.push(r);
      return r;
    });
    createRenderEffect(data, () => {});
    run = action(function* () { setId(1); yield new Promise(() => {}); });
  });
  flush(); run(); await ticks(); enable(true); flush(); await ticks();
  return requests;
});

// V1 (reclassified): async-reads-ahead-second-write "isPending, plainFirst,
// always", outside read. Indicator and imperative isPending(source) after the
// first write, before any answer.
await rep("V1 second-write outside read", async () => {
  const gates = {}, ind = [];
  const gate = k => (gates[k] ||= (() => { let r; const p = new Promise(x => (r = x)); return { p, r }; })()).p;
  const [source, setSource] = createSignal("/");
  createRoot(() => {
    const data = createMemo(() => { const v = source(); return gate(`${v}|${isPending(source)}`); });
    createRenderEffect(data, () => {});
    createRenderEffect(() => (isPending(source) ? latest(source) : "-"), v => void ind.push(v));
  });
  flush();
  for (const k in gates) gates[k].r(k);
  await timer(); flush();
  setSource("/slow1"); flush();
  return { indicator: ind, imperative: isPending(source) };
});

// R1: write-proposals-3494 "removing the last reader releases the write".
await rep("R1 3494", async () => {
  const q = [], seen = [];
  const ask = v => new Promise(r => q.push(() => r(v)));
  let setCount, details, remove, count;
  createRoot(() => {
    const [c, sc] = createSignal(0);
    count = c; setCount = sc;
    details = createMemo(() => ask(c()));
    createRenderEffect(c, v => void seen.push(v));
    remove = createRoot(r => { createRenderEffect(details, () => {}); return r; });
  });
  flush(); q.shift()(); await ticks();
  setCount(1); await ticks();
  q.shift()(); setCount(0); setCount(1); await ticks();
  remove(); att(() => latest(details)); await ticks();
  return { count: count(), seen };
});

// W1: action-outside-write-ispending-4367 "memo verdict": the opening tick's
// writes net to committed (act(3); set(2)), then set(3) outside.
for (const memo of [false, true])
  await rep(`W1 4367 ${memo ? "memo" : "inline"}`, async () => {
    const [s, set] = createSignal(2);
    let release;
    const act = action(function* (v) { set(v); yield new Promise(r => (release = r)); });
    const frames = [];
    const dispose = createRoot(d => {
      const p = memo ? createMemo(() => isPending(s)) : () => isPending(s);
      createRenderEffect(() => (p() ? "pending" : "F"), v => void frames.push(v));
      return d;
    });
    flush(); act(3); set(2);
    for (let i = 0; i < 8; i++) await Promise.resolve(); flush();
    set(3); flush();
    const r = frames.slice();
    release(); await ticks(); dispose();
    return r;
  });

// T1: two-sources-answered-reasked-4495 "one source".
await rep("T1 4495", async () => {
  const asks = [];
  const [s, setS] = createSignal(1);
  const m1 = createMemo(() => { const v = 1 + s(); return new Promise(r => asks.push({ v, r })); });
  const c = createMemo(() => m1());
  createRoot(() => createRenderEffect(() => `${att(() => latest(c))}`, () => {}));
  flush(); await timer(); flush();
  for (const a of asks.splice(0)) a.r(a.v);
  setS(2); await timer(); flush();
  return att(() => latest(c));
});

// M: superseded-source-blocks-3462 (control form).
await rep("M 3462", async () => {
  const gates = [], frames = [], rendered = {};
  const fetch = (who, v) => { let r; const p = new Promise(x => (r = x)); gates.push({ who, v, r }); return p; };
  const land = (who, v) => { const g = gates.find(g => g.who === who && g.v === v); gates.splice(gates.indexOf(g), 1); g.r(v); };
  const snap = () => { const f = `${rendered.show} | ${rendered.panel}`; if (frames.at(-1) !== f) frames.push(f); };
  let setA, setB, setShow;
  createRoot(() => {
    const [a, sa] = createSignal(0), [b, sb] = createSignal(0), [show, ss] = createSignal(false);
    setA = sa; setB = sb; setShow = ss;
    const details = createMemo(() => fetch("details", a()));
    const selected = createMemo(() => fetch("selected", a() + b() + details()));
    const c = createMemo(() => !!show());
    createRenderEffect(() => String(show()), v => void (rendered.show = v));
    createRenderEffect(() => (c() ? selected() : "hidden"), v => void (rendered.panel = v));
  });
  flush(); land("details", 0); await ticks(); land("selected", 0); await ticks(); snap();
  setB(1); await ticks(); snap();
  setShow(true); await ticks(); snap();
  setA(1); await ticks(); snap();
  land("selected", 1); await ticks(); snap();
  land("details", 1); await ticks(); snap();
  land("selected", 3); await ticks(); snap();
  return frames;
});

// U: lane-render-effect-grouping-4284 "guess with a downstream async memo
// (one)": the resolver reads x() outside any owner after the guess.
await rep("U 4284 top-level read of guessed x", async () => {
  let resolveD, resolveA, attempt, screen = "", topLevel;
  createRoot(() => {
    const [base] = createSignal(1);
    const [x, set] = createOptimistic(() => base());
    const derived = createMemo(() => (x() === 1 ? "x1" : new Promise(r => (resolveD = () => r("x" + (topLevel = x()))))));
    attempt = action(function* () { set(5); yield new Promise(r => (resolveA = r)); });
    createRenderEffect(() => `${x()} ${derived()} / ${latest(x)}`, v => void (screen = v));
  });
  flush(); await ticks(3); attempt(); flush(); await ticks(3);
  const during = screen;
  resolveD(); await ticks(3);
  return { during, topLevel, after: screen };
});

// L1: optimistic-read-lane-not-transaction-3698: a guess read by a memo that
// creates a child memo on every pass (Show's compiled condition).
await rep("L1 3698", async () => {
  const log = [];
  let move, resolveMove;
  createRoot(() => {
    const [src] = createSignal(false);
    const [opt, setOpt] = createOptimistic(() => src());
    move = action(function* () { setOpt(true); yield new Promise(r => (resolveMove = r)); });
    const shown = createMemo(() => (createMemo(() => !!opt())() ? "yes" : "no"));
    createRenderEffect(shown, v => void log.push(v));
  });
  flush(); move(); await ticks(3);
  return log;
});
