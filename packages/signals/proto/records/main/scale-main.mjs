// main: K independent holds into one grouped owning effect / one pure effect over async memos
const E = await import(process.argv[2] || "./main-adapter.mjs");
const tick = () => new Promise(r => setTimeout(r, 0));
const now = async () => { E.flush(); for (let i = 0; i < 3; i++) await tick(), E.flush(); };
for (const kind of ["indep-owning", "indep-pure"])
  for (const n of kind === "indep-owning" ? [5, 10, 20] : [10, 100, 400]) {
    const asks = [], res = {};
    let creates = 0, runs = 0, reads = 0;
    const fetch = k => (asks.push(k), new Promise(r => (res[k] ||= []).push(r)));
    const sigs = Array.from({ length: n }, () => E.createSignal(0));
    let shown;
    const t = performance.now();
    E.createRoot(() => {
      if (kind === "indep-owning")
        E.createRenderEffect(() => { runs++; return sigs.map(([g], i) => { reads++; if (!g()) return "-"; creates++; const m = E.createMemo(() => fetch("A" + i)); E.createRenderEffect(() => m(), () => {}); return i; }); }, v => (shown = v));
      else {
        const ms = sigs.map(([g], i) => E.createMemo(() => (g() ? fetch("m" + i) : 0)));
        E.createRenderEffect(() => { runs++; return ms.reduce((a, m) => (reads++, a + m()), 0); }, v => (shown = v));
      }
    });
    await now();
    for (let i = 0; i < n; i++) { const A = E.action(); A.run(() => sigs[i][1](1)); await now(); A.end(); await now(); }
    for (let guard = 0; guard < 2000 && Object.values(res).some(l => l.length); guard++) {
      const k = Object.keys(res).find(k => res[k].length);
      const l = res[k]; res[k] = [];
      for (const r of l) r(kind === "indep-owning" ? k : 1);
      await now();
    }
    console.log([kind, n, asks.length, runs, reads, creates, (performance.now() - t).toFixed(1), JSON.stringify(shown).slice(0, 40)].join("\t"));
  }
