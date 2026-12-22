// Scenarios that main handles with a dedicated mechanism, run on the general
// model with no rule of their own. A guess or verdict that shows now is a hold
// (its value) that lands ahead; the action's hold carries the write and the end
// of the guess or verdict. Verdicts are fed in as sources, not computed.
import { Graph, text } from "./graph.mjs";
let bad = 0;
const opt = process.argv[2] === "plain-holds" ? { relate: false, share: false } : {};
function world() {
  const G = new Graph({ join: "attempting", ...opt }), frames = [], asks = [];
  const req = G.request.bind(G); G.request = e => { asks.push(e.key); req(e); };
  G.frame = () => { const t = G.roots.map(r => text(r.screen.v)).join(" | "); if (frames.at(-1) !== t) frames.push(t); };
  G.onLand = G.frame;
  return Object.assign(G, { frames, asks,
    show: (...f) => { f.forEach(x => G.roots.push(G.memo(x))); G.hold([], [], "boot"); for (let i = 0; i < 9; i++) { G.settle(); G.out().forEach(o => G.answer(o)); } G.settle(); frames.length = asks.length = 0; G.stat.runs = 0; },
    open: (...hs) => { const r = hs.map(([c, m, n]) => G.hold(c, m, n)), H = r.find(h => h.name === "H"); if (H) r.forEach(h => h !== H && (h.of = H)); G.settle(); return r; },
    ans: k => { const o = G.out().filter(f => f.e.key === k); if (!o.length) throw Error(`no request ${k}; out: ${G.out().map(f => f.e.key)}`); o.forEach(f => G.answer(f)); G.settle(); } });
}
function check(name, got, want) { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) bad++; console.log(`${ok ? "same     " : "DIFFERENT"} ${name}`); if (!ok) console.log("     model", JSON.stringify(got), "\n     main ", JSON.stringify(want)); }
const slow = (G, h) => h.mounts.push(G.memo(() => "gate", { async: true }));
const T = (name, f) => { const G = world(); try { f(G, (g, w) => check(name, g, w)); } catch (e) { bad++; console.log("ERROR     " + name + ": " + e.message); } };

T("staged-reader re-derive, #4014: one effect reads a guess and a held write", (G, is) => {
  const g = G.source(0), s = G.source(0); G.show(get => `g${get(g)} s${get(s)}`);
  G.open([[[s, 1], [g, 0]], [G.memo(() => "gate", { async: true })], "H"], [[[g, 1]], [], "guess"]); G.ans("gate");
  is(G.frames.map(f => f.split(" | ")[0]), ["g1 s0", "g0 s1"]); });
T("parked flights, S-51: async memo reads id and isPending(id)", (G, is) => {
  const id = G.source(0), p = G.source(false), det = G.memo(get => `d${get(id)}`, { async: true }), badge = G.memo(get => `b${get(id)},${get(p)}`, { async: true });
  G.show(get => get(id), get => text(get(det)), get => get(p), get => text(get(badge)));
  G.open([[[p, true]], [], "verdict"], [[[id, 2], [p, false]], [], "H"]); G.ans("d2"); G.ans("b0,true"); G.ans("b2,false");
  is([G.frames, G.asks.slice().sort()], [["0 | <d0> | true | <b0,true>", "2 | <d2> | false | <b2,false>"], ["b0,true", "b2,false", "d2"]]); });
T("hold staging, #4778: the same through a memo of the verdict", (G, is) => {
  const id = G.source(0), p = G.source(false), v = G.memo(get => get(p)), badge = G.memo(get => `b${get(id)},${get(v)}`, { async: true });
  G.show(get => get(id), get => get(v), get => text(get(badge)));
  G.open([[[p, true]], [], "verdict"], [[[id, 2], [p, false]], [], "H"]); G.ans("b0,true"); G.ans("b2,false");
  is([G.frames, G.asks.slice().sort()], [["0 | true | <b0,true>", "2 | false | <b2,false>"], ["b0,true", "b2,false"]]); });
for (const plainFirst of [true, false]) T(`pass restart, #4777: plain read ${plainFirst ? "before" : "after"} latest`, (G, is) => {
  const s = G.source(0), l = G.source(0), m = G.memo(get => { let a, b; if (plainFirst) { a = get(s); b = get(l); } else { b = get(l); a = get(s); } return `m${a},${b}`; }, { async: true });
  G.show(get => text(get(m))); G.open([[[l, 1]], [], "latest"], [[[s, 1], [l, 1]], [G.memo(() => "gate", { async: true })], "H"]);
  G.ans("m0,1"); G.ans("m1,1"); G.ans("gate"); is([G.frames.map(f => f.split(" | ")[0]), G.asks.filter(k => k !== "gate").sort()], [["<m0,1>", "<m1,1>"], ["m0,1", "m1,1"]]); });
T("kept readers, #4417: a held reader is not run again at the landing", (G, is) => {
  const s = G.source(0), m = G.memo(get => ({ t: "m" + get(s) })); G.show(get => text(get(m)));
  const [h] = G.open([[[s, 1]], [G.memo(() => "gate", { async: true })], "H"]), before = G.stat.runs; G.ans("gate"); is([G.frames.length, G.stat.runs - before], [1, 0]); });
T("served flight, #4397: a guess shows beside a re-asked answer without waiting for it", (G, is) => {
  const s = G.source(0), g = G.source(0), d = G.memo(get => `d${get(s)}`, { async: true }); G.show(get => `g${get(g)} ${text(get(d))}`);
  G.open([[[s, 1], [g, 0]], [], "H"], [[[g, 1]], [], "guess"]); G.ans("d1"); is([G.frames, G.asks], [["g1 <d0>", "g0 <d1>"], ["d1"]]); });
T("plain read beside a verdict, S-52: [isPending(x), x()] holds and stays whole", (G, is) => {
  const s = G.source(0), p = G.source(false), x = G.memo(get => `x${get(s)}`, { async: true }); G.show(get => `${get(p)} ${text(get(x))}`, get => get(s));
  G.open([[[p, true]], [], "verdict"], [[[s, 1], [p, false]], [], "H"]); G.ans("x1"); is([G.frames, G.asks], [["true <x0> | 0", "false <x1> | 1"], ["x1"]]); });
T("hold work, #3884: a second write reaches an async memo over a verdict", (G, is) => {
  const s = G.source(0), p = G.source(false), v = G.memo(get => get(p)), a = G.memo(get => `a${get(s)},${get(v)}`, { async: true }); G.show(get => text(get(a)), get => get(v));
  const [, h] = G.open([[[p, true]], [], "verdict"], [[[s, 1], [p, false]], [], "H"]); G.ans("a0,true"); h.changes.set(s, 2); G.settle(); G.ans("a2,false");
  is([G.frames, G.asks], [["<a0,true> | true", "<a2,false> | false"], ["a0,true", "a1,false", "a2,false"]]); });
T("landing wait set, #4677: plain readers and verdict readers land as one frame", (G, is) => {
  const s = G.source(0), p = G.source(false), d = G.memo(get => `d${get(s)}`, { async: true }), a = G.memo(get => `a${get(p)}`, { async: true }); G.show(get => get(s), get => get(p), get => text(get(d)), get => text(get(a)));
  G.open([[[p, true]], [], "verdict"], [[[s, 1], [p, false]], [], "H"]); G.ans("atrue"); G.ans("d1"); G.ans("afalse"); is(G.frames, ["0 | true | <d0> | <atrue>", "1 | false | <d1> | <afalse>"]); });
T("lane wait, S-57: a plain write whose only pending answer is the guess's", (G, is) => {
  const o = G.source(0), v = G.source(1), l = G.memo(get => `l${get(v)},${get(o)}`, { async: true }); G.show(get => `${get(v)} ${get(o)} ${text(get(l))}`);
  G.open([[[v, 5]], [], "guess"]); G.open([[[o, 10]], [], "write"]); G.ans("l5,10"); is(G.frames, ["5 10 <l5,10>"]); });
T("kept guess, D-34: a correction restarts the derivation and leaves the screen", (G, is) => {
  const g = G.source(0), r = G.memo(get => `r${get(g)}`, { async: true }); G.show(get => `${get(g)}`, get => text(get(r)));
  const [, h] = G.open([[[g, 3]], [], "guess"], [[[g, 3]], [G.memo(() => "gate", { async: true })], "H"]); G.ans("r3"); h.changes.set(g, 2); G.settle(); G.ans("r2"); G.ans("gate");
  is([G.frames.map(f => f.split(" | ").slice(0, 2)), G.asks.filter(k => k !== "gate")], [[["3", "<r3>"], ["2", "<r2>"]], ["r3", "r2"]]); });
T("mount of another hold, #5531: a mount hold A builds reads B's guess", (G, is) => {
  const a = G.source(0), g = G.source(0); G.show(get => (get(a) ? `detail ${get(g)}` : `list`));
  G.open([[[a, 1]], [G.memo(() => "gate", { async: true })], "A"]); G.open([[[g, 1]], [], "guess"]); G.ans("gate"); is(G.frames.map(f => f.split(" | ")[0]), ["list", "detail 1"]); });
T("link group, #3335: one memo reads two guesses, one of them still asking", (G, is) => {
  const a = G.source(0), b = G.source(0), d = G.memo(get => `d${get(b)}`, { async: true }); G.show(get => `sum ${get(a) + get(b)}`, get => text(get(d)));
  G.open([[[b, 1]], [], "guess b"], [[[a, 10]], [], "guess a"]); const early = G.frames.slice(); G.ans("d1"); is([early, G.frames], [[], ["sum 11 | <d1>"]]); });
T("born-held mount, S-46: latest(id) opens a branch that reads id plainly", (G, is) => {
  const id = G.source(0), l = G.source(0), d = G.memo(get => `d${get(id)}`, { async: true }); G.show(get => get(id), get => text(get(d)), get => (get(l) ? `id ${get(id)}` : "[none]"));
  G.open([[[l, 1]], [], "latest"], [[[id, 1]], [], "H"]); G.ans("d1"); is(G.frames, ["1 | <d1> | id 1"]); });
console.log(`\n${bad} different`);
