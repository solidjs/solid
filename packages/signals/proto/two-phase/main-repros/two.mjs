import { layouts } from "../harness.js";
const ENG = process.argv[2], which = process.argv[3], only = process.argv[4];
const tick = () => new Promise(r => setTimeout(r, 0));
async function run(lay) {
  const E = await import(ENG + "?i=" + Math.random());
  const now = () => E.flush();
  const [s, setS] = E.createSignal(0, "s"), [show, setShow] = E.createSignal(true, "show"),
    [allow, setAllow] = E.createSignal(true, "allow"), [label, setLabel] = E.createSignal("L", "label");
  let answer; const pend = new Promise(r => (answer = r));
  const m = E.createMemo(() => (s() ? pend : "a0"), "m");
  const third = which === "lost" ? () => (show() ? label() : m()) : () => (show() ? label() : allow() ? m() : "need:" + m());
  const B = [() => s(), () => (show() ? m() : "hidden"), third];
  const shown = [];
  E.createRoot(() => { for (const g of lay) E.createRenderEffect(() => g.map(i => B[i]()), v => { g.forEach((i, k) => (shown[i] = v[k])); }, "e" + g.join("")); });
  now(); await tick(); now();
  const snaps = [];
  const snap = l => snaps.push(l + ": " + shown.join(" | "));
  if (which === "lost") {
    setShow(false); setS(1); now(); await tick(); now(); snap("show=false,s=1");
    setLabel("L2"); now(); await tick(); now(); snap("label=L2");
  } else {
    const t = E.action();
    t.run(() => setAllow(false)); now(); await tick(); now();
    setShow(false); setS(1); now(); await tick(); now(); snap("show,s");
    t.end(); now(); await tick(); now(); snap("A ends");
    setLabel("L2"); now(); await tick(); now(); snap("label=L2");
  }
  answer("a1"); await tick(); now(); await tick(); now(); snap("answered");
  return snaps;
}
const res = new Map();
for (const lay of layouts(3)) {
  const k = lay.map(g => `[${g.join("")}]`).join("");
  if (only && k !== only) continue;
  const r = (await run(lay)).join("  ;  ");
  if (!res.has(r)) res.set(r, []);
  res.get(r).push(k);
}
for (const [r, ks] of res) console.log(`${ks.length.toString().padStart(2)}  ${r}\n     ${ks.join(" ")}`);
