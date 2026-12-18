// One owner (insert-like hole): display reads label, hold A's proposal mounts an
// async child. A mainline label write must show at once (D-3) without losing A's
// child or its flight.
const E = await import(process.argv[2]);
const tick = () => new Promise(r => setTimeout(r, 0));
const now = async () => { E.flush(); for (let i = 0; i < 3; i++) await tick(), E.flush(); };
const [x, setX] = E.createSignal(0), [label, setLabel] = E.createSignal("L");
const asks = [], gone = [], res = {}, inner = {};
const fetch = k => (asks.push(k), new Promise(r => (res[k] = r)));
const child = k => {
  const m = E.createMemo(() => { E.onCleanup(() => gone.push(k)); return fetch(k); });
  E.createRenderEffect(() => m(), v => { inner[k] = v; });
  E.onCleanup(() => delete inner[k]);
  return "<" + k + ">";
};
let shown;
E.createRoot(() => E.createRenderEffect(() => (x() ? child("A") : label()), v => (shown = v)));
await now();
const snap = l => console.log(l.padEnd(14), shown, JSON.stringify(inner), "asks", asks.join(""), "gone", gone.join(""));
const A = E.action();
A.run(() => setX(1)); await now(); A.end(); await now(); snap("A out");
setLabel("L2"); await now(); snap("label=L2");
setLabel("L3"); await now(); snap("label=L3");
res.A?.("a1"); await now(); snap("A answered");
