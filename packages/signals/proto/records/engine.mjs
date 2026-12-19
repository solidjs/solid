// Standalone records prototype (paper design: "Per-hold execution records for
// render effects that own work", parts 1-3). Not the production engine.
//
// The one architectural claim under test: a render effect's execution runs in
// a world fixed when the pass is scheduled (screen, a hold, or a lane), and
// executions that must outlive the pass are records keyed by that world.
// Memos keep a single version (D-9) with per-read semantics (join on a plain
// held read, D-10; D-25 posture with a last-run predictor and restart).
//
// Worlds: SCREEN sees committed values (revealed guesses included). A hold
// sees SCREEN + its own pending values. A lane sees SCREEN + its own
// unrevealed staging (guesses, verdict companions, lane-seated memos) + holds
// merged into it (S-57).

export const NONE = Symbol("none");
const NR = { notReady: true };
export class Flight {
  constructor(key) {
    this.key = key;
    this.cbs = [];
    this.done = false;
    this.aborted = false;
    this.value = undefined;
  }
  then(cb) {
    this.cbs.push(cb);
  }
}

// ---------------------------------------------------------------- counters
export const stats = {};
export const log = [];
function resetStats() {
  Object.assign(stats, {
    restarts: 0,
    restartsBy: {},
    invariantViolations: 0,
    merges: 0,
    parks: 0,
    execRuns: { screen: 0, record: 0 },
    landing: { promoted: 0, pureRederive: 0, memoRederive: 0 },
    frameEvalPure: 0,
    supersede: 0,
    withdrawP1: 0,
    withdrawOther: 0,
    notifyVisits: 0,
    heldNotifyVisits: 0,
    heldNotifyWasted: 0,
    asks: 0,
    links: 0,
    maxRecordsPerEffect: 0,
    maxLiveRecords: 0,
    liveRecords: 0
  });
  log.length = 0;
}
resetStats();
export function reset() {
  resetStats();
  worldSeq = 0;
  nodeSeq = 0;
  openAsks.length = 0;
  allWorlds.length = 0;
  liveSet.clear();
  flushHold = null;
  ctx = null;
}

// ---------------------------------------------------------------- worlds
export const SCREEN = { id: 0, kind: "screen", name: "screen" };
let worldSeq = 0;
const allWorlds = [];
const liveSet = new Set(); // representative worlds not done
class World {
  constructor(kind, name, parent = null) {
    this.id = ++worldSeq;
    this.kind = kind; // "hold" | "lane"
    this.name = name;
    this.parent = parent; // a lane's parent world
    this.rep = this;
    this.open = false; // action body still running
    this.held = false; // verdict out (explicit action, or a flight in its world)
    this.done = false;
    this.records = new Set(); // executions of render effects in this world
    this.nodes = new Set(); // nodes whose pending/guess/park this world owns
    this.owed = new Set(); // display-postured memos owing a frame question (S-51)
    this.asked = false; // landing questions asked
    this.verdict = null; // verdict lane V(this)
    this.guessLane = null; // guess lane L(this)
    this.isVerdict = false;
    this.members = []; // worlds merged into this one
    allWorlds.push(this);
    liveSet.add(this);
  }
}
export function find(w) {
  if (!w || w === SCREEN) return SCREEN;
  while (w.rep !== w) w = w.rep;
  return w;
}
const live = () => {
  for (const w of liveSet) if (w.rep !== w || w.done) liveSet.delete(w);
  return [...liveSet];
};

// ---------------------------------------------------------------- nodes
let nodeSeq = 0;
class Node {
  constructor(name, value) {
    this.id = ++nodeSeq;
    this.name = name;
    this.value = value;
    this.pending = NONE; // one version (D-9): owned by `owner`
    this.owner = null;
    this.subs = new Set();
    this.disposed = false;
    // optimistic / companion slots
    this.guessLane = null;
    this.guessV = NONE;
    this.guessShown = false;
    this.truth = NONE;
    this.pc = null; // isPending companion
    this.lc = null; // latest companion
    this.base = null; // companion's base node
  }
}
function ownedBy(n, w) {
  w = find(w);
  if (w === SCREEN) return false;
  return (
    (n.pending !== NONE && n.owner && find(n.owner) === w) ||
    (n.guessLane && !n.guessShown && find(n.guessLane) === w) ||
    (n.parked && find(n.parked.world) === w) ||
    (n.flight && n.owner && find(n.owner) === w)
  );
}
function heldOwner(n) {
  if ((n.pending !== NONE || n.flight) && n.owner) return find(n.owner);
  return null;
}

// ---------------------------------------------------------------- context
let ctx = null;
let flushHold = null;
let inFlush = false;
function track(n, val, asLanded = null) {
  if (!ctx || !ctx.deps) return;
  ctx.deps.push({ node: n, val, asLanded });
  if (!n.subs.has(ctx.sub)) {
    n.subs.add(ctx.sub);
    stats.links++;
  }
}

// value of a plain node (signal or companion) in world w
function signalIn(n, w) {
  w = find(w);
  if (n.guessLane && !n.guessShown && w !== SCREEN && find(n.guessLane) === w) return n.guessV;
  if (n.pending !== NONE && n.owner && w !== SCREEN && find(n.owner) === w) return n.pending;
  return n.value;
}
// value of any node in world w (memos are brought up to date for w)
// what a recorded read reads now in w (an observation in its hold's own world reads as landed)
function depValue(d, w) {
  w = find(w);
  if (d.asLanded && w !== SCREEN && w.kind === "hold") {
    const x = d.asLanded;
    const o = x instanceof Memo ? (x.owner ? find(x.owner) : null) : heldOwner(x);
    if (o === w || (x.parked && find(x.parked.world) === w)) return false;
  }
  return valueIn(d.node, w);
}
function valueIn(n, w) {
  if (n instanceof Memo) return memoValue(n, w);
  return signalIn(n, w);
}

// ---------------------------------------------------------------- signals
export function signal(value, name = "s", opts = {}) {
  const n = new Node(name, value);
  n.optimistic = !!opts.optimistic;
  if (n.optimistic) n.truth = value;
  const read = () => readNode(n);
  read.node = n;
  const set = v => write(n, typeof v === "function" ? v(signalIn(n, currentWriteWorld())) : v);
  return [read, set];
}
export const optimistic = (v, name) => signal(v, name, { optimistic: true });

function currentWriteWorld() {
  if (ctx?.action) return ctx.action;
  if (!flushHold || flushHold.done || flushHold.rep !== flushHold) {
    flushHold = new World("hold", `F${worldSeq + 1}`);
  }
  return flushHold;
}

function write(n, v) {
  if (ctx && (ctx.kind === "memo" || ctx.kind === "exec")) throw new Error("write in owned scope");
  const w0 = currentWriteWorld();
  if (n.optimistic && ctx?.action) {
    // a guess: staged in the action's guess lane (F-11, F-6)
    const o = heldOwner(n);
    if (o && o.kind === "hold" && o !== find(ctx.action)) merge(ctx.action, o); // D-33
    const L = guessLaneOf(find(ctx.action));
    n.guessLane = L;
    n.guessV = v;
    n.guessShown = false;
    L.nodes.add(n);
    notify(n, L);
    return;
  }
  let w = find(w0);
  const o = heldOwner(n);
  if (o && o !== w) w = merge(w, o); // writes to the same key join (D-10, S-12)
  if (Object.is(v, n.optimistic ? n.truth : n.value)) {
    // netted write (D-8): nothing proposed
    if (n.pending !== NONE) {
      n.pending = NONE;
      n.owner = null;
      w.nodes.delete(n);
      notify(n, w);
    }
    return;
  }
  n.pending = v;
  n.owner = w;
  w.nodes.add(n);
  if (w.held) stageVerdict(n, w);
  notify(n, w);
}

// ---------------------------------------------------------------- holds
export function action(fn, name) {
  const h = begin(name);
  h.run(fn);
  h.end();
}
export function begin(name = `A${worldSeq + 1}`) {
  const A = new World("hold", name);
  A.open = true;
  A.held = true;
  return {
    world: A,
    run(fn) {
      const prev = ctx;
      ctx = { kind: "action", action: A };
      try {
        fn();
      } finally {
        ctx = prev;
      }
      flush();
    },
    end() {
      A.open = false; // only this body: a merged world stays open while any body runs
      flush();
    }
  };
}
function guessLaneOf(A) {
  if (!A.guessLane) {
    A.guessLane = new World("lane", `L(${A.name})`, A);
  }
  return A.guessLane;
}
function verdictOf(o) {
  o = find(o);
  if (!o.verdict || o.verdict.done) {
    o.verdict = new World("lane", `V(${o.name})`, o);
    o.verdict.isVerdict = true;
  }
  return o.verdict;
}

// merge two worlds (D-9/D-10 entanglement, S-57): a lane absorbs a hold
function merge(a, b) {
  a = find(a);
  b = find(b);
  if (a === b) return a;
  stats.merges++;
  let rep = a,
    other = b;
  if (b.kind === "lane" && a.kind !== "lane") (rep = b), (other = a);
  other.rep = rep;
  rep.members.push(other, ...other.members);
  rep.held = rep.held || other.held;
  for (const n of other.nodes) rep.nodes.add(n);
  for (const m of other.owed) rep.owed.add(m);
  other.nodes.clear();
  other.owed.clear();
  // one record per (effect, world): a second one for the same effect is
  // superseded by a run in the merged world
  const byEffect = new Map();
  for (const r of [...rep.records, ...other.records]) {
    const prev = byEffect.get(r.effect);
    if (prev) {
      disposeRecord(prev.id < r.id ? prev : r, "merge");
      byEffect.set(r.effect, prev.id < r.id ? r : prev);
    } else byEffect.set(r.effect, r);
  }
  rep.records = new Set([...byEffect.values()].filter(r => !r.disposed));
  other.records = new Set();
  for (const r of rep.records) queueExec(r.effect, rep);
  if (other.guessLane && !rep.guessLane) rep.guessLane = other.guessLane;
  if (other.verdict && !rep.verdict) rep.verdict = other.verdict;
  if (rep.held) for (const n of rep.nodes) stageVerdict(n, rep);
  log.push(`merge ${other.name}->${rep.name}`);
  return rep;
}

// ---------------------------------------------------------------- memos
const allMemos = [];
export class Memo extends Node {
  constructor(fn, name, owner) {
    super(name, NONE);
    allMemos.push(this);
    this.fn = fn;
    this.deps = [];
    this.dirty = new Set(); // worlds this unowned memo must recompute for
    this.stale = false; // owned version needs recompute in its owner's world
    this.flight = null;
    this.parked = null; // main's `_parked`: a frame flight kept beside the lane seat
    this.lastProbed = new Set();
    this.predictJoin = new Set();
    this.children = [];
    this.cleanups = [];
    this.parentOwner = owner;
    this.committedFlight = null;
  }
}
export function memo(fn, name = "m") {
  const m = new Memo(fn, name, ctx?.owner || null);
  if (ctx?.owner) ctx.owner.children.push(m);
  const read = () => readNode(m);
  read.node = m;
  return read;
}

const memoQueue = new Map(); // memo -> Set(world)
function queueMemo(m, w) {
  if (landingNotify && find(w) === SCREEN) landingMemos.add(m);
  let s = memoQueue.get(m);
  if (!s) memoQueue.set(m, (s = new Set()));
  s.add(find(w));
}

// which world a dirty unowned memo computes in (S-51: display first, frame owed)
function memoTarget(m) {
  const ws = [...m.dirty].map(find).filter((w, i, a) => a.indexOf(w) === i && (w === SCREEN || !w.done));
  if (!ws.length) return null;
  const nonScreen = ws.filter(w => w !== SCREEN);
  if (!nonScreen.length) return SCREEN;
  // a verdict lane beside its own hold, for a memo that probed the hold's node
  const V = nonScreen.find(w => w.isVerdict);
  if (V) {
    const H = find(V.parent);
    if (nonScreen.includes(H) && probesNodeOf(m, H)) {
      H.owed.add(m);
      m.dirty.delete(H);
      for (const w of nonScreen) if (w !== V && w !== H) merge(V, w);
      return find(V);
    }
  }
  let t = nonScreen[0];
  for (const w of nonScreen.slice(1)) t = merge(t, w);
  return t;
}
function probesNodeOf(m, H) {
  for (const n of m.lastProbed) if (ownedBy(n, H)) return true;
  return false;
}

function memoValue(m, w) {
  w = find(w);
  if (m.disposed) return m.value === NONE ? NR : m.value;
  if (m.parked && find(m.parked.world) === w) {
    return m.parked.flight ? NR : m.parked.value;
  }
  const o = m.owner ? find(m.owner) : null;
  if (o && o === w) {
    if (m.stale) recompute(m, w);
    if (m.flight || m.waiting) return NR;
    return m.pending !== NONE ? m.pending : m.value === NONE ? NR : m.value;
  }
  if (!o) {
    if (m.value === NONE && !m.flight) {
      recompute(m, w); // first compute: born in the reader's world (D-2)
      return memoValue(m, w);
    }
    if (m.dirty.size) {
      const t = memoTarget(m);
      if (t && (t === w || t === SCREEN) && !memoDepsMoved(m, t)) m.dirty.delete(t);
      else if (t && (t === w || t === SCREEN)) {
        recompute(m, t);
        return memoValue(m, w);
      }
    }
  }
  if (m.value === NONE) return NR;
  return m.committedFlight ? NR : m.value;
}

function disposeChildren(list) {
  for (let i = list.length - 1; i >= 0; i--) disposeOwned(list[i]);
  list.length = 0;
}
function runCleanups(list) {
  for (let i = list.length - 1; i >= 0; i--) list[i]();
  list.length = 0;
}
function disposeOwned(c) {
  if (c instanceof Memo) disposeMemo(c);
  else if (c instanceof Effect) disposeEffect(c);
}
function abortFlight(f) {
  if (f && !f.done && !f.aborted) {
    f.aborted = true;
    log.push(`gone ${f.key}`);
    const i = openAsks.indexOf(f);
    if (i !== -1) openAsks.splice(i, 1);
  }
}
function disposeMemo(m) {
  if (m.disposed) return;
  m.disposed = true;
  disposeChildren(m.children);
  runCleanups(m.cleanups);
  if (m.zombies) disposeChildren(m.zombies.children), runCleanups(m.zombies.cleanups);
  abortFlight(m.flight);
  abortFlight(m.parked?.flight);
  abortFlight(m.committedFlight);
  for (const d of m.deps) d.node.subs.delete(m);
  if (m.owner) find(m.owner).nodes.delete(m);
  if (m.parked) find(m.parked.world).nodes.delete(m);
}

function recompute(m, w) {
  w = find(w);
  if (process.env.TRACE) log.push(`compute ${m.name}@${w.name}`);
  m.dirty.delete(w);
  if (w === SCREEN) m.dirty.delete(SCREEN);
  m.stale = false;
  const ownerBefore = m.owner ? find(m.owner) : null;
  for (let attempt = 0; attempt < 4; attempt++) {
    // a recompute replaces the previous run's children (never shown if held)
    // the shown value's children outlive a held re-run until it commits (main's zombies)
    if (m.childrenShown && w !== SCREEN && !m.zombies) {
      m.zombies = { children: m.children, cleanups: m.cleanups };
      // displaced by w's run: they do no work in w (they go when w commits)
      for (const c of m.children) c.zombieIn = w;
      m.children = [];
      m.cleanups = [];
      stats.zombies = (stats.zombies || 0) + 1;
    } else {
      disposeChildren(m.children);
      runCleanups(m.cleanups);
    }
    m.childrenShown = false;
    if (w !== SCREEN && !ownerBefore && !m.keptDeps && m.value !== NONE && !m.parked) m.keptDeps = m.deps;
    else {
      const kept = m.keptDeps ? new Set(m.keptDeps.map(d => d.node)) : null;
      for (const d of m.deps) if (!kept || !kept.has(d.node)) d.node.subs.delete(m);
    }
    const pass = {
      kind: "memo",
      memo: m,
      world: w,
      deps: [],
      sub: m,
      owner: m,
      probes: new Set(),
      served: new Map(),
      restart: null
    };
    const prev = ctx;
    ctx = pass;
    let v,
      thrown = false;
    try {
      v = m.fn(m.value === NONE ? undefined : m.value);
    } catch (e) {
      if (e !== NR) {
        ctx = prev;
        throw e;
      }
      thrown = true;
    } finally {
      ctx = prev;
    }
    // D-25 posture check: a prediction the pass contradicted restarts it
    let wrong = null;
    for (const [n, how] of pass.served) {
      if (how === "screen" && !pass.probes.has(n)) wrong = ["join", n];
      if (how === "joined" && pass.probes.has(n)) wrong = ["probe", n];
    }
    if (pass.restart) wrong = pass.restart;
    if (wrong) {
      stats.restarts++;
      stats.restartsBy[m.name] = (stats.restartsBy[m.name] || 0) + 1;
      log.push(`restart ${m.name} (${wrong[0]} ${wrong[1].name})`);
      if (wrong[0] === "join") m.predictJoin.add(wrong[1]);
      else m.predictJoin.delete(wrong[1]);
      m.lastProbed = pass.probes;
      w = pass.world0 ?? w;
      continue;
    }
    m.deps = pass.deps;
    m.lastProbed = pass.probes;
    for (const n of pass.probes) m.predictJoin.delete(n);
    settleMemo(m, find(pass.world), thrown ? NR : v, ownerBefore);
    return;
  }
  throw new Error(`memo ${m.name} restarted too often`);
}

function settleMemo(m, w, v, ownerBefore) {
  if (v === NR) {
    // waiting on another node's flight in w: pending, no value of its own
    setOwned(m, w, NONE, ownerBefore);
    m.flight = null;
    m.waiting = true;
    notify(m, w === SCREEN ? ensureHoldFor(m) : w);
    return;
  }
  m.waiting = false;
  if (v instanceof Flight) {
    const f = v;
    f.owner = m;
    if (w === SCREEN) w = ensureHoldFor(m);
    abortFlight(m.flight);
    m.flight = f;
    setOwned(m, w, NONE, ownerBefore);
    markHeld(w);
    f.then(val => {
      if (m.disposed) return;
      if (m.flight === f) {
        m.flight = null;
        const o = m.owner ? find(m.owner) : SCREEN;
        if (o === SCREEN || o.done) {
          m.value = val;
          notify(m, SCREEN);
        } else {
          m.pending = val;
          notify(m, o);
          updateLatest(m, o);
        }
      } else if (m.parked && m.parked.flight === f) {
        m.parked.flight = null;
        m.parked.value = val;
        notify(m, find(m.parked.world));
      }
    });
    notify(m, w);
    return;
  }
  if (w === SCREEN) {
    dropKept(m);
    buryZombies(m);
    abortFlight(m.flight);
    m.flight = null;
    if (m.owner) {
      find(m.owner).nodes.delete(m);
      m.owner = null;
      m.pending = NONE;
    }
    if (!Object.is(m.value, v)) {
      m.value = v;
      notify(m, SCREEN);
    }
    return;
  }
  abortFlight(m.flight);
  m.flight = null;
  if (Object.is(v, m.value) && !m.parked) {
    // a pass that changed nothing replaced nothing (D-10, D-8)
    const had = m.pending !== NONE || m.owner;
    buryZombies(m);
    if (m.owner) find(m.owner).nodes.delete(m);
    m.owner = null;
    m.pending = NONE;
    if (had) notify(m, w);
    return;
  }
  const changed = !Object.is(m.pending, v) || find(m.owner) !== w;
  setOwned(m, w, v, ownerBefore);
  if (changed) {
    notify(m, w);
    updateLatest(m, w);
  }
}
function buryZombies(m) {
  m.childrenShown = true;
  if (!m.zombies) return;
  disposeChildren(m.zombies.children);
  runCleanups(m.zombies.cleanups);
  m.zombies = null;
}
function dropKept(m) {
  if (!m.keptDeps) return;
  const now = new Set(m.deps.map(d => d.node));
  for (const d of m.keptDeps) if (!now.has(d.node)) d.node.subs.delete(m);
  m.keptDeps = null;
}
function setOwned(m, w, v, ownerBefore) {
  if (ownerBefore && ownerBefore !== w) ownerBefore.nodes.delete(m);
  m.owner = w;
  m.pending = v;
  w.nodes.add(m);
  if (w.held) stageVerdict(m, w);
}
function ensureHoldFor(m) {
  // a committed change that put async on screen is held (F-2): its own hold
  const h = new World("hold", `R(${m.name})`);
  h.held = true;
  return h;
}
function markHeld(w) {
  w = find(w);
  if (w === SCREEN || w.held || w.isVerdict) return;
  w.held = true;
  for (const n of w.nodes) stageVerdict(n, w);
}

// ---------------------------------------------------------------- reads
function readNode(n) {
  if (!ctx || (ctx.kind !== "memo" && ctx.kind !== "exec")) {
    // untracked/imperative: the screen
    const v = n instanceof Memo ? memoValue(n, SCREEN) : n.value;
    if (v === NR) throw NR;
    return v;
  }
  let w = find(ctx.world);
  if (ctx.kind === "memo") {
    const o = n instanceof Memo ? (n.owner ? find(n.owner) : null) : heldOwner(n);
    // a lane's world is the screen plus its own staging: its own guesses and
    // its parent hold's values are not another world's work to join (F-6)
    const ahead = w !== SCREEN && w.kind === "lane" && ((n.guessLane && !n.guessShown && find(n.guessLane) === w) || (w.parent && o === find(w.parent)));
    if (o && o !== w && o.kind === "hold" && !o.done && !ahead) {
      if (ctx.probes.has(n) || (ctx.memo.lastProbed.has(n) && !ctx.memo.predictJoin.has(n))) {
        ctx.served.set(n, "screen"); // D-25: the pair agrees on the screen
      } else {
        // D-1: a plain read of a held value makes the pass the hold's work
        const before = ctx.deps.slice();
        ctx.world0 ??= w;
        ctx.world = w === SCREEN ? o : merge(w, o);
        ctx.served.set(n, "joined");
        // the prefix must read the same in the joined world (no restart)
        for (const d of before)
          if (!(d.node instanceof Memo) && !Object.is(signalIn(d.node, ctx.world), d.val)) {
            stats.invariantViolations++;
            ctx.restart = ["join-prefix", d.node];
          }
      }
      w = find(ctx.world);
    }
  }
  const v = valueIn(n, w);
  track(n, v);
  if (v === NR) throw NR;
  return v;
}

function companion(x, kind) {
  const key = kind === "p" ? "pc" : "lc";
  if (!x[key]) {
    const c = new Node(`${kind === "p" ? "pending" : "latest"}(${x.name})`, kind === "p" ? false : undefined);
    c.base = x;
    c.optimistic = true;
    x[key] = c;
    if (kind === "l") c.value = c.truth = x.value === NONE ? undefined : x.value;
    else c.truth = false;
    const o = heldOwner(x) || (x.parked ? find(x.parked.world) : null);
    if (o && o.held) stageVerdict(x, o);
  }
  return x[key];
}
function stageVerdict(n, o) {
  o = find(o);
  if (o === SCREEN || o.done) return;
  if (!n.pc && !n.lc) return;
  const V = verdictOf(o);
  if (n.pc && !(n.pc.guessLane === V && n.pc.guessV === true)) {
    n.pc.guessLane = V;
    n.pc.guessV = true;
    n.pc.guessShown = false;
    V.nodes.add(n.pc);
    notify(n.pc, V);
  }
  if (n.lc) updateLatest(n, o);
}
function updateLatest(n, o) {
  if (!n.lc) return;
  const v = n.pending !== NONE ? n.pending : NONE;
  if (v === NONE) return; // no newer answer yet: latest keeps the newest one
  const V = verdictOf(o);
  const c = n.lc;
  if (c.guessLane === V && Object.is(c.guessV, v) && !c.guessShown) return;
  c.guessLane = V;
  c.guessV = v;
  c.guessShown = false;
  V.nodes.add(c);
  notify(c, V);
}
function observe(x, kind) {
  if (!ctx || (ctx.kind !== "memo" && ctx.kind !== "exec")) {
    const c = companion(x, kind);
    return c.value;
  }
  const w = find(ctx.world);
  if (ctx.kind === "memo") ctx.probes.add(x);
  const o = x instanceof Memo ? (x.owner ? find(x.owner) : null) : heldOwner(x);
  if (w !== SCREEN && w.kind === "hold" && ((o && o === w) || (x.parked && find(x.parked.world) === w))) {
    // in a hold's own world: as landed
    const c = companion(x, kind);
    if (kind === "p") {
      track(c, false, x);
      return false;
    }
    const v = valueIn(x, w);
    track(x, v);
    if (v === NR) throw NR;
    return v;
  }
  const c = companion(x, kind);
  const v = signalIn(c, w);
  track(c, v);
  if (kind === "l" && v === undefined && x.value === NONE) throw NR;
  return v;
}
export const isPending = fn => observe(fn.node, "p");
export const latest = fn => observe(fn.node, "l");

// ---------------------------------------------------------------- effects
let execSeq = 0;
const allExecs = [];
class Exec {
  constructor(effect, world) {
    allExecs.push(this);
    this.id = ++execSeq;
    this.effect = effect;
    this.world = world;
    this.deps = [];
    this.children = [];
    this.cleanups = [];
    this.value = undefined;
    this.kind = "pure";
    this.disposed = false;
    this.flushNo = 0;
  }
}
class Effect {
  constructor(fn, cb, name, parent, world) {
    this.id = ++nodeSeq;
    this.fn = fn;
    this.cb = cb;
    this.name = name;
    this.parent = parent;
    this.screen = null;
    this.records = new Map(); // world -> Exec
    this.disposed = false;
    this.born = world; // world it was created in
    this.cbCleanup = null;
  }
  recordFor(w) {
    w = find(w);
    for (const [k, r] of this.records) if (find(k) === w && !r.disposed) return r;
    return null;
  }
}
let effectsAll = [];
export function effect(fn, cb, name = "e") {
  const parent = ctx?.owner || null;
  const w = ctx?.world ? find(ctx.world) : rootWorld ? find(rootWorld) : SCREEN;
  const e = new Effect(fn, cb, name, parent, w);
  effectsAll.push(e);
  if (parent) parent.children.push(e);
  // first execution, in the creating world, now
  runExec(e, w);
  return e;
}
export function onCleanup(f) {
  if (ctx?.owner) ctx.owner.cleanups.push(f);
}

function runExec(e, w) {
  w = find(w);
  if (e.disposed) return null;
  for (let p = e.parent; p; p = p instanceof Exec ? p.effect.parent : p.parentOwner)
    if (p.disposed) escape("schedule", `${e.name} ran under discarded owner`);
  const x = new Exec(e, w);
  x.flushNo = flushNo;
  const prev = ctx;
  ctx = { kind: "exec", exec: x, world: w, deps: x.deps, sub: x, owner: x };
  if (w === SCREEN) stats.execRuns.screen++;
  else stats.execRuns.record++;
  try {
    x.value = e.fn();
    x.kind = x.children.length || x.cleanups.length ? "owning" : "pure";
  } catch (err) {
    if (err !== NR) throw err;
    x.kind = "waiting";
  } finally {
    ctx = prev;
  }
  if (w === SCREEN) {
    if (x.kind === "waiting") {
      // the screen cannot wait (F-2): keep showing the old execution
      log.push(`screen-wait ${e.name}`);
      disposeExec(x);
      return null;
    }
    const old = e.screen;
    e.screen = x;
    if (old) unlinkExec(old);
    applyCallback(e, x, old);
    if (old) disposeExecOwned(old), (old.disposed = true);
    register(x);
    return x;
  }
  const old = e.recordFor(w);
  if (old) {
    stats.supersede++;
    disposeRecord(old, "supersede");
  }
  e.records.set(w, x);
  w.records.add(x);
  stats.liveRecords++;
  stats.maxLiveRecords = Math.max(stats.maxLiveRecords, stats.liveRecords);
  stats.maxRecordsPerEffect = Math.max(stats.maxRecordsPerEffect, e.records.size);
  if (x.kind === "pure") stats.frameEvalPure++;
  return x;
}
function applyCallback(e, x, old) {
  if (!e.cb) return;
  // an effect owned by a discarded or unpromoted execution never reaches the screen
  for (let p = e.parent; p; p = p instanceof Exec ? p.effect.parent : p.parentOwner) {
    if (p instanceof Exec && (p.disposed || p.world !== SCREEN)) escape("ownership", `callback of ${e.name} under ${p.disposed ? "discarded" : "unpromoted"} ${p.effect.name}`);
    if (p instanceof Memo && p.disposed) escape("ownership", `callback of ${e.name} under disposed ${p.name}`);
  }
  if (old && old.cbCleanup) old.cbCleanup(), (old.cbCleanup = null);
  const v = e.cb(x.value, old ? old.value : undefined);
  if (typeof v === "function") x.cbCleanup = v;
}
function unlinkExec(x) {
  for (const d of x.deps) d.node.subs.delete(x);
}
function disposeExecOwned(x) {
  disposeChildren(x.children);
  runCleanups(x.cleanups);
}
function disposeExec(x) {
  if (x.disposed) return;
  x.disposed = true;
  if (x.cbCleanup) x.cbCleanup(), (x.cbCleanup = null);
  unlinkExec(x);
  disposeExecOwned(x);
}
function disposeRecord(r, why) {
  if (r.disposed) return;
  const e = r.effect;
  for (const [k, v] of e.records) if (v === r) e.records.delete(k);
  find(r.world).records.delete(r);
  r.world.records?.delete(r);
  stats.liveRecords--;
  if (why === "p1") stats.withdrawP1++;
  else if (why !== "supersede") stats.withdrawOther++;
  disposeExec(r);
}
function disposeEffect(e) {
  if (e.disposed) return;
  e.disposed = true;
  for (const r of [...e.records.values()]) disposeRecord(r, "owner");
  if (e.screen) disposeExec(e.screen);
}
// a screen execution that reads a value another world holds owes that world
// a run of the effect (stale-reader registration; it records demand only)
function register(x) {
  for (const d of x.deps) {
    const n = d.node.base ? null : d.node;
    if (!n) continue;
    for (const w of live()) if (ownedBy(n, w) && !x.effect.recordFor(w)) queueExec(x.effect, w);
  }
}

// ---------------------------------------------------------------- notify
const execQueue = new Map(); // effect -> Set(world)
const p1Queue = new Set();
let landingNotify = false;
const landingExecs = new Set();
const landingMemos = new Set();
function queueExec(e, w) {
  if (landingNotify && find(w) === SCREEN) landingExecs.add(e);
  let s = execQueue.get(e);
  if (!s) execQueue.set(e, (s = new Set()));
  s.add(find(w));
}
function notify(n, w) {
  w = find(w);
  for (const sub of [...n.subs]) {
    stats.notifyVisits++;
    if (w !== SCREEN) stats.heldNotifyVisits++;
    if (sub instanceof Memo) memoNotify(sub, n, w);
    else execNotify(sub, w);
  }
}
function memoNotify(m, n, w) {
  if (m.disposed) return;
  if (m.zombieIn && w !== SCREEN && find(m.zombieIn) === w) return;
  if (process.env.TRACE) log.push(`mn ${m.name}<-${n.name}@${w.name} own=${m.owner?.name} park=${m.parked?.world.name}`);
  const o = m.owner ? find(m.owner) : null;
  if (w === SCREEN) {
    if (o && !o.done) m.stale = true, queueMemo(m, o);
    else m.dirty.add(SCREEN), queueMemo(m, SCREEN);
    return;
  }
  if (m.parked && (find(m.parked.world) === w || w.kind === "hold")) {
    // the parked frame run is its hold's pending run: a change in that world
    // (or a hold joining it, D-9) supersedes it, and the hold asks its own
    // question at the landing (S-51)
    const t = merge(w, m.parked.world);
    abortFlight(m.parked.flight);
    m.parked = null;
    t.owed.add(m);
    return;
  }
  if (o === w) {
    m.stale = true;
    queueMemo(m, w);
    return;
  }
  if (o && !o.done) {
    if (w.isVerdict && find(w.parent) === o) {
      // S-51, verdict reader whose frame pass opened the hold: park the frame
      // flight (main's `_parked`) and seat the memo in the verdict lane
      if (m.stale) {
        // the frame run is already superseded: nothing to park, the hold asks at the landing
        abortFlight(m.flight);
        o.owed.add(m);
      } else {
        stats.parks++;
        log.push(`park ${m.name}`);
        // the frame run's reads go with its flight (DEVIATION: a second execution on a memo)
        m.parked = { world: o, flight: m.flight, value: m.pending, deps: m.deps };
      }
      m.flight = null;
      m.owner = null;
      m.pending = NONE;
      m.dirty.add(w);
      queueMemo(m, w);
      return;
    }
    if (w.kind === "lane" && !w.isVerdict && w.parent && find(w.parent) === o) {
      // a guess lane over the memo's own hold takes the seat; the hold asks its
      // own question at the landing (lanes are sub-frames, F-6, F-11)
      o.owed.add(m);
      abortFlight(m.flight);
      m.flight = null;
      o.nodes.delete(m);
      m.owner = null;
      m.pending = NONE;
      m.waiting = false;
      m.dirty.add(w);
      queueMemo(m, w);
      return;
    }
    if (o.isVerdict && find(o.parent) === w && m.lastProbed.has(n)) {
      w.owed.add(m); // S-51: the frame's question is asked at the landing
      return;
    }
    m.stale = true; // before the merge: a park the merge triggers sees the run superseded
    merge(w, o); // D-9/D-10, S-57
    queueMemo(m, find(w));
    return;
  }
  m.dirty.add(w);
  queueMemo(m, w);
}
// a memo whose value in w did not change still tells its readers in w
function notifyThrough(m, w) {
  notify(m, w);
}
function execNotify(x, w) {
  if (x.disposed) return;
  const e = x.effect;
  if (e.disposed) return;
  if (e.zombieIn && w !== SCREEN && find(e.zombieIn) === w) return;
  if (x === e.screen) {
    if (w === SCREEN) queueExec(e, SCREEN);
    else if (!e.recordFor(w)) queueExec(e, w);
    return;
  }
  const rw = find(x.world);
  if (w === SCREEN) p1Queue.add(x);
  else if (rw === w) queueExec(e, w);
  else stats.heldNotifyWasted++;
}

// ---------------------------------------------------------------- flush
let flushNo = 0;
let rootWorld = null;
export function render(fn, name = "root") {
  const R = new World("hold", name);
  R.held = true;
  const prevRoot = rootWorld;
  rootWorld = R;
  const prev = ctx;
  ctx = { kind: "root", world: R, owner: { children: [], cleanups: [] } };
  try {
    fn();
  } finally {
    ctx = prev;
    rootWorld = prevRoot;
  }
  flush();
  return R;
}

function execStale(x, w) {
  // is any dependency's value in w different from what x read?
  for (const d of x.deps) {
    const v = depValue(d, w);
    if (!Object.is(v, d.val)) return true;
  }
  return false;
}

function runMemoQueue() {
  let did = false;
  while (memoQueue.size) {
    const m = [...memoQueue.keys()].sort((a, b) => a.id - b.id)[0];
    memoQueue.delete(m);
    if (m.disposed) continue;
    if (m.zombieIn && !find(m.zombieIn).done) m.dirty.delete(find(m.zombieIn));
    did = true;
    const o = m.owner ? find(m.owner) : null;
    if (o && !o.done) {
      if (m.stale && memoDepsMoved(m, o)) recompute(m, o);
      else m.stale = false;
    } else if (m.dirty.size) {
      if (!m.subs.size && m.value !== NONE) continue; // unread: laziness (#4474)
      const t = memoTarget(m);
      const fromLanding = landingMemos.delete(m);
      if (t && memoDepsMoved(m, t)) {
        if (fromLanding && t === SCREEN) stats.landing.memoScreenRederive = (stats.landing.memoScreenRederive || 0) + 1;
        recompute(m, t);
      }
      else if (t) m.dirty.delete(t);
    }
  }
  return did;
}
// a memo is recomputed only if something it read reads differently in w (P1)
function memoDepsMoved(m, w) {
  if (m.value === NONE || m.flight || m.waiting) return true;
  for (const d of m.deps) if (!Object.is(depValue(d, w), d.val)) return true;
  return false;
}
function runExecQueue() {
  let did = false;
  const order = [...execQueue.keys()].sort((a, b) => a.id - b.id);
  for (const e of order) {
    const ws = execQueue.get(e);
    execQueue.delete(e);
    if (e.disposed) continue;
    for (const w of ws) {
      const fw = find(w);
      if (fw !== SCREEN && fw.done) continue;
      if (e.zombieIn && fw !== SCREEN && find(e.zombieIn) === fw) continue;
      did = true;
      if (fw === SCREEN) {
        if (!e.screen) continue;
        const fromLanding = landingExecs.delete(e);
        if (execStale(e.screen, SCREEN)) {
          if (fromLanding) stats.landing.pureRederive++;
          runExec(e, SCREEN);
        }
      } else {
        const r = e.recordFor(fw);
        if (r && !execStale(r, fw)) continue;
        // a world whose values the screen already shows needs no record
        runExec(e, fw);
      }
    }
    if (memoQueue.size) return did;
  }
  return did;
}
function runP1() {
  let did = false;
  for (const r of [...p1Queue]) {
    p1Queue.delete(r);
    if (r.disposed) continue;
    did = true;
    const e = r.effect;
    const G = find(r.world);
    const sx = e.screen;
    const readsG = sx && sx.deps.some(d => ownedBy(d.node, G) || (d.node.base && ownedBy(d.node.base, G)));
    const bornHere = e.born && find(e.born) === G && !sx;
    if (!readsG && !bornHere) disposeRecord(r, "p1");
    else if (execStale(r, G)) queueExec(e, G);
  }
  return did;
}

function waitingIn(w) {
  for (const r of w.records) if (r.kind === "waiting" && !r.disposed) return true;
  return false;
}
function lanesOf(w) {
  return live().filter(l => l.kind === "lane" && l.parent && find(l.parent) === w);
}
function laneReady(L) {
  if (waitingIn(L)) return false;
  for (const h of L.members) if (h.kind === "hold" && h.open) return false;
  return true;
}
function laneHasWork(L) {
  for (const n of L.nodes) if ((n.guessLane && find(n.guessLane) === L && !n.guessShown) || (n.owner && find(n.owner) === L)) return true;
  return L.records.size > 0;
}
function holdReady(h) {
  if (h.open || h.members.some(m => m.open)) return false;
  if (waitingIn(h)) return false;
  for (const L of lanesOf(h)) if (laneHasWork(L) && !laneReady(L)) return false;
  return true;
}

let landingPhase = false;
function promoteRecords(w) {
  const recs = [...w.records].filter(r => !r.disposed).sort((a, b) => a.effect.id - b.effect.id || a.id - b.id);
  for (const r of recs) {
    const e = r.effect;
    disposeRecordEntry(r);
    if (e.disposed || r.kind === "waiting") {
      disposeExec(r);
      continue;
    }
    stats.landing.promoted++;
    const old = e.screen;
    r.world = SCREEN;
    e.screen = r;
    if (old) unlinkExec(old);
    applyCallback(e, r, old);
    if (old) disposeExecOwned(old), (old.disposed = true);
  }
  for (const r of recs) if (r.effect.screen === r) register(r);
}
function disposeRecordEntry(r) {
  const e = r.effect;
  for (const [k, v] of e.records) if (v === r) e.records.delete(k);
  find(r.world).records.delete(r);
  stats.liveRecords--;
}

function commitNodes(w, changed) {
  for (const n of [...w.nodes]) {
    if (n.parked && find(n.parked.world) === w) {
      // S-51: the landing adopts the parked frame flight's answer
      const v = n.parked.value;
      const pd = n.parked.deps;
      n.parked = null;
      for (const d of n.deps) d.node.subs.delete(n);
      n.deps = pd;
      for (const d of pd) d.node.subs.add(n);
      stats.adoptions = (stats.adoptions || 0) + 1;
      if (!Object.is(n.value, v)) (n.value = v), changed.add(n);
      continue;
    }
    if (n.owner && find(n.owner) === w) {
      if (n.flight) continue; // not ready: should not land
      if (n.pending !== NONE) {
        if (n.optimistic) {
          n.truth = n.pending;
          if (!n.guessShown) n.value = n.pending, changed.add(n);
        } else if (!Object.is(n.value, n.pending)) (n.value = n.pending), changed.add(n);
      }
      n.pending = NONE;
      n.owner = null;
      if (n instanceof Memo) {
        dropKept(n);
        buryZombies(n);
        n.waiting = false;
        updateCompanionTruth(n);
      }
    }
    if (n.guessLane && find(n.guessLane) === w && !n.guessShown) {
      n.guessShown = true;
      n.value = n.guessV;
      changed.add(n);
    }
  }
  for (const n of changed) if (!n.base) updateCompanionTruth(n);
  // a lane keeps its shown guesses: they revert when it ends (F-11)
  for (const n of [...w.nodes]) if (!(w.kind === "lane" && n.guessLane && find(n.guessLane) === w)) w.nodes.delete(n);
}
function updateCompanionTruth(n) {
  if (n.lc) {
    n.lc.truth = n.value;
    if (!n.lc.guessShown && !Object.is(n.lc.value, n.value)) (n.lc.value = n.value), notify(n.lc, SCREEN);
  }
}
function endLane(L, changed) {
  L.done = true;
  for (const r of [...L.records]) disposeRecord(r, "lane-end");
  for (const n of allNodesGuessedBy(L)) {
    if (n.guessShown) {
      n.guessShown = false;
      n.value = n.truth;
      changed.add(n);
    }
    n.guessLane = null;
    n.guessV = NONE;
  }
  for (const n of [...L.nodes]) if (n.owner && find(n.owner) === L) (n.owner = null), (n.pending = NONE), abortFlight(n.flight), (n.flight = null);
  log.push(`end ${L.name}`);
}
function allNodesGuessedBy(L) {
  return [...L.nodes].filter(n => n.guessLane === L || (n.guessLane && find(n.guessLane) === L));
}

// a shown guess reverts as its hold's write of the truth (F-11): staged
// before the landing so what derives from it is the hold's work
function stageReverts(h) {
  const L = h.guessLane && find(h.guessLane);
  if (!L || L.kind !== "lane") return false;
  let did = false;
  for (const n of allNodesGuessedBy(L)) {
    if (!n.guessShown || Object.is(n.guessV, n.truth)) continue;
    if (n.owner && find(n.owner) === h) continue;
    n.pending = n.truth;
    n.owner = h;
    h.nodes.add(n);
    notify(n, h);
    did = true;
  }
  return did;
}
function landHold(h) {
  if (process.env.TRACE) log.push(`try-land ${h.name} owed=${[...h.owed].map(m => m.name)} nodes=${[...h.nodes].map(n => n.name + "=" + String(n.pending) + (n.parked ? "/parked" : ""))}`);
  if (stageReverts(h)) return false;
  // S-51: display-postured memos owe the frame's question at the landing
  if (h.owed.size) {
    for (const m of h.owed) {
      if (m.disposed) continue;
      const ow = m.owner ? find(m.owner) : null;
      if (ow && ow !== h && !ow.done) {
        if (!(ow.isVerdict && find(ow.parent) === h)) continue;
        // the landing's question supersedes its own verdict seat's (one version, D-9)
        abortFlight(m.flight);
        m.flight = null;
        ow.nodes.delete(m);
        m.owner = null;
        m.pending = NONE;
        m.waiting = false;
      }
      m.dirty.add(h);
      m.dirty.delete(SCREEN);
      queueMemo(m, h);
      stats.landing.memoRederive++;
      log.push(`frame-question ${m.name}`);
      // the memo is h's work now: compute it in h's world, not the lane's
      m.lastProbed = new Set();
    }
    h.owed.clear();
    return false;
  }
  log.push(`land ${h.name}`);
  landingPhase = true;
  const changed = new Set();
  commitNodes(h, changed);
  for (const x of h.members) if (x.kind === "hold") x.done = true;
  promoteRecords(h);
  h.done = true;
  for (const L of lanesOf(h)) endLane(L, changed);
  if (h.verdict && !h.verdict.done) endLane(h.verdict, changed);
  landingNotify = true;
  for (const n of changed) notify(n, SCREEN);
  landingNotify = false;
  return true;
}
function revealLane(L) {
  log.push(`reveal ${L.name}`);
  landingPhase = true;
  const changed = new Set();
  commitNodes(L, changed);
  for (const x of L.members) if (x.kind === "hold") x.done = true;
  promoteRecords(L);
  if (L.verdict && !L.verdict.done) endLane(L.verdict, changed);
  if (L.isVerdict && L.parent) {
    // nothing else: the parent still holds
  }
  landingNotify = true;
  for (const n of changed) notify(n, SCREEN);
  landingNotify = false;
}

export function flush() {
  if (inFlush) return;
  inFlush = true;
  flushNo++;
  try {
    for (let guard = 0; guard < 10000; guard++) {
      landingPhase = false;
      if (runMemoQueue()) continue;
      if (runExecQueue()) continue;
      if (runP1()) continue;
      // judge: lanes reveal, then holds land, one at a time (F-6: lanes first)
      let acted = false;
      for (const L of live().filter(w => w.kind === "lane")) {
        if (laneHasWork(L) && laneReady(L) && (!L.isVerdict || verdictRevealable(L))) {
          revealLane(L);
          acted = true;
          break;
        }
      }
      if (acted) continue;
      for (const h of live().filter(w => w.kind === "hold")) {
        if (holdReady(h)) {
          landHold(h);
          acted = true;
          break;
        }
      }
      if (acted) continue;
      break;
    }
    // pure records do not outlive the flush (no retained result for pure work)
    for (const w of live())
      for (const r of [...w.records]) if (r.kind === "pure" && r.effect.screen) disposeRecordEntry(r), disposeExec(r);
  } finally {
    inFlush = false;
    landingPhase = false;
    flushHold = null; // a later flush's writes are a new hold unless they touch a held node
  }
}
function verdictRevealable(L) {
  return laneReady(L);
}

// ---------------------------------------------------------------- asks
export const openAsks = [];
export function ask(key) {
  const f = new Flight(key);
  openAsks.push(f);
  stats.asks++;
  log.push(`ask ${key}`);
  return f;
}
export function answer(key, value = key) {
  const i = openAsks.findIndex(f => f.key === key);
  if (i === -1) throw new Error(`no open ask ${key}`);
  const [f] = openAsks.splice(i, 1);
  f.done = true;
  f.value = value;
  for (const cb of f.cbs) cb(value);
  flush();
}
export function answerLast(key, value = key) {
  let i = -1;
  for (let j = openAsks.length - 1; j >= 0; j--) if (openAsks[j].key === key) (i = j), (j = -1);
  if (i === -1) throw new Error(`no open ask ${key}`);
  const [f] = openAsks.splice(i, 1);
  f.done = true;
  f.value = value;
  for (const cb of f.cbs) cb(value);
  flush();
}
export const pendingAsks = () => openAsks.map(f => f.key);
export const liveWorlds = () => live().map(w => w.name);
export function recordCount(e) {
  return [...e.records.values()].filter(r => !r.disposed).length;
}
export function linksOf(e) {
  let n = e.screen ? e.screen.deps.length : 0;
  for (const r of e.records.values()) if (!r.disposed) n += r.deps.length;
  return n;
}
export function untrack(fn) {
  const prev = ctx;
  ctx = null;
  try {
    return fn();
  } finally {
    ctx = prev;
  }
}
// ---------------------------------------------------------------- audit
// A discarded execution's obligations must not escape through subscriptions,
// scheduling, ownership or hold membership (validation experiment, 12-19).
export const escapes = [];
function escape(kind, what) {
  stats.escapes = (stats.escapes || 0) + 1;
  escapes.push(`${kind}: ${what}`);
}
export function audit() {
  const dead = allExecs.filter(x => x.disposed);
  for (const x of dead) {
    for (const d of x.deps) if (d.node.subs.has(x)) escape("subscriptions", `${x.effect.name}#${x.id} still subscribed to ${d.node.name}`);
    for (const c of x.children) if (!c.disposed) escape("ownership", `${x.effect.name}#${x.id} child ${c.name} alive`);
    if (x.cleanups.length) escape("ownership", `${x.effect.name}#${x.id} cleanups not run`);
    for (const w of allWorlds) if (w.records.has(x)) escape("membership", `${x.effect.name}#${x.id} still in ${w.name}`);
    if ([...x.effect.records.values()].includes(x)) escape("membership", `${x.effect.name}#${x.id} still the effect's record`);
    if (p1Queue.has(x)) escape("schedule", `${x.effect.name}#${x.id} queued for P1`);
  }
  for (const m of allMemos.filter(m => m.disposed)) {
    for (const d of m.deps) if (d.node.subs.has(m)) escape("subscriptions", `disposed ${m.name} still subscribed to ${d.node.name}`);
    for (const w of allWorlds) if (!w.done && (w.nodes.has(m) || w.owed.has(m))) escape("membership", `disposed ${m.name} still in ${w.name}`);
  }
  for (const e of effectsAll) if (e.disposed && (execQueue.has(e) || e.records.size)) escape("schedule", `disposed ${e.name} queued or holding records`);
  for (const f of openAsks) if (f.owner && f.owner.disposed) escape("flights", `${f.key} asked by disposed ${f.owner.name}`);
  for (const w of allWorlds) if (w.done) for (const r of w.records) escape("membership", `landed ${w.name} keeps ${r.effect.name}#${r.id}`);
  const out = escapes.splice(0);
  return out;
}
export function resetAll() {
  allExecs.length = 0;
  allMemos.length = 0;
  escapes.length = 0;
  reset();
  effectsAll = [];
  memoQueue.clear();
  execQueue.clear();
  p1Queue.clear();
  execSeq = 0;
  flushNo = 0;
  rootWorld = null;
}
// diagnostics for cases: the execution running now, and its world's name
export const currentExec = () => (ctx && ctx.kind === "exec" ? ctx.exec : null);
export const worldName = w => (find(w) === SCREEN ? "screen" : find(w).name);
