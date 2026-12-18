// Two independent holds; each proposed branch creates an async child memo owned by
// the render effect's run. Logs: fetches per key, child disposals, screens.
import { layouts } from "../harness.js";
const ENG = process.argv[2], first = process.argv[3] || "a", ONLY = process.argv[4];
const tick = () => new Promise(r => setTimeout(r, 0));
async function run(lay) {
  const E = await import(ENG + "?i=" + Math.random());
  const now = async () => { E.flush(); for (let i = 0; i < 3; i++) await tick(), E.flush(); };
  const [x, setX] = E.createSignal(0, "x"), [y, setY] = E.createSignal(0, "y"), [label, setLabel] = E.createSignal("L", "label");
  const asks = [], gone = [], res = {};
  const fetch = k => (asks.push(k), new Promise(r => (res[k] = r)));
  const inner = {};
  // the branch owns an async child memo and an inner render effect showing it (the
  // owner never reads the child, as in nested-render-effect-async-cleanup)
  const child = k => {
    const m = E.createMemo(() => { E.onCleanup(() => gone.push(k)); return fetch(k); }, "c" + k);
    E.createRenderEffect(() => m(), v => { inner[k] = v; }, "in" + k);
    E.onCleanup(() => delete inner[k]);
    return k;
  };
  const B = [() => (x() ? child("A") : "-"), () => (y() ? child("B") : "-"), () => label()];
  const shown = [];
  E.createRoot(() => { for (const g of lay) E.createRenderEffect(() => g.map(i => B[i]()), v => g.forEach((i, k) => (shown[i] = v[k])), "e" + g.join("")); });
  await now();
  const out = [], snap = l => out.push(`${l}: ${shown.join(" ")} {A:${inner.A ?? "_"} B:${inner.B ?? "_"}} asks[${asks.join("")}] gone[${gone.join("")}]`);
  const A = E.action(), Bh = E.action();
  A.run(() => setX(1)); await now(); A.end(); await now();
  Bh.run(() => setY(1)); await now(); Bh.end(); await now(); snap("both out");
  setLabel("L2"); await now(); snap("label");
  const [p, q] = first === "a" ? ["A", "B"] : ["B", "A"];
  res[p]?.(p.toLowerCase() + "1"); await now(); snap(p + " answered");
  res[q]?.(q.toLowerCase() + "1"); await now(); snap(q + " answered");
  return out.join("\n       ");
}
const resM = new Map();
for (const lay of layouts(3)) { const k = lay.map(g => `[${g.join("")}]`).join(""); if (ONLY && k !== ONLY) continue; const r = await run(lay); resM.set(r, [...(resM.get(r) || []), k]); }
for (const [r, ks] of resM) console.log(`${String(ks.length).padStart(2)} ${ks.join(" ")}\n       ${r}`);
