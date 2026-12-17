// Two-phase prototype: ordinary propagation + staging (base) with optimism as
// a second, sequential propagation over the same heap. Regions between
// `//@opt` and `//@end` are the optimism layer; strip.js removes them to build
// the base engine used for measurement.
//
// Per node: `v` is committed (the screen). A hold stages a proposal `pv` in a
// group (the frame). The optimism layer adds a display proposal `dv` in a
// lane group (what the screen shows next, ahead of the frame).
// Links: `deps` are the display role (in `src.subs`), `pdeps` the proposal
// role (in `src.psubs`), present only while the node is diverged. A held pass
// parks the committed links as the display set at the commit step (D-10),
// as ownership parks the displayed children (zombies).
// One pass function runs both views; one bucketed heap carries both phases
// (bit 1 frame, bit 2 display) and drains them in sequence.

export const NONE = Symbol("none");
const EMPTY = Object.freeze([]); // no children, no links
export class NotReady extends Error {}
const RESTART = new NotReady(); // a pass starts over (thrown through user code like NotReady)
const NOT_READY = new NotReady(); // thrown as is: no stack captured per read

let clock = 0;
let hid = 0;
let nid = 0;
let rid = 0; // run ids: a child records the run of its owner that made it
let cur = null; // running pass {n, view, links, holds, lanes, kids, clean, loud}
let owner = null;
let curHold = null; // hold of the running action body
let F = null; // this flush's frame group
let flushing = false;
let scheduled = false;
const fx = new Set(); // render effects to re-run, in creation order
let fxLow = Infinity; // the lowest id added since the effect phase sorted them
const fxAdd = e => (fx.add(e), e.id < fxLow && (fxLow = e.id));
const openHolds = new Set();
// Holds to judge again: a hold is reconsidered only when something about it
// changed (a question asked, answered or superseded, its action ended, its
// membership, or a reader lost by a node it holds); unrelated work judges none.
const dirty = new Set();
const touch = g => g && !(g = root(g)).lane && dirty.add(g); // lanes land in their own phase
// nodes whose frame pass ran this flush: a list and a stamp on the node (no hash table regrown every flush)
const ran = {
  list: [],
  ep: 1,
  has: n => n.ranEp === ran.ep,
  add(n) {
    if (n.ranEp !== this.ep) (n.ranEp = this.ep), this.list.push(n);
  },
  clear() {
    this.ep++;
    this.list.length = 0;
  }
};
const R = ran.list; // walked by index: for-of left an iterator per loop in commitStep
const reframe = new Set(); // effects whose hold merged after their frame pass: computed again for the merged hold
const stale = new Set(); // render effects whose inputs have a proposal this flush
const deferred = new Set(); // zombies: children whose owner may replace them in this flush

export const stats = { p: 0, d: 0, e: 0, ready: 0, visit: 0, land: 0, scan: 0, climb: 0, byName: {}, names: true }; // `names: false` skips per-name counts (benchmarks)
function count(n, k) {
  stats[k]++;
  if (!stats.names) return; // per-name counts once a test resets the stats
  const b = (stats.byName[n.name] ||= { p: 0, d: 0, e: 0 });
  b[k]++;
}
export function resetStats() {
  stats.p = stats.d = stats.e = stats.ready = stats.visit = stats.land = stats.scan = stats.climb = 0;
  stats.byName = {};
}

// ---- heap: one per phase, intrusive lists by height (main's heap) --------------------
// A node's bit says which phase wants it; it sits once in each phase's heap, at
// the height it had when queued, so it can leave in O(1).
function makeHeap(NX, PV, AT) {
  const b = [];
  let min = Infinity,
    size = 0;
  const del = n => {
    const h = n[AT], head = b[h], nx = n[NX];
    if (n === head) {
      b[h] = nx;
      if (nx) nx[PV] = n[PV];
    } else (n[PV][NX] = nx), ((nx || head)[PV] = n[PV]);
    n[NX] = n[PV] = null;
    size--;
  };
  return {
    add(n) {
      const h = (n[AT] = n.h), head = b[h];
      n[NX] = null;
      if (!head) (b[h] = n), (n[PV] = n);
      else (n[PV] = head[PV]), (head[PV][NX] = n), (head[PV] = n);
      size++;
      if (h < min) min = h;
    },
    del,
    pop() {
      for (; min < b.length; min++) {
        const n = b[min];
        if (n) return del(n), n;
      }
      min = Infinity;
      return null;
    },
    size: () => size,
    min: () => min
  };
}
const heaps = [null, makeHeap("qn1", "qp1", "qh1"), makeHeap("qn2", "qp2", "qh2")];
function enqueue(n, bit) {
  if (n.disposed || n.q & bit) return;
  n.q |= bit;
  heaps[bit].add(n);
}
function dequeue(n, bit) {
  if (n.q & bit) (n.q &= ~bit), heaps[bit].del(n);
}
const reach = (n, via) => {
};
const p1 = (n, via) => {
  // a render effect computes in the frame only when some hold waits on a question
  // (commitStep): its next reads are that hold's demand (F-3)
  if (n.kind === "e") return reach(n, via), stale.add(n), (n.pv = NONE); // its frame value is stale until it computes again
  reach(n, via);
  enqueue(n, 1);
};
function drain(bit, fn) {
  const H = heaps[bit];
  for (let n; (n = H.pop()); ) (n.q &= ~bit), fn(n);
}
const queued = bit => heaps[bit].size() > 0;

// ---- holds and lanes: groups that land together --------------------------------------
class Group {
  constructor(lane) {
    this.id = ++hid;
    this.up = null;
    this.members = new Set();
    this.pending = new Set();
    this.open = 0;
    this.lane = lane;
    this.imp = false; // members are implicit: the nodes in `ran` it holds (the flush group, until it needs a set)
    this.ended = false;
    this.r = this.t = 0; // landing round and time (`stamp`)
  }
}
// A group waits on executions, not nodes: one key per outstanding question.
let waits = 0, // questions some hold waits on
  recheck = false; // a question waited for effects to run
function wait(n, P, g) {
  unwait(n, P);
  const k = { n, g };
  root(g).pending.add(k), waits++, touch(g);
  if (P) n.pKey = k;
  else n.dKey = k;
}
function unwait(n, P) {
  const k = P ? n.pKey : n.dKey;
  if (k) root(k.g).pending.delete(k), waits--, touch(k.g), root(k.g).lane && openHolds.forEach(touch); // a lane's question gates holds through faces
  if (P) n.pKey = null;
  else n.dKey = null;
}
// union-find: the root names the group; paths are compressed as they are walked
const root = g => {
  let r = g;
  while (r.up) r = r.up;
  while (g.up && g.up !== r) {
    const n = g.up;
    g.up = r;
    g = n;
  }
  return r;
};
function merge(a, b) {
  if (!a) return b && root(b);
  if (!b) return root(a);
  a = root(a);
  b = root(b);
  if (a === b) return a;
  members(a), members(b);
  // `a` stays the group (its identity matters); it takes the larger sets and adds the smaller
  if (b.members.size > a.members.size) [a.members, b.members] = [b.members, a.members];
  if (b.pending.size > a.pending.size) [a.pending, b.pending] = [b.pending, a.pending];
  for (const m of b.members) a.members.add(m);
  // an effect's frame computed one hold alone: merged, it shows the screen at the landing
  for (const m of a.members) if (m.kind === "e") (m.pv = NONE), reframe.add(m);
  for (const m of b.pending) a.pending.add(m);
  a.open += b.open;
  b.up = a;
  touch(a);
  return a;
}
// A pass's holds (or lanes): one group, or an array once it reads a second one.
const addG = (list, g) => {
  if (!list) return g;
  g = root(g);
  if (!Array.isArray(list)) return root(list) === g ? list : [list, g];
  for (const x of list) if (root(x) === g) return list;
  list.push(g);
  return list;
};
const mergeAll = (g, list) => {
  if (!Array.isArray(list)) return merge(g, list);
  for (const x of list) g = merge(g, x);
  return g;
};
const getF = () => (F && !F.up ? F : ((F = new Group(false)).imp = true, F));
// The flush group's members as a set: made only when something needs one (a merge,
// a hold that stays open, a landing with questions out), from the passes and
// writes it holds this round.
// a node joins a group; the flush group's ordinary members join by being in `ran`
// (once the commit step judges holds, `ran` is about to be dropped: what joins
// then, such as a write by a cleanup a landing runs, joins the set and lands next round)
let sealed = false;
const join = (g, n) => (sealed ? (g.members.add(n), touch(g)) : g.imp && !n.watched ? ran.add(n) : g.members.add(n));
function members(g) {
  if (g.imp) {
    g.imp = false;
    for (let i = 0, n; (n = R[i]); i++) if (n.hold === g && !n.disposed) g.members.add(n);
  }
  return g.members;
}

// ---- nodes ---------------------------------------------------------------------------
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
    this.cclean = false; // that computation read only undiverged sources
    this.deps = EMPTY; // display role (lists are replaced, never changed in place)
    this.rec = null; // links of the computation behind v (same array unless a display pass replaced deps)
    this.sh = this.st = null; // its readers' links (all roles)
    this.n1 = this.n2 = this.n3 = 0; // how many serve display, proposal, committed only
    this.rdc = 0; // the pass that read it last, and how (`rdo`)
    this.rdo = 0;
    this.owner = owner;
    this.born = owner ? owner.rid : 0;
    this.rid = this.prun = 0;
    this.h = owner ? owner.h + 1 : 0; // children run after their owner
    this.q = 0; // phases that want it (bit 1 frame, bit 2 display)
    this.qn1 = this.qp1 = null;
    this.qh1 = this.pe = this.ranEp = this.lt = 0; // lt: the landing it committed in (readers committing with it are skipped)
    this.kids = null;
    this.disposed = false;
    // frame
    this.pv = NONE;
    this.hold = null;
    this.pdeps = null;
    this.prev = null;
    this.pkids = null;
    this.pt = 0;
    this.pclean = false;
    // every node has every field from birth: one shape, so code that sees an async or
    // optimistic node once stays monomorphic for ordinary ones (no lazily added fields)
    this.__kids = null; // children of the running pass
    this.__nw = undefined; // landing scratch: newest value before the landing, dropped after
    this.__lc = this.__pd = false;
    this.__quiet = false;
    this.cb = null; // render effect callback
    this.dormant = false; // released: no reader, no links, computes again when read (F-3)
    this.apply = NONE; // a render effect's landed frame value, applied in the effect phase
    this.pPend = false;
    this.pq = 0;
    this.pKey = this.dKey = null;
    this.pFlight = null;
    this.via = null; // the hold whose change reached it
    this.qn2 = this.qp2 = null; // display heap
    this.qh2 = 0;
    if (owner) (owner.__kids ||= []).push(this);
  }
}

// ---- links: positional, reused (main's links) -------------------------------------------
// A source keeps one intrusive list of its readers' links; a link's role says what
// it serves: 1 display (live), 2 proposal, 3 committed only (D-10 entanglement);
// 0 is detached (a record: what a committed computation read). A reader keeps
// arrays of links; a pass reconciles its reads against the list it replaces by
// position, so an unchanged list is reused as is: no link made, no list touched.
let lid = 0; // list stamps: membership tests without searching
function count3(s, r, d) {
  if (r === 1) s.n1 += d;
  else if (r === 2) s.n2 += d;
  else s.n3 += d;
}
function setRole(l, r) {
  const s = l.src, o = l.role;
  if (o === r) return;
  if (!o) {
    l.ns = null;
    l.ps = s.st;
    if (s.st) s.st.ns = l;
    else s.sh = l;
    s.st = l;
  } else if (!r) {
    if (l.ps) l.ps.ns = l.ns;
    else s.sh = l.ns;
    if (l.ns) l.ns.ps = l.ps;
    else s.st = l.ps;
  }
  if (o) count3(s, o, -1);
  if (r) count3(s, r, 1);
  l.role = r;
}
function link(src, sub, obs, role, tell = true, at = 0) {
  const l = { src, sub, obs: undefined, at, role: 0, ps: null, ns: null, m: 0 };
  setRole(l, role ? 2 : 1);
  if (sub.h <= src.h) sub.h = src.h + 1;
  if (tell && (src.hold || src.pKey)) readersChanged(src); // a new reader of what a hold holds
  return l;
}
const stampList = list => {
  const s = ++lid;
  for (const l of list) l.m = s;
  return s;
};
// A link no list of its reader keeps any more.
function unlink(l, lost) {
  const s = l.src;
  if (l.role) setRole(l, 0);
  if (s.kind === "m" && !s.n1 && !s.n2) idle.add(s); // maybe its last reader
  if (waits && lost) lostReader(s); // it stopped reading it
}
// `same`: the list that replaces this one; links it shares stay. A source read at
// the same position in `same` was not lost.
function unlinkAll(list, same) {
  if (!list || list === same) return;
  const st = same ? stampList(same) : 0;
  for (let i = 0; i < list.length; i++) {
    const l = list[i];
    if (st && l.m === st) continue;
    unlink(l, !(same && same[i] && same[i].src === l.src));
  }
}
// The running pass's reads, in a buffer nested passes share (each owns the region
// after its start); `rdc`/`rdo` on the source drop a repeated read in O(1).
const RS = [], RO = [], RA = [];
let rn = 0;
// the region from `r0` is done: its reads are dropped (the buffer holds no node after a pass)
function cut(r0) {
  for (let i = r0; i < rn; i++) (RS[i] = null), (RO[i] = undefined);
  rn = r0;
}
const OBIT = { undefined: 1, l: 2, p: 4 };
// Reconcile the reads of `ctx` against `old` (the list in this role it replaces):
// a link at the cursor reading the same source the same way is reused; any other
// read makes a link (the cursor stays, as in main). Links of `old` left over are
// displaced: kept as records (detached) when `keep` says they are committed
// (-1: all of them; a stamp: those carrying it), else unlinked.
function reconcile(ctx, old, role, keep) {
  const n = ctx.n, r = role ? 2 : 1, start = ctx.r0, end = ctx.r1;
  let out = null, j = 0;
  const ol = old ? old.length : 0;
  for (let i = start; i < end; i++) {
    const src = RS[i], obs = RO[i], o = j < ol ? old[j] : null;
    if (o && o.src === src && o.obs === obs) {
      o.at = RA[i];
      if (o.role !== r) setRole(o, r);
      j++;
      if (out) out.push(o);
      continue;
    }
    if (!out) out = j ? old.slice(0, j) : [];
    out.push(link(src, n, obs, role, true, RA[i]));
  }
  cut(start);
  if (!out) {
    if (j === ol && old) return old; // unchanged: the same list, untouched
    out = j ? old.slice(0, j) : [];
  }
  for (let k = j; k < ol; k++) {
    const l = old[k];
    if (keep === -1 || (keep && l.m === keep)) l.role && setRole(l, 0);
    else unlink(l, true);
  }
  return out;
}
// F-3: a memo nobody reads any more holds nothing. Checked after the readers'
// passes relinked, so a reader that re-runs and reads it again keeps it.
const idle = new Set();
function fresh(n) {
  const ctx = run(n, "S"), { value, err } = ctx;
  cut(ctx.r0); // read from outside: links nothing
  disposeKids(ctx.kids);
  if (!depth) ctx.n = ctx.kids = ctx.value = ctx.err = null;
  if (err || thenable(value)) throw NOT_READY;
  return value;
}
function release() {
  for (const n of idle) {
    idle.delete(n);
    if (n.disposed || n.dormant || n.n1 || n.n2 || n.n3) continue;
    n.dormant = true;
    drop(n, "P");
    unlinkAll(n.deps), unlinkAll(n.pdeps), unlinkAll(n.prev), unlinkAll(n.rec);
    (n.deps = n.rec || []), (n.pdeps = n.prev = null); // kept, unsubscribed: what its value was computed from
    dequeue(n, 1), dequeue(n, 2);
  }
}
// Read again: it subscribes to what its value was computed from. If any of that
// committed since, its value no longer follows its inputs and a reader waits.
function rouse(n) {
  n.dormant = false;
  for (const l of n.deps) l.src.dormant && rouse(l.src), setRole(l, 1);
  if (!n.rec || n.rec.some(l => l.src.vt > n.ct || !l.src.init)) n.init = false;
  enqueue(n, 1);
}
// The committed computation's links keep the committed frame atomic until it is
// replaced: a link no live pass holds stays subscribed in the committed role.
function holdRec(n) {
  if (n.rec) for (const l of n.rec) if (!l.role) setRole(l, 3);
}
function setRec(n, list) {
  if (n.rec && n.rec !== list) for (const l of n.rec) l.role === 3 && setRole(l, 0);
  n.rec = list;
}
// all links of `n` in the given roles (cold paths only)
function readers(n, a, b) {
  const out = [];
  for (let l = n.sh; l; l = l.ns) if (l.role === a || l.role === b) out.push(l);
  return out;
}
const relink = (list, role) => (list ? list.map(l => link(l.src, l.sub, l.obs, role)) : []);
// A node a hold holds gained or lost a reader (or a reader changed role): that hold's demand,
// or what its landing re-derives first, may have changed. A hold judging itself (park)
// is judged again right after, so it need not be told (`self`).
const readersChanged = (s, self) => {
  for (const g of [s.hold, s.pKey && s.pKey.g]) if (g && root(g) !== self) touch(g);
};
// A node stopped being read: demand may have dropped for every hold upstream of it.
// Climb its inputs (being subscribed is not being demanded: an unrendered memo can
// keep the chain subscribed) and tell each hold met, each node once. Only a reader
// really lost, and only while a question is out anywhere.
const climbed = new Set(); // this flush's: each input is climbed once however many readers it lost
function lostReader(x) {
  if (climbed.has(x)) return;
  climbed.add(x);
  const todo = [x];
  for (const n of todo) {
    stats.climb++;
    readersChanged(n);
    for (const d of [n.deps, n.pdeps, n.prev]) if (d) for (const { src } of d) climbed.has(src) || (climbed.add(src), todo.push(src));
  }
}
function toRole(list, role, self) {
  for (const l of list) {
    readersChanged(l.src, self);
    setRole(l, role ? 2 : 1);
  }
  return list;
}

// ---- reads -----------------------------------------------------------------------------
const diverged = n => {
  let d = (n.pv !== NONE && n.pv !== n.v) || n.pPend;
  return d;
};
function track(n, obs) {
  if (!cur) return;
  if (n.dormant) rouse(n), cur.view === "P" ? (dequeue(n, 1), pass(n, "P")) : cur.view === "D" && pass(n, "D"); // read again: it computes
  // an observation of a diverged source may change under the computation; a frame
  // pass's verdict read for the hold it runs for is the verdict as that hold lands it (D-25)
  if (
    obs &&
    diverged(n) &&
    1
  )
    cur.clean = false;
  const b = OBIT[obs];
  if (n.rdc === cur.id) {
    if (n.rdo & b) return;
    n.rdo |= b;
  } else (n.rdc = cur.id), (n.rdo = b);
  if (n.h >= cur.n.h && cur.view !== "S") pull(n, cur.view === "P" ? 1 : 2, cur.n.h);
  (RS[rn] = n), (RO[rn] = obs), (RA[rn++] = clock);
}
// A pass reads a node not yet settled in this order (a new or moved dependency):
// settle it first, as a height-ordered pull would.
// Each node once per pull, and nothing below the lowest queued height (heights
// only grow, sources sit below readers): nothing there can be waiting to run.
let pulls = 0;
function pull(x, bit, h, e = ++pulls) {
  if (x.h < h || x.kind === "e" || x.pe === e || x.h < heaps[bit].min()) return;
  x.pe = e;
  for (const l of (bit === 1 && x.pdeps) || x.deps) pull(l.src, bit, h, e);
  if (x.q & bit) dequeue(x, bit), pass(x, bit === 1 ? "P" : "D");
}
function read(n, obs) {
  if (!cur && n.dormant) return fresh(n); // read from outside: computes from the screen's values, stays asleep
  track(n, obs);
  const view = cur ? cur.view : "S";
  let P = view === "P";
  if (P && cur.g && n.hold && root(n.hold) !== cur.g) P = false; // another hold's value: committed for this hold's effect
  if (P) {
    if (n.pPend) {
      if (n.hold) cur.holds = addG(cur.holds, n.hold);
      throw NOT_READY;
    }
    if (
      n.pv !== NONE &&
      !n.pGuess &&
      1
    ) {
      if (n.hold)
          cur.holds = addG(cur.holds, n.hold);
      return n.pv;
    }

  }
  if (!n.init) throw NOT_READY;
  return n.v;
}

// ---- writes ----------------------------------------------------------------------------
const same = (n, a, b) => (n.equals === false ? false : n.equals ? n.equals(a, b) : a === b);
function write(n, val) {
  const h = curHold || getF();
  if (same(n, n.v, val) && (n.pv === NONE || (n.hold && root(n.hold) === root(h)))) {
    // D-8: a write that nets to the committed value proposes nothing
    if (n.pv !== NONE) {
      root(n.hold).members.delete(n);
      n.pv = NONE;
      n.hold = null;
      n.pt = ++clock;
      pChange(n);
    }
    return schedule();
  }
  const g = merge(h, n.hold);
  const was = n.pv !== NONE ? n.pv : n.v;
  n.pv = val;
  n.hold = g;
  join(g, n);
  n.pt = ++clock;
  if (!same(n, was, val)) {
    pChange(n);
  }
  schedule();
}

// ---- notification ------------------------------------------------------------------------
// The proposal changed (value or flight): proposal readers re-derive; display
// readers that observe it ahead re-derive in phase 2.
function pChange(n, lc = true) {
  if (n.n2) for (let l = n.sh; l; l = l.ns) if (l.role === 2 && (!l.obs || (l.obs === "l" && lc))) p1(l.sub, n.hold);
  if (n.n3) for (let l = n.sh; l; l = l.ns) {
    if (l.role !== 3) continue;
    const s = l.sub;
    if (l.obs) continue; // an ahead observation of the committed frame entangles nothing
    if (s.kind === "e") continue; // an effect's committed frame is the screen: it re-runs when the input commits
    // atomic with the hold that will replace it; a landing's result is not a
    // replacement a write can join: the reader starts over for the write (D-25)
    if (
      s.hold &&
      n.hold
    )
      n.hold = merge(n.hold, s.hold);
    else p1(s); // the committed frame re-derives (D-10)
  }
  for (let l = n.sh; l; l = l.ns) {
    if (l.role !== 1) continue;
    const s = l.sub;
    if (s.pdeps === null && (!l.obs || (l.obs === "l" && lc))) p1(s, n.hold); // undiverged: display links are proposal links
    else if (
      s.kind !== "e" && // an effect's committed frame is the screen: it re-runs when the input commits
      !l.obs &&
      !s.ahead &&
      s.hold &&
      n.hold &&
      1
    )
        n.hold = merge(n.hold, s.hold); // D-10: a kept input entangles at once
  }
}
// The committed value changed. Readers committing in the same step are skipped.
function vChange(n, lt, lChanged, pFlip, fromP) {
  const both = n.pv === NONE; // the proposal moved with it
  for (let l = n.sh; l; l = l.ns) {
    if (l.role !== 1) continue;
    const s = l.sub;
    if (s.lt === lt) continue;
    if (s.kind === "e") {
      if (!l.obs || (l.obs === "l" && lChanged) || (l.obs === "p" && pFlip)) rerun(s);
      if (s.hold) reframe.add(s); // its frame for a hold read this as committed: computed again (demand moves)
      continue;
    }
    p1(s); // undiverged: both views; held: re-derive (D-10)
  }
  if (both)
    for (let l = n.sh; l; l = l.ns) {
      const s = l.sub, obs = l.obs;
      if (l.role !== 2 || s.lt === lt) continue;
      // an effect's frame read another hold's value as committed: that hold landing changes it
      else if (s.kind === "e") s.hold && reframe.add(s);
      else if (obs !== "p" && (obs ? lChanged : !fromP)) p1(s); // a landed proposal reads the same to frame readers
    }
}

// ---- one pass function for both views --------------------------------------------------------
const thenable = x => x && typeof x.then === "function";
const pool = [];
// pass records keep nothing once no pass runs (called when work goes idle)
function clearPool() {
  for (const c of pool) c.n = c.via = c.g = c.holds = c.lanes = c.kids = c.value = c.err = c.restart = null;
}
let depth = 0,
  passes = 0;
function run(n, view, via, ahead = false, g = null) {
  // pass records are reused by depth: one is read only until the next pass at its depth starts
  const ctx = pool[depth] || (pool[depth] = { id: 0, n, view, via, g, r0: 0, r1: 0, holds: null, lanes: null, kids: null, clean: true, loud: false, ahead, value: undefined, err: null, restart: null, landing: false });
  depth++;
  (ctx.id = ++passes), (ctx.n = n), (ctx.view = view), (ctx.via = via), (ctx.g = g), (ctx.r0 = rn), (ctx.r1 = 0);
  (ctx.holds = ctx.lanes = ctx.kids = ctx.restart = null), (ctx.clean = true), (ctx.loud = ctx.landing = false), (ctx.ahead = ahead);
  (ctx.value = undefined), (ctx.err = null);
  const pc = cur,
    po = owner;
  cur = ctx;
  owner = n;
  n.rid = ++rid;
  n.__kids = null;
  let value,
    err = null;
  try {
    value = n.fn(n.v === NONE ? undefined : n.v);
  } catch (e) {
    err = e;
  }
  cur = pc;
  owner = po;
  depth--;
  ctx.kids = n.__kids || EMPTY;
  n.__kids = null;
  // a source that changed after this pass read it re-queues the pass
  ctx.r1 = rn;
  for (let i = ctx.r0; i < rn; i++) if (RS[i].pt > RA[i] || RS[i].vt > RA[i]) enqueue(n, view === "P" ? 1 : 2);
  if (err && !(err instanceof NotReady)) throw (cut(ctx.r0), err);
  (ctx.value = value), (ctx.err = err);
  return ctx;
}
// The committed computation is right for this view: it read only undiverged
// sources, and they are unchanged and undiverged now (ordinary CHECK).
function current(n, view) {
  if (!n.init || !n.rec || !n.cclean) return false;
  for (const l of n.rec) {
    const s = l.src;
    if (
      s.vt > n.ct
    )
      return false;
    if (view === "P") {
      if (l.obs !== "p" && (s.pPend || (s.pv !== NONE && (s.pv !== s.v || s.equals === false) && !s.pGuess))) return false;
    }
  }
  return true;
}

// A child whose owner may replace it in this flush waits (REACTIVE_ZOMBIE): it runs
// only if the owner keeps it, and never if the replacement commits (D-9).
function zombie(n) {
  for (let k = n, o = n.owner; o; k = o, o = o.owner)
    if (o.kind === "e" ? stale.has(o) || fx.has(o) : ran.has(o) && o.pkids && k.born !== o.prun) return true; // not made by its frame pass
  return false;
}
function pass(n, view) {
  pass0(n, view);
  if (n.pdeps !== null) holdRec(n); // diverged: the committed links may be held by no live pass
}
function pass0(n, view) {
  if (n.disposed) return;
  if (zombie(n)) return void deferred.add(n);
  const P = view === "P";
  let via = null;
  if (
    current(n, view)
  )
    return drop(n, view);
  count(n, n.kind === "e" ? "e" : P ? "p" : "d");
  // a render effect's frame pass is the screen the hold that reached it shows
  // next if that hold alone committed (F-1): it joins that hold only (an unheld
  // change, or two holds, reached it: this flush), reads every other hold's
  // values as committed, and entangles nothing it reads
  let g = null;
  if (P && n.kind === "e") (g = via || n.via), (n.via = null), (g = (g && root(g)) || getF()); // re-framed: its own hold
  if (P && n.kind === "e") reframe.delete(n); // computed after any merge so far: nothing to compute again
  const ctx = run(n, view, via, false, g), { value, err } = ctx;
  if (g) {
    if (n.hold && root(n.hold) !== g) root(n.hold).members.delete(n); // it moves: its old hold's landing re-runs it as a reader
  } else if (ctx.holds) g = mergeAll(g, ctx.holds);
  if (P) {
    if (n.hold && n.kind !== "e") g = merge(g, n.hold);
    g ||= getF();
    if (n.pdeps !== null) n.pdeps = reconcile(ctx, n.pdeps, 1, 0); // diverged: against the proposal
    else {
      // replace the display links; the committed ones wait in `prev` for the commit step
      // (shared where the pass read the same: only displaced ones are set aside)
      if (n.prev === null) n.prev = n.deps;
      n.deps = reconcile(ctx, n.deps, 0, n.deps === n.prev ? -1 : stampList(n.prev));
    }
    if (n.pkids) disposeKids(n.pkids);
    n.pkids = ctx.kids;
    n.prun = n.rid; // children this pass made carry its id (`born`)
    n.pt = ++clock;
    n.pclean = ctx.clean;
    n.hold = g;
    ran.add(n);
  }
  join(g, n);
  if (err) {
    // a render effect never waits: what it reads waits; at the landing it shows the screen
    if (n.kind === "e") return;
    // waits on a flight; re-derives when it answers
    if (P) {
      n.pPend = true;
    }
    return;
  }
  if (thenable(value)) {
    wait(n, P, g);
    if (P) {
      const q = ++n.pq;
      n.pPend = true;
      value.then(a => answer(n, true, q, a));
      return pChange(n, false);
    }
  }
  settle(n, P, value);
}
function settle(n, P, value) {
  if (P) {
    let was = n.pv !== NONE ? n.pv : n.v;
    n.pPend = false;
    if (n.init && n.equals && n.equals(was, value)) value = was; // equal: keep the value it has
    n.pv = value;
    if (!same(n, was, value) || !n.init) {
      pChange(n);
    }
    return;
  }
}
function answer(n, P, q, a) {
  if (n.disposed || q !== (P ? n.pq : n.dq)) return; // superseded question (D-34)
  unwait(n, P);
  if (P) (n.pt = ++clock), (n.pFlight = null);
  settle(n, P, a);
  schedule();
}

// A view's pending work is dropped: that view is the committed computation again.
function drop(n, view) {
  if (view === "P") {
    if (n.pv === NONE && !n.pPend) return;
    if (n.hold && root(n.hold) !== (n.lane && root(n.lane))) {
      const h = root(n.hold);
      h.members.delete(n), touch(h);
    }
    unwait(n, true);
    const was = n.pv !== NONE ? n.pv : n.v;
    n.pv = NONE;
    n.pPend = false;
    n.pq++;
    n.pFlight = null; // the question went away: its promise is not kept
    n.hold = null;
    disposeKids(n.pkids);
    n.pkids = null;
    unlinkAll(n.pdeps);
    n.pdeps = null;
    if (was !== n.v) pChange(n);
    return;
  }
}

// the screen changed under it: it computes again (a landed frame value is stale)
const rerun = e => ((e.apply = NONE), fxAdd(e));
function execE(n) {
  if (n.disposed) return;
  if (n.apply !== NONE) {
    const v = n.apply;
    n.apply = NONE;
    if (!n.init || v !== n.v) (n.init = true), (n.v = v), n.cb(v);
    return;
  }
  count(n, "e");
  const ctx = run(n, "S"), { value, err } = ctx;
  n.deps = reconcile(ctx, n.deps, 0, 0); // links before unlinking: a source read again never looks unread
  disposeKids(n.kids);
  n.kids = ctx.kids;
  adopt(n.kids);
  if (err) return;
  if (!n.init || value !== n.v) {
    n.init = true;
    n.v = value;
    n.cb(value);
  }
}

// ---- ownership ------------------------------------------------------------------------------
function dispose(n) {
  if (n.disposed) return;
  n.disposed = true;
  if (n.kind === "c") return n.fn(); // onCleanup: owned like a child, runs when its run is replaced
  unlinkAll(n.deps);
  unlinkAll(n.pdeps);
  unlinkAll(n.prev);
  disposeKids(n.kids);
  disposeKids(n.pkids);
  unlinkAll(n.rec);
  n.rec = null;
  if (n.hold) root(n.hold).members.delete(n);
  unwait(n, true);
  dequeue(n, 1), dequeue(n, 2);
  fx.delete(n);
}
function disposeKids(list) {
  if (list) for (let i = 0; i < list.length; i++) dispose(list[i]);
}
// Children of a committed pass attach: their effects run.
function adopt(list) {
  if (list) for (let i = 0, k; i < list.length; i++) (k = list[i]), k.kind === "e" && !k.init && !k.disposed && fxAdd(k);
}
// The pass's children replace the displayed ones (zombies until now).
function swapKids(n, kids) {
  disposeKids(n.kids);
  n.kids = kids;
  adopt(kids);
}

// ---- commit -----------------------------------------------------------------------------------
// F-3: a hold waits on a question only if something it shows next reads it: a
// live link, a proposal link, or a committed link of a reader this hold does not
// replace (that reader's committed frame stays atomic with it for other holds, D-9/D-10).
// F-3 with F-1 and D-9: demand is judged against the display that would exist if
// this hold alone committed. A reader this hold replaces counts by its replacement
// links; any other reader counts by its committed (or live) links.
// Demand is transitive (F-3, D-9): a reader's read counts only if the display this
// hold would commit still needs that reader. Render effects are where it ends;
// a memo nothing needs computes, but its question holds nothing.
// `seen` caches one readiness check: each node is judged at most once per check.
let seen = null;
function demanded(n, g) {
  stats.visit++;
  if (n.kind === "e") return true;
  if (n.kind !== "m") return true;
  const c = seen.get(n);
  if (c !== undefined) return c;
  seen.set(n, false); // a cycle needs something outside it
  const mine = s => s.hold && root(s.hold) === g;
  let d = false;
  for (let l = n.sh; l && !d; l = l.ns) if (l.role === 2 && mine(l.sub) && demanded(l.sub, g)) d = true;
  for (let l = n.sh; l && !d; l = l.ns) { const s = l.sub; if (l.role === 1 && (s.pdeps === null || s.ahead || !mine(s)) && demanded(s, g)) d = true; }
  for (let l = n.sh; l && !d; l = l.ns) if (l.role === 3 && !mine(l.sub) && demanded(l.sub, g)) d = true;
  seen.set(n, d);
  return d;
}
// landing g supersedes its own members' display flights
const blocks = (l, g) => {
  if (l === g) return false;
  if (l.open) return true;
  for (const k of l.pending) if (!g.members.has(k.n)) return true;
  return false;
};
function ready(g) {
  if (g.up || g.open) return false;
  if (g.pending.size) (seen = new Map()), stats.ready++;
  for (const k of g.pending) if (demanded(k.n, g)) return false;
  return true;
}
// One landing time per group per flush round: what lands together is current together.
let round = 0;
let revisit = false; // a hold postponed its landing this round
const stamp = g => (g.r === round ? g.t : ((g.r = round), (g.t = ++clock)));
function land(g) {
  if (g.pending.size) stats.land++; // a landing with questions still out
  // the flush group with nothing out lands from this round's work, no set made
  const imp = g.imp && !g.pending.size && !g.members.size;
  if (!imp) members(g);
  let out = null;
  if (g.pending.size) {
    // Ready with questions nothing in the display needs (F-3): they hold nothing.
    // They, and members whose frame read them or waits, stay out as their own
    // hold, open until answered; the rest lands now.
    out = new Set([...g.pending].map(k => k.n));
    for (let more = true; more; ) {
      more = false;
      for (const n of g.members)
        if (!out.has(n) && (n.pPend || (n.pdeps || n.deps).some(l => out.has(l.src)))) out.add(n), (more = true);
    }
    if ([...g.members].every(n => out.has(n))) return void openHolds.add(g); // nothing else to land
    const h = new Group(false);
    for (const n of out) if (g.members.delete(n)) h.members.add(n), (n.hold = h);
    for (const k of g.pending) (k.g = h), h.pending.add(k);
    g.pending.clear();
    openHolds.add(h);
  }
  stamp(g);
  const lt = ++lid;
  const landing = imp ? R : g.members;
  const changed = [];
  if (!imp) g.members = new Set();
  let extra = null;
  for (const n of landing)
    if (!imp || n.hold === g) {
      n.lt = lt;
    }
  if (out) for (const n of out) n.lt = lt; // what stayed out read it already
  for (const n of landing) {
    if (n.lt !== lt) continue; // in this round's work for another hold
    if (n.disposed || n.pPend) continue;
    if (n.kind === "e") {
      // a render effect applies its frame pass at the landing; one that read
      // ahead shows the screen, so it runs again there
      if (n.hold && root(n.hold) !== g) continue;
      const v = n.pv;
      (n.pv = NONE), (n.hold = null);
      // a stale frame's links say nothing: the screen run relinks from the committed ones
      if (n.pdeps !== null) {
        if (v === NONE) unlinkAll(n.pdeps);
        else unlinkAll(n.deps, n.pdeps), (n.deps = toRole(n.pdeps, 0));
        n.pdeps = null;
      }
      if (n.prev) unlinkAll(n.prev, n.deps), (n.prev = null);
      // the screen at the landing is its frame: no second compute
      if (v !== NONE && !n.readsAhead) (n.apply = v), n.pkids && swapKids(n, n.pkids);
      else disposeKids(n.pkids); // it computes again for the screen
      n.pkids = null;
      fxAdd(n);
      continue;
    }
    if (n.hold && root(n.hold) !== g) {
      continue;
    }
    if (n.pv === NONE) continue;
    const old = n.v;
    n.v = n.pv;
    n.pv = NONE;
    n.hold = null;
    n.init = true;
    if (n.kind !== "s") {
      if (n.pdeps !== null) {
        if (n.deps !== n.rec) unlinkAll(n.deps, n.pdeps);
        unlinkAll(n.rec, n.pdeps);
        n.deps = toRole(n.pdeps, 0);
        n.pdeps = null;
      }
      if (n.prev) unlinkAll(n.prev, n.deps), (n.prev = null);
      setRec(n, n.deps);
      n.ct = g.t; // a group's members computed together: current as of its landing
      n.cclean = n.pclean;
      if (n.pkids) swapKids(n, n.pkids), (n.pkids = null);
    }
    n.__lc = old !== n.v; // the value moved (a flag: the old value is not kept)
    if (old !== n.v || n.equals === false) n.vt = g.t;
    changed.push(n);
  }
  // what stayed out no longer follows what landed under it: its committed value
  // is gone until its answer lands (a new reader waits, as for a born-held mount)
  if (out) {
    const gone = [...out].filter(n => n.init && n.rec && n.rec.some(l => l.src.vt > n.ct));
    for (const n of gone) n.init = false; // marked when queued: each node once
    for (const n of gone)
      for (let l = n.sh; l; l = l.ns) { const r = l.sub; r.kind === "m" && r.init && ((r.init = false), gone.push(r)); }
  }
  for (const n of changed) {
    let lc = n.__lc,
      pf = false;
    vChange(n, lt, lc, pf, true);
  }
}
// A frame pass that holds keeps the committed links as the display set (D-10).
function park(n) {
  if (n.prev === null) return;
  // the proposal is the pass's links; a link it shares with the committed list
  // serves the committed role, so the proposal gets its own (copied once, here)
  const self = root(n.hold), st = n.deps === n.prev ? 0 : stampList(n.prev);
  n.pdeps = n.deps.map(l => {
    readersChanged(l.src, self);
    if (!st || l.m === st) return link(l.src, n, l.obs, 1, false, l.at);
    setRole(l, 2);
    return l;
  });
  n.deps = n.prev;
  for (const l of n.deps) setRole(l, 1);
  n.prev = null;
  holdRec(n);
}
// A frame pass whose value commits in this step: its links are the display set.
function keep(n) {
  if (n.prev) unlinkAll(n.prev, n.deps), (n.prev = null);
  if (n.pdeps === null && n.kind !== "s") setRec(n, n.deps), (n.ct = n.pt), (n.cclean = n.pclean);
  if (n.pkids) swapKids(n, n.pkids), (n.pkids = null);
}
// Zombies whose owner kept them update; those under an effect about to re-run wait for it.
function wake(all) {
  for (const n of deferred)
    if (n.disposed) deferred.delete(n);
    else if (all || !zombie(n)) deferred.delete(n), p1(n);
}
const reopen = g => (members(g), openHolds.add(g), touch(g)); // a hold that stays open keeps its members as a set
function commitStep() {
  release();
  if (waits && stale.size) {
    // only where it can decide demand: the hold that reached it waits on a question
    const f = root(getF()).pending.size;
    for (const e of stale) if (!ran.has(e) && (e.via ? root(e.via).pending.size : f)) pass(e, "P");
    if (queued(1)) return void (revisit = true); // what they read again computes first
  }
  // A held pass that dropped a committed input this flush keeps that input's
  // proposal atomic with it until the hold replaces the committed frame (D-10).
  for (let again = openHolds.size > 0 || (F && !ready(root(F))); again; ) {
    again = false;
    for (let i = 0, n; (n = R[i]); i++)
      if (n.prev && n.hold && n.kind !== "e") // an effect's committed frame is the screen
        for (const l of n.prev) {
          const x = l.src;
          if (
            !l.obs &&
            x.pv !== NONE &&
            x.hold &&
            !x.pGuess &&
            root(x.hold) !== root(n.hold) &&
            !ready(root(n.hold))
          )
            (n.hold = merge(n.hold, x.hold)), (again = true);
        }
  }
  if (reframe.size) {
    for (const e of reframe) e.hold && !e.disposed && ((e.via = e.hold), pass(e, "P"));
    reframe.clear();
    if (queued(1)) return void (revisit = true);
  }
  const groups = new Set();
  sealed = true;
  for (const g of openHolds) stats.scan++, dirty.has(root(g)) && groups.add(g); // in the order they opened
  for (const g of dirty) groups.add(g);
  dirty.clear();
  for (let i = 0, n; (n = R[i]); i++)
    if (
      n.hold &&
      1
    )
      groups.add(root(n.hold));
  if (F) groups.add(root(F));
  let any = false;
  for (const g0 of groups) {
    const g = root(g0);
    openHolds.delete(g0);
    // a question is about to go: render effects not yet run may still read it (F-3),
    // so it goes only once they have framed or run
    if (g.pending.size && (stale.size || fx.size) && ready(g)) {
      for (const e of stale) ran.has(e) || pass(e, "P");
      reopen(g);
      if (queued(1)) revisit = true;
      else recheck = true;
      continue;
    }
    if (ready(g)) {
      for (let i = 0, n; (n = R[i]); i++) if (n.pv === n.v && n.hold && root(n.hold) === g) keep(n); // (ran, not the members: a hold can be large)
      land(g);
      any = true;
    } else {
      members(g), openHolds.add(g);
      for (let i = 0, n; (n = R[i]); i++) if (n.prev && n.hold && root(n.hold) === g) park(n);
      if (ready(g)) revisit = true, touch(g); // parked links changed what it waits on: judge it again
    }
  }
  for (let i = 0, n; (n = R[i]); i++) if (!n.hold && n.prev) keep(n); // pass dropped back to the committed value
  ran.clear();
  sealed = false;
  if (reframe.size) revisit = true; // a landing moved what an effect's frame read: next round
  stale.clear(); // an effect whose input committed is in fx now; a held one keeps its frame
  wake(false);
  return any;
}

export function flush() {
  if (flushing) return;
  flushing = true;
  scheduled = false;
  try {
    for (let i = 0; i < 1000; i++) {
      round++;
      drain(1, n => pass(n, "P")); // phase 1: the frame
      revisit = false;
      commitStep(); // commit what is ready; a landing can re-derive held readers (D-10)
      if (queued(1) || revisit) continue;
      break;
    }
    F = null;
    // in creation order: sorted once; an effect added below the one about to run sorts again
    while (fx.size) {
      const order = [...fx].sort((a, b) => a.id - b.id);
      fxLow = Infinity;
      for (const e of order) {
        if (fxLow < e.id) break;
        if (fx.delete(e)) execE(e);
      }
    }
    wake(true);
  } finally {
    flushing = false;
  }
  // effects let go of something, a hold must be judged again, or a question waited for them: the same flush
  // takes another commit step (no later flush is needed to release or land it)
  climbed.clear();
  if (!depth) clearPool(), (seen = null); // nothing kept from this flush's passes
  if (idle.size || recheck || dirty.size || queued(1)) (recheck = false), flush();
}
function schedule() {
  if (scheduled || flushing) return;
  scheduled = true;
  queueMicrotask(() => scheduled && flush());
}

// ---- API ------------------------------------------------------------------------------------
const accessor = n => {
  const g = () => read(n);
  g.node = n;
  return g;
};
export function createSignal(v, name) {
  const n = new Node("s", null, v, name);
  return [accessor(n), x => write(n, x)];
}
export function createMemo(fn, name) {
  const n = new Node("m", fn, NONE, name);
  p1(n);
  if (!flushing) flush();
  return accessor(n);
}
export function createRenderEffect(fn, cb, name) {
  const n = new Node("e", fn, NONE, name);
  n.cb = cb;
  // an effect a pass creates attaches when that pass's value commits
  if (!cur || cur.view === "S") fxAdd(n);
  if (!flushing) flush();
  return n;
}
export function createRoot(fn) {
  const r = new Node("r", null, NONE, "root");
  const pc = cur,
    po = owner;
  cur = null;
  owner = r;
  try {
    return fn(() => (disposeKids(r.kids), (r.kids = null)));
  } finally {
    cur = pc;
    owner = po;
    r.kids = r.__kids || [];
    r.__kids = null;
  }
}
export const getOwner = () => owner;
export function onCleanup(fn) {
  if (owner) (owner.__kids ||= []).push({ kind: "c", fn, disposed: false });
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
  const h = new Group(false);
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
      if (!h.ended) (h.ended = true), root(h).open--, touch(h);
      schedule();
    }
  };
}
export const tick = () => new Promise(r => setTimeout(r, 0));
