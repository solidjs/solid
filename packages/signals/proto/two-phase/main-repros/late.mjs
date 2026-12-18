// Readers that start reading a held signal during the hold (no proposal):
// "mount": an effect created mid-hold reads x; "switch": an existing effect
// goes from "hidden" to reading x. Both show committed 0, then 1 at landing (D-3, F-1).
const E = await import(process.argv[2]); const MODE = process.argv[3] || "mount";
const tick = () => new Promise(r => setTimeout(r, 0));
const now = async () => { E.flush(); for (let i = 0; i < 3; i++) await tick(), E.flush(); };
const [x, setX] = E.createSignal(0), [show, setShow] = E.createSignal(false);
let resolve; const m = E.createMemo(() => (x() ? new Promise(r => (resolve = r)) : "a0"));
let held, seen = "-";
E.createRoot(() => {
  E.createRenderEffect(() => [x(), m()], v => { held = v.join("/"); });
  if (MODE === "switch") E.createRenderEffect(() => (show() ? x() : "hidden"), v => { seen = v; });
});
await now();
const out = [`${held} ${seen}`];
setX(1); await now(); out.push(`${held} ${seen}`);
if (MODE === "mount") E.createRoot(() => E.createRenderEffect(() => x(), v => { seen = v; }));
else setShow(true);
await now(); out.push(`${held} ${seen}`);
resolve("a1"); await now(); out.push(`${held} ${seen}`);
const want = (MODE === "mount" ? "0/a0 -" : "0/a0 hidden") + ",0/a0 " + (MODE === "mount" ? "-" : "hidden") + ",0/a0 0,1/a1 1";
console.log(MODE.padEnd(7), out.join(","), out.join(",") === want ? "OK" : "FAIL");
