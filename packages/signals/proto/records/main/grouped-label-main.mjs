// reviewer 20:26Z case on main: [x() ? child("A") : "none", label()] grouped vs split, 300 label writes, answers 5 writes late
const E = await import(process.argv[2] || "./main-adapter.mjs");
const tick = () => new Promise(r => setTimeout(r, 0));
const now = async () => { E.flush(); for (let i = 0; i < 3; i++) await tick(), E.flush(); };
for (const form of ["grouped", "split"]) {
  const asks = [], inner = {}, pend = [];
  const fetch = k => (asks.push(k), new Promise(r => pend.push({ r, k, at: null })));
  const child = k => { const m = E.createMemo(() => fetch(k)); E.createRenderEffect(() => m(), v => (inner[k] = v)); E.onCleanup(() => delete inner[k]); return { k }; };
  const show = v => (v && v.k ? (v.k in inner ? inner[v.k] : "<blank>") : String(v));
  const [x, setX] = E.createSignal(0), [label, setLabel] = E.createSignal("L0");
  const shown = [];
  E.createRoot(() => {
    if (form === "grouped") E.createRenderEffect(() => [x() ? child("A") : "none", label()], v => ((shown[0] = v[0]), (shown[1] = v[1])));
    else { E.createRenderEffect(() => (x() ? child("A") : "none"), v => (shown[0] = v)); E.createRenderEffect(() => label(), v => (shown[1] = v)); }
  });
  await now();
  const A = E.action(); A.run(() => setX(1)); await now(); A.end(); await now();
  for (let i = 1; i <= 300; i++) {
    setLabel("L" + i); await now();
    for (const p of pend) if (p.at === null) p.at = i;
    for (const p of pend.splice(0)) if (i - p.at >= 5) p.r(p.k); else pend.push(p);
    await now();
  }
  console.log(form, "screen", shown.map(show).join("|"), "asks", asks.length);
}
