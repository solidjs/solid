// Grouping independence (hard acceptance): the compiler groups render effects;
// users see each binding as its own. Every case runs in every ordered set
// partition of its bindings (separate, grouped, partial, every order) and must
// show the same frames in all of them. Expected frames are main's (59c0ad9c),
// where main is grouping independent; see notes where it is not.
import { fresh, tick, eq, summary } from "./harness.js";

function layouts(n) {
  const out = [];
  const perms = a => (a.length <= 1 ? [a] : a.flatMap((x, i) => perms([...a.slice(0, i), ...a.slice(i + 1)]).map(p => [x, ...p])));
  for (const p of perms([...Array(n).keys()]))
    for (let mask = 0; mask < 1 << (n - 1); mask++) {
      const gs = [[p[0]]];
      for (let i = 1; i < n; i++) (mask >> (i - 1)) & 1 ? gs.push([p[i]]) : gs.at(-1).push(p[i]);
      out.push(gs);
    }
  return out;
}
const settle = async E => {
  for (let i = 0; i < 6; i++) await tick(), E.flush();
};
const holdAllow = async (c, E) => {
  const t = E.action();
  t.run(() => c.setAllow(false));
  c.end = () => t.end();
  await settle(E);
};
const CASES = {
  // the incoming reader never read m before: keeping committed links is not enough
  "under-wait": {
    bindings: c => [() => c.s(), () => (c.show() ? c.m() : "hidden"), () => (c.show() ? "gone" : c.allow() ? c.m() : "blocked")],
    m: (c, s) => (s ? c.pend : "a0"),
    async script(c, E, snap) {
      await holdAllow(c, E), snap();
      c.setShow(false), c.setS(1), await settle(E), snap();
      c.answer("a1"), await settle(E), snap();
      c.end(), await settle(E), snap();
    },
    want: ["0 | a0 | gone", "0 | a0 | gone", "0 | a0 | gone", "1 | hidden | a1", "1 | hidden | blocked"]
  },
  // a sibling binding reading another hold must not make the write wait
  "over-wait": {
    bindings: c => [() => c.s(), () => (c.show() ? c.m() : "hidden"), () => c.allow()],
    m: (c, s) => (s ? new Promise(() => {}) : "a0"),
    async script(c, E, snap) {
      await holdAllow(c, E), snap();
      c.setShow(false), c.setS(1), await settle(E), snap();
      c.end(), await settle(E), snap();
    },
    want: ["0 | a0 | true", "0 | a0 | true", "1 | hidden | true", "1 | hidden | false"]
  },
  // the other hold lands first: demand is judged again, the write needs nothing
  // more (main waits for the answer when bindings 1 and 2 share an effect)
  "foreign hold lands first": {
    bindings: c => [() => c.s(), () => (c.show() ? c.m() : "hidden"), () => (c.show() ? "gone" : c.allow() ? c.m() : "blocked")],
    m: (c, s) => (s ? c.pend : "a0"),
    async script(c, E, snap) {
      await holdAllow(c, E), snap();
      c.setShow(false), c.setS(1), await settle(E), snap();
      c.end(), await settle(E), snap();
      c.answer("a1"), await settle(E), snap();
    },
    want: ["0 | a0 | gone", "0 | a0 | gone", "0 | a0 | gone", "1 | hidden | blocked", "1 | hidden | blocked"]
  },
  // v25 reviewer case 1: another hold removes the reader
  "other hold removes the reader": {
    bindings: c => [() => c.s(), () => (c.show() ? c.m() : "hidden")],
    m: (c, s) => (s ? c.pend : "a0"),
    async script(c, E, snap) {
      const t = E.action();
      t.run(() => c.setShow(false));
      await settle(E), snap();
      c.setS(1), await settle(E), snap();
      c.answer("a1"), await settle(E), snap();
      t.end(), await settle(E), snap();
    },
    want: ["0 | a0", "0 | a0", "0 | a0", "1 | a1", "1 | hidden"]
  },
  // v25 reviewer case 2: direct handover in one flush
  "direct handover": {
    bindings: c => [() => c.s(), () => (c.show() ? c.m() : "hidden"), () => (c.show() ? "gone" : c.m())],
    m: (c, s) => (s ? c.pend : "a0"),
    async script(c, E, snap) {
      c.setShow(false), c.setS(1), await settle(E), snap();
      c.answer("a1"), await settle(E), snap();
    },
    want: ["0 | a0 | gone", "0 | a0 | gone", "1 | hidden | a1"]
  }
};
const only = process.argv[2];
for (const [name, C] of Object.entries(CASES)) {
  if (only && !name.includes(only)) continue;
  console.log(name);
  const n = C.bindings({}).length;
  const bad = [];
  for (const lay of layouts(n)) {
    const E = await fresh(process.env.ENGINE || "./engine.js");
    const c = {};
    c.pend = new Promise(r => (c.answer = r));
    const shown = [];
    const [s, setS] = E.createSignal(0, "s"), [show, setShow] = E.createSignal(true, "show"), [allow, setAllow] = E.createSignal(true, "allow");
    Object.assign(c, { s, setS, show, setShow, allow, setAllow });
    c.m = E.createMemo(() => C.m(c, s()), "m");
    const b = C.bindings(c);
    for (const g of lay) E.createRenderEffect(() => g.map(i => b[i]()), vs => g.forEach((i, k) => (shown[i] = vs[k])), "e" + g.join(""));
    E.flush();
    await settle(E);
    const log = [];
    const snap = () => log.push(shown.join(" | "));
    snap();
    try { await C.script(c, E, snap); } catch (e) { log.push("threw " + e); }
    if (JSON.stringify(log) !== JSON.stringify(C.want)) bad.push(lay.map(g => `[${g.join("")}]`).join("") + " " + JSON.stringify(log));
  }
  eq(`all ${layouts(n).length} groupings show the expected frames`, bad, []);
}
summary();
