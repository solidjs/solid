// Two-phase prototype: ordinary propagation + staging (base) with optimism as
// a second, sequential propagation over the same heap. Regions between
// `//@opt` and `//@end` are the optimism layer; strip.js removes them to build
// the base engine used for measurement.
//
// Views. Every node has a committed value `v` (the screen) and, while a hold
// stages a change, a proposed value `pv` (the frame). The optimism layer adds a
// display proposal `dv` (a lane: what the screen will show next, ahead of the
// frame). Two dependency sets: `deps` is what produced the displayed value,
// `pdeps` (present only while the node is diverged) what produces the proposed
// one. Sources keep one subscriber set per role: `subs` (display) and `psubs`
// (proposal).

export const NONE = Symbol("none");
export class NotReady extends Error {}

let clock = 0;
let hid = 0;
let nid = 0;
let cur = null; // execution context {n, view, links, holds, lanes, kids}
let owner = null; // owner for new computations
let curHold = null; // hold of the running action body
let F = null; // this flush's unheld group (a hold that commits at once unless it waits)
let p1 = new Set(); // phase 1: nodes whose proposal must be re-derived
let fx = new Set(); // render effects to re-run
let flushing = false;
let scheduled = false;
//@opt
let G = null; // this flush's display group (a lane)
let p2 = new Set(); // phase 2: nodes whose display must be re-derived
//@end

export const stats = { p: 0, d: 0, e: 0, byName: {} };
function count(n, k) {
  stats[k]++;
  const b = (stats.byName[n.name] ||= { p: 0, d: 0, e: 0 });
  b[k]++;
}
export function resetStats() {
  stats.p = stats.d = stats.e = 0;
  stats.byName = {};
}

// ---- holds -------------------------------------------------------------------
class Hold {
  constructor(lane) {
    this.id = ++hid;
    this.up = null;
    this.members = new Set();
    this.pending = new Set();
    this.open = 0;
    this.lane = lane;
  }
}
const root = h => {
  while (h.up) h = h.up;
  return h;
};
function merge(a, b) {
  if (!a) return b && root(b);
  if (!b) return root(a);
  a = root(a);
  b = root(b);
  if (a === b) return a;
  for (const m of b.members) a.members.add(m);
  for (const m of b.pending) a.pending.add(m);
  a.open += b.open;
  b.up = a;
  return a;
}
const getF = () => (F && !F.up ? F : (F = new Hold(false)));

// ---- nodes -------------------------------------------------------------------
class Node {
  constructor(kind, fn, v, name) {
    this.id = ++nid;
    this.name = name || kind + this.id;
    this.kind = kind; // 's' signal, 'm' memo, 'e' render effect
    this.fn = fn;
    this.v = v;
    this.init = v !== NONE;
    this.vt = 0; // time v last changed
    this.ct = 0; // time the computation behind v ran
    this.deps = []; // display role links
    this.cdeps = null; // deps of the computation behind v
    this.subs = new Set();
    this.psubs = new Set();
    this.h = 0;
    this.pv = NONE;
    this.hold = null;
    this.pdeps = null; // proposal role links (only while diverged)
    this.prev = null; // links replaced by this flush's pass, parked if it holds
    this.pt = 0;
    this.pPend = false;
    this.pq = 0;
    this.owner = owner;
    this.kids = null; // children of the computation behind v
    this.pkids = null; // children of the proposal's pass (zombie set = kids)
    this.disposed = false;
    //@opt
    this.dv = NONE;
    this.lane = null;
    this.dPend = false;
    this.dq = 0;
    this.dt = 0;
    this.dvt = 0;
    this.dFlight = null;
    this.pQuiet = false;
    this.pGuess = false;
    this.dkids = null;
    this.ahead = false; // has had a display pass (two views)
    //@end
    if (owner) (owner.__kids ||= []).push(this);
  }
}

function link(src, sub, obs, role) {
  const l = { src, sub };
  //@opt
  if (obs) (l.obs = obs), (src.watched = sub.readsAhead = true);
  //@end
  (role ? src.psubs : src.subs).add(l);
  if (sub.h <= src.h) sub.h = src.h + 1;
  return l;
}
function unlinkAll(list) {
  if (list) for (const l of list) l.src.subs.delete(l) || l.src.psubs.delete(l);
}
function relink(list, role) {
  return list ? list.map(l => link(l.src, l.sub, l.obs, role)) : [];
}

// ---- reads -------------------------------------------------------------------
function track(n, obs) {
  if (!cur) return;
  for (const l of cur.links) if (l.src === n && l.obs === obs) return;
  cur.links.push({ src: n, sub: cur.n, obs });
}

function read(n, obs) {
  track(n, obs);
  const view = cur ? cur.view : "S";
  if (view === "P") {
    //@opt
    if (obs === "p") return false; // the frame reads every hold as landed
    //@end
    if (n.pPend && obs !== "l") {
      if (n.hold) cur.holds.add(n.hold);
      //@opt
      if (!n.pQuiet) cur.loud = true;
      //@end
      throw new NotReady();
    }
    if (n.pv !== NONE) {
      if (n.hold && obs !== "l") cur.holds.add(n.hold);
      return n.pv;
    }
    if (!n.init) throw new NotReady();
    return n.v;
  }
  //@opt
  if (obs === "p") return isPend(n);
  if (obs === "l") {
    const x = newest(n);
    if (x === NONE) throw new NotReady();
    return x;
  }
  if (view === "D") {
    if (n.dv !== NONE) {
      cur.lanes.add(n.lane);
      return n.dv;
    }
    if (n.dPend) {
      cur.lanes.add(n.lane);
      throw new NotReady();
    }
  }
  //@end
  if (!n.init) throw new NotReady();
  return n.v;
}
//@opt
function newest(n) {
  if (n.pv !== NONE && !n.pGuess && n.pt > n.vt) return n.pv;
  if (n.dv !== NONE) return n.dv;
  return n.init ? n.v : NONE;
}
function isPend(n) {
  if (n.pPend) return !n.pQuiet || n.dPend;
  return (
    (n.pv !== NONE && n.hold !== null && !n.pGuess && n.pv !== n.v) ||
    (n.pPend && !n.pQuiet) ||
    n.dPend
  );
}
//@end

// ---- writes ------------------------------------------------------------------
function write(n, val) {
  const h = curHold || getF();
  if (val === n.v && (n.pv === NONE || (n.hold && root(n.hold) === root(h)))) {
    // D-8: a write that nets to the committed value proposes nothing
    if (n.pv !== NONE) {
      root(n.hold).members.delete(n);
      n.pv = NONE;
      n.hold = null;
      n.pt = ++clock;
      pChange(n);
    }
    return;
  }
  const r = merge(h, n.hold);
  const was = n.pv !== NONE ? n.pv : n.v;
  n.pv = val;
  n.hold = r;
  //@opt
  n.pGuess = false;
  //@end
  r.members.add(n);
  n.pt = ++clock;
  if (was !== val) pChange(n);
  schedule();
}

// ---- notification --------------------------------------------------------------
// A source's proposal changed (value or flight). The proposal readers re-derive.
// Display readers that read it ahead re-derive in phase 2.
function pChange(n) {
  for (const l of n.psubs) if (l.obs !== "p") p1.add(l.sub);
  for (const l of n.subs) {
    const s = l.sub;
    if (s.kind === "e") {
      //@opt
      if (l.obs) fx.add(s);
      //@end
      continue;
    }
    if (s.pdeps === null) {
      // undiverged: its display links are also its proposal links
      if (l.obs !== "p") p1.add(s);
      //@opt
      if (l.obs) dMark(s);
      //@end
    }
    //@opt
    else if (l.obs) dMark(s);
    //@end
  }
}
//@opt
function dMark(s) {
  p2.add(s);
}
// A display proposal changed (phase 2): display readers re-derive.
function dvChange(n) {
  for (const l of n.subs) {
    const s = l.sub;
    if (s.kind === "e") {
      if (l.obs) fx.add(s);
    } else p2.add(s);
  }
}
//@end
// The committed value changed. Skip readers committing in the same step.
// `lChanged`: the newest value changed too. When the source still has a
// proposal, only the display changed.
function vChange(n, landing, lChanged, pFlip) {
  const both = n.pv === NONE;
  for (const l of n.subs) {
    const s = l.sub;
    if (landing && landing.has(s)) continue;
    if (s.kind === "e") {
      if (!l.obs || (l.obs === "l" && lChanged) || (l.obs === "p" && pFlip)) fx.add(s);
      continue;
    }
    //@opt
    if (l.obs === "l") {
      if (lChanged) both && s.pdeps === null ? p1.add(s) : dMark(s);
      continue;
    }
    if (l.obs === "p") {
      if (pFlip) dMark(s);
      continue;
    }
    if (s.ahead || !both) {
      dMark(s);
      continue;
    }
    //@end
    // undiverged: both views read v. Diverged (held): D-10, re-derive the proposal.
    p1.add(s);
  }
  if (both)
    for (const l of n.psubs)
      if (!(landing && landing.has(l.sub)) && l.obs !== "p" && (l.obs !== "l" || lChanged)) p1.add(l.sub);
}

// ---- execution -----------------------------------------------------------------
function run(n, view, fn) {
  const ctx = { n, view, links: [], holds: new Set(), lanes: new Set(), kids: null };
  const prevCur = cur,
    prevOwner = owner;
  cur = ctx;
  owner = n;
  n.__kids = null;
  let value,
    err = null;
  try {
    value = fn(n.v === NONE ? undefined : n.v);
  } catch (e) {
    err = e;
  }
  cur = prevCur;
  owner = prevOwner;
  ctx.kids = n.__kids;
  n.__kids = null;
  return { ctx, value, err };
}
const thenable = x => x && typeof x.then === "function";

// Committed-current check: a view whose inputs are the ones the committed
// computation read, unchanged and not diverged, computes the committed value.
function current(n, view) {
  if (!n.init || !n.cdeps) return false;
  for (const l of n.cdeps) {
    const s = l.src;
    if (s.vt > n.ct) return false;
    if (view === "P") {
      if (l.obs === "p") continue;
      if ((s.pv !== NONE && !s.pGuess) || s.pPend) return false;
    }
    //@opt
    else {
      if (l.obs === "p") {
        if (isPend(s)) return false;
        continue;
      }
      if (s.dv !== NONE || s.dPend) return false;
      if (l.obs === "l" && s.pv !== NONE && !s.pGuess) return false;
    }
    //@end
  }
  return true;
}

function dropP(n) {
  if (n.pv === NONE && !n.pPend) return;
  if (n.hold) {
    const h = root(n.hold);
    h.members.delete(n);
    h.pending.delete(n);
  }
  const was = n.pv !== NONE ? n.pv : n.v;
  n.pv = NONE;
  n.pPend = false;
  n.pq++;
  n.hold = null;
  disposeKids(n.pkids);
  n.pkids = null;
  unlinkAll(n.pdeps);
  n.pdeps = null;
  //@opt
  if (n.ahead) {
    // display stays ahead: the proposal is the committed computation again
    n.pdeps = relink(n.cdeps, 1);
    n.pv = n.v;
  }
  //@end
  if (was !== n.v) pChange(n);
}

// Phase 1: derive the proposal.
function execP(n) {
  if (n.disposed) return;
  if (current(n, "P")) return dropP(n);
  //@opt
  if (!n.__quiet && n.ahead && (n.dFlight || n.dv !== NONE) && sameAsDisplay(n)) return adoptDisplay(n);
  //@end
  count(n, "p");
  const { ctx, value, err } = run(n, "P", n.fn);
  let h = null;
  for (const x of ctx.holds) h = merge(h, x);
  if (n.hold) h = merge(h, n.hold);
  if (!h) h = getF();
  // links: a diverged node's pass replaces its proposal links; otherwise the
  // display links are replaced and the old ones parked until the commit step
  if (n.pdeps !== null) {
    unlinkAll(n.pdeps);
    n.pdeps = ctx.links.map(l => link(l.src, n, l.obs, 1));
  } else {
    if (n.prev === null) n.prev = n.deps;
    else unlinkAll(n.deps);
    for (const l of n.deps) l.src.subs.delete(l);
    n.deps = ctx.links.map(l => link(l.src, n, l.obs, 0));
  }
  disposeKids(n.pkids);
  n.pkids = ctx.kids;
  n.pt = ++clock;
  const was = n.pv !== NONE ? n.pv : n.v;
  n.hold = h;
  h.members.add(n);
  if (err) {
    if (!(err instanceof NotReady)) throw err;
    n.pPend = true; // waits on a held flight; re-derives when it answers
    //@opt
    n.pQuiet = !ctx.loud; // waiting on a re-ask is quiet too (F-9)
    //@end
    return;
  }
  if (thenable(value)) {
    const q = ++n.pq;
    n.pPend = true;
    //@opt
    n.pQuiet = !!n.__quiet;
    n.__quiet = false;
    //@end
    h.pending.add(n);
    value.then(a => answerP(n, q, a));
    pChange(n);
    return;
  }
  n.pPend = false;
  n.pv = value;
  if (value !== was) pChange(n);
}

function answerP(n, q, a) {
  if (q !== n.pq || n.disposed) return; // superseded question (D-34)
  n.pPend = false;
  //@opt
  n.pQuiet = false;
  //@end
  const was = n.pv !== NONE ? n.pv : n.v;
  if (n.hold) root(n.hold).pending.delete(n);
  n.pv = a;
  n.pt = ++clock;
  if (a !== was || !n.init) pChange(n);
  schedule();
}

//@opt
// Phase 2: derive the display.
function execD(n) {
  if (n.disposed || n.kind === "e") return;
  if (current(n, "D") || agrees(n)) return dropD(n);
  count(n, "d");
  const { ctx, value, err } = run(n, "D", n.fn);
  let l = null;
  for (const x of ctx.lanes) l = merge(l, x);
  if (n.lane) l = merge(l, n.lane);
  if (!l) l = G && !G.up ? G : (G = new Hold(true));
  if (n.pdeps === null) {
    // first display pass: the committed links become the proposal's (frozen)
    n.pdeps = n.deps;
    for (const x of n.pdeps) x.src.subs.delete(x), x.src.psubs.add(x);
    if (n.pv === NONE) n.pv = n.v;
  } else unlinkAll(n.deps);
  n.deps = ctx.links.map(x => link(x.src, n, x.obs, 0));
  n.ahead = true;
  disposeKids(n.dkids);
  n.dkids = ctx.kids;
  n.dt = ++clock;
  n.lane = l;
  l.members.add(n);
  if (err) {
    if (!(err instanceof NotReady)) throw err;
    n.dPend = true;
    return;
  }
  if (thenable(value)) {
    const q = ++n.dq;
    n.dPend = true;
    n.dFlight = value;
    l.pending.add(n);
    value.then(a => answerD(n, q, a));
    dvChange(n);
    return;
  }
  n.dPend = false;
  n.dFlight = null;
  const was = n.dv !== NONE ? n.dv : n.v;
  n.dv = value === n.v ? NONE : value;
  if (value !== was) (n.dvt = ++clock), dvChange(n);
}
// The proposal would read what the display read: it takes the display's
// question (and its answer) instead of asking again.
function sameAsDisplay(n) {
  if (p2.has(n)) return false;
  for (const l of n.deps) {
    const x = l.src;
    const pv = x.pv !== NONE ? x.pv : x.v;
    if (l.obs === "p") {
      if (isPend(x)) return false;
    } else if (l.obs === "l") {
      if (pv !== newest(x)) return false;
    } else if (x.pPend || x.dPend || pv !== (x.dv !== NONE ? x.dv : x.v)) return false;
  }
  return true;
}
function adoptDisplay(n) {
  let h = n.hold ? root(n.hold) : getF();
  for (const l of n.deps) if (!l.obs && l.src.hold && l.src.pv !== NONE) h = merge(h, l.src.hold);
  n.hold = h;
  h.members.add(n);
  unlinkAll(n.pdeps);
  n.pdeps = relink(n.deps, 1);
  n.pt = n.dt;
  const was = n.pv !== NONE ? n.pv : n.v;
  if (n.dPend) {
    const q = ++n.pq;
    n.pPend = true;
    h.pending.add(n);
    n.dFlight.then(a => answerP(n, q, a));
    return pChange(n);
  }
  n.pPend = false;
  n.pv = n.dv !== NONE ? n.dv : n.v;
  if (n.pv !== was) pChange(n);
}
// The display reads what the proposal read: its value is the proposal's.
function agrees(n) {
  if (n.pv === NONE || n.pGuess || !n.hold) return false;
  for (const l of n.pdeps || n.deps) {
    const x = l.src;
    if (l.obs === "p") {
      if (isPend(x)) return false;
    } else if (l.obs === "l") {
      if (x.pGuess || (x.pv === NONE && x.dv !== NONE)) return false;
    } else if (x.pv !== NONE || x.dv !== NONE || x.dPend) return false;
  }
  return true;
}
function answerD(n, q, a) {
  if (q !== n.dq || n.disposed) return;
  n.dPend = false;
  if (n.lane) root(n.lane).pending.delete(n);
  const was = n.dv !== NONE ? n.dv : n.v;
  n.dv = a === n.v ? NONE : a;
  if (a !== was) (n.dvt = ++clock), dvChange(n);
  schedule();
}
function dropD(n) {
  if (n.lane) {
    const l = root(n.lane);
    l.members.delete(n);
    l.pending.delete(n);
  }
  const had = n.dv !== NONE || n.dPend;
  n.dv = NONE;
  n.dPend = false;
  n.dq++;
  n.lane = null;
  disposeKids(n.dkids);
  n.dkids = null;
  if (n.ahead) {
    // display is the committed computation again
    unlinkAll(n.deps);
    n.deps = relink(n.cdeps, 0);
    n.ahead = false;
      if (n.pv === n.v && n.hold === null) {
      unlinkAll(n.pdeps);
      n.pdeps = null;
      n.pv = NONE;
    }
  }
  if (had) dvChange(n);
}
//@end

function execE(n) {
  if (n.disposed) return;
  count(n, "e");
  const { ctx, value, err } = run(n, "S", n.fn);
  unlinkAll(n.deps);
  n.deps = ctx.links.map(l => link(l.src, n, l.obs, 0));
  disposeKids(n.kids);
  n.kids = ctx.kids;
  if (err) {
    if (!(err instanceof NotReady)) throw err;
    return;
  }
  if (!n.init || value !== n.v) {
    n.init = true;
    n.v = value;
    n.cb(value);
  }
}

// ---- ownership ------------------------------------------------------------------
function dispose(n) {
  if (n.disposed) return;
  n.disposed = true;
  unlinkAll(n.deps);
  unlinkAll(n.pdeps);
  unlinkAll(n.prev);
  disposeKids(n.kids);
  disposeKids(n.pkids);
  //@opt
  disposeKids(n.dkids);
  //@end
  if (n.hold) root(n.hold).members.delete(n), root(n.hold).pending.delete(n);
  p1.delete(n);
  fx.delete(n);
}
function disposeKids(list) {
  if (list) for (const k of list) dispose(k);
}

// Children of a committed pass attach: their effects run.
function adopt(list) {
  for (const k of list) if (k.kind === "e" && !k.init && !k.disposed) fx.add(k);
}

// ---- commit ------------------------------------------------------------------
function ready(h) {
  return !h.up && !h.open && h.pending.size === 0;
}
function land(h) {
  const landing = h.members;
  const changed = [];
  h.members = new Set();
  for (const n of landing) {
    if (n.disposed || n.pPend) continue;
    if (n.pv === NONE) {
      // the pass computed the committed value: keep its links
      if (n.prev) unlinkAll(n.prev), (n.prev = null);
      if (n.pkids) disposeKids(n.kids), (n.kids = n.pkids), (n.pkids = null), adopt(n.kids);
      n.hold = null;
      if (n.kind !== "s") (n.cdeps = n.pdeps || n.deps), (n.ct = n.pt);
      continue;
    }
    const old = n.v;
    //@opt
    if (n.watched) (n.__nw = newest(n)), (n.__pd = isPend(n));
    //@end
    n.v = n.pv;
    n.pv = NONE;
    n.hold = null;
    n.init = true;
    if (n.kind !== "s") {
      if (n.pdeps !== null) {
        unlinkAll(n.deps);
        for (const l of n.pdeps) l.src.psubs.delete(l), l.src.subs.add(l);
        n.deps = n.pdeps;
        n.pdeps = null;
      }
      if (n.prev) unlinkAll(n.prev), (n.prev = null);
      n.cdeps = n.deps;
      n.ct = n.pt;
      // zombies: the replaced children are disposed with the commit
      if (n.pkids) disposeKids(n.kids), (n.kids = n.pkids), (n.pkids = null);
    }
    //@opt
    n.pGuess = false;
    if (n.lane) {
      const l = root(n.lane);
      l.members.delete(n);
      l.pending.delete(n);
      n.lane = null;
    }
    n.dv = NONE;
    n.dPend = false;
    n.dq++;
    disposeKids(n.dkids);
    n.dkids = null;
    if (n.ahead) n.ahead = false;
    //@end
    n.__pv0 = old;
    if (old !== n.v) n.vt = ++clock;
    changed.push(n);
  }
  for (const n of changed) {
    let lc = n.v !== n.__pv0,
      pf = false;
    //@opt
    if (n.watched) (lc = newest(n) !== n.__nw), (pf = isPend(n) !== n.__pd);
    //@end
    vChange(n, landing, lc, pf);
  }
  for (const n of changed) if (n.kids) adopt(n.kids);
  //@opt
  // a landed pass read ahead of holds still out: its display differs again
  for (const n of changed)
    if (n.readsAhead)
      for (const l of n.deps)
        if (
          (l.obs === "p" && isPend(l.src)) ||
          (l.obs === "l" && l.src.pv === NONE && l.src.dv !== NONE)
        )
          dMark(n);
  //@end
}
// Park: a pass that is held keeps the links of the displayed value (D-10) and
// the displayed children (zombies) until its commit.
function park(n) {
  if (n.prev === null) return;
  n.pdeps = n.deps;
  for (const l of n.pdeps) l.src.subs.delete(l), l.src.psubs.add(l);
  n.deps = relink(n.prev, 0);
  n.prev = null;
}
function commitStep() {
  const holds = new Set();
  for (const n of [...p1Done]) if (n.hold) holds.add(root(n.hold));
  p1Done.clear();
  if (F) holds.add(root(F));
  for (const h of openHolds) holds.add(root(h));
  let any = false;
  for (const h of holds) {
    if (ready(h)) {
      openHolds.delete(h);
      land(h);
      any = true;
    } else {
      openHolds.add(h);
      for (const n of h.members) park(n);
    }
  }
  return any;
}
const openHolds = new Set();
const p1Done = new Set();

//@opt
function landLane(l) {
  const changed = [];
  for (const n of l.members) {
    if (n.disposed || n.dPend) continue;
    if (n.dv === NONE) continue;
    n.v = n.dv;
    n.dv = NONE;
    n.init = true;
    n.vt = ++clock;
    n.ct = n.dt;
    n.cdeps = n.deps;
    n.lane = null;
    if (n.dkids) disposeKids(n.kids), (n.kids = n.dkids), (n.dkids = null);
    changed.push(n);
  }
  for (const n of l.members) n.lane = null;
  const members = l.members;
  l.members = new Set();
  for (const n of changed) vChange(n, members, false, false), n.kids && adopt(n.kids);
}
const openLanes = new Set();
//@end

function drain(set, exec) {
  let n;
  while (set.size) {
    n = null;
    for (const x of set) if (!n || x.h < n.h) n = x;
    set.delete(n);
    exec(n);
  }
}

export function flush() {
  if (flushing) return;
  flushing = true;
  scheduled = false;
  try {
    for (let i = 0; i < 1000; i++) {
      // phase 1: the frame
      drain(p1, n => {
        if (n.kind !== "e") {
          execP(n);
          p1Done.add(n);
        }
      });
      // commit what is ready; a landing can re-derive held readers (D-10)
      commitStep();
      if (p1.size) continue;
      //@opt
      // phase 2: the display, from the observations phase 1 and the commit changed
      drain(p2, execD);
      if (G) openLanes.add(G), (G = null);
      let landed = false;
      for (const l of [...openLanes]) {
        if (l.up) {
          openLanes.delete(l);
          continue;
        }
        if (ready(l)) openLanes.delete(l), landLane(l), (landed = true);
      }
      if (p1.size || p2.size || landed) continue;
      //@end
      break;
    }
    F = null;
    for (const e of [...fx].sort((a, b) => a.id - b.id)) fx.delete(e), execE(e);
  } finally {
    flushing = false;
  }
  if (p1.size) flush();
}
function schedule() {
  if (scheduled || flushing) return;
  scheduled = true;
  queueMicrotask(() => scheduled && flush());
}

// ---- API ------------------------------------------------------------------------
const accessor = n => {
  const g = () => read(n);
  g.node = n;
  return g;
};
export function createSignal(v, name) {
  const n = new Node("s", null, v, name);
  n.init = true;
  return [accessor(n), x => write(n, x)];
}
export function createMemo(fn, name) {
  const n = new Node("m", fn, NONE, name);
  p1.add(n);
  if (!flushing) flush();
  return accessor(n);
}
export function createRenderEffect(fn, cb, name) {
  const n = new Node("e", fn, NONE, name);
  n.cb = cb;
  // an effect a pass creates attaches when that pass's value commits
  if (!cur || cur.view === "S") fx.add(n);
  if (!flushing) flush();
  return n;
}
export function untrack(fn) {
  const c = cur;
  cur = null;
  try {
    return fn();
  } finally {
    cur = c;
  }
}
// An explicit hold: its writes stay staged until end() and their flights land.
export function action() {
  const h = new Hold(false);
  h.open = 1;
  openHolds.add(h);
  return {
    hold: h,
    run(fn) {
      const p = curHold;
      curHold = root(h);
      try {
        fn();
      } finally {
        curHold = p;
      }
    },
    end() {
      if (!h.ended) (h.ended = true), root(h).open--;
      schedule();
    }
  };
}
//@opt
export function latest(g) {
  return read(g.node, "l");
}
export function isPending(g) {
  return read(g.node, "p");
}
// An optimistic write: a display input. The proposal keeps the truth and the
// guess ends when the hold commits.
export function setOptimistic(g, val) {
  const n = g.node;
  const h = curHold || getF();
  if (n.pv === NONE) {
    n.pv = n.v;
    n.pGuess = true;
    n.pt = ++clock;
  }
  n.hold = merge(h, n.hold);
  root(n.hold).members.add(n);
  const l = G && !G.up ? G : (G = new Hold(true));
  n.lane = merge(l, n.lane);
  root(n.lane).members.add(n);
  if (n.pdeps === null && n.kind !== "s") {
    n.pdeps = n.deps;
    for (const x of n.pdeps) x.src.subs.delete(x), x.src.psubs.add(x);
  }
  if (n.kind !== "s") n.ahead = true;
  const was = n.dv !== NONE ? n.dv : n.v;
  n.dv = val;
  if (was !== val) (n.dvt = ++clock), dvChange(n);
  schedule();
}
// Re-ask the same question inside the running action: quiet (F-9).
export function refresh(g) {
  const n = g.node;
  const h = curHold || getF();
  n.hold = merge(h, n.hold);
  root(n.hold).members.add(n);
  n.__quiet = true;
  n.cdeps = null; // force the pass
  p1.add(n);
  schedule();
}
//@end
export const tick = () => new Promise(r => setTimeout(r, 0));
