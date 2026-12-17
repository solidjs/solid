// Unrelated synchronous work costs no demand work: with questions outstanding
// elsewhere, an unrelated write and flush judges no hold's readiness, visits no
// node for demand and attempts no landing of a hold with questions out. Holds are reconsidered only when
// something about them changes (an answer, an action end, membership, a lost
// reader). Each shape is checked after a few unrelated updates.
import { fresh, eq, summary } from "./harness.js";

const T = {};
const test = (n, f) => (T[n] = f);
const never = () => new Promise(() => {});
const chain = (E, m, n) => { let x = m; for (let i = 0; i < n; i++) { const p = x; x = E.createMemo(() => p(), "c" + i); } return x; };
const diamonds = (E, m, n) => {
  let x = m;
  for (let i = 0; i < n; i++) {
    const p = x, a = E.createMemo(() => p(), "a" + i), b = E.createMemo(() => p(), "b" + i);
    x = E.createMemo(() => `${a()}${b()}`.length, "j" + i);
  }
  return x;
};
const shapes = {
  "observed chain of 100": (E, m) => E.createRenderEffect(chain(E, m, 100), () => {}),
  "unobserved chain of 100": (E, m) => chain(E, m, 100),
  "12 shared diamonds": (E, m) => E.createRenderEffect(diamonds(E, m, 12), () => {})
};
// the unrelated graph is built before any hold opens: its first update counts too
const unrelatedGraph = E => {
  const [u, setU] = E.createSignal(0, "u");
  const [p] = E.createSignal("p", "p"), [q] = E.createSignal("q", "q");
  const deep = chain(E, p, 20); // an unrelated memo chain the toggle reads and drops
  const shown = [];
  E.createRenderEffect(() => u() * 2, v => shown.push(v));
  // an unrelated binding whose inputs change with u: it loses readers every update
  E.createRenderEffect(() => (u() % 2 ? q() : deep()), () => {});
  E.flush();
  return { setU, shown };
};
const unrelated = async (E, { setU, shown }, label) => {
  for (let i = 1; i <= 3; i++) {
    E.resetStats();
    setU(i), E.flush();
    eq(`${label}: update ${i}: no demand work`, { ready: E.stats.ready, visit: E.stats.visit, land: E.stats.land }, { ready: 0, visit: 0, land: 0 });
    // open holds looked at (not judged) to keep their order; linear in open holds, reported only
    // reported, not asserted: open holds looked at (to keep their order) and inputs
    // climbed after an unrelated binding dropped a reader (structural change)
    if (i <= 2) console.log(`       update ${i}: open-hold scans ${E.stats.scan}, climbed ${E.stats.climb}`);
  }
  eq(`${label}: shown`, shown, [0, 2, 4, 6]);
};
for (const [name, make] of Object.entries(shapes))
  for (const held of ["unheld flight", "ended action", "two overlapping holds"])
    test(`${name}, ${held}`, async E => {
      const [s, setS] = E.createSignal(0, "s");
      const [r, setR] = E.createSignal(0, "r");
      E.createRoot(() => {
        const m = E.createMemo(() => (s() ? never() : "a0"), "m");
        make(E, m);
        if (held === "two overlapping holds") {
          // a second hold whose question shares a reader with the first's
          const m2 = E.createMemo(() => (r() ? never() : "b0"), "m2");
          E.createRenderEffect(() => `${m()}${m2()}`, () => {});
        }
      });
      E.flush();
      const u = unrelatedGraph(E);
      if (held === "unheld flight") setS(1);
      else { const t = E.action(); t.run(() => setS(1)); t.end(); }
      if (held === "two overlapping holds") { const t = E.action(); t.run(() => setR(1)); t.end(); }
      E.flush();
      await unrelated(E, u, "after");
    });

// Frame ownership (own()): a held update through an identity chain over an observation
// visits each node a bounded number of times, not once per downstream read; readers for
// the hold that read an unaffected chain walk it once per round, not once each.
for (const kind of ["latest", "isPending"])
  test(`ownership walk scales with the affected graph (${kind})`, async E => {
    const rows = [];
    for (const n of [10, 40, 160]) {
      const [id, set] = E.createSignal(0, "id");
      let c = E.createMemo(() => (kind === "latest" ? E.latest(id) : E.isPending(id)), "v");
      for (let i = 1; i < n; i++) { const p = c; c = E.createMemo(() => p(), "c" + i); }
      const m = E.createMemo(() => `${id()}/${c()}`, "m");
      E.createRenderEffect(m, () => {});
      E.flush();
      const a = E.action();
      E.resetStats();
      a.run(() => set(1));
      E.flush();
      rows.push([n, E.stats.own]);
      a.end();
      E.flush();
    }
    console.log(`       own visits by chain length: ${rows.map(r => r.join(":")).join(" ")}`);
    eq("visits at most 2 per chain node", rows.filter(([n, v]) => v > 2 * n), []);
  });
test("ownership walk: 50 hold readers of an unaffected chain of 40 walk it once", async E => {
  const [id, set] = E.createSignal(0, "id");
  const [o] = E.createSignal(0, "o");
  let c = E.createMemo(() => E.latest(o), "v");
  for (let i = 1; i < 40; i++) { const p = c; c = E.createMemo(() => p(), "c" + i); }
  for (let i = 0; i < 50; i++) { const r = E.createMemo(() => `${id()}/${c()}`, "r" + i); E.createRenderEffect(r, () => {}); }
  E.flush();
  const a = E.action();
  E.resetStats();
  a.run(() => set(1));
  E.flush();
  console.log(`       own visits: ${E.stats.own}`);
  eq("one walk plus one check per reader", E.stats.own <= 40 + 50 + 1, true);
  a.end();
  E.flush();
});

// Two holds, one signal per reader, every reader also reading one shared unaffected
// chain over latest(o): the walk must not depend on write order (clustered vs alternating).
for (const order of ["clustered", "alternating"])
  test(`ownership walk: two holds, readers of a shared unaffected chain (${order})`, async E => {
    const rows = [];
    for (const n of [40, 80]) {
      const [o] = E.createSignal(0, "o");
      let c = E.createMemo(() => E.latest(o), "v");
      for (let i = 1; i < n; i++) { const p = c; c = E.createMemo(() => p(), "c" + i); }
      const sets = [];
      for (let i = 0; i < n; i++) {
        const [s, set] = E.createSignal(0, "s" + i);
        sets.push(set);
        E.createRenderEffect(E.createMemo(() => `${s()}/${c()}`, "r" + i), () => {});
      }
      E.flush();
      const A = E.action(), B = E.action();
      E.resetStats();
      const by = i => (order === "clustered" ? (i < n / 2 ? A : B) : i % 2 ? B : A);
      for (let i = 0; i < n; i++) by(i).run(() => sets[i](1));
      E.flush();
      rows.push([n, E.stats.own]);
      A.end(), B.end();
      E.flush();
    }
    console.log(`       own visits (readers = chain length): ${rows.map(r => r.join(":")).join(" ")}`);
    eq("at most chain + readers per hold", rows.filter(([n, v]) => v > 2 * (2 * n + 1)), []);
  });

// Marking and ownership work together on shared diamonds and wide fans over a verdict:
// one held update, counted as mark visits + own visits, bounded by the affected graph.
const affected = {
  "diamonds": (E, top, n) => { let x = top; for (let i = 0; i < n; i++) { const p = x, a = E.createMemo(() => p(), "a" + i), b = E.createMemo(() => p(), "b" + i); x = E.createMemo(() => `${a()}${b()}`.slice(0, 4), "j" + i); } return [x]; },
  "wide": (E, top, n) => Array.from({ length: n }, (_, i) => E.createMemo(() => `${top()}${i}`, "w" + i))
};
for (const [shape, build] of Object.entries(affected))
  test(`marking + ownership on ${shape} over isPending`, async E => {
    const rows = [];
    for (const n of shape === "wide" ? [100, 1000] : [12, 48]) {
      const [s, set] = E.createSignal(0, "s");
      const v = E.createMemo(() => `${E.isPending(s)}`, "v");
      const ends = build(E, v, n);
      for (const x of ends) E.createRenderEffect(E.createMemo(() => `${s()}/${x()}`), () => {});
      E.flush();
      const a = E.action();
      E.resetStats();
      a.run(() => set(1));
      E.flush();
      const nodes = shape === "wide" ? 2 * n + 1 : 3 * n + 1;
      rows.push([n, nodes, E.stats.mark, E.stats.own]);
      a.end();
      E.flush();
    }
    console.log(`       [n, nodes, mark, own]: ${rows.map(r => r.join("/")).join("  ")}`);
    eq("mark + own within 3 per affected node", rows.filter(([, nodes, m, o]) => m + o > 3 * nodes + 3), []);
  });

const only = process.argv[2];
for (const [name, fn] of Object.entries(T)) {
  if (only && !name.includes(only)) continue;
  console.log(name);
  const E = await fresh(process.env.ENGINE || "./engine.js");
  try { await fn(E); } catch (e) { eq("threw", String(e.stack).split("\n").slice(0, 3).join(" / "), null); }
}
summary();
