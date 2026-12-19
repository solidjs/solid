// Supersession and independent-hold scaling, measured separately.
import * as E from "./engine.mjs";
import { comp, mount, events, held } from "./h.mjs";
const row = (kind, n, fn) => {
  E.resetAll();
  events.length = 0;
  const t = performance.now();
  const extra = fn(n) || {};
  const ms = performance.now() - t;
  const s = E.stats;
  console.log(
    [kind, n, s.asks, s.maxLiveRecords, s.maxRecordsPerEffect, s.supersede, s.execRuns.record, s.execRuns.screen, s.notifyVisits, s.heldNotifyVisits, s.heldNotifyWasted, s.withdrawP1, s.links, extra.creates ?? "", ms.toFixed(1)].join("\t")
  );
};
console.log(["case", "N", "asks", "liveRec", "rec/eff", "supersede", "recRuns", "scrRuns", "notify", "heldNotify", "wasted", "P1", "links", "creates", "ms"].join("\t"));
// supersession: N writes to one key under N actions, one owning effect
for (const n of [10, 100, 400])
  row("same-key", n, n => {
    const [x, setX] = E.signal(0, "x");
    mount(() => (x() ? comp("A" + x()) : "idle"));
    for (let i = 1; i <= n; i++) held(() => setX(i));
    E.answer("A" + n);
    return { creates: events.filter(e => e.startsWith("create")).length };
  });
// independent holds reaching one pure effect through async memos
for (const n of [10, 100, 400])
  row("indep-pure", n, n => {
    const sigs = Array.from({ length: n }, (_, i) => E.signal(0, "s" + i));
    const ms = sigs.map(([g], i) => E.memo(() => (g() ? E.ask("m" + i) : 0), "m" + i));
    mount(() => ms.reduce((a, m) => a + m(), 0));
    for (let i = 0; i < n; i++) held(() => sigs[i][1](1));
    for (let i = 0; i < n; i++) E.answer("m" + i, 1);
  });
// independent holds reaching one effect that owns a child per hold (grouped)
for (const n of [5, 10, 20, 40])
  row("indep-owning", n, n => {
    const sigs = Array.from({ length: n }, (_, i) => E.signal(0, "s" + i));
    mount(() => sigs.map(([g], i) => (g() ? comp("A" + i) : "-")).filter(v => v !== "-"));
    for (let i = 0; i < n; i++) held(() => sigs[i][1](1));
    while (E.openAsks.length) E.answer(E.openAsks[0].key);
    return { creates: events.filter(e => e.startsWith("create")).length };
  });
// the same holds, one effect each (split)
for (const n of [10, 100, 400])
  row("indep-split", n, n => {
    const sigs = Array.from({ length: n }, (_, i) => E.signal(0, "s" + i));
    E.render(() => sigs.forEach(([g], i) => E.effect(() => (g() ? comp("A" + i) : "-"), null, "e" + i)));
    for (let i = 0; i < n; i++) held(() => sigs[i][1](1));
    while (E.openAsks.length) E.answer(E.openAsks[0].key);
    return { creates: events.filter(e => e.startsWith("create")).length };
  });
