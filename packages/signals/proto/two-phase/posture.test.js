// Display-ahead posture through extraction and changing dependencies (C2, C3).
// Every case is built before the action and again while its hold is up.
import { fresh, tick, server, eq, summary, view, runGrouped } from "./harness.js";

const T = {};
const test = (n, f) => (T[n] = f);
const shapes = {
  inline: (E, id, q) => E.createMemo(() => q(`${id()}/${E.latest(id)}`), "m"),
  plainPlusMemo: (E, id, q) => {
    const v = E.createMemo(() => `${E.latest(id)}`, "v");
    return E.createMemo(() => q(`${id()}/${v()}`), "m");
  },
  memoPlusPlain: (E, id, q) => {
    const v = E.createMemo(() => `${E.latest(id)}`, "v");
    return E.createMemo(() => { const a = v(); return q(`${id()}/${a}`); }, "m");
  },
  twoMemos: (E, id, q) => {
    const v = E.createMemo(() => `${E.latest(id)}`, "v");
    const w = E.createMemo(() => v(), "w");
    return E.createMemo(() => q(`${id()}/${w()}`), "m");
  }
};
// C2 (D-22): the read ahead inline or extracted into memos: the screen's
// question shows its answer beside the committed id; the frame's lands with id.
for (const [shape, make] of Object.entries(shapes))
  for (const when of ["before", "during"])
    test(`C2 ${shape}, built ${when} the hold`, async E => {
      const q = server("q");
      const [id, setId] = E.createSignal(0, "id");
      const frames = [];
      const build = () => {
        const m = make(E, id, q);
        view(E, [id, m], v => v.join("|"), f => frames.push(f));
      };
      if (when === "before") build(), E.flush(), await q.answer("0/0", "0/0");
      const t = E.action();
      t.run(() => setId(1));
      E.flush();
      if (when === "during") build(), E.flush();
      await tick();
      // S-51: the frame's question is asked by the pass the hold reached, or at
      // the landing when the reader joined a hold already up
      const asks = q.take().filter(k => k !== "0/0");
      eq("asks", asks.sort(), when === "before" ? ["0/1", "1/1"] : ["0/1"]);
      for (const k of q.outstanding()) await q.answerOne(k, k), E.flush();
      eq("the screen's answer shows ahead of the hold", frames.at(-1), "0|0/1");
      t.end();
      await tick();
      E.flush();
      eq("landing asks", q.take(), when === "before" ? [] : ["1/1"]);
      eq("the landing waits on it", frames.at(-1), when === "before" ? "1|1/1" : "0|0/1");
      for (const k of q.outstanding()) await q.answerOne(k, k), E.flush();
      eq("lands", frames.at(-1), "1|1/1");
      eq("never torn", frames.filter(f => f.startsWith("1|") && f !== "1|1/1"), []);
    });
// C2: an async reader of a memo over latest only: one question, shown ahead.
for (const when of ["before", "during"])
  test(`C2 memoOnly, built ${when} the hold`, async E => {
    const q = server("q");
    const [id, setId] = E.createSignal(0, "id");
    const log = [];
    const build = () => {
      const v = E.createMemo(() => `${E.latest(id)}`, "v");
      const m = E.createMemo(() => q(v()), "m");
      view(E, [id, m], v => v.join("|"), x => log.push(x));
    };
    if (when === "before") build(), E.flush(), await q.answer("0", "0");
    const t = E.action();
    t.run(() => setId(1));
    E.flush();
    if (when === "during") build(), E.flush();
    await tick();
    eq("asks once", q.take().filter(k => k !== "0"), ["1"]);
    await q.answerOne("1", "1");
    E.flush();
    eq("shows ahead", log.at(-1), "0|1");
    t.end();
    await tick();
    E.flush();
    eq("lands", log.at(-1), "1|1");
    eq("landing asks nothing", q.take(), []);
  });
// C3 (D-25, #4777): a pass that starts reading ahead while a hold is up reads
// the held source plainly as the screen shows it, before and after the read ahead.
for (const kind of ["latest", "isPending"])
  for (const body of ["sync", "async"])
    test(`C3 ${kind} between plain reads, ${body} body`, async E => {
      const q = server("q");
      const [id, setId] = E.createSignal(0, "id");
      const [on, setOn] = E.createSignal(false, "on");
      const reqs = [];
      const data = E.createMemo(() => {
        if (!on()) return "off";
        const k = `${id()}/${kind === "latest" ? E.latest(id) : E.isPending(id)}/${id()}`;
        reqs.push(k);
        return body === "async" ? q(k) : k;
      }, "data");
      const log = [];
      view(E, [id, data], v => v.join(" "), x => log.push(x));
      E.flush();
      const t = E.action();
      t.run(() => setId(1));
      E.flush();
      setOn(true);
      E.flush();
      const a = kind === "latest" ? 1 : true;
      eq("the screen's question", reqs, [`0/${a}/0`]);
      if (body === "async") await q.answerOne(`0/${a}/0`, `0/${a}/0`), E.flush();
      eq("shows ahead", log.at(-1), `0 0/${a}/0`);
    });
// C3: a branch switch by an unheld write to a reader ahead of an open hold.
for (const when of ["before", "during"])
  test(`C3 branch switch to a read ahead, built ${when} the hold`, async E => {
    const q = server("q");
    const [id, setId] = E.createSignal(0, "id");
    const [on, setOn] = E.createSignal(false, "on");
    let log = [];
    const build = () => {
      const m = E.createMemo(() => (on() ? q(`${id()}/${E.latest(id)}`) : "off"), "m");
      view(E, [id, m], v => v.join(" "), x => log.push(x));
    };
    if (when === "before") build(), E.flush();
    const t = E.action();
    t.run(() => setId(1));
    E.flush();
    if (when === "during") build(), E.flush();
    setOn(true);
    E.flush();
    eq("asks the screen's question", q.take(), ["0/1"]);
    await q.answerOne("0/1", "0/1");
    E.flush();
    eq("shows ahead", log.at(-1), "0 0/1");
  });

// Posture belongs to the pass (D-25): an inactive branch that read ahead does
// not change how the active branch reads (reviewer 12-16).
for (const form of ["inline", "extracted"])
  for (const when of ["before", "during"])
    test(`pass posture: on() ? id() : latest(x), ${form}, built ${when} the hold`, async E => {
      const [id, setId] = E.createSignal(0, "id");
      const [x] = E.createSignal(42, "x");
      const [on, setOn] = E.createSignal(false, "on");
      const log = [];
      const t = E.action();
      const build = () => {
        const lx = form === "extracted" ? E.createMemo(() => E.latest(x), "lx") : () => E.latest(x);
        const m = E.createMemo(() => (on() ? id() : lx()), "m");
        view(E, [on, m], v => v.join(" | "), v => log.push(v));
      };
      if (when === "before") build(), E.flush();
      t.run(() => setId(1));
      E.flush();
      if (when === "during") build(), E.flush();
      setOn(true);
      E.flush();
      eq("held with the action", log, ["false | 42"]);
      t.end();
      await tick();
      E.flush();
      eq("lands", log, ["false | 42", "true | 1"]);
    });
// C3 with native async bodies: the restart must survive an async function
// (its throw becomes a rejection) and a body that catches it.
for (const body of ["async function", "try/catch"])
  test(`C3 restart, ${body} body`, async E => {
    const q = server("q");
    const [id, setId] = E.createSignal(0, "id");
    const [on, setOn] = E.createSignal(false, "on");
    const reqs = [];
    const inner = () => {
      const k = `${id()}/${E.latest(id)}/${id()}`;
      reqs.push(k);
      return q(k);
    };
    const data = E.createMemo(
      body === "async function"
        ? async () => (on() ? inner() : "off")
        : () => { if (!on()) return "off"; try { return inner(); } catch (e) { return "caught"; } },
      "data"
    );
    const log = [];
    view(E, [id, data], v => v.join(" "), v => log.push(v));
    E.flush();
    await tick();
    E.flush();
    const t = E.action();
    t.run(() => setId(1));
    E.flush();
    setOn(true);
    E.flush();
    await tick();
    E.flush();
    eq("the screen's question only", reqs, ["0/1/0"]);
    await q.answerOne("0/1/0", "A0");
    E.flush();
    await tick();
    E.flush();
    eq("shows ahead", log.at(-1), "0 A0");
    t.end();
    await tick();
    E.flush();
    eq("landing asks the frame's question", q.take().slice(-1), ["1/1/1"]);
    await q.answerOne("1/1/1", "A1");
    E.flush();
    await tick();
    E.flush();
    eq("lands", log.at(-1), "1 A1");
  });

// Display work entangles nothing (D-25): a reader ahead re-run by unheld writes
// while a hold is up keeps showing each screen answer (reviewer 12-16).
for (const order of ["latest after the plain read", "latest first"])
  test(`repeated unheld updates beside a hold, ${order}`, async E => {
    const [id, setId] = E.createSignal(0, "id");
    const [k, setK] = E.createSignal(0, "k");
    const m = E.createMemo(async () => {
      const b = order === "latest first" ? E.latest(id) : undefined;
      const i = k();
      if (!i) return "off";
      const a = b === undefined ? E.latest(id) : b;
      return `${i}:${id()}/${a}`;
    }, "m");
    const log = [];
    E.createRenderEffect(m, v => log.push(v));
    E.flush();
    await tick();
    E.flush();
    const t = E.action();
    t.run(() => setId(1));
    E.flush();
    for (const v of [1, 2, 3]) {
      setK(v);
      E.flush();
      for (let i = 0; i < 4; i++) await tick(), E.flush();
    }
    eq("each update shows", log, ["off", "1:0/1", "2:0/1", "3:0/1"]);
    t.end();
    for (let i = 0; i < 4; i++) await tick(), E.flush();
    eq("lands", log.at(-1), "3:1/1");
  });

// A pass reading ahead exempts only the input it reads as shown, not every
// committed input: sel = fixed() ? latest(x) : count(); fixed held, count written
// outside in the same flush. The replacement drops count, so count stays atomic
// with the committed sel (D-10) and lands with the hold (main: 0, then 2).
for (const order of ["held first", "outside first"])
  for (const readsCount of [false, true])
    test(`exempt only the shown read: ${order}${readsCount ? ", replacement reads count too" : ""}`, async E => {
      const [fixed, setFixed] = E.createSignal(false, "fixed");
      const [count, setCount] = E.createSignal(0, "count");
      const [x] = E.createSignal(2, "x");
      const sel = E.createMemo(() => (fixed() ? (readsCount ? E.latest(x) + count() * 10 : E.latest(x)) : count()), "sel");
      const log = [];
      E.createRenderEffect(sel, v => log.push(v));
      E.flush();
      const t = E.action();
      if (order === "held first") t.run(() => setFixed(true)), setCount(1);
      else setCount(1), t.run(() => setFixed(true));
      E.flush();
      await tick();
      E.flush();
      eq("held", log, [0]);
      t.end();
      for (let i = 0; i < 4; i++) await tick(), E.flush();
      eq("lands", log, [0, readsCount ? 12 : 2]);
    });

const only = process.argv[2];
if (process.env.GROUPED) await runGrouped(T, process.env.ENGINE || "./engine.js", only);
else for (const [name, fn] of Object.entries(T)) {
  if (only && !name.includes(only)) continue;
  console.log(name);
  const E = await fresh(process.env.ENGINE || "./engine.js");
  try { await fn(E); } catch (e) { eq("threw", String(e.stack).split("\n").slice(0, 3).join(" / "), null); }
}
summary();
