// Grouping independence (hard acceptance): the compiler groups render effects;
// users see each binding as its own. Every case runs in every ordered set
// partition of its bindings (separate, grouped, partial, every order) and must
// show the same frames in all of them. Expected frames are main's (59c0ad9c),
// where main is grouping independent; see notes where it is not.
import { fresh, tick, eq, known, summary } from "./harness.js";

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
// Frames are read right after an explicit flush; only an answer needs a tick first
// (a wakeup the engine forgets is not covered by a later flush).
const now = E => E.flush();
const answered = async E => (await tick(), E.flush());
const holdAllow = async (c, E) => {
  const t = E.action();
  t.run(() => c.setAllow(false));
  c.end = () => t.end();
  now(E);
};
function twoHolds(c, E) {
  [c.x, c.setX] = E.createSignal(0, "x");
  [c.y, c.setY] = E.createSignal(0, "y");
  c.pa = new Promise(r => (c.ansA = r));
  c.pb = new Promise(r => (c.ansB = r));
  c.ma = E.createMemo(() => (c.x() ? c.pa : "a0"), "ma");
  c.mb = E.createMemo(() => (c.y() ? c.pb : "b0"), "mb");
}
const CASES = {
  // the incoming reader never read m before: keeping committed links is not enough
  "under-wait": {
    bindings: c => [() => c.s(), () => (c.show() ? c.m() : "hidden"), () => (c.show() ? "gone" : c.allow() ? c.m() : "blocked")],
    m: (c, s) => (s ? c.pend : "a0"),
    async script(c, E, snap) {
      await holdAllow(c, E), snap();
      c.setShow(false), c.setS(1), now(E), snap();
      c.answer("a1"), await answered(E), snap();
      c.end(), now(E), snap();
    },
    want: ["0 | a0 | gone", "0 | a0 | gone", "0 | a0 | gone", "1 | hidden | a1", "1 | hidden | blocked"]
  },
  // a sibling binding reading another hold must not make the write wait
  "over-wait": {
    bindings: c => [() => c.s(), () => (c.show() ? c.m() : "hidden"), () => c.allow()],
    m: (c, s) => (s ? new Promise(() => {}) : "a0"),
    async script(c, E, snap) {
      await holdAllow(c, E), snap();
      c.setShow(false), c.setS(1), now(E), snap();
      c.end(), now(E), snap();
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
      c.setShow(false), c.setS(1), now(E), snap();
      c.end(), now(E), snap();
      c.answer("a1"), await answered(E), snap();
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
      now(E), snap();
      c.setS(1), now(E), snap();
      c.answer("a1"), await answered(E), snap();
      t.end(), now(E), snap();
    },
    want: ["0 | a0", "0 | a0", "0 | a0", "1 | a1", "1 | hidden"]
  },
  // reviewer (v28): the only reader gates away and the source is written in one
  // flush; the memo never answers. Inline and through a gate memo.
  "gate and write in one flush": {
    bindings: c => [() => c.s(), () => (c.show() ? c.m() : "hidden"), () => c.gate()],
    m: (c, s) => (s ? new Promise(() => {}) : "a0"),
    async script(c, E, snap) {
      c.setShow(false), c.setS(1), now(E), snap();
    },
    gate: true,
    want: ["0 | a0 | a0", "1 | hidden | hidden"]
  },
  // v25 reviewer case 2: direct handover in one flush
  "direct handover": {
    bindings: c => [() => c.s(), () => (c.show() ? c.m() : "hidden"), () => (c.show() ? "gone" : c.m())],
    m: (c, s) => (s ? c.pend : "a0"),
    async script(c, E, snap) {
      c.setShow(false), c.setS(1), now(E), snap();
      c.answer("a1"), await answered(E), snap();
    },
    want: ["0 | a0 | gone", "0 | a0 | gone", "1 | hidden | a1"]
  },
  // reviewer 12-18: the displayed branch still reads label while the screen's
  // pending proposal reads m; an ordinary write to label shows at once (D-3).
  // Main 5c3dca8c: 14/24 layouts keep "L" (the display pass trims m, the hold
  // lands with m out, the landing re-derive suspends on m).
  "displayed branch keeps its reads": {
    bindings: c => [() => c.s(), () => (c.show() ? c.m() : "hidden"), () => (c.show() ? c.label() : c.m())],
    m: (c, s) => (s ? c.pend : "a0"),
    async script(c, E, snap) {
      c.setShow(false), c.setS(1), now(E), snap();
      c.setLabel("L2"), now(E), snap();
      c.answer("a1"), await answered(E), snap();
    },
    want: ["0 | a0 | L", "0 | a0 | L", "0 | a0 | L2", "1 | hidden | a1"]
  },
  // reviewer 12-18: both branches of allow need m; the foreign hold lands, then
  // label is written. Main 5c3dca8c: 10 layouts right, 10 show "1 | hidden | L",
  // 4 show "0 | hidden | L" (torn).
  "foreign landing, both branches need m": {
    bindings: c => [() => c.s(), () => (c.show() ? c.m() : "hidden"), () => (c.show() ? c.label() : c.allow() ? c.m() : "need:" + c.m())],
    m: (c, s) => (s ? c.pend : "a0"),
    async script(c, E, snap) {
      await holdAllow(c, E), snap();
      c.setShow(false), c.setS(1), now(E), snap();
      c.end(), now(E), snap();
      c.setLabel("L2"), now(E), snap();
      c.answer("a1"), await answered(E), snap();
    },
    want: ["0 | a0 | L", "0 | a0 | L", "0 | a0 | L", "0 | a0 | L", "0 | a0 | L2", "1 | hidden | need:a1"]
  },
  // two holds reach one effect: each lands alone once its own answer is in.
  // KNOWN: v49 lands B with mb out in [01][2]/[2][01] (y shown, b1 not: torn);
  // main waits for both when bindings 0 and 1 share an effect and keeps "L" in 8.
  "two holds, one effect": {
    known: true,
    bindings: c => [() => (c.x() ? c.ma() : "x0"), () => (c.y() ? c.mb() : "y0"), () => c.label() + (c.x() ? "x" : "") + (c.y() ? "y" : "")],
    m: () => "-",
    setup: twoHolds,
    async script(c, E, snap) {
      const A = E.action(), B = E.action();
      A.run(() => c.setX(1)), now(E), A.end(), now(E);
      B.run(() => c.setY(1)), now(E), B.end(), now(E), snap();
      c.setLabel("L2"), now(E), snap();
      c.ansB("b1"), await answered(E), snap();
      c.ansA("a1"), await answered(E), snap();
    },
    want: ["x0 | y0 | L", "x0 | y0 | L", "x0 | y0 | L2", "x0 | b1 | L2y", "a1 | b1 | L2xy"]
  },
  // reviewer 12-18, asymmetric conditional: B lands alone; A still waits.
  "asymmetric conditional, b answers first": {
    known: true,
    bindings: c => [() => c.x(), () => c.y(), () => (c.x() ? c.ma() : c.y() ? c.mb() : "idle")],
    m: () => "-",
    setup: twoHolds,
    async script(c, E, snap) {
      const A = E.action(), B = E.action();
      A.run(() => c.setX(1)), now(E), A.end(), now(E);
      B.run(() => c.setY(1)), now(E), B.end(), now(E), snap();
      c.ansB("b1"), await answered(E), snap();
      c.ansA("a1"), await answered(E), snap();
    },
    want: ["0 | 0 | idle", "0 | 0 | idle", "0 | 1 | b1", "1 | 1 | a1"]
  },
  // reviewer 12-18, asymmetric conditional: A lands; B's proposed screen now reads ma (answered), so B needs mb no more and lands with it.
  "asymmetric conditional, a answers first": {
    known: true,
    bindings: c => [() => c.x(), () => c.y(), () => (c.x() ? c.ma() : c.y() ? c.mb() : "idle")],
    m: () => "-",
    setup: twoHolds,
    async script(c, E, snap) {
      const A = E.action(), B = E.action();
      A.run(() => c.setX(1)), now(E), A.end(), now(E);
      B.run(() => c.setY(1)), now(E), B.end(), now(E), snap();
      c.ansA("a1"), await answered(E), snap();
      c.ansB("b1"), await answered(E), snap();
    },
    want: ["0 | 0 | idle", "0 | 0 | idle", "1 | 1 | a1", "1 | 1 | a1"]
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
    const [label, setLabel] = E.createSignal("L", "label");
    Object.assign(c, { s, setS, show, setShow, allow, setAllow, label, setLabel });
    if (C.setup) C.setup(c, E);
    c.m = E.createMemo(() => C.m(c, s()), "m");
    if (C.gate) c.gate = E.createMemo(() => (show() ? c.m() : "hidden"), "gate");
    const b = C.bindings(c);
    for (const g of lay) E.createRenderEffect(() => g.map(i => b[i]()), vs => g.forEach((i, k) => (shown[i] = vs[k])), "e" + g.join(""));
    E.flush();
    now(E);
    const log = [];
    const snap = () => log.push(shown.join(" | "));
    snap();
    try { await C.script(c, E, snap); } catch (e) { log.push("threw " + e); }
    if (JSON.stringify(log) !== JSON.stringify(C.want)) bad.push(lay.map(g => `[${g.join("")}]`).join("") + " " + JSON.stringify(log));
  }
  (C.known ? known : eq)(`all ${layouts(n).length} groupings show the expected frames`, bad, []);
}
summary();
