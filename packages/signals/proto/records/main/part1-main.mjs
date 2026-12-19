// Part 1 scripts against main (build: see README). node main/part1-main.mjs <main-adapter>
const E = await import(process.argv[2] || "./main-adapter.mjs");
const tick = () => new Promise(r => setTimeout(r, 0));
const now = async () => { E.flush(); for (let i = 0; i < 3; i++) await tick(), E.flush(); };
function world() {
  const asks = [], ev = [], res = {}, inner = {};
  const fetch = k => (asks.push(k), new Promise(r => (res[k] ||= []).push(r)));
  const child = k => {
    ev.push("create " + k);
    const m = E.createMemo(() => fetch(k));
    E.createRenderEffect(() => m(), v => { inner[k] = v; });
    E.onCleanup(() => { ev.push("cleanup " + k); delete inner[k]; });
    return { k };
  };
  const show = v => (v && v.k ? (v.k in inner ? inner[v.k] : "<blank>") : Array.isArray(v) ? v.map(show).join("|") : String(v));
  return { asks, ev, res, child, show };
}
const out = [];
async function run(name, body) {
  const w = world();
  const lines = [];
  const snap = async (label, s) => { await now(); lines.push(`  ${label}: ${s()} asks[${w.asks.join(",")}] ev[${w.ev.splice(0).join(",")}]`); };
  await body(w, snap);
  console.log(name);
  for (const l of lines) console.log(l);
}
const held = async fn => { const A = E.action(); A.run(fn); await now(); A.end(); await now(); };
// answers every request for k asked so far (main re-asks)
const answer = async (w, k) => { for (const r of w.res[k] || []) r(k); w.res[k] = []; await now(); };

async function own3(w, snap, n = 1) {
  const [x, setX] = E.createSignal(0), [label, setLabel] = E.createSignal("L1");
  let shown;
  E.createRoot(() => E.createRenderEffect(() => (x() ? w.child("A") : label()), v => (shown = v)));
  const s = () => w.show(shown);
  await snap("mount", s);
  await held(() => setX(1)); await snap("T: x=1", s);
  for (let i = 2; i < 2 + n; i++) { setLabel("L" + i); await snap(`label=L${i}`, s); }
  await answer(w, "A"); await snap("A answers", s);
}
await run("own3", (w, s) => own3(w, s, 1));
await run("stale3", (w, s) => own3(w, s, 3));

async function asym(w, snap, order, writes) {
  const [x, setX] = E.createSignal(0), [y, setY] = E.createSignal(0), [label, setLabel] = E.createSignal("L1");
  let shown;
  E.createRoot(() => E.createRenderEffect(() => (x() ? w.child("A") : y() ? w.child("B") : label()), v => (shown = v)));
  const s = () => w.show(shown);
  await held(() => setX(1)); await held(() => setY(1)); await snap("x=1, y=1", s);
  for (let i = 0; i < writes; i++) setLabel("L" + (i + 2)), E.flush();
  if (writes) await snap(`${writes} label writes`, s);
  for (const k of order) { await answer(w, k); await snap(`${k} answers`, s); }
}
await run("asym A first", (w, s) => asym(w, s, ["A", "B"], 0));
await run("asym B first", (w, s) => asym(w, s, ["B", "A"], 0));
await run("asym 50 writes, A first", (w, s) => asym(w, s, ["A", "B"], 50));
await run("asym 50 writes, B first", (w, s) => asym(w, s, ["B", "A"], 50));

async function grouped(w, snap, order, split) {
  const [x, setX] = E.createSignal(0), [y, setY] = E.createSignal(0);
  const shown = [];
  E.createRoot(() => {
    if (split) {
      E.createRenderEffect(() => (x() ? w.child("A") : "a"), v => (shown[0] = v));
      E.createRenderEffect(() => (y() ? w.child("B") : "b"), v => (shown[1] = v));
    } else E.createRenderEffect(() => [x() ? w.child("A") : "a", y() ? w.child("B") : "b"], v => ((shown[0] = v[0]), (shown[1] = v[1])));
  });
  const s = () => shown.map(w.show).join("|");
  await held(() => setX(1)); await held(() => setY(1)); await snap("x=1, y=1", s);
  for (const k of order) { await answer(w, k); await snap(`${k} answers`, s); }
  for (let i = 0; i < 4; i++) { for (const k of Object.keys(w.res)) { for (const r of w.res[k]) r(k); w.res[k] = []; } await now(); }
  await snap("drain", s);
}
await run("grouped A first", (w, s) => grouped(w, s, ["A", "B"], false));
await run("grouped B first", (w, s) => grouped(w, s, ["B", "A"], false));
await run("split A first", (w, s) => grouped(w, s, ["A", "B"], true));
await run("split B first", (w, s) => grouped(w, s, ["B", "A"], true));

await run("tag", async (w, snap) => {
  const [x, setX] = E.createSignal(0), [label, setLabel] = E.createSignal("L1");
  let shown, runs = 0;
  E.createRoot(() => E.createRenderEffect(() => { const tag = {}; runs++; return x() ? w.child("A") : label(); }, v => (shown = v)));
  const s = () => w.show(shown) + ` (body runs ${runs})`;
  await held(() => setX(1)); await snap("x=1", s);
  setLabel("L2"); await snap("label=L2", s);
  await answer(w, "A"); await snap("A answers", s);
});

await run("navigation", async (w, snap) => {
  const [route, setRoute] = E.createSignal("home");
  let shown;
  E.createRoot(() => E.createRenderEffect(() => (route() === "home" ? "home" : w.child(route())), v => (shown = v)));
  const s = () => w.show(shown);
  await held(() => setRoute("users")); await snap("click users", s);
  await held(() => setRoute("posts")); await snap("click posts", s);
  await answer(w, "posts"); await snap("posts answers", s);
});
