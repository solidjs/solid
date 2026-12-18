import { layouts } from "../harness.js";
const ENG = process.argv[2], first = process.argv[3];
const tick = () => new Promise(r => setTimeout(r, 0));
async function run(lay) {
  const E = await import(ENG + "?i=" + Math.random());
  const now = () => E.flush();
  const [x, setX] = E.createSignal(0, "x"), [y, setY] = E.createSignal(0, "y");
  let ra, rb; const pa = new Promise(r => (ra = r)), pb = new Promise(r => (rb = r));
  const ma = E.createMemo(() => (x() ? pa : "a0"), "ma"), mb = E.createMemo(() => (y() ? pb : "b0"), "mb");
  const B = [() => x(), () => y(), () => (x() ? ma() : y() ? mb() : "idle")];
  const shown = [];
  E.createRoot(() => { for (const g of lay) E.createRenderEffect(() => g.map(i => B[i]()), v => g.forEach((i, k) => (shown[i] = v[k])), "e" + g.join("")); });
  now();
  const out = [], snap = () => out.push(shown.join(" | ") + " (" + E.untrack(x) + E.untrack(y) + ")");
  const A = E.action(), Bh = E.action();
  A.run(() => setX(1)), now(), A.end(), now();
  Bh.run(() => setY(1)), now(), Bh.end(), now(); await tick(); now(); snap();
  (first === "b" ? rb : ra)(first + "1"); await tick(); now(); await tick(); now(); snap();
  (first === "b" ? ra : rb)(first === "b" ? "a1" : "b1"); await tick(); now(); await tick(); now(); snap();
  return out.join("  ;  ");
}
const res = new Map();
for (const lay of layouts(3)) { const k = lay.map(g => `[${g.join("")}]`).join(""); const r = await run(lay); res.set(r, [...(res.get(r) || []), k]); }
for (const [r, ks] of res) console.log(`${String(ks.length).padStart(2)}  ${r}\n     ${ks.join(" ")}`);
