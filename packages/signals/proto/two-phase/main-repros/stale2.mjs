// Stale proposal, one hold: <b>{x()}</b> <div>{x() ? <AsyncChild key={label()}/> : label()}</div>.
// With A(L) outstanding, write label=L2. Expect (F-1/F-2/D-3): x stays 0 on screen, the div's
// label shows L2 at once, the proposal re-asks for L2 before readiness, A(L) gone, land on A(L2).
// MODE plain|action; DISP=nolabel makes the display not read label (x() ? child : "idle").
const E = await import(process.argv[2]); const MODE = process.argv[3] || "action"; const DISP = process.argv[4] || "label";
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
const snap = l => console.log(l.padEnd(10), "b", b, "shown", shown, "inner", JSON.stringify(inner), "asks", asks.join(",") || "-", "gone", gone.join(",") || "-", "runs", runs.join(" "));
if (MODE === "action") E.action(function* () { setX(1); })(); else setX(1);
await now(); snap("x=1");
setLabel("L2"); await now(); snap("label=L2");
setLabel("L3"); await now(); snap("label=L3");
setLabel("L4"); setX(0); setX(1); await now(); snap("L4 + x 0->1");
res.AL3?.("old3"); await now(); snap("AL3 ans");
res.AL2?.("old2"); await now(); snap("AL2 ans");
res.AL4?.("new"); await now(); snap("AL4 ans");
