// Pending proposal keeps its memo link across display updates (one hold, render effects).
// m = memo(x() ? pending : "a0"); <b>{x()}</b> <i>{x() ? m() : label()}</i>.
// setX(1) (plain write) -> hold on m; label L2, L3 update the display only; answer a1 lands.
// Expect: 0|L, 0|L, 0|L2, 0|L3, 1|a1. LAYOUT split|grouped; "same": display value unchanged by label.
const E = await import(process.argv[2]); const LAYOUT = process.argv[3] || "split"; const SAME = process.argv[4] === "same";
const tick = () => new Promise(r => setTimeout(r, 0));
const now = async () => { E.flush(); for (let i = 0; i < 3; i++) await tick(), E.flush(); };
const [x, setX] = E.createSignal(0), [label, setLabel] = E.createSignal("L");
let resolve, asks = 0;
const m = E.createMemo(() => x() ? (asks++, new Promise(r => (resolve = r))) : "a0");
let b, i;
E.createRoot(() => {
  if (LAYOUT === "split") {
    E.createRenderEffect(() => x(), v => { b = v; });
    E.createRenderEffect(() => (x() ? m() : SAME ? label().slice(0, 1) : label()), v => { i = v; });
  } else E.createRenderEffect(() => [x(), x() ? m() : SAME ? label().slice(0, 1) : label()], v => { [b, i] = v; }, { equals: (a, b) => a[0] === b[0] && a[1] === b[1] });
});
await now();
const out = [];
const snap = l => out.push(`${l}:${b}|${i}`);
snap("init");
setX(1); await now(); snap("x=1");
setLabel("L2"); await now(); snap("L2");
setLabel("L3"); await now(); snap("L3");
resolve?.("a1"); await now(); snap("ans");
const want = SAME ? "init:0|L x=1:0|L L2:0|L L3:0|L ans:1|a1" : "init:0|L x=1:0|L L2:0|L2 L3:0|L3 ans:1|a1";
console.log((LAYOUT + (SAME ? "/same" : "")).padEnd(13), out.join(" "), "asks", asks, out.join(" ") === want ? "OK" : "FAIL");
