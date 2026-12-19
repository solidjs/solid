// Is there a dependency path (subs links, current generation) from m0 to the reader r? 4491 shapes.
const E = await import(process.argv[2]);
const tick = () => new Promise(r => setTimeout(r, 0));
for (const form of ["memo", "storeKey", "storeKeys", "storeJSON"]) {
  const [s, setS] = E.createSignal(1);
  let m0n, rn, m1n, dn;
  E.createRoot(() => {
    const m0 = E.createMemo(() => { m0n = E.getObserver(); return E.latest(s) + s(); });
    const m1 = E.createMemo(async () => { m1n = E.getObserver(); const v = m0(); await tick(); return v; });
    let read = () => m1();
    if (form !== "memo") {
      const [st] = E.createStore(d => { dn = E.getObserver(); d.v = m1(); }, {});
      read = form === "storeKey" ? () => st.v : form === "storeKeys" ? () => (Object.keys(st).join() === "v" ? st.v : "k?") : () => JSON.parse(JSON.stringify(st)).v;
    }
    E.createRenderEffect(() => { rn = E.getObserver(); return "r:" + read(); }, () => {});
  });
  E.flush(); await tick(); await tick(); E.flush();
  const seen = new Set(); const path = new Map(); const q = [m0n]; let hit = false;
  const name = n => n === m0n ? "m0" : n === m1n ? "m1" : n === dn ? "derive" : n === rn ? "r" : "node";
  while (q.length) { const n = q.shift(); if (n === rn) { hit = true; break; } for (let l = n._subs; l; l = l._nextSub) { const r = l._sub; if (!seen.has(r)) { seen.add(r); path.set(r, n); q.push(r); } } }
  let p = []; if (hit) for (let n = rn; n; n = path.get(n)) p.unshift(name(n));
  // the reader's own sources
  const src = []; for (let l = rn._deps; l; l = l._nextDep) src.push(name(l._dep) + (l._dep._fn ? "" : "(signal)"));
  console.log(form.padEnd(10), "m0 reaches r:", hit, hit ? p.join(" -> ") : "", "| r reads", src.join(","), "| derive subs", dn ? (() => { const a = []; for (let l = dn._subs; l; l = l._nextSub) a.push(name(l._sub)); return a.join(",") || "none"; })() : "-");
}
