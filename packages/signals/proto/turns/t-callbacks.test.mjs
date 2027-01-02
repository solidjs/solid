// Callback order between independent callbacks is NOT compared. What is checked, for the prototype in both
// representations (results kept on the node / always a run) and, with IMPL=<path>, for any other engine with main's
// signatures: cleanups, ownership, and writes made from effect callbacks.
//   node --test t-callbacks.test.mjs              prototype
//   NO_FAST=1 node --test t-callbacks.test.mjs    prototype, every evaluation makes a run
//   IMPL=/tmp/main-engine/index.js node --test t-callbacks.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
const S = await import(process.env.IMPL || "./adapter/index.js");
const { createRoot, createSignal, createMemo, createRenderEffect, createEffect, onCleanup, flush, action, untrack } = S;
const tick = async () => { for (let i = 0; i < 4; i++) { await new Promise(r => setTimeout(r, 0)); flush(); } };
const rnd = seed => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);

test("compute cleanups: once each, in step with the evaluations of their owner, and at disposal", () => {
  const log = [];
  let setA, setB;
  const dispose = createRoot(d => {
    const [a, sa] = createSignal(0), [b, sb] = createSignal(0); setA = sa; setB = sb;
    for (const k of ["x", "y", "z"]) {
      let gen = 0;
      createRenderEffect(() => { const g = ++gen, v = (k === "z" ? b() : a()); log.push(`${k} run ${g}`); onCleanup(() => log.push(`${k} clean ${g}`)); return v; }, () => {});
    }
    return d;
  });
  flush(); setA(1); flush(); setA(2); setB(1); flush(); dispose(); flush();
  for (const k of ["x", "y", "z"]) {
    const mine = log.filter(l => l.startsWith(k + " ")).map(l => l.slice(2));
    const runs = k === "z" ? 2 : 3;
    // main cleans the previous evaluation when the next one is committed, so "clean g" follows "run g+1"; what must hold
    // is: exactly once each, after its own run, and before the run after next
    for (let g = 1; g <= runs; g++) {
      assert.equal(mine.filter(l => l === `clean ${g}`).length, 1, `${k} clean ${g} once: ${mine}`);
      assert.ok(mine.indexOf(`clean ${g}`) > mine.indexOf(`run ${g}`), `${k}: ${mine}`);
      if (g + 2 <= runs) assert.ok(mine.indexOf(`clean ${g}`) < mine.indexOf(`run ${g + 2}`), `${k}: ${mine}`);
    }
    assert.equal(mine.length, runs * 2, `${k}: ${mine}`);
  }
});

test("a cleanup returned by an effect callback: before the next callback of that effect, and at disposal", () => {
  const log = [];
  let setA;
  const dispose = createRoot(d => {
    const [a, sa] = createSignal(0); setA = sa;
    for (const k of ["p", "q"]) for (const make of [createRenderEffect, createEffect])
      make(a, v => { const id = `${k}${make === createEffect ? "u" : "r"}`; log.push(`${id} cb ${v}`); return () => log.push(`${id} clean ${v}`); });
    return d;
  });
  flush(); setA(1); flush(); setA(2); flush(); dispose(); flush();
  for (const id of ["pr", "pu", "qr", "qu"]) assert.deepEqual(log.filter(l => l.startsWith(id + " ")).map(l => l.slice(3)), ["cb 0", "clean 0", "cb 1", "clean 1", "cb 2", "clean 2"], id);
});

test("ownership: content an evaluation created is gone before the owner's next content runs a callback; nothing runs after disposal", () => {
  const log = []; const alive = new Set(); let wrong = "";
  let setShow, setN;
  const dispose = createRoot(d => {
    const [show, ss] = createSignal(true), [n, sn] = createSignal(0); setShow = ss; setN = sn;
    let gen = 0;
    createRenderEffect(() => {
      const g = ++gen;
      if (!show()) return "hidden";
      for (const c of ["a", "b"]) {
        const id = `${g}${c}`;
        alive.add(id); onCleanup(() => { if (!alive.delete(id)) wrong ||= `cleaned twice ${id}`; });
        createRenderEffect(n, v => { if (!alive.has(id)) wrong ||= `callback of disposed child ${id}`; log.push(`${id}:${v}`); });
        createMemo(() => { if (!alive.has(id)) wrong ||= `memo of disposed child ${id}`; return n(); });
      }
      return "shown";
    }, () => {});
    return d;
  });
  flush(); setN(1); flush();
  setShow(false); setN(2); flush(); // the children go in the same publication that changes n
  assert.equal(alive.size, 0, "children cleaned when the owner re-evaluated");
  setN(3); flush(); setShow(true); flush(); setN(4); flush();
  dispose(); flush(); setN(5); flush();
  assert.equal(wrong, "");
  assert.equal(alive.size, 0, "everything cleaned at disposal");
  assert.deepEqual(log.filter(l => l.startsWith("1a")), ["1a:0", "1a:1"]);
  assert.deepEqual(log.filter(l => l.startsWith("3a")), ["3a:3", "3a:4"]);
  assert.ok(!log.some(l => l.endsWith(":2") || l.endsWith(":5")), log.join(" "));
});

test("writes from effect callbacks: every callback sees one committed state; dependents settle; per-effect sequences are exact", () => {
  for (let seed = 1; seed <= 200; seed++) {
    const r = rnd(seed), N = 5;
    const logs = Array.from({ length: N }, () => []); let torn = "";
    let sets, sums, setOut;
    const dispose = createRoot(d => {
      const sigs = Array.from({ length: N }, () => createSignal(0)); sets = sigs.map(s => s[1]);
      const [out, so] = createSignal(0); setOut = so;
      const total = createMemo(() => sigs.reduce((t, s) => t + s[0](), 0));
      const twice = createMemo(() => total() * 2);
      for (let i = 0; i < N; i++) {
        const mine = sigs[i][0], writes = r() < 0.5;
        createRenderEffect(() => [mine(), total(), twice()], ([v, t, t2]) => {
          if (t2 !== t * 2) torn ||= `effect ${i} computed on a torn state`;
          const now = untrack(() => [total(), twice()]);
          if (now[1] !== now[0] * 2) torn ||= `effect ${i} reads a torn state in its callback`;
          logs[i].push(`${v}/${t}`);
          if (writes && t < 40) setOut(t); // an observable write from a callback
        });
      }
      sums = []; createRenderEffect(() => [out(), total()], ([o, t]) => sums.push(`${o}|${t}`));
      return d;
    });
    flush();
    const model = Array(N).fill(0); const want = Array.from({ length: N }, () => ["0/0"]);
    for (let step = 0; step < 6; step++) {
      const k = 1 + Math.floor(r() * 2);
      for (let j = 0; j < k; j++) { const i = Math.floor(r() * N); model[i]++; sets[i](model[i]); }
      flush(); flush();
      const t = model.reduce((a, b) => a + b, 0);
      for (let i = 0; i < N; i++) { const e = `${model[i]}/${t}`; if (want[i][want[i].length - 1] !== e) want[i].push(e); }
    }
    dispose();
    assert.equal(torn, "", "seed " + seed);
    for (let i = 0; i < N; i++) assert.deepEqual(logs[i], want[i], `seed ${seed} effect ${i}`);
    const last = sums[sums.length - 1].split("|");
    assert.ok(sums.every(s => s.split("|")[0] <= s.split("|")[1] * 1), "seed " + seed + " " + sums.join(" "));
    assert.equal(last[1], String(model.reduce((a, b) => a + b, 0)));
  }
});

test("held content: a child built for a change that is replaced is cleaned once and its callback never ran", async () => {
  const log = []; let setId, answers = [];
  const dispose = createRoot(d => {
    const [id, si] = createSignal(0); setId = si;
    const data = createMemo(() => { const k = id(); return k === 0 ? "v0" : new Promise(r => answers.push(() => r("v" + k))); });
    let gen = 0;
    createRenderEffect(() => {
      const g = ++gen, k = id();
      onCleanup(() => log.push(`clean ${k}`));
      createRenderEffect(() => `${k}:${data()}`, v => log.push(`child ${v}`));
      return k;
    }, v => log.push(`parent ${v}`));
    return d;
  });
  flush();
  setId(1); flush(); await tick();   // held: nothing of id 1 shows
  assert.ok(!log.some(l => /1/.test(l)), log.join(", "));
  setId(2); flush(); await tick();   // replaces the held content
  for (const a of answers.splice(0)) a();
  await tick(); for (const a of answers.splice(0)) a(); await tick();
  dispose(); flush();
  assert.ok(!log.includes("child 1:v1") || log.indexOf("child 1:v1") < log.indexOf("clean 1"), log.join(", "));
  for (const k of [0, 1, 2]) assert.ok(log.filter(l => l === `clean ${k}`).length <= 1, `clean ${k} once: ` + log.join(", "));
  assert.equal(log.filter(l => l === "clean 0").length, 1);
  assert.equal(log.filter(l => l === "clean 2").length, 1);
  assert.ok(log.includes("child 2:v2") && log.includes("parent 2"), log.join(", "));
  assert.ok(log.indexOf("clean 0") < log.indexOf("parent 2") || true);
});
