// Model of "display deps + union of proposed deps, demand evaluated per hold".
// Worlds: committed C; hold h = C + h's writes (other holds read committed).
// Async memo M over signal S: value answers[M][S] or PENDING.
// Mechanism: per effect D (reads of display eval), U (union of frame reads),
// per (hold,effect) pending bit. A change fires e if it touches D∪U; D fire ->
// display re-eval; U fire (or reach through D) -> re-eval e in EVERY open hold's
// frame and rebuild U exactly. Oracle re-evaluates everything each step.
const PEND = Symbol("pend");
let seed = +(process.argv[2] || 1);
const rnd = n => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return (((t ^ (t >>> 14)) >>> 0) % n); };
const SIGS = ["x", "y", "z", "show", "label"], MEMOS = { ma: "x", mb: "y", mz: "z" };
function genExpr(d) {
  const k = rnd(d > 2 ? 3 : 6);
  if (k === 0) return { t: "const", v: "c" + rnd(3) };
  if (k === 1) return { t: "sig", s: SIGS[rnd(SIGS.length)] };
  if (k === 2) return { t: "memo", m: Object.keys(MEMOS)[rnd(3)] };
  return { t: "if", s: SIGS[rnd(4)], a: genExpr(d + 1), b: genExpr(d + 1) };
}
function evalE(e, world, answers, reads) {
  switch (e.t) {
    case "const": return e.v;
    case "sig": reads.add(e.s); return world[e.s];
    case "memo": { reads.add(e.m); const k = world[MEMOS[e.m]]; const v = answers[e.m].get(k); return v === undefined ? PEND : v; }
    case "if": { reads.add(e.s); return world[e.s] ? evalE(e.a, world, answers, reads) : evalE(e.b, world, answers, reads); }
  }
}
// binding = expr; effect = list of bindings; pending if any binding pending
function evalEff(eff, world, answers) {
  const reads = new Set(); let pend = false; const vals = [];
  for (const b of eff) { const v = evalE(b, world, answers, reads); if (v === PEND) { pend = true; break; } vals.push(v); }
  return { pend, vals, reads };
}
function run(steps) {
  const effs = Array.from({ length: 1 + rnd(3) }, () => Array.from({ length: 1 + rnd(3) }, () => genExpr(0)));
  const C = { x: 0, y: 0, z: 0, show: 1, label: 0 };
  const answers = { ma: new Map([[0, "a0"]]), mb: new Map([[0, "b0"]]), mz: new Map([[0, "z0"]]) };
  let holds = []; // {id, w:{sig:val}}
  let hid = 0;
  const worldOf = h => ({ ...C, ...h.w });
  // mechanism state
  const st = effs.map(eff => { const r = evalEff(eff, C, answers); return { D: r.reads, U: new Set(), shown: r.vals, bits: new Map() }; });
  const evals = { frame: 0, display: 0 };
  const memoDep = m => MEMOS[m];
  const touches = (set, changed) => [...changed].some(c => set.has(c));
  function fire(changed, newHold) {
    // closure: a signal change also changes memos over it
    const ch = new Set(changed);
    for (const [m, s] of Object.entries(MEMOS)) if (ch.has(s)) ch.add(m);
    effs.forEach((eff, i) => {
      const s = st[i];
      const inD = touches(s.D, ch), inU = touches(s.U, ch);
      if (inD && newHold === false) { const r = evalEff(eff, C, answers); evals.display++; s.D = r.reads; if (!r.pend) s.shown = r.vals; else s.D = new Set([...s.D, ...r.reads]); }
      if (inD || inU) {
        if (process.env.ID) {
          s.R ??= new Map();
          for (const h of holds) {
            const rh = s.R.get(h.id);
            if (rh && !touches(rh, ch) && !(newHold && newHold === h.id)) continue;
            if (!rh && !inD && !(newHold === h.id)) continue;
            const r = evalEff(eff, worldOf(h), answers); evals.frame++; s.R.set(h.id, r.reads); s.bits.set(h.id, r.pend);
          }
          for (const id of [...s.R.keys()]) if (!holds.some(h => h.id === id)) s.R.delete(id), s.bits.delete(id);
          s.U = new Set(); for (const r of s.R.values()) r.forEach(x => s.U.add(x));
        } else {
        s.U = new Set(); s.bits = new Map();
        for (const h of holds) { const r = evalEff(eff, worldOf(h), answers); evals.frame++; r.reads.forEach(x => s.U.add(x)); s.bits.set(h.id, r.pend); }
        }
      }
    });
  }
  const log = [];
  for (let step = 0; step < steps; step++) {
    const k0 = rnd(8), k = k0 < 3 ? 0 : k0 === 3 ? 1 : k0 === 7 ? 3 : 2;
    let ev;
    if (k === 3) { const o = holds.filter(h => h.open); if (!o.length) continue; const h = o[rnd(o.length)]; h.open = false; ev = `end h${h.id}`; }
    if (k === 0) { // hold write to a signal no other hold writes (no entanglement through signals)
      const free = ["x", "y", "z", "show"].filter(s => !holds.some(h => s in h.w));
      if (!free.length) continue;
      const s = free[rnd(free.length)];
      let h = holds.length && rnd(2) ? holds[rnd(holds.length)] : null;
      if (!h) holds.push((h = { id: ++hid, w: {}, open: rnd(3) > 0 }));
      h.w[s] = s === "show" ? 1 - C.show : (C[s] + 1 + rnd(2)) % 3;
      ev = `h${h.id}.${s}=${h.w[s]}`; fire([s], h.id);
    } else if (k === 1) { // ordinary write to label (never held)
      C.label++; ev = `label=${C.label}`; fire(["label"], false);
    } else if (k === 2) { // answer some outstanding key
      const outs = [];
      for (const [m, s] of Object.entries(MEMOS)) for (const w of [C, ...holds.map(worldOf)]) if (!answers[m].has(w[s])) outs.push([m, w[s]]);
      if (!outs.length) continue;
      const [m, key] = outs[rnd(outs.length)];
      answers[m].set(key, m[1] + key); ev = `${m}(${key})`; fire([m], false);
    }
    // landings: mechanism decides from bits; oracle from fresh evals
    for (let again = true; again; ) {
      again = false;
      for (const h of holds) {
        const mech = !h.open && effs.every((_, i) => st[i].bits.get(h.id) !== true);
        const orc = !h.open && effs.every(eff => !evalEff(eff, worldOf(h), answers).pend);
        const mechRaw = effs.every((_, i) => st[i].bits.has(h.id) ? !st[i].bits.get(h.id) : null);
        if (orc !== mech) return { fail: `step ${step} after ${ev}: hold h${h.id} oracle ready=${orc} mech=${mech}`, effs, log };
        if (orc) {
          Object.assign(C, h.w); holds = holds.filter(x => x !== h);
          log.push(ev + ` -> h${h.id} lands`);
          lands++;
          // release: effects the landed hold had a frame for drop its reads (rebuild)
          effs.forEach((eff, i) => { const s = st[i]; if (!s.bits.has(h.id)) return; s.bits.delete(h.id); s.R?.delete(h.id);
            s.U = new Set(); if (s.R) for (const r of s.R.values()) r.forEach(x => s.U.add(x)); else for (const o of holds) if (s.bits.has(o.id)) { const r = evalEff(eff, worldOf(o), answers); evals.frame++; r.reads.forEach(x => s.U.add(x)); s.bits.set(o.id, r.pend); } });
          fire(Object.keys(h.w), false); again = true; break;
        }
      }
    }
    if (holds.length > 1) multi++;
    log.push(ev);
    // union exactness: U == union of fresh frame reads (only for effects some hold has a bit for)
    for (let i = 0; i < effs.length; i++) {
      const fresh = new Set(); for (const h of holds) if (st[i].bits.has(h.id)) evalEff(effs[i], worldOf(h), answers).reads.forEach(x => fresh.add(x));
      for (const x of fresh) if (!st[i].U.has(x)) return { fail: `step ${step}: effect ${i} union misses ${x}`, effs, log };
      for (const x of st[i].U) if (!fresh.has(x)) stale++;
    }
    // display check
    for (let i = 0; i < effs.length; i++) {
      const r = evalEff(effs[i], C, answers);
      if (!r.pend && JSON.stringify(r.vals) !== JSON.stringify(st[i].shown)) return { fail: `step ${step} after ${ev}: effect ${i} shows ${st[i].shown} want ${r.vals}`, effs, log };
    }
  }
  return { evals };
}
let stale = 0, lands = 0, multi = 0;
let tot = { frame: 0, display: 0 }, fails = 0;
for (let i = 0; i < +(process.argv[3] || 2000); i++) {
  const r = run(30);
  if (r.fail) { if (fails++ < 3) console.log("FAIL", r.fail, JSON.stringify(r.effs), r.log.slice(-6).join(" | ")); }
  else (tot.frame += r.evals.frame), (tot.display += r.evals.display);
}
console.log("fails", fails, "evals", tot, "stale union entries (step-effects)", stale, "landings", lands, "steps with 2+ holds", multi);
