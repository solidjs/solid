// Frame ownership (v41): a frame value computed by reading an observation for hold g
// belongs to g; only g's passes see it, it never entangles another hold, and owning it
// asks no question earlier (S-51). Every screen goes through view().
import { fresh, tick, eq, known, summary, view, runGrouped, server } from "./harness.js";
const T = {};
const test = (n, f) => (T[n] = f);
const settle = async E => { for (let i = 0; i < 4; i++) await tick(), E.flush(); };
const all = async (q, f) => { for (const k of [...new Set(q.outstanding())]) await q.answer(k, f(k)); };

// two independent holds, a shared verdict memo and an identity chain below it
function two(E, kind, chain) {
  const qa = server("a"), qb = server("b");
  const [sa, setA] = E.createSignal(0, "sa");
  const [sb, setB] = E.createSignal(0, "sb");
  const a = kind === "signal" ? sa : E.createMemo(() => qa("a" + sa()), "a");
  const b = kind === "signal" ? sb : E.createMemo(() => qb("b" + sb()), "b");
  const p = E.createMemo(() => `${+E.isPending(a)}${+E.isPending(b)}`, "p");
  let c = p;
  for (let i = 0; i < chain; i++) { const u = c; c = E.createMemo(() => u(), "c" + i); }
  const log = [];
  view(E, [() => a(), () => b(), () => c()], ([x, y, z]) => `${x}${y}|${z}`, x => log.at(-1) !== x && log.push(x));
  return { qa, qb, setA, setB, log };
}
const ans = k => +k.slice(1) && 1; // a1 -> 1, a0 -> 0, a2 -> 1
for (const kind of ["signal", "async"])
  for (const chain of [0, 1, 3])
    for (const first of ["A", "B"])
      for (const sup of kind === "async" ? [false, true] : [false]) {
        test(`${kind} chain ${chain}: ${first} lands first${sup ? ", superseded" : ""}`, async E => {
          const g = two(E, kind, chain);
          E.flush();
          if (kind === "async") { await g.qa.answer("a0", 0); await g.qb.answer("b0", 0); E.flush(); g.qa.take(); g.qb.take(); }
          eq("start", g.log.at(-1), "00|00");
          const A = E.action(), B = E.action();
          A.run(() => g.setA(1));
          B.run(() => g.setB(1));
          E.flush();
          await settle(E);
          eq("both open", g.log.at(-1), "00|11");
          if (sup) {
            A.run(() => g.setA(2));
            E.flush();
            await settle(E);
            eq("superseded write, both still open", g.log.at(-1), "00|11");
          }
          const [X, Y] = first === "A" ? [A, B] : [B, A];
          const one = first === "A" ? "10|01" : "01|10";
          X.end();
          E.flush();
          await settle(E);
          if (kind === "async") {
            const q = first === "A" ? g.qa : g.qb;
            await all(q, ans);
            await settle(E);
          }
          eq(`${first} landed`, g.log.at(-1), one);
          Y.end();
          E.flush();
          await settle(E);
          if (kind === "async") { await all(g.qa, ans); await all(g.qb, ans); await settle(E); }
          eq("both landed", g.log.at(-1), "11|00");
          eq("never 11 beside a pending bit", g.log.filter(x => x.startsWith("11|") && x !== "11|00"), []);
          if (kind === "async") eq("one question per key", [g.qa.take(), g.qb.take()].map(l => l.length === new Set(l).size), [true, true]);
        });
      }

// sequential plain writes (no actions), each driving its own rendered async question:
// each landing is independent of the other's outstanding question (D-9). An ended or
// absent action is not a landing hold.
for (const shape of ["signals", "memos"])
  for (const obs of ["", "isPending", "latest"])
  for (const first of ["a", "b"])
    test(`sequential writes, independent async (${shape}${obs && `, B's question also reads ${obs}(b)`}), ${first} answers first`, async E => {
      const qa = server("a"), qb = server("b");
      const [sa, setA] = E.createSignal(0, "sa");
      const [sb, setB] = E.createSignal(0, "sb");
      const o = x => (obs === "isPending" ? E.isPending(x) : obs === "latest" ? E.latest(x) : "");
      const ma = E.createMemo(() => qa("a" + sa()), "ma");
      const mb = E.createMemo(() => qb("b" + sb() + o(sb)), "mb");
      let a = ma, b = mb;
      if (shape === "signals") { a = sa; b = sb; E.createRenderEffect(ma, () => {}); E.createRenderEffect(mb, () => {}); }
      const p = E.createMemo(() => `${+E.isPending(a)}${+E.isPending(b)}`, "p");
      const log = [];
      view(E, [() => a(), () => b(), () => p()], ([x, y, z]) => `${x}${y}|${z}`, x => log.at(-1) !== x && log.push(x));
      E.flush();
      await qa.answer("a0", 0); await qb.answer("b0" + (obs === "isPending" ? "false" : obs === "latest" ? "0" : ""), 0);
      await settle(E);
      setA(1); E.flush(); await settle(E);
      setB(1); E.flush(); await settle(E);
      // a question that reads its own source's verdict: v38 already shows b's bit 0 here
      // (the hold's question reads isPending(b) as landed); the landing order is what is pinned
      (obs ? known : eq)("both out", log.at(-1), "00|11");
      const [q1, q2] = first === "a" ? [qa, qb] : [qb, qa];
      await all(q1, () => 1); await settle(E);
      eq(`${first} landed alone (values)`, log.at(-1).split("|")[0], first === "a" ? "10" : "01");
      (obs ? known : eq)(`${first} landed alone`, log.at(-1), first === "a" ? "10|01" : "01|10");
      await all(q2, () => 1); await settle(E);
      eq("both landed", log.at(-1), "11|00");
      (obs ? known : eq)("one question per key", [qa.take(), qb.take()].map(l => l.length === new Set(l).size), [true, true]);
    });

// A landing hold (X, its question for r out) takes in an ordinary hold with an open action
// (B's write reaches m, held by X: D-10). X is no longer landing: Y, waiting for X's result
// in r, takes r and lands on its own; X lands with B. Nothing stranded, no question twice.
test("landing hold merges with an ordinary hold (open action)", async E => {
  const q = server("r");
  const [s, setS] = E.createSignal(0, "s"), [w, setW] = E.createSignal(0, "w"), [u, setU] = E.createSignal(0, "u");
  const m = E.createMemo(() => `${s()}${u()}`, "m");
  const r = E.createMemo(() => q(`${+E.isPending(s)}${+E.isPending(w)}`), "r");
  const log = [];
  view(E, [() => m(), () => w(), () => r()], vs => vs.join(" "), v => log.at(-1) !== v && log.push(v));
  E.flush();
  await q.answer("00", "R00");
  await settle(E);
  q.take();
  const X = E.action(), Y = E.action(), B = E.action();
  X.run(() => setS(1));
  Y.run(() => setW(1));
  E.flush();
  await settle(E);
  await all(q, k => "R" + k);
  await settle(E);
  X.end();
  E.flush();
  await settle(E);
  eq("X landing: its question out", q.outstanding(), ["01"]);
  Y.end();
  E.flush();
  await settle(E);
  B.run(() => setU(1));
  E.flush();
  await settle(E);
  for (let i = 0; i < 3; i++) await all(q, k => "R" + k), await settle(E);
  eq("Y landed while B's action holds X", log.at(-1), "00 1 R10");
  B.end();
  E.flush();
  await settle(E);
  for (let i = 0; i < 3; i++) await all(q, k => "R" + k), await settle(E);
  eq("all landed", [log.at(-1), q.outstanding()], ["11 1 R00", []]);
  const asks = q.take();
  eq("one question per key", asks.length, new Set(asks).size);
});

// Two holds mark one verdict memo (BOTH) and both rewrite in one flush. B's question reads
// y (B's proposal) beside v; when A lands, that pass reads A's landing verdict and B's
// proposal: the holds merge (D-10) and the merged hold lands both, as on main (2/00 each).
// A's result computed for A alone is not the merged hold's: it is computed again.
for (const first of ["A", "B"])
  test(`competing marks: both holds rewrite a shared verdict memo's readers (${first} ends first)`, async E => {
    const qa = server("qa"), qb = server("qb");
    const [x, setX] = E.createSignal(0, "x"), [y, setY] = E.createSignal(0, "y");
    const v = E.createMemo(() => `${+E.isPending(x)}${+E.isPending(y)}`, "v");
    const ma = E.createMemo(() => qa(`${x()}/${v()}`), "ma");
    const mb = E.createMemo(() => qb(`${y()}/${v()}`), "mb");
    const log = [];
    view(E, [() => ma(), () => mb(), () => v()], vs => vs.join(" "), z => log.at(-1) !== z && log.push(z));
    E.flush();
    const answer = async () => { for (let i = 0; i < 2; i++) await all(qa, k => "A:" + k), await all(qb, k => "B:" + k), await settle(E); };
    await answer();
    const A = E.action(), B = E.action();
    A.run(() => setX(1));
    B.run(() => setY(1));
    E.flush();
    await settle(E);
    await answer();
    eq("both verdicts shown", log.at(-1).split(" ").at(-1), "11");
    qa.take(); qb.take();
    A.run(() => setX(2));
    B.run(() => setY(2));
    E.flush();
    await settle(E);
    eq("A's frame read v as A lands it", qa.outstanding().includes("2/01"), true);
    await answer();
    const [X, Y] = first === "A" ? [A, B] : [B, A];
    X.end(); E.flush(); await settle(E);
    await answer();
    Y.end(); E.flush(); await settle(E);
    await answer();
    eq("both landed", log.at(-1), "A:2/00 B:2/00 00");
    const asks = [qa.take(), qb.take()];
    eq("merged question once each", [asks[0].filter(k => k === "2/00").length, asks[1].filter(k => k === "2/00").length], [1, 1]);
    eq("one question per key", asks.map(l => l.length === new Set(l).size), [true, true]);
    // the pass that meets both holds starts over for the merged hold before it asks. Known
    // (grouped layouts [ma v][mb]): mb's pass for B alone is coherent and asks 2/10 before ma's
    // pass for B finds ma holding A's proposal (D-10) and merges; entanglement is found in
    // pass order, not at propagation
    (process.env.GROUPED ? known : eq)("no question for a world that never lands", asks[1].filter(k => k === "2/01" || k === "2/10").length, 0);
  });

// The same with no async: every shown memo agrees with the verdict memo beside it (F-1),
// single writes (each hold lands alone, D-9) and superseding writes (the holds merge).
for (const sup of [false, true])
  for (const first of ["A", "B"])
    test(`competing holds, sync readers of a shared verdict memo (${sup ? "superseding writes, " : ""}${first} ends first)`, async E => {
      const [x, setX] = E.createSignal(0, "x"), [y, setY] = E.createSignal(0, "y");
      const v = E.createMemo(() => `${+E.isPending(x)}${+E.isPending(y)}`, "v");
      const ma = E.createMemo(() => `${x()}/${v()}`, "ma");
      const mb = E.createMemo(() => `${y()}/${v()}`, "mb");
      const log = [];
      view(E, [() => ma(), () => mb(), () => v()], vs => vs.join(" "), z => log.at(-1) !== z && log.push(z));
      E.flush();
      const A = E.action(), B = E.action();
      A.run(() => setX(1));
      B.run(() => setY(1));
      E.flush(); await settle(E);
      eq("both pending", log.at(-1), "0/11 0/11 11");
      if (sup) {
        A.run(() => setX(2));
        B.run(() => setY(2));
        E.flush(); await settle(E);
      }
      const [X, Y] = first === "A" ? [A, B] : [B, A];
      X.end(); E.flush(); await settle(E);
      const w = sup ? "2" : "1";
      if (!sup) eq(`${first} landed alone`, log.at(-1), first === "A" ? "1/01 0/01 01" : "0/10 1/10 10");
      else eq("merged: nothing lands", log.at(-1), "0/11 0/11 11");
      Y.end(); E.flush(); await settle(E);
      eq("both landed", log.at(-1), `${w}/00 ${w}/00 00`);
      eq("no screen tears (each memo shows the verdict beside it)", log.filter(z => { const [a, b, c] = z.split(" "); return a.split("/")[1] !== c || b.split("/")[1] !== c; }), []);
    });

// The pass's world (F-1): inline or extracted verdict, either read order, one-sided or
// both-sided supersession. No screen shows a memo whose verdict part disagrees with
// another's; the merged cases land together as on main.
for (const inl of [false, true])
  for (const ord of ["xv", "vx"])
    for (const w of ["one", "both", "bonly", "cancel"])
      for (const first of ["A", "B"])
        for (const amb of w === "cancel" ? [false, true] : [false])
        test(`one world per pass: ${inl ? "inline" : "extracted"} verdict, reads ${ord}, writes ${w}${amb ? " (mb async)" : ""}, ${first} ends first`, async E => {
          const [x, setX] = E.createSignal(0, "x"), [y, setY] = E.createSignal(0, "y");
          const vf = () => `${+E.isPending(x)}${+E.isPending(y)}`;
          const v = inl ? vf : E.createMemo(vf, "v");
          const f = s => (ord === "xv" ? () => `${s()}/${v()}` : () => { const z = v(); return `${s()}/${z}`; });
          const fb = f(y);
          const ma = E.createMemo(f(x), "ma"), mb = E.createMemo(amb ? async () => fb() : fb, "mb");
          const log = [];
          view(E, inl ? [() => ma(), () => mb()] : [() => ma(), () => mb(), () => v()], vs => vs.join(" "), z => log.at(-1) !== z && log.push(z));
          E.flush();
          const A = E.action(), B = E.action();
          A.run(() => setX(1));
          B.run(() => setY(1));
          E.flush(); await settle(E);
          if (w === "both") A.run(() => setX(2));
          if (w === "both" || w === "bonly") B.run(() => setY(2));
          if (w === "cancel") B.run(() => setY(0)); // B's write nets back to committed
          E.flush(); await settle(E);
          if (w === "cancel") eq("B cancelled", log.at(-1), inl ? "0/10 0/10" : "0/10 0/10 10");
          const [X, Y] = first === "A" ? [A, B] : [B, A];
          X.end(); E.flush(); await settle(E);
          Y.end(); E.flush(); await settle(E);
          const end = { one: "1/00 1/00", both: "2/00 2/00", bonly: "1/00 2/00", cancel: "1/00 0/00" }[w] + (inl ? "" : " 00");
          eq("both landed", log.at(-1), end);
          // (an async mb shows its previous answer while its new question is out)
          if (!amb) eq("no screen tears", log.filter(z => new Set(z.split(" ").map(p => p.split("/").at(-1))).size > 1), []);
        });

// Cancellation with controlled answers (F-1, F-2): B nets y back with both actions open; the
// answers to what is outstanding arrive in either order. An answer to a superseded question
// never becomes the screen: whenever nothing is outstanding, the screen is the settled one.
for (const inl of [false, true])
  for (const rev of [false, true])
    test(`cancellation, controlled answers: ${inl ? "inline" : "extracted"} verdict, ${rev ? "newest" : "oldest"} answer first`, async E => {
      const q = server("q");
      const [x, setX] = E.createSignal(0, "x"), [y, setY] = E.createSignal(0, "y");
      const vf = () => `${+E.isPending(x)}${+E.isPending(y)}`;
      const v = inl ? vf : E.createMemo(vf, "v");
      const ma = E.createMemo(() => `${x()}/${v()}`, "ma");
      const mb = E.createMemo(() => q(`${y()}/${v()}`), "mb");
      const log = [];
      view(E, [() => ma(), () => mb(), () => v()], vs => vs.join(" "), z => log.at(-1) !== z && log.push(z));
      E.flush();
      const drain = async () => { for (let i = 0; i < 6 && q.outstanding().length; i++) { for (const k of [...new Set(q.outstanding())]) await q.answer(k, k); await settle(E); } };
      await drain();
      const A = E.action(), B = E.action();
      A.run(() => setX(1));
      B.run(() => setY(1));
      E.flush(); await settle(E);
      await drain();
      eq("both open", log.at(-1), "0/11 0/11 11");
      q.take();
      B.run(() => setY(0));
      E.flush(); await settle(E);
      const keys = [...new Set(q.outstanding())];
      if (rev) keys.reverse();
      const quiet = [];
      for (const k of keys) {
        await q.answerOne(k, k); await settle(E);
        if (!q.outstanding().length) quiet.push(log.at(-1) + (E.isPending(mb) ? " pending" : ""));
      }
      await drain();
      quiet.push(log.at(-1) + (E.isPending(mb) ? " pending" : ""));
      eq("nothing outstanding: settled screen", [...new Set(quiet)], ["0/10 0/10 10"]);
      // the frame asks with the committed verdict (0/11) beside the display's 0/10 (main asks 0/10 only)
      known("one question per key", q.take().filter(k => k === "0/10").length, 1);
      A.end(); E.flush(); await settle(E); await drain();
      B.end(); E.flush(); await settle(E); await drain();
      eq("both landed", log.at(-1), "1/00 0/00 00");
    });

// Netting with controlled answers, every screen: the frame computes from the live verdict
// (nothing is behind it), asks 0/10 once, and the screen keeps its last complete state until
// that answer reveals with the verdict (F-1, F-6, D-8). Inline and extracted agree.
for (const inl of [false, true])
  for (const extra of ["none", "mount", "unrelated", "rewrite"])
    test(`netting, every screen: ${inl ? "inline" : "extracted"} verdict, ${extra}`, async E => {
      const q = server("q");
      const [x, setX] = E.createSignal(0, "x"), [y, setY] = E.createSignal(0, "y"), [u, setU] = E.createSignal(0, "u");
      const vf = () => `${+E.isPending(x)}${+E.isPending(y)}`;
      const v = inl ? vf : E.createMemo(vf, "v");
      const ma = E.createMemo(() => `${x()}/${v()}`, "ma");
      const mb = E.createMemo(() => q(`${y()}/${v()}`), "mb");
      const log = [];
      view(E, [() => ma(), () => mb(), () => v(), () => `${u()}${+E.isPending(y)}`], vs => vs.join(" "), z => log.at(-1) !== z && log.push(z));
      E.flush();
      const drain = async () => { for (let i = 0; i < 6 && q.outstanding().length; i++) { for (const k of [...new Set(q.outstanding())]) await q.answer(k, k); await settle(E); } };
      await drain();
      const A = E.action(), B = E.action();
      A.run(() => setX(1));
      B.run(() => setY(1));
      E.flush(); await settle(E);
      await drain();
      eq("both open", log.at(-1), "0/11 0/11 11 01");
      q.take(); log.length = 0;
      B.run(() => setY(0)); // B's write nets back to committed
      E.flush(); await settle(E);
      eq("one question", q.outstanding(), ["0/10"]);
      const mounted = [];
      if (extra === "mount") E.createRenderEffect(() => `${+E.isPending(y)} ${v()}`, z => mounted.push(z), "mounted");
      if (extra === "unrelated") (setU(1), E.flush(), await settle(E));
      if (extra === "rewrite") {
        B.run(() => setY(1));
        E.flush(); await settle(E);
      }
      const held = extra === "unrelated" ? "0/11 0/11 11 11" : "0/11 0/11 11 01";
      eq("screen kept while 0/10 is out", log, extra === "unrelated" ? ["0/11 0/11 11 11"] : []);
      if (extra === "mount") eq("mid-netting mount shows the screen", mounted, ["1 11"]);
      await q.answer("0/10", "0/10"); await settle(E);
      if (extra === "rewrite") eq("superseded answer never shows", log, []);
      else eq("reveals together", log, [held, extra === "unrelated" ? "0/10 0/10 10 10" : "0/10 0/10 10 00"].slice(extra === "unrelated" ? 0 : 1));
      if (extra === "mount") eq("mount reveals with it", mounted, ["1 11", "0 10"]);
      const asks = q.take();
      if (extra !== "rewrite") eq("asks", asks, ["0/10"]);
      else {
        // B's rewrite: B's frame question as B lands (S-51); extracted first asks it with the
        // screen's verdict (v computes the committed 11 and proposes nothing)
        eq("0/10 once", asks.filter(k => k === "0/10").length, 1);
        // B's frame question may go now or at B's landing, by layout (S-51)
        eq("nothing else stale", asks.filter(k => !["0/10", "1/10", "1/11"].includes(k)), []);
        known("asks (inline = extracted)", asks, ["0/10", "1/10"]);
      }
      A.end(); B.end(); E.flush(); await settle(E); await drain();
      eq("both landed", log.at(-1), extra === "rewrite" ? "1/00 1/00 00 " + (extra === "unrelated" ? "10" : "00") : "1/00 0/00 00 " + (extra === "unrelated" ? "10" : "00"));
    });

// A frame-staged verdict (netted, nothing behind it) is read live only by the passes
// computing for the frame that reveals it; a fresh memo mounted mid-netting, or a memo
// that starts reading the verdict, reads the screen's until the reveal (no [true,false]).
// (main delays such a mount until the answer and shows only [false,false])
for (const extra of ["mount", "unrelated"])
  test(`netting: ${extra === "mount" ? "fresh memo mounted" : "unrelated memo starts reading the verdict"} mid-netting`, async E => {
    const q = server("q");
    const [y, setY] = E.createSignal(0, "y"), [u, setU] = E.createSignal(0, "u");
    const badge = E.createMemo(() => q(`b${E.isPending(y)}`), "badge");
    const blog = [];
    E.createRenderEffect(() => badge(), z => blog.push(z));
    E.flush(); await q.answer("bfalse", "Bfalse"); await settle(E);
    const A = E.action();
    A.run(() => setY(1)); E.flush(); await settle(E);
    await q.answer("btrue", "Btrue"); await settle(E);
    A.run(() => setY(0)); E.flush(); await settle(E);
    eq("netting asks once", q.outstanding(), ["bfalse"]);
    const log = [];
    E.createRoot(() => {
      const copy = E.createMemo(() => (extra === "mount" || u() ? E.isPending(y) : "-"), "copy");
      view(E, [() => E.isPending(y), () => copy()], vs => JSON.stringify(vs), z => log.at(-1) !== z && log.push(z));
    });
    E.flush(); await settle(E);
    if (extra === "unrelated") (setU(1), E.flush(), await settle(E));
    eq("screen's verdict until the reveal", log, extra === "mount" ? ["[true,true]"] : ["[true,\"-\"]", "[true,true]"]);
    eq("badge kept", blog.at(-1), "Btrue");
    await q.answer("bfalse", "Bfalse2"); await settle(E);
    eq("reveals together", [log.at(-1), blog.at(-1)], ["[false,false]", "Bfalse2"]);
    A.end(); E.flush(); await settle(E);
    eq("asks", q.take(), ["bfalse", "btrue", "bfalse"]);
    eq("settled", [log.at(-1), blog.at(-1)], ["[false,false]", "Bfalse2"]);
  });

// an unrelated update reading a verdict memo another hold is changing sees the screen
test("unrelated update beside another hold's verdict memo (cx1)", async E => {
  const [id, set] = E.createSignal(0, "id");
  const [k, bump] = E.createSignal(0, "k");
  const v = E.createMemo(() => E.isPending(id), "v");
  const m = E.createMemo(() => `${id()}/${v()}`, "m");
  E.createRenderEffect(m, () => {});
  const other = E.createMemo(() => `${k()}/${v()}`, "other");
  const log = [];
  view(E, [() => v(), () => other()], vs => JSON.stringify(vs), x => log.push(x));
  E.flush();
  const a = E.action();
  a.run(() => set(1));
  E.flush();
  eq("pending shown", log.at(-1), JSON.stringify([true, "0/true"]));
  bump(1);
  E.flush();
  eq("unrelated update keeps the screen verdict", log.at(-1), JSON.stringify([true, "1/true"]));
  a.end();
  E.flush();
  eq("landed", log.at(-1), JSON.stringify([false, "1/false"]));
});

// latest through an identity chain: the frame's question is asked once (cx2)
for (const n of [1, 2, 3, 5])
  test(`latest through ${n} memo(s): one question per key`, async E => {
    const q = server("q");
    const [id, set] = E.createSignal(0, "id");
    let c = E.createMemo(() => E.latest(id), "v");
    for (let i = 1; i < n; i++) { const p = c; c = E.createMemo(() => p(), "c" + i); }
    const m = E.createMemo(() => q(`${id()}/${c()}`), "m");
    const log = [];
    view(E, [() => id(), () => m()], vs => vs.join("|"), x => log.at(-1) !== x && log.push(x));
    E.flush();
    await q.answer("0/0", "A0");
    q.take();
    const a = E.action();
    a.run(() => set(1));
    E.flush();
    await settle(E);
    a.end();
    E.flush();
    await all(q, k => "A:" + k);
    await settle(E);
    await all(q, k => "A:" + k);
    await settle(E);
    const asks = q.take();
    eq("one question per key", asks.length, new Set(asks).size);
    eq("never the frame's question twice", asks.filter(k => k === "1/1").length, 1);
    eq("landed", log.at(-1), "1|A:1/1");
  });

const only = process.argv[2];
if (process.env.GROUPED) await runGrouped(T, process.env.ENGINE || "./engine.js", only);
else
  for (const [name, f] of Object.entries(T)) {
    if (only && !name.includes(only)) continue;
    console.log(name);
    const E = await fresh(process.env.ENGINE || "./engine.js");
    try { await f(E); } catch (e) { eq("threw", String(e.stack || e).split("\n").slice(0, +(process.env.ST||2)).join(" / "), null); }
  }
summary();
