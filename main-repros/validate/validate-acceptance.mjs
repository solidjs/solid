// Acceptance pins for "validate before landing". node acc.mjs <bundle> [case-filter]
// Each case: split (one effect per binding) and grouped (one effect). Frames after each step.
const B = process.argv[2], F = process.argv[3] || "";
function mkAction(M) {
  const queue = []; let cb = null, started = false;
  const gen = function* () { for (;;) { const f = queue.shift(); if (f === "end") return; f(); yield { then(r) { cb = r; } }; } };
  const next = () => { const c = cb; cb = null; if (c) c(); };
  return { run(fn) { queue.push(fn); if (!started) { started = true; M.action(gen)().catch(() => {}); } else next(); }, end() { queue.push("end"); next(); } };
}
const tick = () => new Promise(r => setTimeout(r, 0));
let fails = 0, n = 0;
async function run(name, def, layout) {
  const E = await import(B + "?" + name + layout);
  const now = async () => { E.flush(); for (let i = 0; i < 3; i++) await tick(), E.flush(); };
  const c = { E, asks: {}, res: {}, passes: 0, runs: [] };
  for (const [k, v] of Object.entries(def.sigs)) { const [g, s] = E.createSignal(v); c[k] = g; c["set" + k[0].toUpperCase() + k.slice(1)] = s; }
  for (const [k, f] of Object.entries(def.memos || {})) {
    c.asks[k] = 0;
    c[k] = E.createMemo(() => { const v = f(c); if (v === "ASK") { c.asks[k]++; return new Promise(r => (c.res[k] = r)); } if (v === "NEVER") { c.asks[k]++; return new Promise(() => {}); } return v; });
  }
  c.names = new Map();
  for (const k of Object.keys(def.sigs).concat(Object.keys(def.memos || {}))) E.createRoot(d => { E.createRenderEffect(() => { const o = E.getObserver(); c[k](); for (let l = o._deps; l; l = l._nextDep) c.names.set(l._dep, k); }, () => {}); if (!process.env.HELP) d(); });
  c.obsOf = j => c.obs?.[j];
  c.depsOf = r => { const o=[]; for (let l = r._deps; l; l = l._nextDep) o.push((c.names.get(l._dep)||"?")+(l===r._depsTail?"^":"")); return o.join(",")+" f"+r._flags.toString(16)+(r._pendingValue!==undefined&&typeof r._pendingValue!=="symbol"?" pv":""); };
  c.subsOf = r => { const out = []; for (const [n, k] of c.names) for (let s = n._subs; s; s = s._nextSub) if (s._sub === r) { out.push(k); break; } return out.sort().join(","); };
  c.linksOf = r => { let n = 0; for (let l = r._deps; l; l = l._nextDep) n++; return n; };
  const bs0 = def.bindings(c); const bs = bs0.map((b, j) => () => { (c.obs ??= [])[j] = E.getObserver(); return b(); }); if (layout === "g01" && bs.length < 3) return; const shown = bs.map(() => "?");
  E.createRoot(() => {
    if (layout === "g01") { E.createRenderEffect(() => (c.passes++, [bs[0](), bs[1]()]), v => { shown[0] = v[0]; shown[1] = v[1]; c.runs.push("g01:" + v.join("/")); }); E.createRenderEffect(() => (c.passes++, bs[2]()), v => { shown[2] = v; c.runs.push("2:" + v); }); }
    else if (layout === "rev") [...bs.keys()].reverse().forEach(j => E.createRenderEffect(() => (c.passes++, bs[j]()), v => { shown[j] = v; c.runs.push(j + ":" + v); }));
    else if (layout === "split") bs.forEach((b, j) => E.createRenderEffect(() => (c.passes++, b()), v => { shown[j] = v; c.runs.push(j + ":" + v); }));
    else E.createRenderEffect(() => (c.passes++, bs.map(b => b())), v => { v.forEach((x, j) => (shown[j] = x)); c.runs.push("g:" + v.join("/")); });
    def.extra?.(c, E, shown);
  });
  await now();
  const out = [shown.join("|")]; const pp = [c.passes];
  const snap = () => (process.env.V && console.log('    --step', shown.join('|')), out.push(shown.join("|") + (def.subs ? " {" + def.subs.map(j => c.subsOf(c.obs[j])+(process.env.D?" ["+c.depsOf(c.obs[j])+"]":"")).join(";") + "}" : "")), pp.push(c.passes));
  let err = "";
  try { await def.script(c, now, snap, E); } catch (e) { err = " THREW " + e.message; }
  const got = out.join("  ");
  const want = def.want.join("  ");
  const askOk = !def.asks || Object.entries(def.asks).every(([k, v]) => c.asks[k] === v);
  const diag = def.want.length === 0;
  const ok = !diag && got === want && askOk && !err;
  if (!diag) { n++; if (!ok) fails++; }
  console.log(`${diag ? "DIAG" : ok ? "OK  " : "FAIL"} ${name}/${layout}`.padEnd(46), got, def.runs ? " runs " + c.runs.join(" ") : "", ok ? "" : `\n      want ${want}  asks ${JSON.stringify(c.asks)}${err}`, process.env.V ? `passes ${pp.join(",")} runs ${c.runs.join(" ")}` : "");
}
const CASES = {
  // Two stale effects, one hold: one validates to a value (r1 off), the other stays pending on m2.
  // The hold keeps waiting; the display keeps showing; label writes show; m2's answer lands both.
  "two-effect": { layouts: ["split", "rev"], sigs: { x: 0, label: "L", en: true }, memos: { m1: c => (c.x() ? "NEVER" : "a0"), m2: c => (c.x() ? "ASK" : "b0") },
    bindings: c => [() => c.x(), () => (c.x() ? (c.en() ? c.m1() : "off") : c.label()), () => (c.x() ? c.m2() : c.label())],
    async script(c, now, snap) { c.setX(1), await now(), snap(); c.setLabel("L2"), await now(), snap(); c.setEn(false), await now(), snap(); c.setLabel("L3"), await now(), snap(); c.res.m2("a2"), await now(), snap(); },
    want: ["0|L|L", "0|L|L", "0|L2|L2", "0|L2|L2", "0|L3|L3", "1|off|a2"], asks: { m1: 1, m2: 1 }, runs: true },
  "two-effect-same-tick": { layouts: ["split", "rev"], sigs: { x: 0, label: "L", en: true }, memos: { m1: c => (c.x() ? "NEVER" : "a0"), m2: c => (c.x() ? "ASK" : "b0") },
    bindings: c => [() => c.x(), () => (c.x() ? (c.en() ? c.m1() : "off") : c.label()), () => (c.x() ? c.m2() : c.label())],
    async script(c, now, snap) { c.setX(1), await now(), snap(); c.setEn(false), c.setLabel("L2"), await now(), snap(); c.res.m2("a2"), await now(), snap(); },
    want: ["0|L|L", "0|L|L", "0|L2|L2", "1|off|a2"], asks: { m1: 1, m2: 1 }, runs: true },
  // Changing dependencies on both sides: the display switches from label to other, the proposal from ma to mb.
  // Subscriptions of the reader (binding 1) after each step: obsolete ones must go.
  "deps-change": { layouts: ["split", "grouped"], sigs: { x: 0, label: "L", other: "O", dm: "p", mode: "a" }, memos: { ma: c => (c.x() ? "NEVER" : "a0"), mb: c => (c.x() ? "ASK" : "b0") },
    bindings: c => [() => c.x(), () => (c.x() ? (c.mode() === "a" ? c.ma() : "b:" + c.mb()) : c.dm() === "p" ? c.label() : c.other())],
    subs: [1],
    async script(c, now, snap) { c.setX(1), await now(), snap(); c.setDm("q"), await now(), snap(); c.setOther("O2"), await now(), snap(); c.setLabel("L2"), await now(), snap(); c.setMode("b"), await now(), snap(); c.setOther("O3"), await now(), snap(); c.res.mb("b1"), await now(), snap(); c.setLabel("L4"), c.setOther("O4"), await now(), snap(); },
    want: ["0|L", "0|L {dm,label,ma,mode,x}", "0|O {dm,ma,mode,other,x}", "0|O2 {dm,ma,mode,other,x}", "0|O2 {dm,ma,mode,other,x}", "0|O2 {dm,mb,mode,other,x}", "0|O3 {dm,mb,mode,other,x}", "1|b:b1 {mb,mode,x}", "1|b:b1 {mb,mode,x}"], asks: { ma: 1, mb: 1 } },
  // Ryan's mode switch: a->off releases at once, a->b keeps waiting; label writes show meanwhile.
  "mode-off": { sigs: { x: 0, label: "L", mode: "a" }, memos: { m: c => (c.x() ? "ASK" : "a0") },
    bindings: c => [() => c.x(), () => (c.x() ? (c.mode() === "off" ? "off" : c.mode() === "a" ? c.m() : "!" + c.m()) : c.label())],
    async script(c, now, snap) { c.setX(1), await now(), snap(); c.setLabel("L2"), await now(), snap(); c.setMode("off"), await now(), snap(); },
    want: ["0|L", "0|L", "0|L2", "1|off"], asks: { m: 1 } },
  "mode-b": { sigs: { x: 0, label: "L", mode: "a" }, memos: { m: c => (c.x() ? "ASK" : "a0") },
    bindings: c => [() => c.x(), () => (c.x() ? (c.mode() === "off" ? "off" : c.mode() === "a" ? c.m() : "!" + c.m()) : c.label())],
    async script(c, now, snap) { c.setX(1), await now(), snap(); c.setLabel("L2"), await now(), snap(); c.setMode("b"), await now(), snap(); c.setLabel("L3"), await now(), snap(); c.res.m("ans"), await now(), snap(); },
    want: ["0|L", "0|L", "0|L2", "0|L2", "0|L3", "1|!ans"], asks: { m: 1 } },
  // pend: label writes show, one request.
  "pend": { sigs: { x: 0, label: "L" }, memos: { m: c => (c.x() ? "ASK" : "a0") },
    bindings: c => [() => c.x(), () => (c.x() ? c.m() : c.label())],
    async script(c, now, snap) { c.setX(1), await now(), snap(); c.setLabel("L2"), await now(), snap(); c.setLabel("L3"), await now(), snap(); c.res.m("a1"), await now(), snap(); },
    want: ["0|L", "0|L", "0|L2", "0|L3", "1|a1"], asks: { m: 1 } },
  // An unrelated verdict memo (isPending(x), read by an effect nobody shows) in the same hold. It re-derives at
  // the landing; the shown effect's validation never reads it, so the pend screens must not change.
  "unrelated-verdict": { sigs: { x: 0, label: "L" }, memos: { m: c => (c.x() ? "ASK" : "a0") },
    bindings: c => [() => c.x(), () => (c.x() ? c.m() : c.label())],
    extra: (c, E) => { const vm = E.createMemo(() => "v" + E.isPending(c.x)); E.createRenderEffect(vm, () => {}); },
    async script(c, now, snap) { c.setX(1), await now(), snap(); c.setLabel("L2"), await now(), snap(); c.setLabel("L3"), await now(), snap(); c.res.m("a1"), await now(), snap(); },
    want: ["0|L", "0|L", "0|L2", "0|L3", "1|a1"], asks: { m: 1 } },
  // Same, the verdict memo's reader disposed while the hold is open (before the label writes).
  "unrelated-verdict-disposed": { sigs: { x: 0, label: "L" }, memos: { m: c => (c.x() ? "ASK" : "a0") },
    bindings: c => [() => c.x(), () => (c.x() ? c.m() : c.label())],
    extra: (c, E) => E.createRoot(d => { c.dropVm = d; const vm = E.createMemo(() => "v" + E.isPending(c.x)); E.createRenderEffect(vm, () => {}); }),
    async script(c, now, snap) { c.setX(1), await now(), snap(); c.dropVm(), c.setLabel("L2"), await now(), snap(); c.setLabel("L3"), await now(), snap(); c.res.m("a1"), await now(), snap(); },
    want: ["0|L", "0|L", "0|L2", "0|L3", "1|a1"], asks: { m: 1 } },
  // Inverse withdrawal beside it: the display reads m (never answers in the new world), the proposal withdraws.
  "unrelated-verdict-inverse": { sigs: { x: 0, label: "L", en: true }, memos: { m: c => (c.x() ? "NEVER" : "a0") },
    bindings: c => [() => c.x(), () => (c.x() ? (c.en() ? c.m() : "off") : c.label() + ":" + c.m())],
    extra: (c, E) => { const vm = E.createMemo(() => "v" + E.isPending(c.x)); E.createRenderEffect(vm, () => {}); },
    async script(c, now, snap) { c.setX(1), await now(), snap(); c.setEn(false), await now(), snap(); },
    want: ["0|L:a0", "0|L:a0", "1|off"], asks: { m: 1 } },
  // withdrawal, request never answers, with and without a label write first (F-3).
  "withdraw": { sigs: { x: 0, label: "L", en: true }, memos: { m: c => (c.x() ? "NEVER" : "a0") },
    bindings: c => [() => c.x(), () => (c.x() ? (c.en() ? c.m() : "off") : c.label())],
    async script(c, now, snap) { c.setX(1), await now(), snap(); c.setEn(false), await now(), snap(); },
    want: ["0|L", "0|L", "1|off"], asks: { m: 1 } },
  "withdraw-lab": { sigs: { x: 0, label: "L", en: true }, memos: { m: c => (c.x() ? "NEVER" : "a0") },
    bindings: c => [() => c.x(), () => (c.x() ? (c.en() ? c.m() : "off") : c.label())],
    async script(c, now, snap) { c.setX(1), await now(), snap(); c.setLabel("L2"), await now(), snap(); c.setEn(false), await now(), snap(); },
    want: ["0|L", "0|L", "0|L2", "1|off"], asks: { m: 1 } },
  // INVERSE (over-wait): the display branch reads m too, so the display pass keeps a current link to the
  // held flight. Withdrawal must still release (the hold's world no longer reads m).
  "inverse": { sigs: { x: 0, label: "L", en: true }, memos: { m: c => (c.x() ? "NEVER" : "a0") },
    bindings: c => [() => c.x(), () => (c.x() ? (c.en() ? c.m() : "off") : c.label() + ":" + c.m())],
    async script(c, now, snap) { c.setX(1), await now(), snap(); c.setEn(false), await now(), snap(); },
    want: ["0|L:a0", "0|L:a0", "1|off"], asks: { m: 1 } },
  "inverse-lab": { sigs: { x: 0, label: "L", en: true }, memos: { m: c => (c.x() ? "NEVER" : "a0") },
    bindings: c => [() => c.x(), () => (c.x() ? (c.en() ? c.m() : "off") : c.label() + ":" + c.m())],
    async script(c, now, snap) { c.setX(1), await now(), snap(); c.setLabel("L2"), await now(), snap(); c.setEn(false), await now(), snap(); },
    want: ["0|L:a0", "0|L:a0", "0|L2:a0", "1|off"], asks: { m: 1 } },
  // INVERSE, still needed: the display branch reads m and the hold's world still needs it -> keep waiting.
  "inverse-wait": { sigs: { x: 0, label: "L", mode: "a" }, memos: { m: c => (c.x() ? "ASK" : "a0") },
    bindings: c => [() => c.x(), () => (c.x() ? (c.mode() === "a" ? c.m() : "!" + c.m()) : c.label() + ":" + c.m())],
    async script(c, now, snap) { c.setX(1), await now(), snap(); c.setMode("b"), await now(), snap(); c.setLabel("L2"), await now(), snap(); c.res.m("ans"), await now(), snap(); },
    want: ["0|L:a0", "0|L:a0", "0|L:a0", "0|L2:a0", "1|!ans"], asks: { m: 1 } },
  // Callback write: a user effect on label writes z (shown by its own binding) while the hold waits;
  // z is plain mainline, never held with the hold (D-3), and the hold still waits for m.
  "callback-write": { sigs: { x: 0, label: "L", z: "z0" }, memos: { m: c => (c.x() ? "ASK" : "a0") },
    bindings: c => [() => c.x(), () => (c.x() ? c.m() : c.label()), () => c.z()],
    extra: (c, E) => E.createEffect(() => c.label(), v => { if (v !== "L") c.setZ("z:" + v); }),
    async script(c, now, snap) { c.setX(1), await now(), snap(); c.setLabel("L2"), await now(), snap(); c.res.m("a1"), await now(), snap(); },
    want: ["0|L|z0", "0|L|z0", "0|L2|z:L2", "1|a1|z:L2"], asks: { m: 1 } },
  // Callback write on the releasing write: z written from the callback in the round the hold is validated.
  "callback-write-release": { sigs: { x: 0, label: "L", en: true, z: "z0" }, memos: { m: c => (c.x() ? "NEVER" : "a0") },
    bindings: c => [() => c.x(), () => (c.x() ? (c.en() ? c.m() : "off") : c.label()), () => c.z()],
    extra: (c, E) => E.createEffect(() => c.en(), v => { if (!v) c.setZ("z:off"); }),
    async script(c, now, snap) { c.setX(1), await now(), snap(); c.setEn(false), await now(), snap(); },
    want: ["0|L|z0", "0|L|z0", "1|off|z:off"], asks: { m: 1 } },
  // Two holds eligible at one seam: one label write makes the effect stale for both.
  "two-wait": { sigs: { x: 0, y: 0, label: "L" }, memos: { ma: c => (c.x() ? "ASK" : "a0"), mb: c => (c.y() ? "ASK" : "b0") },
    bindings: c => [() => c.x(), () => c.y(), () => (c.x() ? c.ma() : c.y() ? c.mb() : c.label())],
    async script(c, now, snap) { c.setX(1), await now(), snap(); c.setY(1), await now(), snap(); c.setLabel("L2"), await now(), snap(); c.res.mb("b1"), await now(), snap(); c.res.ma("a1"), await now(), snap(); },
    want: ["0|0|L", "0|0|L", "0|0|L", "0|0|L2", "0|1|b1", "1|1|a1"], asks: { ma: 1, mb: 1 } },
  // Two holds released by one write: each lands alone, in one flush, no merge needed.
  "two-release": { sigs: { x: 0, y: 0, label: "L", en: true }, memos: { ma: c => (c.x() ? "NEVER" : "a0"), mb: c => (c.y() ? "NEVER" : "b0") },
    bindings: c => [() => c.x(), () => c.y(), () => (c.x() ? (c.en() ? c.ma() : "offA") : c.y() ? (c.en() ? c.mb() : "offB") : c.label())],
    async script(c, now, snap) { c.setX(1), await now(), snap(); c.setY(1), await now(), snap(); c.setLabel("L2"), await now(), snap(); c.setEn(false), await now(), snap(); },
    want: ["0|0|L", "0|0|L", "0|0|L", "0|0|L2", "1|1|offA"], asks: { ma: 1, mb: 1 } },
  // Two holds, one effect reading both flights: validation must not ping-pong (bounded passes).
  "two-both": { sigs: { x: 0, y: 0, label: "L" }, memos: { ma: c => (c.x() ? "ASK" : "a0"), mb: c => (c.y() ? "ASK" : "b0") },
    bindings: c => [() => c.x(), () => c.y(), () => (c.x() || c.y() ? c.ma() + "+" + c.mb() : c.label())],
    async script(c, now, snap) { c.setX(1), await now(), snap(); c.setY(1), await now(), snap(); c.setLabel("L2"), await now(), snap(); c.res.ma("a1"), await now(), snap(); c.res.mb("b1"), await now(), snap(); if (c.passes > 40) throw new Error("passes " + c.passes); },
    want: ["0|0|L", "0|0|L", "0|0|L", "0|0|L2", "1|0|a1+b0", "1|1|a1+b1"], asks: { ma: 1, mb: 1 } },
  // grouping pin "asymmetric conditional, a answers first": once A lands, B's world no longer reads mb: B lands.
  "asym-a": { layouts: ["split", "grouped", "g01"], sigs: { x: 0, y: 0 }, memos: { ma: c => (c.x() ? "ASK" : "a0"), mb: c => (c.y() ? "ASK" : "b0") },
    bindings: c => [() => c.x(), () => c.y(), () => (c.x() ? c.ma() : c.y() ? c.mb() : "idle")],
    async script(c, now, snap, E) { const A = mkAction(E), B = mkAction(E); A.run(() => c.setX(1)); await now(); A.end(); await now(); B.run(() => c.setY(1)); await now(); B.end(); await now(); snap(); c.res.ma("a1"), await now(), snap(); c.res.mb("b1"), await now(), snap(); },
    want: ["0|0|idle", "0|0|idle", "1|1|a1", "1|1|a1"] }
};
for (const [k, d] of Object.entries(CASES)) if (k.includes(F)) for (const l of (process.env.L ? [process.env.L] : d.layouts || ["split", "grouped", "g01"])) await run(k, d, l);
console.log(`${n - fails}/${n} pass`);
