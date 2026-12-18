// Stale write arriving in the same tick as the old answer (Ryan 15:56Z). ORDER: ans-first | write-first.
const E = await import(process.argv[2]); const MODE = process.argv[3] || "action"; const DISP = process.argv[4] || "nolabel"; const ORDER = process.argv[5] || "ans-first";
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
let b, shown;
E.createRoot(() => {
  E.createRenderEffect(() => x(), v => { b = v; });
  E.createRenderEffect(() => (x() ? child("A" + label()) : DISP === "label" ? label() : "idle"), (v, p) => { shown = v; runs.push(`${v}<-${p}`); });
});
await now();
const snap = l => console.log(l.padEnd(10), "b", b, "shown", shown, "inner", JSON.stringify(inner), "label", label(), "asks", asks.join(",") || "-", "gone", gone.join(",") || "-");
if (MODE === "action") E.action(function* () { setX(1); })(); else setX(1);
await now(); snap("x=1");
if (ORDER === "ans-first") { res.AL("old"); setLabel("L2"); } else { setLabel("L2"); res.AL("old"); }
await tick(); await now(); snap("both");
res.AL2?.("new"); await now(); snap("new ans");
