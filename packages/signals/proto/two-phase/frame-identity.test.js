// C1 (S-51, D-25, D-22): the frame's question is asked once. A landing adopts the
// frame's work, answered or still out; only a changed question is asked again.
// Every screen goes through view(): GROUPED=1 runs each case in all layouts.
import { fresh, tick, eq, known, summary, view, runGrouped, server } from "./harness.js";
const T = {};
const test = (n, f) => (T[n] = f);
const all = async (q, f) => { for (const k of [...new Set(q.outstanding())]) await q.answer(k, f(k)); };
const settle = async E => { for (let i = 0; i < 4; i++) await tick(), E.flush(); };
const shapes = ["inline", "aheadFirst", "memo", "plainPlusMemo", "memoPlusPlain"];

function build(E, shape, kind, holder) {
  const q = server("q");
  const [id, setId] = E.createSignal(0, "id");
  const ahead = () => (kind === "latest" ? E.latest(id) : E.isPending(id));
  let h = null;
  if (holder) h = E.createMemo(() => (id() === 0 ? 0 : holder(id())), "h");
  const v = shape === "memo" ? E.createMemo(() => `${id()}/${ahead()}`, "v") : shape.includes("Memo") || shape.includes("memoPlus") ? E.createMemo(() => `${ahead()}`, "v") : null;
  const m = E.createMemo(() => {
    let k;
    if (shape === "inline") k = `${id()}/${ahead()}`;
    else if (shape === "aheadFirst") { const a = ahead(); k = `${id()}/${a}`; }
    else if (shape === "memo") k = v();
    else if (shape === "plainPlusMemo") k = `${id()}/${v()}`;
    else { const a = v(); k = `${id()}/${a}`; }
    return q(k);
  }, "m");
  const log = [];
  const parts = [() => id(), () => m()];
  if (h) parts.push(() => h());
  view(E, parts, vs => vs.slice(0, 2).join("|"), x => log.at(-1) !== x && log.push(x));
  return { q, setId, log };
}
const frameKey = (kind, n) => `${n}/${kind === "latest" ? n : false}`;
const screenKey = (kind, n) => `0/${kind === "latest" ? n : true}`;

for (const shape of shapes)
  for (const kind of ["isPending", "latest"]) {
    // the frame's answer is staged before the action ends: the landing adopts it
    test(`${shape} ${kind}: answered before the action ends`, async E => {
      const g = build(E, shape, kind);
      await g.q.answer(`0/${kind === "latest" ? 0 : false}`, "A0");
      g.q.take();
      const t = E.action();
      t.run(() => g.setId(1));
      E.flush();
      await settle(E);
      await all(g.q, k => "A:" + k);
      await settle(E);
      const before = g.q.take();
      t.end();
      E.flush();
      eq("lands at the action's end, no request", [g.q.take(), g.log.at(-1)], [[], `1|A:${frameKey(kind, 1)}`]);
      eq("the frame's question asked once", before.filter(k => k === frameKey(kind, 1)).length, 1);
    });
    // still out at the action's end: the landing waits for it, asks nothing new
    test(`${shape} ${kind}: still out when the action ends`, async E => {
      const g = build(E, shape, kind);
      await g.q.answer(`0/${kind === "latest" ? 0 : false}`, "A0");
      g.q.take();
      const t = E.action();
      t.run(() => g.setId(1));
      E.flush();
      await settle(E);
      const asked = g.q.take();
      t.end();
      E.flush();
      await settle(E);
      eq("nothing asked at the end", g.q.take(), []);
      eq("frame asked once", asked.filter(k => k === frameKey(kind, 1)).length, 1);
      await all(g.q, k => "A:" + k);
      await settle(E);
      eq("lands with its answer", g.log.at(-1), `1|A:${frameKey(kind, 1)}`);
      // KNOWN (v38 too): an extracted latest() memo beside a plain read is lane work; it
      // commits with its lane after the reader's hold landed, and the reader re-asks
      (kind === "latest" && shape.includes("lus") ? known : eq)("nothing re-asked", g.q.take(), []);
    });
    // a write that changes the question supersedes it: asked again, the old answer is not adopted
    test(`${shape} ${kind}: superseded by a second write`, async E => {
      const g = build(E, shape, kind);
      await g.q.answer(`0/${kind === "latest" ? 0 : false}`, "A0");
      g.q.take();
      const t = E.action();
      t.run(() => g.setId(1));
      E.flush();
      await settle(E);
      await all(g.q, k => "A:" + k);
      await settle(E);
      g.q.take();
      t.run(() => g.setId(2));
      E.flush();
      await settle(E);
      eq("asks the new frame question", g.q.take().includes(frameKey(kind, 2)), true);
      t.end();
      await all(g.q, k => "A:" + k);
      await settle(E);
      eq("lands the new answer", g.log.at(-1), `2|A:${frameKey(kind, 2)}`);
      eq("never shows 2 beside the old answer", g.log.some(x => x.startsWith("2|") && x !== `2|A:${frameKey(kind, 2)}`), false);
    });
  }

// the staged frame of a verdict memo does not hold back its display: the verdict
// settling mid-hold still shows at once (equal answer, F-9)
test("verdict memo settles while its frame value is staged", async E => {
  const q = server("f");
  const [s, setS] = E.createSignal(0, "s");
  const A = E.createMemo(() => q("a" + s()), "A");
  await q.answer("a0", 10);
  const pm = E.createMemo(() => `${E.isPending(A)}`, "pm");
  const q2 = server("r");
  const r = E.createMemo(() => q2(`${s()}/${pm()}`), "r");
  const log = [];
  view(E, [() => pm(), () => A()], vs => vs.join(" "), x => log.push(x));
  const t = E.action();
  t.run(() => setS(1));
  E.flush();
  await settle(E);
  await all(q2, k => k);
  await settle(E);
  await q.answer("a1", 10);
  await settle(E);
  eq("pending clears at the equal answer", log.at(-1), "false 10");
  t.end();
  await settle(E);
  eq("after the action", log.at(-1), "false 10");
});

const only = process.argv[2];
if (process.env.GROUPED) await runGrouped(T, process.env.ENGINE || "./engine.js", only);
else
  for (const [name, f] of Object.entries(T)) {
    if (only && !name.includes(only)) continue;
    console.log(name);
    const E = await fresh(process.env.ENGINE || "./engine.js");
    try { await f(E); } catch (e) { eq("threw", String(e.stack || e).split("\n").slice(0, 2).join(" / "), null); }
  }
summary();
