// Prototype only. Not part of the published package, not imported by anything in src/.
// "Turn-taking" engine: a node has the screen's run and at most one waiting run.
// Two changes that meet on a node either merge or take turns.
const OK = 0, PENDING = 1, BLOCKED = 2;
const SIGNAL = 0, MEMO = 1, EFFECT = 2;
const DIRTY = 2, CHECK = 1;
const EMPTY = new Set(), EMPTY_A = [];
class NotReady { constructor(node) { this.node = node; } }
const eq = Object.is;
const eqn = (n, a, b) => Object.is(a, b) || (!!n.equals && a !== NotReady && b !== NotReady && a !== undefined && b !== undefined && n.equals(a, b));

export function createEngine(options = {}) {
  const stats = { evals: 0, changes: 0, merges: 0, turns: 0, wasted: 0, voided: 0, published: 0, runs: 0 };
  let nextId = 1, qCounter = 1;
  let ses = null, curNode = null, curRun = null, owner = null, probing = null;
  let batch = null, curAction = null, pumping = false;
  const effectQueue = new Set();
  const work = new Map(); // change -> { changed:Set, force:Set, refresh:Set }
  const settleQ = new Set();
  const obsQ = []; // { r, H }
  let owedCount = 0; // outstanding turns, for the tests
  // COUNTERFACTUAL, off by default: a plain write is scheduled like a guess (it shows at once if nothing of its
  // own has to wait, and merges only when it must). This contradicts S-12's memo arm.
  const fastPath = options.fastPath ?? !(typeof process !== "undefined" && !!process.env.NO_FAST);
  const autoFlush = !!options.autoFlush; // writes flush by themselves in a microtask, as in @solidjs/signals
  const screenFirst = options.screenFirst ?? (typeof process !== "undefined" && !!process.env.SCREEN_FIRST);
  const trace = (options.trace ?? (typeof process !== "undefined" && !!process.env.TURNS_TRACE)) ? (...a) => console.log("  ·", ...a) : null;

  // ---------------------------------------------------------------- nodes
  // Screen dependencies are an exact array (most nodes have one or two). Screen observers are nothing, then an array
  // while few, then a Set. Deleting from the array replaces it, so a loop over the old one is not disturbed.
  const toArr = set => { const n = set.size; if (n === 1) { for (const d of set) return [d]; } const a = new Array(n); let i = 0; for (const d of set) a[i++] = d; return a; };
  const inDeps = (c, x) => (c instanceof Set ? c.has(x) : c.includes(x));
  const obsHas = (d, n) => { const s = d.sObs; return s instanceof Set ? s.has(n) : s.includes(n); };
  function obsAdd(d, n) {
    const s = d.sObs;
    if (s === EMPTY) d.sObs = [n];
    else if (s instanceof Set) s.add(n);
    else if (!s.includes(n)) { if (s.length < 8) s.push(n); else (d.sObs = new Set(s)).add(n); }
  }
  function obsDel(d, n) {
    const s = d.sObs;
    if (s instanceof Set) { s.delete(n); return; }
    const i = s.indexOf(n);
    if (i < 0) return;
    if (s.length === 1) { d.sObs = EMPTY; return; }
    const out = []; for (let k = 0; k < s.length; k++) if (k !== i) out.push(s[k]);
    d.sObs = out;
  }
  function mkNode(kind, fn, name) {
    // every field a node can have, so that all nodes have one shape; an effect is never observed, and few nodes ever have waiting observers
    const n = { id: nextId++, kind, fn, name, value: undefined, hasValue: false, fresh: true, w: null, t: null, wc: null,
      sObs: EMPTY, wObs: EMPTY, oObs: null, obsA: false, deps: null, odeps: null, pre: null, children: null, disposed: false, q: 0,
      sm: 0, ss: 0, ie: 0, ic: false, nv: undefined, ndeps: null, nkids: null, cb: null, equals: undefined, leaf: false, opt: false, src: null, guess: null,
      isList: false, pendingCb: false, stale: false, obsOn: false, screenRows: null, rw: null, pv: undefined, cc: null, parked: null, late: null };
    if (owner) owner.push(n);
    return n;
  }
  function sigNode(v, name) {
    const n = mkNode(SIGNAL, null, name); n.value = v; n.hasValue = true; n.fresh = false; return n;
  }
  // a memo, or an effect born inside a change (its compute runs there; its callback at the showing)
  const evaluable = n => n.kind === MEMO || (n.kind === EFFECT && n.fresh);
  const getter = n => { const g = () => read(n); g.node = n; return g; };

  // ---------------------------------------------------------------- changes
  // EXPERIMENT, off by default (OBS_TURN=1): the observed change takes a turn at a verdict-only observer. See runObs and publish.
  const TURN_AT_OBSERVER = typeof process !== "undefined" && !!process.env.OBS_TURN;
  const MOUNT_ALONE = !(typeof process !== "undefined" && process.env.MOUNT_WHOLE);
  function mkChange(kind) {
    stats.changes++;
    const c = { id: nextId++, kind, up: null, gates: new Set(), acts: new Set(), writes: new Map(), runs: new Set(), tRuns: new Set(),
      of: null, obs: null, installed: false, done: false, newEffects: [] };
    return c;
  }
  const live = new Set(); // changes that are waiting (for the tests: nothing may be left here)
  // (with path compression: a change that merged long ago must not keep every change merged since alive, or be walked through)
  const root = c => { if (!c.up) return c; let r = c.up; while (r.up) r = r.up; while (c.up !== r) { const n = c.up; c.up = r; c = n; } return r; };
  const same = (a, b) => !!a && !!b && root(a) === root(b);
  // true when the waiting state of H is visible in the world of C
  function ahead(H, C) {
    H = root(H); C = root(C);
    if (H === C) return true;
    if (H.kind === "guess") for (const a of H.acts) if (root(a.A) === C) return true;
    return false;
  }
  function actBetween(G, C) { for (const a of root(G).acts) if (root(a.A) === root(C)) return a; return null; }
  // C arrives at a node where D holds the waiting run
  function relation(C, D) {
    C = root(C); D = root(D);
    if (C.kind === "obs" && C.of && root(C.of) === D) return "front";
    if (D.kind === "obs" && D.of && root(D.of) === C) return "behind";
    let a = C.kind === "guess" ? actBetween(C, D) : null;
    if (a) return a.ended ? "merge" : "front";
    a = D.kind === "guess" ? actBetween(D, C) : null;
    if (a) return a.ended ? "merge" : "behind";
    return "merge";
  }
  function workOf(C) {
    C = root(C);
    let w = work.get(C);
    if (!w) work.set(C, (w = { changed: new Set(), force: new Set(), refresh: new Set() }));
    return w;
  }

  // ---------------------------------------------------------------- reading
  function runIn(n, C) {
    if (!C) return null;
    if (n.t && !n.t.dead && ahead(n.t.change, C)) return n.t;
    if (n.w && !n.w.dead && ahead(n.w.change, C)) return n.w;
    return null;
  }
  const depsIn = (n, C) => { if (n.ie === sEpoch && ses) return n.ndeps || n.deps || EMPTY; const r = runIn(n, C); return (r ? r.deps : n.deps) || EMPTY; };
  function join(H, write) {
    if (!ses || !curNode || !(curNode.fresh || (write && curNode.kind === MEMO && !curNode.leaf && !curNode.opt && !screenFirst && root(ses.C).kind === "plain" && !ses.tentative))) return; // new content, or a memo that starts reading a held write (S-12 memo arm)
    const C = root(ses.C); H = root(H);
    if (C.kind === "obs" || H.kind === "obs" || H === C || H.done) return;
    if (ahead(C, H)) return; // C is a guess ahead of H: it does not see H
    if (curNode.fresh) ses.joins.add(H); else (ses.wj ||= []).push([curNode, H]); // decided at the end of the pass: a reader that observes the hold is not joined to it
  }
  function valueIn(x, C, mayJoin) {
    if (C && x.ie === sEpoch && ses && x.ic) return x.nv; // evaluated in this pass, result still on the node
    if (C && C.writes.has(x)) return C.writes.get(x);
    if (x.wc) {
      const H = root(x.wc);
      if (!H.done && H.writes.has(x)) {
        if (C && ahead(H, C)) return H.writes.get(x);
        if (mayJoin) join(H, true);
      }
    }
    if (x.kind === MEMO) {
      const r = runIn(x, C);
      if (r) {
        if (r.state !== OK && !r.quiet) throw new NotReady(x);
        if (r.pre !== null && curRun && curRun.pre !== undefined) { const p = (curRun.pre ||= new Set()); for (const y of r.pre) p.add(y); } // what it presumes, its readers presume
        return r.value;
      }
      if (x.w && mayJoin) join(x.w.change);
      if (!x.hasValue) throw new NotReady(x);
      // Its inputs are on screen and its answer is not: the value left here would tear against them, so a reader
      // that starts consuming it waits for the answer (D-9; not the stale reader of D-3, whose inputs are still held).
      if (x.stale && C && C.kind !== "obs" && curNode && x.w && !x.w.dead && x.w.state !== OK && !x.w.quiet && !probing) throw new NotReady(x);
    }
    return x.value;
  }
  // Dependencies are followed against the list the node had last time; a set is only filled once the reads leave that list.
  function track(x) {
    const r = curRun, da = r.da;
    if (da) { const i = r.ci; if (da[i] === x) { r.ci = i + 1; return; } if (i && da[i - 1] === x) return; for (let k = 0; k < i; k++) r.deps.add(da[k]); r.da = null; }
    r.deps.add(x);
  }
  // true when the evaluation read exactly the list it followed; otherwise run.deps holds what it read
  function sameDeps(run, old) {
    const da = run.da;
    if (da) { run.da = null; if (run.ci === da.length) return true; for (let k = 0; k < run.ci; k++) run.deps.add(da[k]); return false; }
    const deps = run.deps;
    if (!old || deps.size !== old.length) return false;
    for (const d of deps) if (!old.includes(d)) return false;
    deps.clear();
    return true;
  }
  function read(x) {
    if (x.disposed) return x.value;
    if (latestDepth && !probing) { const d = latestDepth; latestDepth = 0; try { return latestOf(x); } finally { latestDepth = d; } }
    if (probing) probing.push(x);
    if (curRun) track(x);
    if (ses) {
      if (x.sm === sEpoch && x.ss) update(x);
      if (x.ie === sEpoch) return x.ic ? x.nv : x.value;
      if (!x.w && !x.t && !x.wc && !x.odeps && (x.hasValue || x.kind !== MEMO)) return x.value; // nothing but the screen's state exists
      if (x.kind === MEMO && x.odeps && !stOf(x) && !runIn(x, root(ses.C)) && deferrable(x)) evalNode(x);
      return valueIn(x, root(ses.C), true);
    }
    // A direct read (no owner, no pass) of a guessed slot gives the guess at once, shown or not (the CategoryDisplay pin).
    if (!curNode && x.opt && x.guess && x.wc) { const H = root(x.wc); if (!H.done && H.writes.has(x)) return H.writes.get(x); }
    return valueIn(x, null, false);
  }

  // ---------------------------------------------------------------- observations
  function pendingOf(x) {
    if (x.kind === MEMO && !x.hasValue) return null; // before its first value a node has no verdict (F-9: a first load is loading, not pending)
    if (x.w && !x.w.dead && !(x.w.quiet && x.w.q === x.q)) return root(x.w.change);
    if (x.opt) return pendingOf(x.src);
    if (x.kind === SIGNAL && x.wc) { const H = root(x.wc); if (!H.done && H.writes.has(x)) return H; }
    return null;
  }
  // Observation subscriptions. x.oObs maps a reader to what it observes of x: PEND (isPending) and/or AHEAD (latest).
  // Readers are told only when that changed: PEND readers when x starts or stops being pending, AHEAD readers when
  // the engine itself knows the value ahead moved (a write, a waiting run with a new value, a dropped change).
  // No copy of the observed value is kept: x.obsOn is one flag, "a pending notification has been sent".
  const PEND = 1, AHEAD = 2;
  const aheadOf = x => !!(x.w && !x.w.dead && (x.w.state === OK || x.w.quiet));
  let anyObs = false; // (nothing below costs a program that never calls isPending or latest)
  function obsTouch(x, exclude, moved) {
    if (!x.oObs || !x.oObs.size) return;
    const p = pendingOf(x), on = !!p, flipped = on !== x.obsOn;
    if (moved && x.kind === MEMO && !x.opt) { // a request going out or replaced moves nothing that latest() returns
      const has = aheadOf(x); if (!has && !x.obsA) moved = false; x.obsA = has;
    }
    if (!flipped && !moved) return;
    x.obsOn = on;
    for (const [r, bits] of x.oObs) {
      if (r.disposed || (exclude && exclude.has(r))) continue;
      if ((flipped && bits & PEND) || (moved && bits & AHEAD)) obsQ.push({ r, H: p });
    }
  }
  function observe(x, bit) {
    if (!curNode || !curRun) return; // (an untracked probe observes nothing)
    anyObs = true;
    const m = (curRun.odeps ||= new Map()); m.set(x, (m.get(x) || 0) | bit); // what this run observes of x
    for (let y = x; y; y = y.opt ? y.src : null) {
      if (!y.oObs) y.oObs = new Map();
      if (!y.oObs.size) { y.obsOn = !!pendingOf(y); y.obsA = aheadOf(y); } // nobody was told while nobody listened
      y.oObs.set(curNode, (y.oObs.get(curNode) || 0) | bit); stats.obsSubs = (stats.obsSubs || 0) + 1;
    }
  }
  // A reader's subscriptions live as long as one of its runs (the screen's or a waiting one) still observes, and
  // carry exactly the kinds those runs observe: a run that stops calling isPending(x) but still calls latest(x)
  // keeps only the latest subscription.
  function unobserve(n, old, replacement) {
    if (!old) return;
    let keep = null;
    const add = m => { if (m) for (const [x, bits] of m) for (let y = x; y; y = y.opt ? y.src : null) (keep ||= new Map()).set(y, (keep.get(y) || 0) | bits); };
    if (!n.disposed) { add(n.odeps); if (n.w && !n.w.dead) add(n.w.odeps); if (n.t && !n.t.dead) add(n.t.odeps); if (replacement) add(replacement.odeps); }
    for (const x of old.keys()) for (let y = x; y; y = y.opt ? y.src : null) if (y.oObs) {
      const bits = keep ? keep.get(y) : 0;
      if (!bits) y.oObs.delete(n); else if (y.oObs.get(n) !== bits) y.oObs.set(n, bits);
    }
  }
  function probe(arg) {
    if (arg.node) return [arg.node];
    const p = probing, r = curRun; probing = []; curRun = null;
    try { arg(); } catch (e) { if (!(e instanceof NotReady)) throw e; }
    const out = probing; probing = p; curRun = r; return out;
  }
  function isPending(arg) {
    const C = ses ? root(ses.C) : null;
    let res = false;
    for (const x of probe(arg)) {
      observe(x, PEND);
      // F-9: a node without a committed value has no verdict. Inside an owner isPending of it does what the read does
      // (a first load suspends the reader, which then runs at the commit); unowned it is false (D-24).
      if (x.kind === MEMO && !x.hasValue) { if (curNode && curRun) { const r = C && runIn(x, C); if (!(r && r.state === OK)) read(x); } continue; } // (answered in this pass's world: the reader is shown with it, and does not come to depend on it)
      const H = pendingOf(x);
      // A request this change itself has out is outstanding in its own world too (F-9): the reader is told so and does
      // not need the answer to be shown. Only a read of the value makes the request required for publication (F-2).
      if (C && C.kind !== "obs" && curNode && x.sm === sEpoch && x.ss) update(x); // asked of what this pass has already changed
      const own = C && C.kind !== "obs" && x.kind === MEMO && !x.opt ? runIn(x, C) : null;
      if (own && own.state !== OK && !own.quiet && same(own.change, C)) res = true;
      else if (H && !(C && ahead(H, C))) res = true;
      else if (H && curRun && curRun.pre !== undefined) (curRun.pre ||= new Set()).add(x); // "not pending" in this change's own world presumes x's answer is shown with it
    }
    return res;
  }
  let latestDepth = 0;
  function latest(arg) {
    if (!arg.node) { latestDepth++; try { return arg(); } finally { latestDepth--; } } // a function: every read inside it reads ahead
    return latestOf(arg.node);
  }
  function latestOf(x) {
    observe(x, AHEAD);
    const C = ses ? root(ses.C) : null;
    if (C && !(C.kind === "obs")) return read(x);
    if (x.wc) { const H = root(x.wc); if (!H.done && H.writes.has(x)) return H.writes.get(x); }
    if (x.w && !x.w.dead && (x.w.state === OK || x.w.quiet)) return x.w.value;
    if (curRun) track(x);
    return valueIn(x, null, false);
  }

  // ---------------------------------------------------------------- sessions
  // The pass's marks live on the nodes (one pass at a time): sm = the pass that marked it, ss = CHECK or DIRTY.
  let sEpoch = 0;
  const stOf = n => (n.sm === sEpoch ? n.ss : 0);
  const stSet = (n, v) => { n.sm = sEpoch; n.ss = v; };
  const stDel = n => { if (n.sm === sEpoch) n.ss = 0; };
  function markObservers(x, level) {
    for (let pass = 0; pass < 2; pass++) { const set = pass ? x.wObs : x.sObs; if (set !== EMPTY) for (const o of set) {
      if (o.disposed || !evaluable(o)) continue;
      if (o.w || o.t) { // another state of o exists: which one this change sees, and whether it meets another change here
        if (o.fresh && o.w && !o.w.dead && !same(o.w.change, ses.C) && o.w.deps.has(x) && root(ses.C).kind === "plain" && !screenFirst) {
          // a plain write reaches content that another change is still building: it joins, or waits its turn
          const D = root(o.w.change);
          if (relation(ses.C, D) === "behind") owe(ses.C, o, D); else ses.joins.add(D);
          continue;
        }
        // seen through its guess's run, which does not read x, while the screen's run does: the change takes its turn at o behind the guess
        const r = runIn(o, root(ses.C));
        if (r && !same(r.change, ses.C) && !r.deps.has(x) && obsHas(x, o) && o.kind === MEMO) owe(ses.C, o, r.change);
        if (!inDeps(depsIn(o, root(ses.C)), x)) continue;
      } else if (pass || o.ie === sEpoch) { if (!inDeps(depsIn(o, null), x)) continue; } // (a screen observer's own dependencies contain x by construction)
      const cur = stOf(o);
      if (cur === DIRTY || cur === level) continue;
      stSet(o, level); ses.order.push(o);
      if (!cur) markObservers(o, CHECK);
    } }
  }
  function setDirty(o) {
    if (o.disposed || !evaluable(o)) return;
    const cur = stOf(o);
    if (cur === DIRTY) return;
    stSet(o, DIRTY); ses.order.push(o);
    if (!cur) markObservers(o, CHECK);
  }
  function update(x) {
    const st = stOf(x);
    if (!st || !evaluable(x)) return;
    if (st === CHECK) {
      for (const d of depsIn(x, root(ses.C))) { update(d); if (stOf(x) === DIRTY) break; }
      if (stOf(x) !== DIRTY) { stDel(x); return; }
    } else if (ses.forced.size && ses.forced.has(x)) for (const d of depsIn(x, root(ses.C))) { update(d); if (d.kind === MEMO && d.odeps && !stOf(d) && !runIn(d, root(ses.C)) && deferrable(d)) evalNode(d); } // what a forced node reads is brought up to date first: one evaluation
    if (!ses.lateOK && !ses.forced.has(x)) {
      if (deferrable(x)) return; // stays DIRTY, handled at the end of the session
      // a reader of such a node waits with it: evaluated now it would pair this change's values with the screen's
      // verdict, a question that belongs to neither world (S-51)
      if (anyObs) { const C = root(ses.C); for (const d of depsIn(x, C)) if (d.odeps && d.ie !== sEpoch && !(d.w && !d.w.dead && same(d.w.change, C)) && deferrable(d)) return; }
    }
    stDel(x);
    evalNode(x);
  }
  // a node whose screen run observes the very change being propagated
  function deferrable(n) {
    if (!n.odeps || root(ses.C).kind === "obs") return false;
    const C = root(ses.C);
    for (const x of n.odeps.keys()) { if (C.writes.has(x)) return true; const r = x.w; if (r && same(r.change, C)) return true; }
    return false;
  }
  // Does the screen's run of o have to be evaluated again because of what it observes? Only if a pending state it
  // observes flipped since it was told, or a value it reads ahead moved in this pass.
  // (asked only for a change that is about to wait: what it writes or re-asks is pending on screen once it is installed)
  const willPend = y => { const C = root(ses.C); return C.writes.has(y) || !!(y.w && !y.w.dead && same(y.w.change, C) && y.hasValue); };
  function needsPass(o) {
    if (!o.odeps || !o.hasValue) return true;
    for (const x of o.odeps.keys()) for (let y = x; y; y = y.opt ? y.src : null) {
      const bits = (y.oObs && y.oObs.get(o)) || 0;
      if (bits & PEND && (!!pendingOf(y) || willPend(y)) !== y.obsOn) return true;
      if (bits & AHEAD && ses.moved.has(y) && (y.kind !== MEMO || y.opt || y.obsA || aheadOf(y))) return true;
    }
    return false;
  }
  function hasWaits(C) {
    if (C.gates.size) return true;
    if (C.mount && !C.writes.size) return false;
    for (const n of C.runs) if (n.w.state !== OK && consumed(n, C, null)) return true;
    for (const n of C.tRuns) if (n.t.state !== OK && consumed(n, C, null)) return true;
    if (C.late) for (const [n, b] of C.late) if (b && !(n.t && !n.t.dead && same(n.t.change, C))) return true;
    return false;
  }
  // F-2, D-3: a change waits for a request only if showing the change would put a render effect on screen that consumes it.
  // A memo no render effect reads holds nothing. (An isPending observation is not consumption.)
  function consumed(n, C, seen) {
    if (n.kind === EFFECT || n.leaf) return true;
    if (seen) { if (seen.has(n)) return false; } else seen = new Set();
    seen.add(n);
    for (const set of [n.wObs, n.sObs]) for (const o of set) {
      if (o.disposed) continue;
      if (!inDeps(depsIn(o, C), n)) continue;
      if (consumed(o, C, seen)) return true;
    }
    return false;
  }
  function ready(C) {
    if (hasWaits(C)) return false;
    return !C.owes || !C.owes.size;
  }
  // Turns are kept on the two changes they are between, so a change unrelated to a turn never looks at it.
  // X.owes: the places where X waits; by.holds: the places where others wait behind it.
  function owe(X, n, by) {
    if (ses && ses.inl) deinline();
    X = root(X); by = root(by);
    if (X.owes) for (const e of X.owes) if (e.n === n) { if (e.by !== by) { e.by.holds.delete(e); e.by = by; (by.holds ||= new Set()).add(e); } return; }
    const e = { X, n, by };
    (X.owes ||= new Set()).add(e); (by.holds ||= new Set()).add(e); owedCount++; stats.turns++;
    trace && trace("turn: change", X.id, "waits at", n.name, "behind", by.id);
  }
  function unowe(e) { if (e.X.owes.delete(e)) owedCount--; e.by.holds.delete(e); }
  function release(by) {
    by = root(by);
    if (!by.holds) return;
    for (const e of [...by.holds]) {
      unowe(e);
      if (!e.X.done && !e.n.disposed) { workOf(e.X).force.add(e.n); settleQ.add(e.X); }
    }
  }

  function dropRun(n, run, replacement) {
    if (!run || run.dead) return;
    trace && trace("drop run of", n.id, "in", root(run.change).id, replacement ? "replaced" : "", new Error().stack.split("\n")[2].trim().slice(0, 60));
    run.dead = true;
    if (!replacement && (run.rw || run.again)) { for (const f of [...(run.rw || EMPTY_A), ...(run.again || EMPTY_A)]) f(n.value); run.rw = run.again = null; }
    if (run.state === PENDING) stats.wasted++;
    const other = n.w === run ? n.t : n.w;
    for (const d of run.deps) if (!(other && !other.dead && other.deps.has(d)) && !(replacement && replacement.deps.has(d))) d.wObs.delete(n);
    if (run.rows) {
      for (const row of run.rows.values()) if (!row.onScreen && !(replacement && replacement.rows && replacement.rows.get(row.key) === row)) disposeRow(row, run.change);
    }
    disposeAll(run.children);
    const C = root(run.change);
    if (n.w === run) { n.w = null; C.runs.delete(n); }
    if (n.t === run) { n.t = null; C.tRuns.delete(n); }
    if (run.odeps) unobserve(n, run.odeps, replacement);
    if (n.disposed && !C.done) settleQ.add(C); // one thing less to wait for
    // a turn waited behind this run: with the run gone, it is taken now
    if (!replacement && C.holds) for (const e of [...C.holds]) if (e.n === n) { unowe(e); if (!e.X.done && !n.disposed) { workOf(e.X).force.add(n); settleQ.add(e.X); } }
  }
  function disposeRow(row, C) {
    disposeAll(row.nodes);
    if (C) root(C).writes.delete(row.idx);
    row.idx.disposed = true; row.dead = true;
  }
  // An effect's callback gets the value shown and the one shown before; a function it returns is its cleanup, run before
  // its next call and at disposal (main's signature, so that no wrapper is needed per effect).
  function callCb(n, v) {
    if (n.cc) { const c = n.cc; n.cc = null; c(); }
    const r = n.cb(v, n.pv); n.pv = v;
    if (typeof r === "function") n.cc = r;
  }
  // disposal unwinds: what was registered last goes first (#3572)
  function disposeAll(list) { for (let i = list.length - 1; i >= 0; i--) dispose(list[i]); }
  function dispose(n) {
    if (n.disposed) return;
    n.disposed = true;
    if (n.kind === undefined) { n.cleanup(); return; } // an onCleanup entry
    if (n.cc) { const c = n.cc; n.cc = null; c(); } // the cleanup its callback returned
    if (n.deps) for (const d of n.deps) obsDel(d, n);
    if (n.odeps) unobserve(n, n.odeps);
    if (n.w) dropRun(n, n.w);
    if (n.t) dropRun(n, n.t);
    if (n.children) disposeAll(n.children);
    if (n.screenRows) for (const row of n.screenRows.values()) disposeRow(row, null);
    effectQueue.delete(n);
  }

  function sameInputs(n, C) {
    for (const d of n.deps) {
      let v;
      try { v = valueIn(d, C, false); } catch (e) { if (e instanceof NotReady) return false; throw e; }
      if (!eq(v, d.value)) return false;
      if (d.kind === MEMO && runIn(d, C) && runIn(d, C).quiet) return false;
    }
    return true;
  }
  const visible = r => (r.state === OK || r.quiet ? r.value : NotReady);

  const ADOPT = typeof process !== "undefined" && !!process.env.ADOPT;
  const peek = (d, C) => { try { return valueIn(d, root(C), false); } catch (e) { if (e instanceof NotReady) return NotReady; throw e; } };
  function park(n, held, D) {
    if (ADOPT && held.state === PENDING && held.flight && !held.quiet && !held.children.length) {
      n.parked = { D, p: held.flight, deps: held.dk, vals: held.dv, odeps: held.odeps, pre: held.pre };
      (D.parked ||= new Set()).add(n); stats.parked = (stats.parked || 0) + 1;
    }
  }
  function evalNode(n) {
    let C = root(ses.C);
    let existing = runIn(n, C);
    if (existing && !same(existing.change, C)) existing = null; // a guess ahead of C holds it
    const forced = ses.forced.has(n);
    let toT = false;
    const held = n.w && !n.w.dead && !same(n.w.change, C) ? n.w : null;
    if (held) {
      const D = root(held.change), rel = relation(C, D);
      if (rel === "behind") { owe(C, n, D); return; }
      if (ses.tentative || n.leaf) {
        // one waiting run and one attempt beside it: an attempt another change left here goes (that change evaluates at its commit)
        if (n.t && !n.t.dead && !same(n.t.change, C) && !same(n.t.change, D)) { const E = root(n.t.change); if (E.kind === "plain") demote(E, n); else { merge(C, E); C = root(ses.C); existing = runIn(n, C); } }
        toT = true; ses.hasT = true;
      } // a render effect's compute tries the screen first (D-3, S-12 effect arm)
      else if (rel === "front") {
        // DEMONSTRATION, off by default (ADOPT=1). The displaced run is not kept. What is kept is its outstanding request
        // and what it had read: one record per node, no value slot, invisible to every reader, gone with its change.
        park(n, held, D);
        dropRun(n, held); owe(D, n, C);
      }
      else { merge(C, D); C = root(ses.C); if (!forced && !stOf(n)) { setDirty(n); } stDel(n); existing = runIn(n, C); }
    }
    if (n.opt && n.guess && authority(n, C)) {
      const K = root(ses.C), r = forced ? runIn(n, K) : null; // the guess stands: a rollback of an older guess that this change still carries is gone
      if (r && !r.dead && same(r.change, K) && !K.writes.has(n)) { dropRun(n, r); ses.moved.add(n); markObservers(n, DIRTY); }
      return;
    }
    if (n.opt && !n.guess && n.wc) { // a confirmed guess that has not shown yet still holds the value
      const H = root(n.wc);
      if (!H.done && H.writes.has(n) && ahead(H, root(ses.C))) {
        let a = NotReady;
        try { update(n.src); a = valueIn(n.src, root(ses.C), false); } catch (e) { if (!(e instanceof NotReady)) throw e; }
        if (a === NotReady || eqn(n, a, H.writes.get(n))) return;
        H.writes.delete(n); n.wc = null; workOf(H).changed.add(n); settleQ.add(H);
      }
    }
    C = root(ses.C);
    existing = runIn(n, C); if (existing && !same(existing.change, C)) existing = null;
    if (existing && !forced && n.hasValue && !n.stale && n.deps && !n.odeps && !n.isList && !n.opt && sameInputs(n, C)) { // not a guessed slot: its screen value may be a write
      // the world no longer differs from the screen here: no waiting run is needed
      const differed = !eq(visible(existing), n.value);
      dropRun(n, existing);
      if (differed) markObservers(n, DIRTY);
      ses.touched.add(n);
      return;
    }
    if (ADOPT && n.parked) { // the change comes back to the node: if nothing it had read has changed, the request it sent is still its question
      const pk = n.parked; n.parked = null; if (pk.D.parked) pk.D.parked.delete(n);
      if (!existing && root(pk.D) === C && pk.deps.every((d, i) => Object.is(peek(d, C), pk.vals[i]))) {
        const run = { node: n, change: C, deps: new Set(pk.deps), da: null, ci: 0, odeps: pk.odeps, pre: pk.pre, children: [], state: PENDING, value: undefined, q: 0, quiet: false, dead: false, rows: null, flight: pk.p };
        if (pk.odeps) for (const [x, bits] of pk.odeps) for (let y = x; y; y = y.opt ? y.src : null) { if (!y.oObs) y.oObs = new Map(); y.oObs.set(n, (y.oObs.get(n) || 0) | bits); }
        stats.runs++; stats.adopted = (stats.adopted || 0) + 1;
        pk.p.then(x => land(run, x));
        install(n, run, null, false, false);
        return;
      }
    }
    const refreshing = ses.refresh.has(n);
    // Inline results: while a plain change's first pass has met nothing that waits, a result that is a plain value stays
    // on the node (nv, ndeps, nkids) and the evaluation borrows its run from a pool. The run becomes a real one only
    // if the evaluation asks, waits or observes. See deinline() and publish().
    const light = ses.inl !== null && !existing && !toT && !forced && !refreshing && !n.w && !n.t && !n.opt && !n.isList && !n.stale && !(n.oObs && n.oObs.size);
    const depth = pdepth++;
    let run = light ? pool[depth] : null;
    if (run) { run.node = n; run.change = C; run.pre = null; }
    else { run = { node: n, change: C, deps: new Set(), da: null, ci: 0, odeps: null, pre: null, children: [], state: OK, value: undefined, q: 0, quiet: false, dead: false, rows: null }; if (light) pool[depth] = run; }
    if (light && n.deps) { run.da = n.deps; run.ci = 0; }
    stats.evals++; trace && trace("eval", (n.name || "") + "#" + n.id + (n.opt ? "(opt)" : n.isList ? "(list)" : ""), "in", C.id, C.kind, forced ? "forced" : "", refreshing ? "refresh" : "");
    const pn = curNode, pr = curRun, po = owner;
    curNode = n; curRun = run; owner = run.children;
    let v, err = null;
    try { v = n.fn(n.value, run); } catch (e) { if (e instanceof NotReady) err = e; else throw e; } finally { curNode = pn; curRun = pr; owner = po; pdepth = depth; }
    if (light) {
      if (ses.inl !== null && !err && !run.odeps && !run.pre && !(v && typeof v.then === "function")) { // a plain value: it stays on the node
        if (n.ie === sEpoch && n.nkids) disposeAll(n.nkids); // evaluated twice in this pass: the first content goes
        else if (n.ie !== sEpoch) ses.inl.push(n);
        n.ie = sEpoch;
        if (sameDeps(run, n.deps)) n.ndeps = null; else { n.ndeps = toArr(run.deps); run.deps.clear(); }
        if (run.children.length) { n.nkids = run.children; run.children = []; } else n.nkids = null;
        const changed = !n.hasValue || !eqn(n, n.value, v);
        n.ic = changed; n.nv = v;
        if (changed) markObservers(n, DIRTY);
        return;
      }
      pool[depth] = null; // it needs a run of its own after all: the borrowed one is it
      if (run.da) { const da = run.da; run.da = null; for (let k = 0; k < run.ci; k++) run.deps.add(da[k]); }
      if (n.ie === sEpoch) uninline(n);
    }
    stats.runs++;
    settle(n, run, v, err, existing, refreshing);
    install(n, run, existing, toT, refreshing);
  }
  const pool = []; let pdepth = 0;
  function uninline(n) { if (n.nkids) disposeAll(n.nkids); n.ie = 0; n.nv = undefined; n.ndeps = n.nkids = null; }
  // The pass has met something that waits: what stayed on the nodes becomes runs of the change, and the pass goes on as before.
  function deinline() {
    const list = ses && ses.inl;
    if (!list) return;
    ses.inl = null;
    const C = root(ses.C);
    for (const n of list) {
      if (n.ie !== sEpoch) continue;
      const run = { node: n, change: C, deps: new Set(n.ndeps || n.deps), da: null, ci: 0, odeps: null, pre: null, children: n.nkids || [], state: OK, value: n.ic ? n.nv : n.value, q: ++qCounter, quiet: false, dead: false, rows: null };
      n.ie = 0; n.nv = undefined; n.ndeps = n.nkids = null;
      stats.runs++;
      if (n.disposed) { disposeAll(run.children); continue; }
      n.w = run; C.runs.add(n);
      for (const d of run.deps) (d.wObs === EMPTY ? (d.wObs = new Set()) : d.wObs).add(n);
      ses.touched.add(n); if (n.ic) ses.moved.add(n);
    }
  }
  // what an evaluation produced: a value, a request, or nothing yet
  function settle(n, run, v, err, existing, refreshing) {
    if (n.rw || (existing && (existing.rw || existing.again))) { // whoever waits for a refresh of n waits for this evaluation's answer
      run.rw = [...(n.rw || EMPTY_A), ...((existing && existing.rw) || EMPTY_A), ...((existing && existing.again) || EMPTY_A)];
      n.rw = null; if (existing) existing.rw = existing.again = null;
    }
    if (err) { run.state = BLOCKED; run.blocker = err.node; }
    else if (v && typeof v.then === "function") {
      run.state = PENDING;
      if (refreshing && (existing ? existing.state === OK || existing.quiet : n.hasValue)) { run.quiet = true; run.value = existing ? existing.value : n.value; }
      if (ADOPT) { run.flight = v; if (run.da) { const da = run.da; run.da = null; for (let k = 0; k < run.ci; k++) run.deps.add(da[k]); } run.dk = [...run.deps]; run.dv = run.dk.map(d => peek(d, ses.C)); }
      v.then(x => land(run, x));
    } else run.value = v;
  }
  // the run takes its place in the pass's change
  function install(n, run, existing, toT, refreshing) {
    const C = root(ses.C); run.change = C;
    run.q = refreshing ? (existing ? existing.q : n.q) : ++qCounter;
    const before = existing ? visible(existing) : n.hasValue ? n.value : NotReady;
    if (existing) dropRun(n, existing, run);
    if (toT && n.w && !n.w.dead && !same(n.w.change, C)) { if (n.t) dropRun(n, n.t, run); n.t = run; C.tRuns.add(n); }
    else { n.w = run; C.runs.add(n); if (C.late && C.late.delete(n) && n.late) n.late.delete(C); }
    for (const d of run.deps) (d.wObs === EMPTY ? (d.wObs = new Set()) : d.wObs).add(n);
    if (!eqn(n, before, visible(run))) { ses.moved.add(n); markObservers(n, DIRTY); }
    ses.touched.add(n);
  }

  const awaiting = new Set(); // guessed values whose actions ended while a re-ask was out
  function inFlight(x, C) {
    const r = runIn(x, C);
    if (r && r.state === PENDING) return true;
    for (const d of depsIn(x, C)) if (d.kind === MEMO && !d.opt && inFlight(d, C)) return true;
    return false;
  }
  // The authority of a guessed value answered or changed. Returns true when n needs no run.
  function authority(n, C) {
    const g = n.guess;
    const allEnded = [...g.acts].every(a => a.ended);
    const A = root([...g.acts][0].A);
    const srcRun = runIn(n.src, C);
    const srcQ = srcRun ? srcRun.q : n.src.q;
    const newQuestion = g.q !== undefined && srcQ !== g.q && !allEnded;
    trace && trace("authority", (n.name || "") + "#" + n.id, { allEnded, srcState: srcRun && srcRun.state, srcQ, gq: g.q, world: C.id });
    let a;
    if (!newQuestion && inFlight(n.src, C)) { if (allEnded) awaiting.add(n); return true; } // something authoritative is in flight (D-35)
    awaiting.delete(n);
    try { update(n.src); a = valueIn(n.src, C, false); }
    catch (e) {
      if (!(e instanceof NotReady)) throw e;
      if (newQuestion && C !== A && !A.done) merge(C, A);
      return true;
    }
    const was = n.src.hasValue ? n.src.value : NotReady; // what the screen holds beneath the guess
    if (newQuestion) { // held with the guess's hold if it alters what the guess sits on (D-33, S-44)
      if (!eqn(n, a, was) && C !== A && !A.done) merge(C, A);
      return true;
    }
    if (g.q === undefined && !allEnded) return true;
    n.guess = null;
    for (const act of g.acts) act.guesses.delete(n);
    if (eqn(n, a, g.value)) { // silent (D-34)
      trace && trace("confirm", n.name);
      const r = runIn(n, C); // unless this change still carries an older derivation of the slot (a rollback of an earlier guess)
      if (r && same(r.change, C) && (r.state !== OK || !eqn(n, r.value, a))) { ses.forced.add(n); return false; }
      return true;
    }
    const G = root(g.G);
    if (!G.done && G.writes.has(n) && !g.shown) { // never shown: void
      G.writes.delete(n); if (n.wc && same(n.wc, G)) n.wc = null;
      workOf(G).changed.add(n); settleQ.add(G); stats.voided++;
      trace && trace("void", n.name);
    }
    if (C !== A && !A.done) merge(C, A);
    ses.forced.add(n);
    return false; // evaluate n as a plain derivation of its authority, as the hold's work
  }

  function merge(C, D) {
    C = root(C); D = root(D);
    if (C === D) return C;
    if (ses && ses.inl) deinline();
    stats.merges++;
    trace && trace("merge", C.id, D.id);
    const cross = [];
    for (const [X, Y] of [[C, D], [D, C]]) {
      const xs = [...X.writes.keys(), ...X.runs];
      for (const n of X.tRuns) if (!(n.w && !n.w.dead && root(n.w.change) === Y)) xs.push(n); // an attempt beside Y's own run is dropped below
      for (const x of xs) for (const set of [x.sObs, x.wObs]) for (const o of set) {
        if (!evaluable(o) || o.disposed) continue;
        if (X === D && C.writes.has(x)) continue; // C's own write wins: its runs already saw it
        const both = o.w && !o.w.dead && o.t && !o.t.dead && (root(o.w.change) === X || root(o.w.change) === Y); // o.t is dropped below
        for (const r of both ? [o.w] : [o.w, o.t]) if (r && !r.dead && root(r.change) === Y && r.deps.has(x)) cross.push(o);
      }
      // a run of Y that observed X's work as pending now belongs to the same change: what it observed is its own
      for (const x of xs) if (x.oObs) for (const o of x.oObs.keys()) {
        if (o.disposed) continue;
        for (const r of [o.w, o.t]) if (r && !r.dead && root(r.change) === Y && r.odeps && r.odeps.has(x)) cross.push(o);
      }
    }
    // D joins C
    D.up = C; live.delete(D);
    for (const [k, side] of [["owes", "X"], ["holds", "by"]]) if (D[k]) { for (const e of D[k]) { e[side] = C; (C[k] ||= new Set()).add(e); } D[k] = null; }
    const selfTurns = [];
    if (C.owes) for (const e of [...C.owes]) if (e.by === C) { unowe(e); selfTurns.push(e.n); } // a turn inside one change is no turn
    for (const [k, v] of D.writes) if (!C.writes.has(k)) C.writes.set(k, v);
    for (const n of D.runs) C.runs.add(n);
    for (const n of D.tRuns) C.tRuns.add(n);
    for (const g of D.gates) C.gates.add(g);
    for (const a of D.acts) C.acts.add(a);
    if (D.after) { (C.after ||= []).push(...D.after); D.after = null; }
    if (D.late) { for (const [n, b] of D.late) { (C.late ||= new Map()).set(n, b || !!C.late.get(n)); if (n.late) { n.late.delete(D); n.late.add(C); } } if (lateBlocked.delete(D)) lateBlocked.add(C); D.late = null; }
    if (D.parked) { for (const n of D.parked) { n.parked.D = C; (C.parked ||= new Set()).add(n); } D.parked = null; }
    if (D.atEnd) { for (const n of D.atEnd) (C.atEnd ||= new Set()).add(n); D.atEnd = null; }
    if (C.kind !== D.kind) C.kind = C.kind === "guess" || D.kind === "guess" ? "guess" : "plain";
    C.installed = C.installed || D.installed;
    C.newEffects.push(...D.newEffects);
    if (D.obs && !D.obs.done && D.obs !== C.obs) {
      const O = D.obs;
      if (!C.obs || C.obs.done) { C.obs = O; O.of = C; }
      else if (!O.installed) { // not started: its readers are queued and will run in the merged change's observation, so turns behind it wait there
        if (O.holds) { for (const e of O.holds) { e.by = C.obs; (C.obs.holds ||= new Set()).add(e); } O.holds = null; }
        O.done = true;
      } else O.of = C;
    }
    const wd = work.get(D);
    if (wd) { work.delete(D); const wc = workOf(C); for (const k of ["changed", "force", "refresh"]) for (const x of wd[k]) wc[k].add(x); }
    settleQ.delete(D); settleQ.add(C);
    // a node that now has two runs in one change keeps the established one; the attempt beside it is dropped.
    // It is evaluated again only if one of its own inputs differs in the merged change (the cross list above).
    for (const n of [...C.tRuns]) if (n.w && same(n.w.change, C)) {
      const t = n.t, w = n.w;
      n.t = null; C.tRuns.delete(n); dropRun(n, t, w);
      for (const d of t.deps) if (!w.deps.has(d) && (C.writes.has(d) || runIn(d, C))) { cross.push(n); break; }
    }
    for (const n of selfTurns) if (!n.disposed) cross.push(n);
    if (ses && same(ses.C, C)) { ses.C = C; for (const o of cross) setDirty(o); }
    else { const w = workOf(C); for (const o of cross) w.force.add(o); }
    return C;
  }

  function sessWrite(sig, v) {
    const C = root(ses.C);
    const cur = valueIn(sig, C, false);
    if (eq(cur, v)) return;
    if (eq(sig.value, v)) { C.writes.delete(sig); if (sig.wc && same(sig.wc, C)) sig.wc = null; }
    else { C.writes.set(sig, v); sig.wc = C; }
    ses.moved.add(sig); markObservers(sig, DIRTY);
  }

  function runSession(C0, w, tentative, body) {
    const prev = ses;
    ses = newSession(C0, tentative);
    try {
      if (body) body();
      if (w) {
        for (const n of w.refresh) { ses.refresh.add(n); ses.forced.add(n); setDirty(n); }
        for (const n of w.force) { ses.forced.add(n); setDirty(n); }
        { const L = root(ses.C).late; if (L) for (const n of L.keys()) if (!n.disposed) { ses.forced.add(n); setDirty(n); } }
        for (const x of w.changed) { ses.moved.add(x); markObservers(x, DIRTY); }
      }
      return drain();
    } finally { ses = prev; if (!prev) { S.C = null; S.inlA.length = 0; S.order.length = 0; if (S.touched.size) S.touched.clear(); if (S.moved.size) S.moved.clear(); if (S.forced.size) S.forced.clear(); } } // (a finished pass keeps nothing alive)
  }
  // one pass at a time: one session object, reused
  const S = { C: null, inl: null, inlA: [], oi: 0, order: [], joins: new Set(), wj: null, touched: new Set(), moved: new Set(), tentative: false, forced: new Set(), refresh: new Set(), lateOK: false, hasT: false };
  function newSession(C0, tentative) {
    sEpoch++;
    const C = root(C0);
    S.C = C; S.oi = 0; S.order.length = 0; S.inlA.length = 0; S.tentative = tentative; S.lateOK = false; S.hasT = false;
    S.inl = fastPath && !tentative && C.kind === "plain" && !C.installed && !C.gates.size ? S.inlA : null;
    S.wj = null; if (S.joins.size) S.joins.clear(); if (S.touched.size) S.touched.clear(); if (S.moved.size) S.moved.clear(); if (S.forced.size) S.forced.clear(); if (S.refresh.size) S.refresh.clear();
    return S;
  }
  function drain() {
    {
      for (;;) {
        while (ses.oi < ses.order.length) { const o = ses.order[ses.oi++]; if (stOf(o) && !o.disposed) update(o); }
        // nodes that observe this change go last (S-51): behind the screen if the change waits anyway
        let late = EMPTY_A;
        for (const o of ses.order) if (stOf(o) === DIRTY && !o.disposed) { if (late === EMPTY_A) late = []; if (!late.includes(o)) late.push(o); }
        ses.order.length = 0; ses.oi = 0;
        if (late.length) {
          const C = root(ses.C);
          if (hasWaits(C)) {
            for (const o of late) {
              if (!needsPass(o)) { ses.forced.add(o); update(o); continue; } // the screen already observed this: no pass, no turn
              stDel(o); owe(C, o, obsFor(C)); obsQ.push({ r: o, H: C });
            }
          } else { ses.lateOK = true; for (const o of late) update(o); ses.lateOK = false; }
          continue;
        }
        if (ses.wj) {
          const wj = ses.wj; ses.wj = null;
          for (const [n, H0] of wj) {
            const H = root(H0); if (H.done || same(H, ses.C)) continue;
            const r = runIn(n, root(ses.C)); let observes = false;
            if (r && r.odeps) for (const x of r.odeps.keys()) if (H.writes.has(x)) { observes = true; break; }
            if (!observes) ses.joins.add(H);
          }
        }
        if (ses.joins.size) { for (const H of ses.joins) if (!same(H, ses.C)) merge(ses.C, H); ses.joins.clear(); ses.C = root(ses.C); continue; }
        if ((ses.tentative || ses.hasT) && !ready(root(ses.C))) { ses.tentative = false; ses.hasT = false; resolveContests(); continue; }
        break;
      }
      const C = root(ses.C);
      let inl = ses.inl;
      if (inl && (C.runs.size || C.tRuns.size || C.gates.size || (C.owes && C.owes.size) || ses.tentative)) { deinline(); inl = null; }
      if (inl) publish(C, inl); // nothing waits: shown at once, straight from the nodes
      else if (ses.tentative) publish(C);
      else {
        C.installed = true; settleQ.add(C); if (C.runs.size || C.tRuns.size || C.writes.size) live.add(C);
        if (C.kind !== "obs") { for (const x of ses.touched) obsTouch(x, null, ses.moved.has(x)); for (const x of C.writes.keys()) obsTouch(x, null, ses.moved.has(x)); }
      }
      return C;
    }
  }
  const LEAF_MERGE = typeof process !== "undefined" && !!process.env.LEAF_MERGE;
  function resolveContests() {
    if (ses.inl) deinline();
    let C = root(ses.C);
    for (const n of [...C.tRuns]) {
      const t = n.t;
      if (!n.w || n.w.dead) { n.t = null; C.tRuns.delete(n); n.w = t; C.runs.add(n); continue; }
      const D = root(n.w.change), rel = same(D, C) ? "same" : relation(C, D);
      if (rel === "behind") { dropRun(n, t); owe(C, n, D); continue; }
      if (rel === "front") {
        for (const o of n.wObs) if (o.w && same(o.w.change, D) && o.w.deps.has(n)) workOf(D).force.add(o);
        park(n, n.w, D);
        dropRun(n, n.w, t); owe(D, n, C);
        n.t = null; C.tRuns.delete(n); n.w = t; C.runs.add(n);
        continue;
      }
      // Two independent changes at one render effect do not become one (D-3, D-9: a render effect's existence entangles
      // nothing). The one that came second tries the effect beside the first's waiting run: if it is ready it shows
      // now; if it waits, trySettle drops the attempt and the effect is evaluated when it publishes.
      if (n.leaf && !LEAF_MERGE && C.kind === "plain" && D.kind === "plain") continue;
      C = merge(C, D); ses.C = C;
    }
  }

  function obsFor(H) {
    H = root(H);
    if (!H.obs || H.obs.done) { H.obs = mkChange("obs"); H.obs.of = H; }
    return H.obs;
  }
  const shows = H => H.writes.size > 0 || H.gates.size > 0 || hasWaits(H);
  function runObs() {
    const items = obsQ.splice(0);
    const byH = new Map();
    for (const { r, H } of items) {
      if (r.disposed) continue;
      const k = H && !root(H).done ? root(H) : null;
      if (!byH.has(k)) byH.set(k, new Set());
      byH.get(k).add(r);
    }
    for (const [H, readers] of byH) {
      const F = H ? obsFor(H) : mkChange("obs");
      const memos = [...readers].filter(r => r.kind === MEMO), effects = [...readers].filter(r => r.kind === EFFECT);
      F.newEffects.push(...effects);
      // What the observation leads to on screen (a request asked with "pending", say) is the screen's. What the observed
      // change itself will show there is still the change's to derive: it takes its turn at the reader behind the
      // observation, and is ready only when that derivation is (F-1, F-2). The observation never invalidates the change.
      // (Where the change already has its own derivation of the reader, there is nothing more for it to derive.)
      // (Only a change that will show something: a request nothing on screen consumes is not shown with anything, so
      // there is no frame for "not pending" to be part of; the reader learns of it after, as before.)
      // While an action still holds the change it cannot be shown anyway: it takes these turns when the action ends,
      // so its question is asked once, of the world that lands (#4778).
      if (H && TURN_AT_OBSERVER && shows(H)) for (const m of memos) if (!(m.w && !m.w.dead && same(m.w.change, H)) && !(m.t && !m.t.dead && same(m.t.change, H))) { if (H.gates.size) (H.atEnd ||= new Set()).add(m); else owe(H, m, F); }
      if (F.installed) { for (const m of memos) workOf(F).force.add(m); settleQ.add(F); }
      else runSession(F, { changed: EMPTY, force: new Set(memos), refresh: EMPTY }, true);
    }
  }

  // ---------------------------------------------------------------- showing
  function publish(C, inl) {
    C = root(C);
    if (C.done) return;
    C.done = true; stats.published++; live.delete(C); lateDone(C);
    if (C.parked) { for (const n of C.parked) n.parked = null; C.parked = null; }
    trace && trace("publish", C.id, C.kind, [...C.writes].map(([k, v]) => `${k.name}#${k.id}${k.disposed ? "(disposed)" : ""}=${JSON.stringify(v)}`).join(" "));
    const changed = []; let shown = null, lost = null; // (observers of what this publishes: collected only where there are any)
    for (const [sig, v] of C.writes) {
      if (sig.disposed) continue;
      if (sig.wc && same(sig.wc, C)) sig.wc = null;
      if (sig.guess && same(sig.guess.G, C)) sig.guess.shown = true;
      if (sig.oObs && sig.oObs.size) (lost ||= []).push(sig);
      if (!eq(sig.value, v) || !sig.hasValue) {
        sig.value = v; sig.hasValue = true; changed.push(sig);
        // another change holds a run of this slot: what it derives now differs from the screen for the slot's readers
        // A newer guess on the slot also supersedes an older derivation of its authority that still waits there.
        for (const r of [sig.w, sig.t]) if (r && !r.dead && !same(r.change, C)) { const D = root(r.change); if (sig.opt) dropRun(sig, r); workOf(D).changed.add(sig); settleQ.add(D); }
      }
    }
    const rule3 = []; let rest = null;
    // What this change derived at an observer of a request that is still out ("not pending any more", and whatever was
    // derived from that) is true only when that request is shown: it carries on with the request.
    // The presumption is recorded on the run when it is evaluated (isPending marks it, readers inherit it), so nothing is searched for here.
    const out = y => { const r = (y.w && !y.w.dead && same(y.w.change, C) && y.w) || (y.t && !y.t.dead && same(y.t.change, C) && y.t); return !!r && r.state !== OK && !C.writes.has(y); };
    const presumes = r => { if (r.pre === null) return false; for (const x of r.pre) for (let y = x; y; y = y.opt ? y.src : null) if (out(y)) return true; return false; };
    if (C.runs.size || C.tRuns.size) for (const [set, slot] of [[C.runs, "w"], [C.tRuns, "t"]]) for (const n of set) {
      const r = n[slot];
      if (r && !r.dead && !n.disposed && (r.state !== OK || presumes(r)) && !C.writes.has(n)) { // nothing on screen consumes it: it carries on by itself
        if (!rest) { rest = mkChange("plain"); rest.installed = true; live.add(rest); }
        n.stale = true; r.change = rest; if (slot === "t") { if (n.w && !n.w.dead) { const D = root(n.w.change); dropRun(n, n.w, r); if (D !== C && !D.done) (rest.after ||= []).push([D, n]); } n.t = null; n.w = r; } rest.runs.add(n); // (a change that waited here derives the node again once the request that carries on has shown)
        continue;
      }
      n[slot] = null;
      if (n.late && slot === "w") lateRetry(C, n); // the waiting place is free: one of those that wait to evaluate n may prepare there
      if (slot === "w" && n.t && !n.t.dead) { const D = root(n.t.change); n.w = n.t; n.t = null; D.tRuns.delete(n); D.runs.add(n); } // another change's attempt beside it is now the one waiting run
      if (n.disposed || !r || r.dead) continue;
      if (C.writes.has(n)) { r.dead = true; disposeAll(r.children); continue; } // a guess on the node outranks a derivation of its authority
      (shown ||= new Set()).add(n); (lost ||= []).push(n);
      if (n.children) disposeAll(n.children);
      if (n.deps) for (const d of n.deps) if (!r.deps.has(d)) obsDel(d, n);
      const other = n.w && !n.w.dead ? n.w : null;
      for (const d of r.deps) {
        // a dependency the screen gains on something another change is changing: that change covers it
        if (!obsHas(d, n)) for (const D0 of [d.wc, d.w && d.w.change, d.t && d.t.change]) {
          const D = D0 && root(D0);
          if (D && D !== C && !D.done && !(other && root(other.change) === D)) { workOf(D).force.add(n); settleQ.add(D); }
        }
        obsAdd(d, n); if (!(other && other.deps.has(d))) d.wObs.delete(n);
      }
      if (n.isList) {
        for (const [k, row] of n.screenRows) if (r.rows.get(k) !== row) disposeRow(row, null);
        for (const row of r.rows.values()) row.onScreen = true;
        n.screenRows = r.rows;
      }
      if (n.stale) { n.stale = false; for (const o of n.wObs) for (const q of [o.w, o.t]) if (q && !q.dead && q.state === BLOCKED && q.blocker === n) { const D = root(q.change); if (D !== C && !D.done) { workOf(D).force.add(o); settleQ.add(D); } } }
      const oldObs = n.odeps;
      n.deps = toArr(r.deps); n.odeps = r.odeps; n.children = r.children; n.q = r.q; n.fresh = false;
      if (oldObs) unobserve(n, oldObs);
      if (n.kind === EFFECT) { n.value = r.value; n.hasValue = true; n.pendingCb = true; effectQueue.add(n); continue; }
      if (!n.hasValue || !eqn(n, n.value, r.value)) { n.value = r.value; n.hasValue = true; changed.push(n); if (other) rule3.push(n); if (n.cb) { n.pendingCb = true; effectQueue.add(n); } }
    }
    C.runs.clear(); C.tRuns.clear();
    if (inl) for (const n of inl) { // results that stayed on their nodes
      if (n.ie !== sEpoch) continue;
      n.ie = 0;
      if (n.disposed) { if (n.nkids) disposeAll(n.nkids); n.nv = undefined; n.ndeps = n.nkids = null; continue; }
      if (n.children) disposeAll(n.children);
      n.children = n.nkids; n.nkids = null;
      const nd = n.ndeps;
      if (nd) {
        if (n.deps) { const big = nd.length > 16 ? new Set(nd) : nd; for (const d of n.deps) if (!inDeps(big, d)) obsDel(d, n); }
        for (const d of nd) {
          if ((d.wc || d.w || d.t) && !obsHas(d, n)) for (const D0 of [d.wc, d.w && d.w.change, d.t && d.t.change]) { const D = D0 && root(D0); if (D && D !== C && !D.done) { workOf(D).force.add(n); settleQ.add(D); } }
          obsAdd(d, n);
        }
        n.deps = nd; n.ndeps = null;
      }
      n.q = ++qCounter; n.fresh = false;
      if (n.odeps) { const o = n.odeps; n.odeps = null; unobserve(n, o); } // this evaluation observed nothing
      if (n.kind === EFFECT) { n.value = n.nv; n.hasValue = true; n.pendingCb = true; effectQueue.add(n); }
      else if (n.ic) { n.value = n.nv; n.hasValue = true; if (n.cb) { n.pendingCb = true; effectQueue.add(n); } if (n.sObs !== EMPTY || n.wObs.size) changed.push(n); }
      n.nv = undefined;
    }
    for (const x of changed) {
      for (const o of x.sObs) if (o.kind === EFFECT && !o.disposed) effectQueue.add(o);
      // other changes that read x from the screen re-derive
      for (const o of x.wObs) for (const r of [o.w, o.t]) {
        if (!r || r.dead || !r.deps.has(x)) continue;
        const D = root(r.change);
        if (D.done || D === rest || D.writes.has(x) || runIn(x, D)) continue; // (what carries on was computed from these values)
        workOf(D).changed.add(x); settleQ.add(D);
      }
    }
    // rule 3: a waiting run derives from the screen's value of its own node
    for (const n of rule3) {
      if (!n.w || n.w.dead) continue; // its waiting run was dropped while the others were handled
      const D = root(n.w.change);
      if (C.kind === "obs" && C.of && root(C.of) === D) continue; // a change does not depend on observations of itself
      workOf(D).force.add(n); settleQ.add(D);
    }
    if (lateBlocked.size) lateRetry(C, null);
    if (C.after) { for (const [D0, n] of C.after) { const D = root(D0); if (!D.done && D !== C && !n.disposed) { workOf(D).force.add(n); settleQ.add(D); } } C.after = null; }
    for (const e of C.newEffects) if (!e.disposed) effectQueue.add(e);
    if (C.obs && !C.obs.done) dropChange(C.obs);
    if (lost && (C.kind !== "obs" || !C.of)) for (const x of lost) obsTouch(x, shown);
    if (rest) for (const n of rest.runs) if (n.hasValue && n.oObs && n.oObs.size) { n.obsOn = false; obsTouch(n, null, false); } // still pending, now for the change that carries on
    release(C);
  }
  function dropChange(F) {
    F = root(F);
    if (F.done) return;
    F.done = true; live.delete(F);
    const held = F.kind === "obs" ? null : [...F.runs, ...F.tRuns, ...F.writes.keys()];
    for (const n of [...F.runs]) dropRun(n, n.w);
    for (const n of [...F.tRuns]) dropRun(n, n.t);
    for (const sig of F.writes.keys()) if (sig.wc && same(sig.wc, F)) sig.wc = null;
    if (held) for (const x of held) obsTouch(x, null, true);
    if (F.after) { for (const [D0, n] of F.after) { const D = root(D0); if (!D.done && D !== F && !n.disposed) { workOf(D).force.add(n); settleQ.add(D); } } F.after = null; }
    work.delete(F); settleQ.delete(F); lateDone(F);
    release(F);
  }
  // A render effect where another change already waits: this change keeps no evaluation there while it waits itself.
  // It keeps the fact that the effect is to be evaluated (C.late: effect -> was its last attempt blocked), tries again in
  // each of its own passes, and evaluates it for good in the pass that publishes it.
  const lateBlocked = new Set();
  function demote(C, n) {
    const blocked = n.t.state !== OK, x = n.t.blocker, ext = !!x && !(x.w && !x.w.dead && same(x.w.change, C)) && !C.writes.has(x);
    dropRun(n, n.t);
    (C.late ||= new Map()).set(n, blocked); (n.late ||= new Set()).add(C);
    // blocked on something that is not this change's own work: only a publication elsewhere can unblock it
    if (blocked && ext) lateBlocked.add(C);
  }
  function lateDone(C) {
    if (!C.late) return;
    for (const n of C.late.keys()) if (n.late) { n.late.delete(C); if (!n.late.size) n.late = null; }
    C.late = null; lateBlocked.delete(C);
  }
  function lateRetry(X, n) { // X showed something: whoever waits to evaluate n (or everything blocked, n null) tries again
    const ls = n ? n.late : lateBlocked;
    if (ls) for (const L0 of [...ls]) { const L = root(L0); if (L === X || L.done || !L.late) continue; for (const m of n ? [n] : L.late.keys()) workOf(L).force.add(m); settleQ.add(L); }
  }
  function trySettle(C) {
    C = root(C);
    if (C.done || !C.installed) return;
    if (C.kind === "plain" && (C.tRuns.size || C.late)) { // only a change that met another at a render effect
      if (!ready(C)) { for (const n of [...C.tRuns]) if (n.leaf && n.w && !n.w.dead && !same(n.w.change, C) && root(n.w.change).kind === "plain") demote(C, n); }
      else if (C.late && C.late.size) {
        let need = false;
        for (const n of [...C.late.keys()]) {
          if (n.disposed || (n.w && !n.w.dead && same(n.w.change, C)) || (n.t && !n.t.dead && same(n.t.change, C))) continue;
          workOf(C).force.add(n); need = true;
        }
        if (need) { settleQ.add(C); return; }
      }
    }
    if (C.kind === "guess" && !C.writes.size && !C.runs.size && !C.tRuns.size && !C.gates.size) { dropChange(C); return; }
    if (!ready(C)) {
      // An observation pass that needs a value only the observed change has is that change's work (D-1):
      // it cannot go first. It is dropped and the change takes its turn back.
      if (C.kind === "obs" && C.of && !root(C.of).done) {
        const H = root(C.of);
        for (const [set, slot] of [[C.runs, "w"], [C.tRuns, "t"]]) for (const n of set) {
          const r = n[slot], x = r && r.state === BLOCKED ? r.blocker : null;
          if (x && ((x.w && !x.w.dead && same(x.w.change, H)) || H.writes.has(x))) { trace && trace("observation pass dropped: it needs", x.name, "of", H.id); dropChange(C); return; }
        }
      }
      return;
    }
    publish(C);
  }
  const epool = []; let edepth = 0;
  function runEffect(n) {
    if (n.disposed) return;
    if (n.pendingCb) { n.pendingCb = false; if (n.cb) callCb(n, n.value); return; }
    const depth = edepth++;
    const run = epool[depth] || (epool[depth] = { deps: new Set(), da: null, ci: 0, odeps: null });
    if (n.deps) { run.da = n.deps; run.ci = 0; } else run.da = null;
    const pn = curNode, pr = curRun;
    curNode = n; curRun = run;
    let v, ok = true;
    try { v = n.fn(n.value); } catch (e) { if (e instanceof NotReady) ok = false; else throw e; } finally { curNode = pn; curRun = pr; edepth = depth; }
    const old = n.deps;
    if (!sameDeps(run, old)) {
      const deps = run.deps;
      if (old) for (const d of old) if (!deps.has(d)) obsDel(d, n);
      for (const d of deps) obsAdd(d, n);
      n.deps = toArr(deps); deps.clear();
    }
    const oldObs = n.odeps;
    n.odeps = run.odeps; run.odeps = null;
    if (oldObs) unobserve(n, oldObs);
    if (ok) { n.value = v; n.hasValue = true; if (n.cb) callCb(n, v); }
  }
  function pump() {
    if (pumping || ses) return;
    pumping = true;
    try {
      for (let guard = 0; ; guard++) {
        if (guard > 100000) throw new Error("engine does not settle");
        if (work.size) {
          let C0, w; for (const e of work) { C0 = e[0]; w = e[1]; break; } work.delete(C0);
          const C = root(C0);
          if (C.done) continue;
          if (C !== C0) { const m = workOf(C); for (const k of ["changed", "force", "refresh"]) for (const x of w[k]) m[k].add(x); continue; }
          runSession(C, w, (screenFirst || C.kind !== "plain") && !C.installed);
          continue;
        }
        if (obsQ.length) { runObs(); continue; }
        if (settleQ.size) { const C = settleQ.values().next().value; settleQ.delete(C); trySettle(C); continue; }
        if (effectQueue.size) {
          const list = [...effectQueue]; effectQueue.clear();
          for (let i = 0; i < list.length; i++) {
            runEffect(list[i]);
            if (work.size || obsQ.length || settleQ.size) { for (i++; i < list.length; i++) effectQueue.add(list[i]); break; } // other work goes first, as before
          }
          continue;
        }
        break;
      }
    } finally { pumping = false; }
  }
  function land(run, v) {
    if (run.dead) return;
    run.state = OK; run.quiet = false; run.value = v;
    const C = root(run.change);
    if (run.rw) { for (const f of run.rw) f(v); run.rw = null; }
    if (run.again) { // refreshes that arrived while this answer was out: one re-ask, after this landing has been handled
      const n = run.node; n.rw = [...(n.rw || EMPTY_A), ...run.again]; run.again = null;
      queueMicrotask(() => { if (!n.disposed) { ensureBatch().refresh.push({ node: n, act: null }); flush(); } });
    }
    workOf(C).changed.add(run.node); settleQ.add(C);
    // readers in this change that were told the request is outstanding are told it is answered
    if (run.node.oObs) for (const [o, bits] of run.node.oObs) if (bits & PEND && !o.disposed) { const r = runIn(o, C); if (r && same(r.change, C) && r.odeps && r.odeps.get(run.node) & PEND) workOf(C).force.add(o); }
    for (const n of awaiting) {
      if (!n.guess || n.disposed) { awaiting.delete(n); continue; }
      const A = root([...n.guess.acts][0].A);
      if (A.done) { const F = mkChange("plain"); for (const a of n.guess.acts) a.A = F; workOf(F).force.add(n); } else workOf(A).force.add(n);
    }
    pump();
  }

  // ---------------------------------------------------------------- writes
  let autoQueued = false; // (one microtask however many writes and flushes happen before it runs)
  const autoRun = () => { autoQueued = false; flush(); };
  function ensureBatch() { if (!batch && autoFlush && !autoQueued) { autoQueued = true; queueMicrotask(autoRun); } return (batch ||= { plain: [], guesses: [], refresh: [] }); }
  function startWrite(C, sig, v) {
    C = root(C);
    // a second proposal for a slot another change holds: the two finish together (D-8)
    if (sig.wc && !same(sig.wc, C)) { const D = root(sig.wc); if (!D.done && D.writes.has(sig)) C = merge(C, D); }
    let cur; try { cur = valueIn(sig, C, false); } catch { cur = NotReady; }
    if (eq(cur, v)) return C;
    if (eq(sig.value, v) && C.writes.has(sig)) { C.writes.delete(sig); if (sig.wc && same(sig.wc, C)) sig.wc = null; } // nets to the screen's value
    else { C.writes.set(sig, v); sig.wc = C; }
    trace && trace("write", sig.id, "=", v, "in", C.id, C.kind);
    workOf(C).changed.add(sig);
    return C;
  }
  function flush() {
    if (ses || pumping) return;
    while (batch) {
      const b = batch; batch = null;
      if (!b.guesses.length && !b.refresh.length) { // the common case: plain writes outside any action
        let plainOnly = true; for (const e of b.plain) if (e.act) { plainOnly = false; break; }
        if (plainOnly) { let A = mkChange("plain"); for (const { node, v } of b.plain) A = startWrite(A, node, v); pump(); continue; }
      }
      const frames = new Map(); // action or null -> { plain, guesses, refresh }
      const frame = a => { if (!frames.has(a)) frames.set(a, { plain: [], guesses: [], refresh: [] }); return frames.get(a); };
      for (const k of ["plain", "guesses", "refresh"]) for (const e of b[k]) frame(e.act)[k].push(e);
      const implicit = [];
      for (const [act0, f] of frames) {
        let act = act0;
        if (!act && (f.guesses.length || f.plain.length || f.refresh.length)) {
          act = { A: mkChange("plain"), ended: true, guesses: new Set(), implicit: true };
          if (f.guesses.length) implicit.push(act);
        }
        const newGuesses = [];
        let rb = null;
        if (f.guesses.length) {
          let G = mkChange("guess"); G.acts.add(act);
          for (const { node, v } of f.guesses) {
            const old = node.guess;
            if (old && !root(old.G).done) G = merge(G, old.G);
            const acts = new Set(old ? old.acts : []); acts.add(act);
            node.guess = { value: v, acts, G, q: undefined, shown: false };
            act.guesses.add(node);
            if (node.wc) { const P = root(node.wc); if (P !== root(G) && !P.done) P.writes.delete(node); } // a newer guess replaces what an older one left on the slot
            if (node.w && !node.w.dead && root(node.w.change) !== root(G)) { (rb ||= []).push(node); } // and the rollback of an older guess that a change still carries: it derives the slot again
            G.writes.set(node, v); node.wc = G; workOf(G).changed.add(node);
            newGuesses.push(node);
          }
        }
        let A = root(act.A);
        for (const { node, v } of f.plain) A = startWrite(A, node, v);
        for (const { node } of f.refresh) { workOf(A).refresh.add(node); A.installed = A.installed || false; }
        pump();
        for (const node of newGuesses) if (node.guess) { const r = runIn(node.src, root(act.A)); node.guess.q = r ? r.q : node.src.q; }
        if (rb) { for (const node of rb) if (node.w && !node.w.dead && node.guess && root(node.w.change) !== root(node.guess.G)) { const P = root(node.w.change); workOf(P).force.add(node); settleQ.add(P); } pump(); }
      }
      pump();
      for (const act of implicit) { finalize(act); }
      pump();
    }
    pump();
  }
  function finalize(act) {
    const A = root(act.A);
    for (const n of [...act.guesses]) {
      const g = n.guess;
      if (!g || !g.acts.has(act)) { act.guesses.delete(n); continue; }
      if ([...g.acts].some(a => !a.ended)) continue;
      if (A.done) { // the frame is over: decide in a fresh change
        const C = mkChange("plain"); for (const a of g.acts) a.A = C; workOf(C).force.add(n);
      } else workOf(A).force.add(n);
      // a change that waits with a new value for what the guess sat on derives the slot again once the guess is gone
      for (const r of [n.src.w, n.src.wc && { change: n.src.wc }]) if (r && !r.dead) { const P = root(r.change); if (!P.done && P !== root(act.A)) { workOf(P).force.add(n); settleQ.add(P); } }
    }
  }
  function endAction(act) {
    act.ended = true;
    const A = root(act.A);
    A.gates.delete(act);
    for (const e of [...(A.owes || []), ...(A.holds || [])]) { // turns between this action and its guesses end: they merge
      const X = e.X, by = e.by;
      if (X.done || by.done || !(X.owes && X.owes.has(e))) continue;
      if ((root(X) === root(act.A) && by.acts.has(act)) || (root(by) === root(act.A) && X.acts.has(act))) { unowe(e); const M = merge(X, by); workOf(M).force.add(e.n); }
    }
    finalize(act);
    { const R = root(act.A); if (R.atEnd && !R.gates.size) { for (const n of R.atEnd) if (!n.disposed && !(n.w && !n.w.dead && same(n.w.change, R))) workOf(R).force.add(n); R.atEnd = null; } }
    settleQ.add(root(act.A));
    pump();
  }

  // ---------------------------------------------------------------- public
  function createSignal(v, name) {
    const n = sigNode(v, name);
    const set = x => { const val = typeof x === "function" ? x(pendingValue(n)) : x; ensureBatch().plain.push({ node: n, v: val, act: curAction }); return val; };
    return [getter(n), set];
  }
  function pendingValue(n) { // what a setter function sees: the newest proposal
    if (batch) for (let i = batch.plain.length - 1; i >= 0; i--) if (batch.plain[i].node === n) return batch.plain[i].v;
    if (n.wc) { const H = root(n.wc); if (!H.done && H.writes.has(n)) return H.writes.get(n); }
    return n.value;
  }
  function inSession(fn) {
    if (ses) return fn();
    const M = mkChange("plain"); M.mount = MOUNT_ALONE; // creation outside any change joins nothing: what is ready shows, the rest follows
    let out;
    runSession(M, null, false, () => { out = fn(); });
    pump();
    return out;
  }
  function createMemo(fn, name, equals) { const n = mkNode(MEMO, fn, name); n.equals = equals; if (ses) evalNode(n); else inSession(() => evalNode(n)); return getter(n); }
  function createEffect(fn, cb, name) {
    const n = mkNode(EFFECT, fn, name); n.cb = cb;
    if (ses) evalNode(n); else { n.fresh = false; effectQueue.add(n); pump(); }
  }
  // A render effect: compute may build content and may wait, so it has runs like a memo; apply is a leaf.
  // Where its compute meets another change's waiting run it tries the screen first, which a memo does not (S-12).
  function createRenderEffect(fn, cb, name) {
    // one node: a compute with runs like a memo's, that nothing reads, and whose callback runs when its value is shown
    const n = mkNode(MEMO, fn, name); n.leaf = true; n.cb = cb;
    if (ses) evalNode(n); else inSession(() => evalNode(n));
  }
  function createOptimistic(init, name, equals) {
    let src;
    if (typeof init === "function") { const sn = mkNode(MEMO, init, name + ".source"); inSession(() => evalNode(sn)); src = sn; }
    else src = sigNode(init, name + ".base");
    const n = mkNode(MEMO, () => read(src), name); n.opt = true; n.src = src; n.guess = null; n.equals = equals;
    inSession(() => evalNode(n));
    const g = getter(n); g.source = src;
    const newest = () => { if (batch) for (let i = batch.guesses.length - 1; i >= 0; i--) if (batch.guesses[i].node === n) return batch.guesses[i].v; const pn = curNode, pr = curRun; curNode = null; curRun = null; try { return read(n); } finally { curNode = pn; curRun = pr; } };
    const set = v => { if (typeof v === "function") v = v(newest()); ensureBatch().guesses.push({ node: n, v, act: curAction }); };
    return [g, set];
  }
  // refresh() re-asks the same question (D-34, F-9). Outside an action, while the node's answer is still out, it waits
  // for that answer and re-asks once after it has landed; calls made meanwhile share that one re-ask (#5094, PR #5101).
  // Inside an action it re-asks at once, in the action's hold (D-31). The promise settles with the answer that lands.
  function refresh(g) {
    let n = g.node; if (n.opt) n = n.src;
    let res; const p = new Promise(r => (res = r));
    const out = !curAction && n.w && !n.w.dead && n.w.state === PENDING ? n.w : null;
    if (out) { (out.again ||= []).push(res); return p; }
    (n.rw ||= []).push(res);
    ensureBatch().refresh.push({ node: n, act: curAction });
    return p;
  }
  function action(gen) {
    return (...args) => {
      const act = { A: mkChange("plain"), ended: false, guesses: new Set() };
      act.A.gates.add(act); act.A.installed = true;
      const it = gen(...args);
      let done, fail; const finished = new Promise((r, j) => { done = r; fail = j; });
      const after = r => {
        flush();
        if (r.done) { endAction(act); flush(); done(r.value); return; }
        Promise.resolve(r.value).then(x => step(x), e => step(e, true));
      };
      const step = (v, isErr) => {
        const pa = curAction; curAction = act;
        let r;
        try { r = isErr ? it.throw(v) : it.next(v); } finally { curAction = pa; }
        // an async generator answers with a promise: only its synchronous part, up to the first await, ran inside the action
        if (r && typeof r.then === "function") { flush(); r.then(after, e => { endAction(act); flush(); fail(e); }); } else after(r);
      };
      step();
      act.finished = finished;
      return act;
    };
  }
  function mapList(listFn, rowFn, keyFn = x => x, name) {
    const n = mkNode(MEMO, null, name); n.isList = true; n.screenRows = new Map();
    n.fn = (prev, run) => {
      const arr = listFn() || [];
      const own = runIn(n, root(ses.C));
      const ownRows = own && same(own.change, ses.C) ? own.rows : null;
      const rows = new Map(), out = [];
      arr.forEach((item, i) => {
        const k = keyFn(item);
        let row = (ownRows && ownRows.get(k)) || n.screenRows.get(k);
        if (!row || row.dead) { // a row the screen removed meanwhile is made again
          row = { key: k, idx: null, nodes: [], result: undefined, onScreen: false };
          const po = owner; owner = null;
          row.idx = sigNode(i, "index");
          owner = row.nodes;
          try { row.result = rowFn(item, getter(row.idx)); } finally { owner = po; }
        }
        rows.set(k, row); sessWrite(row.idx, i); out.push(row.result);
      });
      run.rows = rows;
      return out;
    };
    inSession(() => evalNode(n));
    return getter(n);
  }
  function createRoot(fn) {
    const nodes = [];
    const po = owner; owner = nodes;
    let out;
    try { out = inSession(fn); } finally { owner = po; }
    pump();
    const r = { value: out, dispose: () => { disposeAll(nodes); nodes.length = 0; } };
    if (po) po.push({ disposed: false, cleanup: r.dispose }); // a root made inside an owner goes with it
    return r;
  }
  const onCleanup = fn => { if (owner) owner.push({ disposed: false, cleanup: fn }); };
  const unowned = fn => { const po = owner; owner = null; try { return fn(); } finally { owner = po; } };
  const untrack = fn => { const r = curRun; curRun = null; try { return fn(); } finally { curRun = r; } };
  return { createSignal, createMemo, createEffect, createOptimistic, createRoot, action, flush, isPending, latest, refresh, mapList, createRenderEffect, untrack, unowned, onCleanup, stats,
    debug: { bits: (g, reader) => { const m = g.node.oObs; if (!m) return []; const out = []; for (const [r, b] of m) if (!reader || r.name === reader) out.push((b & PEND ? "pending" : "") + (b & PEND && b & AHEAD ? "+" : "") + (b & AHEAD ? "latest" : "")); return out; }, subscribers: g => (g.node.oObs ? g.node.oObs.size : 0), owed: () => owedCount, waiting: n => !!(n.node.w || n.node.t), open: () => live.size, tentative: () => { let k = 0; for (const c of live) k += root(c).tRuns.size; return k; } } };
}
