// own3 on main's API: one hole `x() ? child("A") : label()`; the child mounts an async
// memo, an inner render effect and a cleanup. Expect: label writes show at once (D-3),
// A asked once, its child kept, A shows when answered.
const E = await import(process.argv[2]); const MODE = process.argv[3] || "action";
const tick = () => new Promise(r => setTimeout(r, 0));
const now = async () => { E.flush(); for (let i = 0; i < 3; i++) await tick(), E.flush(); };
const [x, setX] = E.createSignal(0), [label, setLabel] = E.createSignal("L");
const asks = [], gone = [], res = {}, inner = {}, runs = [];
const fetch = k => (asks.push(k), new Promise(r => (res[k] = r)));
const child = k => {
  const m = E.createMemo(() => { E.onCleanup(() => gone.push(k)); return fetch(k); });
  E.createRenderEffect(() => m(), v => { inner[k] = v; });
  E.onCleanup(() => delete inner[k]);
  return "<" + k + ">";
};
let shown;
E.createRoot(() => E.createRenderEffect(() => (x() ? child("A") : label()), (v, p) => { shown = v; runs.push(`${v}<-${p}`); }));
await now();
const snap = l => console.log(l.padEnd(12), "shown", shown, "inner", JSON.stringify(inner), "asks", asks.join("") || "-", "gone", gone.join("") || "-", "runs", runs.join(" "));
if (MODE === "action") E.action(function* () { setX(1); })(); else setX(1);
await now(); snap("x=1");
setLabel("L2"); await now(); snap("label=L2");
setLabel("L3"); await now(); snap("label=L3");
res.A?.("a1"); await now(); snap("answered");
