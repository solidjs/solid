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

const only = process.argv[2];
for (const [name, fn] of Object.entries(T)) {
  if (only && !name.includes(only)) continue;
  console.log(name);
  const E = await fresh(process.env.ENGINE || "./engine.js");
  try { await fn(E); } catch (e) { eq("threw", String(e.stack).split("\n").slice(0, 3).join(" / "), null); }
}
summary();
