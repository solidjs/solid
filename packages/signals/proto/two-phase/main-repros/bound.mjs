// Repeated proposals and displays on one held render effect: links stay bounded and the
// landed list is the proposal's. Proposal reads x, then m or y by parity, and owns an
// async child; display reads label.
const E = await import(process.argv[2]);
const tick = () => new Promise(r => setTimeout(r, 0));
const now = async () => { E.flush(); for (let i = 0; i < 3; i++) await tick(), E.flush(); };
const [x, setX] = E.createSignal(0), [label, setLabel] = E.createSignal("L"), [m, setM] = E.createSignal("m"), [y, setY] = E.createSignal("y");
const res = []; let node, shown, runs = 0;
const child = k => { const c = E.createMemo(() => new Promise(r => res.push(() => r(k)))); E.createRenderEffect(() => c(), () => {}); return k; };
E.createRoot(() => E.createRenderEffect(() => { node = E.getOwner(); const v = x(); return v ? `${v}:${v % 2 ? m() : y()}:${child(v)}` : label(); }, v => { shown = v; runs++; }));
await now();
const links = () => { const a = []; for (let l = node._deps; l; l = l._nextDep) a.push(l._dep._name || (l._dep === undefined ? '?' : '')); let n = 0; for (let l = node._deps; l; l = l._nextDep) n++; return n; };
const N = +(process.argv[3] || 200);
let early = -1;
for (let i = 1; i <= N; i++) { E.action(function* () { setX(i); })(); await now(); if (i % 3 === 0) { setLabel("L" + i); await now(); } if (i === N - 30 * Math.floor(N / 60)) early = links(); }
const late = links();
console.log(`after ${N} proposals: links ${late === early ? "bounded" : late} shown ${shown} runs ${runs}`);
res.at(-1)(); await now();
console.log(`landed: links ${links()} shown ${shown} runs ${runs}`);
const r0 = runs; setLabel("Z"); await now(); console.log(`label after landing: runs +${runs - r0} (expect 0)`);
const r1 = runs; setM("m2"); await now(); console.log(`m after landing (x=${N} ${N % 2 ? 'reads m' : 'reads y'}): runs +${runs - r1}, shown ${shown}`);
const r2 = runs; setY("y2"); await now(); console.log(`y after landing: runs +${runs - r2}, shown ${shown}`);
