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
//@opt
let L = null; // the ready hold whose landing propagates this round
const later = new Set(); // [node, hold]: a landing waiting for another landing's result there
//@end
const deferred = new Set(); // zombies: children whose owner may replace them in this flush
//@opt
let G = null; // this flush's display group (a lane)
const openLanes = new Set();
//@end

export const stats = { p: 0, d: 0, e: 0, ready: 0, visit: 0, land: 0, scan: 0, climb: 0, own: 0, mark: 0, byName: {}, names: true }; // `names: false` skips per-name counts (benchmarks)
function count(n, k) {
  stats[k]++;
  if (!stats.names) return; // per-name counts once a test resets the stats
  const b = (stats.byName[n.name] ||= { p: 0, d: 0, e: 0 });
  b[k]++;
}
export function resetStats() {
  stats.p = stats.d = stats.e = stats.ready = stats.visit = stats.land = stats.scan = stats.climb = stats.own = stats.mark = 0;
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
  //@opt
  if (!(n.q & 1) && !stale.has(n)) n.via = via || null; // the hold whose change reached it
  else if (n.via && (!via || root(via) !== root(n.via))) n.via = null; // reached by more than one: none
  //@end
};
const p1 = (n, via) => {
  // a render effect computes in the frame only when some hold waits on a question
  // (commitStep): its next reads are that hold's demand (F-3)
  if (n.kind === "e") return reach(n, via), stale.add(n), (n.pv = NONE); // its frame value is stale until it computes again
  reach(n, via);
  enqueue(n, 1);
};
//@opt
// a result owned by a landing hold (an owned result of a hold that is not landing is
// that hold's ordinary frame: a write still joins it, D-10)
const landingRes = s => s.pvia !== null && root(s.pvia).landing;
const p2 = n => n.kind !== "e" && enqueue(n, 2);
//@end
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
    //@opt
    // Landing: its landing work went out (prepare) and it lands when that work is done.
    // Scheduling state only (which landing waits for which): reads never consult it.
    this.landing = false;
    //@end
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
//@opt
// D-10 keeps a reader's committed inputs atomic with its replacement; D-25: an
// input the replacement reads as the screen shows it (a pass reading ahead reads
// held values plainly as shown) is display, and that read entangles nothing.
// Only the input read that way is exempt, not every committed input of the node.
const shownRead = (n, x) => n.readsAhead && (n.prev ? n.deps : n.pdeps || n.deps).some(l => l.src === x && !l.obs);
const laneWork = n => n.hold !== null && root(n.hold).lane; // a proposal that read only ahead: it is the display
// the hold a frame pass runs for: the one whose change reached it, or the one its proposal is in
const runsFor = h => {
  const r = root(h), c = cur, n = c.n;
  if ((c.via && root(c.via) === r) || (n.hold && root(n.hold) === r)) return true;
  if (n.rec) for (const l of n.rec) if (!l.obs && l.src.hold && root(l.src.hold) === r && l.src.pt > n.ct) return true; // that hold's change reached it
  return false;
};
//@end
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
  //@opt
  // a landing hold stays landing when it takes in work that is already judged (its own
  // landing passes' flush group); work with an open action or a question out ends it:
  // it is judged again, and a landing waiting on its results takes them (D-9)
  const lg = a.landing || b.landing ? (a.landing && b.landing) || !((a.landing ? b : a).open || (a.landing ? b : a).pending.size) : false;
  //@end
  // `a` stays the group (its identity matters); it takes the larger sets and adds the smaller
  if (b.members.size > a.members.size) [a.members, b.members] = [b.members, a.members];
  if (b.pending.size > a.pending.size) [a.pending, b.pending] = [b.pending, a.pending];
  for (const m of b.members) a.members.add(m);
  for (const m of a.members) {
    // an effect's frame computed one hold alone: merged, it shows the screen at the landing
    if (m.kind === "e") (m.pv = NONE), reframe.add(m);
    //@opt
    // so does a result computed as one hold lands alone that read the other hold's node
    // (its verdict, or its value as committed): it computes again for the merged hold
    else if (m.pvia && readsHold(m, root(m.pvia) === a ? b : a)) (m.pvia = null), p1(m, a);
    //@end
  }
  for (const m of b.pending) a.pending.add(m);
  a.open += b.open;
  //@opt
  a.landing = lg;
  //@end
  b.up = a;
  touch(a);
  return a;
}
//@opt
// an owned result read a node the other hold changes: merged, it differs
const readsHold = (m, h) => (m.pdeps || m.deps).some(l => l.src.hold && root(l.src.hold) === h);
//@end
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
//@opt
const getG = () => (G && !G.up ? G : (G = new Group(true)));
//@end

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
    //@opt
    this.pvia = null;
    this.om = null; // ownership mark: a hold whose change may make this node differ for it (or BOTH)
    this.readsAhead = this.watched = false;
    this.dv = NONE;
    this.lane = null;
    this.dkids = null;
    this.dt = 0;
    this.dclean = false;
    this.dPend = false;
    this.dq = 0;
    this.dFlight = null;
    this.pQuiet = false;
    this.pGuess = false;
    this.ahead = false; // has a display pass of its own
    this.face = null; // the lane that reveals this node's newest value to latest() readers
    this.pface = null; // the lane that reveals its verdict to isPending() readers
    this.lv = NONE; // the value latest() last revealed, while it differs from v (S-30)
    this.cp = false; // the verdict isPending() last revealed (committed pending bit)
    this.pl = false; // the verdict last told to its readers (live)
    //@end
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
  //@opt
  if (obs) (l.obs = obs), src.watched || (src.cp = src.pl = isPend(src)), (src.watched = true);
  //@end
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
    //@opt
    drop(n, "D");
    //@end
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
  //@opt
  d ||= n.dv !== NONE || n.dPend || n.face !== null || n.pface !== null;
  //@end
  return d;
};
function track(n, obs) {
  if (!cur) return;
  if (n.dormant) rouse(n), cur.view === "P" ? (dequeue(n, 1), pass(n, "P")) : cur.view === "D" && pass(n, "D"); // read again: it computes
  // an observation of a diverged source may change under the computation; a frame
  // pass's observation for the hold it runs for is the one that hold lands (owned, D-25)
  if (
    obs &&
    diverged(n) &&
    //@opt
    !(cur.view === "P" && cur.via && n.hold && root(n.hold) === root(cur.via)) &&
    //@end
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
//@opt
// A hold's change that crosses an observation link marks the reader (and the plain
// readers that read ahead through it) as possibly different for that hold (`om`: the hold,
// or BOTH once a second hold marks it). A mark computes nothing and asks nothing; it is
// a conservative hint, never ownership. A frame pass for g that reads a marked node
// computes it for g first (owned by g, F-1), as a height-ordered pull would; an unmarked
// node is never visited. Consuming g's own mark clears it; a BOTH mark stays until the
// node's proposal commits, so no other hold's need is lost (S-51: nothing nobody in g's
// frame reads is computed early).
const BOTH = {};
function mark(n, g) {
  stats.mark++;
  if (n.kind === "e" || n.om === BOTH || n.om === g) return;
  n.om = n.om && root(n.om) !== g ? BOTH : g;
  for (let l = n.sh; l; l = l.ns) if ((l.role === 1 || l.role === 2) && !l.obs && l.sub.readsAhead) mark(l.sub, g);
}
const marked = (n, g) => n.om === BOTH || (n.om !== null && root(n.om) === g);
function own(n, g) {
  stats.own++;
  if (n.kind === "e" || !marked(n, g) || (n.hold && root(n.hold) === g && !(n.q & 1))) return; // unmarked, or already g's frame
  if (n.q & 1) dequeue(n, 1);
  n.via = g;
  pass(n, "P"); // reads its sources: a marked one computes for g first (and uses g's mark)
}
//@end
function pull(x, bit, h, e = ++pulls) {
  if (x.h < h || x.kind === "e" || x.pe === e || x.h < heaps[bit].min()) return;
  x.pe = e;
  for (const l of (bit === 1 && x.pdeps) || x.deps) pull(l.src, bit, h, e);
  if (x.q & bit) dequeue(x, bit), pass(x, bit === 1 ? "P" : "D");
}
//@opt
// One world per frame pass (F-1): the holds whose proposals it consumes are the
// holds it computes for. A pass that read a hold's state as another world's (its
// verdict as pending, its landing result as committed) and then consumes that
// hold's proposal, or that read as `via` lands alone and consumes another
// unfinished hold's proposal, starts over for the merged hold before it finishes
// (or asks anything). A read that consumes nothing (a reader ahead reading a held
// value as the screen shows it) is not a conflict and merges nothing.
const has = (l, h) => !!l && (Array.isArray(l) ? l.some(x => root(x) === root(h)) : root(l) === root(h));
const other = h => root(h) !== root(cur.via) && (root(h).open || root(h).pending.size);
function again(h) {
  throw (cur.restart = merge(cur.via, h)); // starts over for the merged hold
}
function outside(h) {
  if (!cur.g && has(cur.holds, h)) again(h);
  cur.out = addG(cur.out, h);
}
function landingRead() {
  cur.landing = true;
  const hs = !cur.g && cur.holds, h = hs && (Array.isArray(hs) ? hs.find(other) : other(hs) && hs);
  if (h) again(h);
}
// consuming h's proposal after reading another world's state: start over
const mixed = h => !cur.g && (has(cur.out, h) || (cur.landing && other(h))) && again(h);
//@end
function read(n, obs) {
  if (!cur && n.dormant) return fresh(n); // read from outside: computes from the screen's values, stays asleep
  //@opt
  if (cur && cur.via && !obs && n.readsAhead && cur.view === "P") {
    const r = cur.n, q = r.q & 1;
    own(n, root(cur.via));
    if (!q && r.q & 1) dequeue(r, 1), (r.via = null); // this pass reads what it computed
  }
  //@end
  track(n, obs);
  const view = cur ? cur.view : "S";
  //@opt
  // the first ahead read of a pass that already read a held value plainly for a
  // hold it does not run for: the pass starts over as the reader ahead it is (D-25)
  // Posture belongs to the pass (D-25): it reads ahead once it reads an ahead
  // observation or a node whose current pass reads ahead. A frame pass that
  // already read a held value plainly for a hold it does not run for starts over.
  if (cur && (obs || n.readsAhead) && !cur.ahead) {
    cur.ahead = true;
    if (view === "P" && cur.holds && (Array.isArray(cur.holds) ? cur.holds.some(h => !runsFor(h)) : !runsFor(cur.holds))) throw (cur.restart = RESTART);
  }
  if (obs === "p") {
    // A frame pass reads a verdict as the hold it runs for lands it (false); any
    // other pass reads the verdict the screen shows. Which hold a pass runs for is
    // the propagation that reached it, not the read. It joins nothing (D-25).
    if (view === "P") {
      if (!(cur.via && n.hold && root(n.hold) === root(cur.via))) {
        if (n.hold) outside(n.hold);
        // a verdict staged on a frame (nothing behind it, D-8): the pass computing for that
        // frame reads it live and joins it (it reveals with it); any other pass, as the screen
        if (n.pface && !root(n.pface).lane) {
          if (!(cur.via && root(cur.via) === root(n.pface))) return n.cp;
          landingRead(); // owned by that frame (pvia), like a verdict read as its hold lands
          return isPend(n);
        }
        return n.pface ? n.cp : isPend(n);
      }
      landingRead(); // read as this hold lands it: the result is this hold's (owned, F-1)
      return false;
    }
    if (n.pface && (view === "S" || !root(n.pface).lane)) return n.cp; // the screen (and the display, when a frame reveals it) sees the committed verdict until it lands
    if (n.pface && cur) cur.lanes = addG(cur.lanes, n.pface);
    return isPend(n);
  }
  if (obs === "l") {
    // every screen reader sees latest()'s committed value until its lane lands
    if (n.face && view === "S") return n.lv !== NONE ? n.lv : n.v;
    if (view === "P" && cur.via && n.hold && root(n.hold) === root(cur.via)) landingRead(); // read for the hold that makes it: the result is that hold's
    else if (n.face && cur) cur.lanes = addG(cur.lanes, n.face);
    const x = newest(n);
    if (x === NONE) throw NOT_READY;
    return x;
  }
  //@end
  let P = view === "P";
  //@opt
  // a reader ahead reads a held value plainly as the screen shows it, unless it
  // runs for that hold: the frame's question waits for the hold (D-25, S-51)
  if (P && cur.ahead && n.hold && !n.pGuess && !laneWork(n) && !runsFor(n.hold)) P = false;
  else if (P && n.pvia) {
    if (cur.via && root(cur.via) === root(n.pvia)) landingRead(); // the landing's result: so is this one
    else outside(n.pvia), (P = false); // a landing's result, not this pass's
  }
  //@end
  if (P && cur.g && n.hold && root(n.hold) !== cur.g) P = false; // another hold's value: committed for this hold's effect
  if (P) {
    //@opt
    // a guessed slot is inert in the frame: it reads as shown, and while its
    // lane still carries it, the frame pass waits with that lane (S-57)
    if (n.pGuess && n.dv !== NONE) {
      cur.holds = addG(cur.holds, n.lane);
      return n.dv;
    }
    //@end
    if (n.pPend) {
      if (n.hold) {
        //@opt
        if (cur.out || cur.landing) mixed(n.hold);
        //@end
        cur.holds = addG(cur.holds, n.hold);
      }
      //@opt
      if (!n.pQuiet) cur.loud = true;
      //@end
      throw NOT_READY;
    }
    if (n.pv !== NONE && !n.pGuess) {
      if (n.hold)
        //@opt
        if (laneWork(n)) cur.lanes = addG(cur.lanes, n.hold); // lane work: read as the lane's display, it holds nothing
        else
        //@end
        {
          //@opt
          if (cur.out || cur.landing) mixed(n.hold);
          //@end
          cur.holds = addG(cur.holds, n.hold);
        }
      return n.pv;
    }

  }
  //@opt
  if (view === "D") {
    if (n.dv === NONE && !n.dPend && laneWork(n)) {
      cur.lanes = addG(cur.lanes, n.hold);
      if (n.pPend) throw NOT_READY;
      if (n.pv !== NONE) return n.pv;
    }
    if (n.dv !== NONE || n.dPend) cur.lanes = addG(cur.lanes, n.lane);
    if (n.dPend) throw NOT_READY;
    if (n.dv !== NONE) return n.dv;
  }
  //@end
  if (!n.init) throw NOT_READY;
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
  return (n.pv !== NONE && n.hold !== null && !n.pGuess && n.pv !== n.v) || n.dPend;
}
// A source's newest value changed: readers of latest() see it with the lane that
// carries what derives from it.
function stageFace(n) {
  if (!n.watched) return;
  n.face = merge(getG(), n.face);
  n.face.members.add(n);
}
// The verdict moved: its lane exists before any reader of it runs. Pending shows
// at once, with the readers that ask on it (D-23); an answer shows with the lane
// that carries it (S-54).
function stageVerdict(n) {
  if (!n.watched || n.pface) return;
  const p = isPend(n);
  if (p === n.cp) return;
  // turned settled with nothing behind it (its hold gone, D-8): no lane of its own; the
  // frame computes from it now and the flush group reveals it with what derives from it
  const g = !p && n.lane ? root(n.lane) : !p && !n.hold && !n.pPend ? getF() : new Group(true);
  n.pface = g;
  members(g), g.members.add(n);
  if (g.lane) openLanes.add(g);
}

//@end

// ---- writes ----------------------------------------------------------------------------
const same = (n, a, b) => (n.equals === false ? false : n.equals ? n.equals(a, b) : a === b);
function write(n, val) {
  const h = curHold || getF();
  //@opt
  const nw = newest(n);
  //@end
  if (same(n, n.v, val) && (n.pv === NONE || (n.hold && root(n.hold) === root(h)))) {
    // D-8: a write that nets to the committed value proposes nothing
    if (n.pv !== NONE) {
      root(n.hold).members.delete(n);
      n.pv = NONE;
      n.hold = null;
      n.pt = ++clock;
      //@opt
      stageFace(n, nw);
      //@end
      pChange(n);
    }
    return schedule();
  }
  const g = merge(h, n.hold);
  const was = n.pv !== NONE ? n.pv : n.v;
  n.pv = val;
  n.hold = g;
  //@opt
  n.pGuess = false;
  //@end
  join(g, n);
  n.pt = ++clock;
  if (!same(n, was, val)) {
    //@opt
    stageFace(n, nw);
    //@end
    pChange(n);
  }
  schedule();
}

// ---- notification ------------------------------------------------------------------------
// The proposal changed (value or flight): proposal readers re-derive; display
// readers that observe it ahead re-derive in phase 2.
let takeVia = null;
function pChange(n, lc = true) {
  //@opt
  const pf = moved(n), lw = laneWork(n), tv = takeVia;
  // nothing behind it and its verdict staged on a frame: its readers compute for that frame
  if (!n.hold && n.pface && !root(n.pface).lane) takeVia = n.pface;
  //@end
  //@opt
  if (n.hold) for (let l = n.sh; l; l = l.ns) if ((l.role === 1 || l.role === 2) && l.obs) mark(l.sub, root(n.hold));
  //@end
  if (n.n2) for (let l = n.sh; l; l = l.ns) if (l.role === 2 && (!l.obs || (l.obs === "l" && lc))) p1(l.sub, n.hold || takeVia);
  if (n.n3) for (let l = n.sh; l; l = l.ns) {
    if (l.role !== 3) continue;
    const s = l.sub;
    if (l.obs) continue; // an ahead observation of the committed frame entangles nothing
    //@opt
    if (s.readsAhead && n.hold && n.hold.imp) members(n.hold); // its landing reaches this reader first (prepare)
    //@end
    if (s.kind === "e") continue; // an effect's committed frame is the screen: it re-runs when the input commits
    // atomic with the hold that will replace it; a landing's result is not a
    // replacement a write can join: the reader starts over for the write (D-25)
    if (
      s.hold &&
      //@opt
      !landingRes(s) &&
      //@end
      n.hold
    )
      n.hold = merge(n.hold, s.hold);
    else p1(s); // the committed frame re-derives (D-10)
  }
  for (let l = n.sh; l; l = l.ns) {
    if (l.role !== 1) continue;
    const s = l.sub;
    //@opt
    if (s.readsAhead && !l.obs && n.hold && n.hold.imp) members(n.hold); // its landing reaches this reader first (prepare)
    //@end
    if (s.pdeps === null && (!l.obs || (l.obs === "l" && lc))) p1(s, n.hold || takeVia); // undiverged: display links are proposal links
    else if (
      s.kind !== "e" && // an effect's committed frame is the screen: it re-runs when the input commits
      !l.obs &&
      !s.ahead &&
      s.hold &&
      n.hold &&
      //@opt
      !shownRead(s, n) &&
      //@end
      1
    )
      //@opt
      if (landingRes(s)) p1(s, n.hold); // a landing's result starts over
      else
      //@end
        n.hold = merge(n.hold, s.hold); // D-10: a kept input entangles at once
    //@opt
    if (l.obs === "l" ? lc : l.obs ? pf : lw) p2(s);
    //@end
  }
  //@opt
  takeVia = tv;
  //@end
}
//@opt
// The display proposal changed (phase 2).
function dChange(n, lc = true) {
  const pf = moved(n);
  for (let l = n.sh; l; l = l.ns) {
    if (l.role !== 1) continue;
    const s = l.sub;
    if (!(l.obs === "l" ? lc : l.obs ? pf : 1)) continue; // only readers of what changed
    if (s.kind !== "e") p2(s);
    else if (l.obs === "l") rerun(s);
  }
}
// The source tells an observation's readers only when that observation changed:
// latest() readers when the newest value moved (`lc` from the caller), isPending()
// readers when the live verdict flipped (`pl`, the verdict last told). A moved
// verdict gets its reveal lane first, so its readers join it on their first pass.
function told(n) {
  if (moved(n)) for (let l = n.sh; l; l = l.ns) if (l.role === 1 && l.obs === "p" && l.sub.kind !== "e") p2(l.sub);
}
function moved(n) {
  if (!n.watched || isPend(n) === n.pl) return false;
  n.pl = !n.pl;
  const f = n.pface && !root(n.pface).lane;
  // moved back to the screen's verdict before the frame revealed it: nothing to reveal
  // (its readers are told as for any verdict that moved: the hold behind it decides)
  if (f && n.pl === n.cp) {
    const g = root(n.pface);
    g.members.delete(n), (n.pface = null);
    // what its readers computed in that frame goes (the display never moved)
    // (their readers are reached by the hold behind the verdict, like a takeover)
    const tv = takeVia;
    takeVia = n.hold;
    for (let l = n.sh; l; l = l.ns) if (l.obs === "p" && l.sub.pvia && root(l.sub.pvia) === g) drop(l.sub, "P");
    takeVia = tv;
    return false;
  }
  stageVerdict(n);
  if (!f && !(n.pface && !root(n.pface).lane)) return true;
  // a verdict the frame reveals (nothing behind it): its readers compute in the frame
  // now, the display has nothing new
  for (let l = n.sh; l; l = l.ns) if (l.obs === "p" && l.role !== 3 && l.sub.kind !== "e") p1(l.sub, n.pface);
  return false;
}
//@end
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
    //@opt
    if (l.obs) {
      if (l.obs === "l" ? lChanged : pFlip) both && s.pdeps === null && l.obs === "l" ? p1(s) : p2(s);
      continue;
    }
    // the proposal stayed: frame readers read it, except readers outside the hold that
    // owns it (they read the committed value that just moved)
    if (s.ahead || (!both && !(n.pvia && !(s.hold && root(s.hold) === root(n.pvia))))) {
      p2(s);
      continue;
    }
    //@end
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
  const ctx = pool[depth] || (pool[depth] = { id: 0, n, view, via, g, r0: 0, r1: 0, holds: null, lanes: null, kids: null, clean: true, loud: false, ahead, value: undefined, err: null, restart: null, landing: false, out: null });
  depth++;
  (ctx.id = ++passes), (ctx.n = n), (ctx.view = view), (ctx.via = via), (ctx.g = g), (ctx.r0 = rn), (ctx.r1 = 0);
  (ctx.holds = ctx.lanes = ctx.kids = ctx.restart = ctx.out = null), (ctx.clean = true), (ctx.loud = ctx.landing = false), (ctx.ahead = ahead);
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
  //@opt
  // the pass starts over as the reader ahead it is: the flag on the pass decides,
  // not the throw (an async body turns it into a rejection, user code may catch it)
  if (ctx.restart) {
    if (thenable(value)) value.then(null, () => {});
    cur = pc;
    owner = po;
    disposeKids(n.__kids);
    cut(ctx.r0);
    depth--;
    return ctx.restart === RESTART ? run(n, view, via, true, g) : run(n, view, ctx.restart, ahead, g);
  }
  n.readsAhead = ctx.ahead; // the current computation's posture, replaced by every pass
  //@end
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

//@opt
// A pass reached by a landing whose committed read differs from what that landing
// makes it (a verdict the screen shows pending, or a value the landing re-derived)
function landsFor(n, via) {
  if (!via || !n.rec) return false;
  const g = root(via);
  for (const { src: s, obs } of n.rec) if (obs === "p" ? s.hold && root(s.hold) === g : s.pvia && root(s.pvia) === g) return true;
  return false;
}
//@end
// The committed computation is right for this view: it read only undiverged
// sources, and they are unchanged and undiverged now (ordinary CHECK).
function current(n, view) {
  if (!n.init || !n.rec || !n.cclean) return false;
  for (const l of n.rec) {
    const s = l.src;
    if (
      //@opt
      l.obs !== "p" && // a value's landing is not a change of its pending observation
      //@end
      s.vt > n.ct
    )
      return false;
    if (view === "P") {
      if (l.obs !== "p" && (s.pPend || (s.pv !== NONE && (s.pv !== s.v || s.equals === false) && !s.pGuess))) return false;
    }
    //@opt
    else if (l.obs === "p" ? isPend(s) : l.obs === "l" ? newest(s) !== s.v : s.dv !== NONE || s.dPend || laneWork(s))
      return false;
    //@end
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
  //@opt
  if (P) (via = n.via), (n.via = null);
  //@end
  //@opt
  // a pass for another hold does not see or join a landing's result: it starts over
  if (P && n.pvia && !(via && root(via) === root(n.pvia))) {
    // the landing now propagating meets another landing's unfinished result:
    // it continues here after that one (a node computes for one origin at a time)
    // (only for a hold that is landing; an owned frame of a hold that is not is taken over)
    if (via && root(via) === L && root(n.pvia).landing) return void (root(L).open++, later.add([n, L]));
    // the pass computes for `via` next: readers told of the drop are reached by that
    // hold, not by no hold (else a reader runs for none and reads `via`'s proposal beside
    // the committed value of `via`'s own result: 1/11 beside 01)
    (takeVia = via), drop(n, view), (takeVia = null);
  }
  //@end
  //@opt
  const lands = P && (landsFor(n, via) || (via !== null && marked(n, root(via))));
  //@end
  if (
    //@opt
    !lands &&
    //@end
    current(n, view)
  )
    return drop(n, view);
  //@opt
  if (lands) {
  } else if (!P && laneWork(n)) return drop(n, view); // its proposal is the lane's display
  else if (P ? n.ahead && !n.__quiet && (n.dFlight || n.dv !== NONE) && sameAsDisplay(n) : agrees(n) && !(n.pvia && ((n.pPend && !n.pFlight) || (n.pkids && n.pkids.length))))
    return P ? adoptDisplay(n) : n.pvia ? adoptProposal(n) : drop(n, view);
  // the frame took the display's question and the display would ask it again: keep the one flight
  if (!P && n.dFlight && n.pFlight === n.dFlight && sameAsDisplay(n)) return;
  //@end
  count(n, n.kind === "e" ? "e" : P ? "p" : "d");
  // a render effect's frame pass is the screen the hold that reached it shows
  // next if that hold alone committed (F-1): it joins that hold only (an unheld
  // change, or two holds, reached it: this flush), reads every other hold's
  // values as committed, and entangles nothing it reads
  let g = null;
  if (P && n.kind === "e") (g = via || n.via), (n.via = null), (g = (g && root(g)) || getF()); // re-framed: its own hold
  if (P && n.kind === "e") reframe.delete(n); // computed after any merge so far: nothing to compute again
  const ctx = run(n, view, via, false, g), { value, err } = ctx;
  //@opt
  if (P) via = ctx.via; // a pass that started over for a merged hold computes for it
  //@end
  if (g) {
    if (n.hold && root(n.hold) !== g) root(n.hold).members.delete(n); // it moves: its old hold's landing re-runs it as a reader
  } else if (ctx.holds) g = mergeAll(g, ctx.holds);
  //@opt
  // it read something as a landing makes it: what it computes is the landing's
  // (F-1), and only passes that run for that landing see it
  if (ctx.landing) g = merge(g, via);
  //@end
  //@opt
  if (!g && ctx.lanes) g = mergeAll(g, ctx.lanes); // read only ahead: lane work (F-6)
  //@end
  if (P) {
    if (n.hold && n.kind !== "e")
      //@opt
      // a hold that had this node only because it read as that hold landed (owned) does
      // not keep it once a pass no longer reads so: nothing of that hold is in it now
      if (n.pvia && !ctx.landing) root(n.hold).members.delete(n), touch(root(n.hold));
      else
      //@end
        g = merge(g, n.hold);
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
    //@opt
    n.pvia = ctx.landing ? root(via) : null;
    if (via && n.om !== BOTH && n.om && root(n.om) === root(via)) n.om = null; // computed for that hold: its mark is used
    //@end
    ran.add(n);
    //@opt
    // the frame pass now lands with the node's lane: it is the lane's question
    if (n.lane && root(n.lane) === root(g) && (n.dPend || n.dv !== NONE))
      unwait(n, false), n.dq++, (n.dPend = false), (n.dFlight = null), (n.dv = NONE);
    //@end
  }
  //@opt
  else {
    if (n.lane) g = merge(g, n.lane);
    g ||= getG();
    if (n.pdeps === null) {
      // first display pass: the committed links now serve the proposal only
      n.pdeps = toRole(n.deps, 1);
      if (n.pv === NONE) n.pv = n.v;
      n.deps = reconcile(ctx, null, 0, 0); // copied once, on divergence
    } else n.deps = reconcile(ctx, n.deps, 0, !n.rec ? 0 : n.deps === n.rec ? -1 : stampList(n.rec));
    if (n.dkids) disposeKids(n.dkids);
    n.dkids = ctx.kids;
    n.dt = ++clock;
    n.dclean = ctx.clean;
    n.ahead = true;
    n.lane = g;
  }
  //@end
  join(g, n);
  if (err) {
    // a render effect never waits: what it reads waits; at the landing it shows the screen
    if (n.kind === "e") return;
    // waits on a flight; re-derives when it answers
    if (P) {
      n.pPend = true;
      //@opt
      n.pQuiet = !ctx.loud; // waiting on a re-ask is quiet too (F-9)
      //@end
    }
    //@opt
    else n.dPend = true;
    //@end
    return;
  }
  if (thenable(value)) {
    wait(n, P, g);
    if (P) {
      const q = ++n.pq;
      n.pPend = true;
      //@opt
      n.pQuiet = !!n.__quiet;
      n.__quiet = false;
      //@end
      value.then(a => answer(n, true, q, a));
      //@opt
      n.pFlight = value;
      //@end
      return pChange(n, false);
    }
    //@opt
    const q = ++n.dq;
    n.dPend = true;
    n.dFlight = value;
    value.then(a => answer(n, false, q, a));
    return dChange(n, false);
    //@end
  }
  settle(n, P, value);
}
function settle(n, P, value) {
  if (P) {
    //@opt
    const nw = newest(n);
    const read = n.pGuess && n.dv !== NONE ? n.dv : NONE; // what frame readers saw: the guess
    n.pGuess = false;
    n.pQuiet = false;
    //@end
    let was = n.pv !== NONE ? n.pv : n.v;
    //@opt
    if (read !== NONE) was = read;
    //@end
    n.pPend = false;
    if (n.init && n.equals && n.equals(was, value)) value = was; // equal: keep the value it has
    n.pv = value;
    if (!same(n, was, value) || !n.init) {
      //@opt
      stageFace(n, nw);
      //@end
      pChange(n);
    }
    //@opt
    else told(n); // the answer is the same; the verdict still moved (F-9)
    //@end
    return;
  }
  //@opt
  const was = n.dv !== NONE ? n.dv : n.v;
  n.dPend = false;
  n.dFlight = null;
  n.dv = value === n.v ? NONE : value;
  if (value !== was) dChange(n);
  else told(n);
  //@end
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
    //@opt
    const flight = n.pPend;
    //@end
    n.pv = NONE;
    n.pPend = false;
    n.pq++;
    n.pFlight = null; // the question went away: its promise is not kept
    n.hold = null;
    //@opt
    n.pvia = null;
    //@end
    disposeKids(n.pkids);
    n.pkids = null;
    unlinkAll(n.pdeps);
    n.pdeps = null;
    //@opt
    if (n.ahead) (n.pdeps = relink(n.rec, 1)), (n.pv = n.v); // the display stays ahead
    //@end
    if (was !== n.v) pChange(n);
    //@opt
    else if (flight && n.watched) pChange(n, false); // the question went away: the verdict moved
    //@end
    return;
  }
  //@opt
  if (n.lane && root(n.lane) !== (n.hold && root(n.hold))) {
    const l = root(n.lane);
    l.members.delete(n);
  }
  unwait(n, false);
  const had = n.dv !== NONE || n.dPend,
    hadV = n.dv !== NONE;
  n.dv = NONE;
  n.dPend = false;
  n.dq++;
  n.dFlight = null;
  n.lane = null;
  disposeKids(n.dkids);
  n.dkids = null;
  if (n.ahead) {
    if (n.deps !== n.rec) unlinkAll(n.deps);
    n.deps = relink(n.rec, 0);
    setRec(n, n.deps);
    n.ahead = false;
    if (n.pv === n.v && n.hold === null) {
      unlinkAll(n.pdeps);
      n.pdeps = null;
      n.pv = NONE;
    }
  }
  if (had) dChange(n, hadV);
  //@end
}

//@opt
// The proposal would read what the display read: take the display's question.
// The display flight is current because every change to what the display read
// queues its display pass (p2 bit), and equal values now mean the same path.
function sameAsDisplay(n) {
  if (n.q & 2) return false;
  for (const l of n.deps) {
    const x = l.src;
    const guess = x.pGuess && x.dv !== NONE; // the frame reads a guess as shown
    const p = guess ? x.dv : x.pv !== NONE ? x.pv : x.v;
    if (guess && !l.obs) continue;
    if (l.obs === "p") {
      if (isPend(x)) return false;
    } else if (l.obs === "l") {
      if (p !== newest(x)) return false;
    } else if (x.pPend || x.dPend || p !== (x.dv !== NONE ? x.dv : x.v)) return false;
  }
  return true;
}
function adoptDisplay(n) {
  let h = n.hold ? root(n.hold) : getF();
  for (const l of n.deps) if (!l.obs && l.src.hold && l.src.pv !== NONE) h = merge(h, l.src.hold);
  n.hold = h;
  join(h, n);
  unlinkAll(n.pdeps);
  n.pdeps = relink(n.deps, 1);
  n.pt = n.dt;
  n.pclean = n.dclean;
  const was = n.pv !== NONE ? n.pv : n.v;
  if (n.dPend) {
    const q = ++n.pq;
    n.pPend = true;
    wait(n, true, h);
    (n.pFlight = n.dFlight).then(a => answer(n, true, q, a));
    return pChange(n, false);
  }
  n.pPend = false;
  n.pv = n.dv !== NONE ? n.dv : n.v;
  if (n.pv !== was) pChange(n);
}
// An owned frame result the display would compute the same way: the display shows
// it with its lane (one computation, one flight; F-6)
function adoptProposal(n) {
  let g = n.lane && root(n.lane);
  for (const l of n.deps) {
    const x = l.src, f = l.obs === "l" ? x.face : l.obs === "p" ? x.pface : x.lane;
    if (f) g = merge(g, f);
  }
  g ||= getG();
  n.lane = g;
  n.ahead = true;
  join(g, n);
  n.dt = n.pt;
  n.dclean = n.pclean;
  if (n.pPend) {
    const q = ++n.dq;
    n.dPend = true;
    wait(n, false, g);
    (n.dFlight = n.pFlight).then(a => answer(n, false, q, a));
    return dChange(n, false);
  }
  const was = n.dv !== NONE ? n.dv : n.v;
  n.dPend = false;
  n.dv = n.pv;
  if (n.dv !== was) dChange(n);
}
// the display shows the owned frame result itself (adopted)
const shares = x => (x.dPend ? x.pPend && x.dFlight === x.pFlight : !x.pPend && x.dv !== NONE && x.dv === x.pv);
// The display would read what the proposal read: its value is the proposal's.
function agrees(n) {
  if ((n.pv === NONE && !n.pPend) || n.pGuess || !n.hold) return false;
  for (const l of n.pdeps || n.deps) {
    const x = l.src;
    if (l.obs === "p") {
      if (isPend(x)) return false;
    } else if (l.obs === "l") {
      if (x.pGuess || (x.pv === NONE && x.dv !== NONE)) return false;
    } else if (x.pvia ? !shares(x) : x.pv !== NONE || x.dv !== NONE || x.dPend) return false;
  }
  return true;
}
//@end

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
  //@opt
  disposeKids(n.dkids);
  //@end
  unlinkAll(n.rec);
  n.rec = null;
  if (n.hold) root(n.hold).members.delete(n);
  unwait(n, true);
  //@opt
  if (n.lane) root(n.lane).members.delete(n);
  unwait(n, false);
  //@end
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
  //@opt
  // a lane that derives from a member's staged value keeps it (a blocked lane blocks its parent)
  if (g.imp && g.members.size) members(g); // a member with a face: lanes compare against the whole set
  for (const m of g.members) if ((m.face && blocks(root(m.face), g)) || (m.pface && blocks(root(m.pface), g))) return false;
  //@end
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
  for (const n of landing) if (!imp || n.hold === g) n.lt = lt;
  if (out) for (const n of out) n.lt = lt; // what stayed out read it already
  for (const n of landing) {
    if (n.lt !== lt) continue; // in this round's work for another hold
    //@opt
    releaseFace(n, g);
    //@end
    if (n.disposed || n.pPend) continue;
    if (n.kind === "e") {
      // a render effect applies its frame pass at the landing; one that read
      // ahead shows the screen, so it runs again there
      if (n.hold && root(n.hold) !== g) continue;
      const v = n.pv;
      (n.pv = NONE), (n.hold = null);
      //@opt
      n.pvia = null;
      //@end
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
      //@opt
      if (n.lane && root(n.lane) === g) g.members.add(n); // its lane lands here; its hold does not
      //@end
      continue;
    }
    if (n.pv === NONE) continue;
    //@opt
    if (n.watched) (n.__nw = newest(n)), (n.__pd = isPend(n));
    //@end
    const old = n.v;
    n.v = n.pv;
    //@opt
    if (n.om !== null) n.om = null; // its proposal committed: no hold's need is left on it
    //@end
    //@opt
    if (n.lv === n.v) n.lv = NONE;
    //@end
    n.pv = NONE;
    n.hold = null;
    //@opt
    n.pvia = null;
    //@end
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
    //@opt
    n.pGuess = false;
    if (n.lane) {
      const l = root(n.lane);
      l.members.delete(n);
      unwait(n, false);
      n.lane = null;
    }
    n.dv = NONE;
    n.dPend = false;
    n.dq++;
    n.dFlight = null;
    disposeKids(n.dkids);
    n.dkids = null;
    n.ahead = false;
    //@end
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
    //@opt
    if (n.watched) (lc = newest(n) !== n.__nw), (pf = isPend(n) !== n.__pd), (n.pl = isPend(n)), n.pface || (n.cp = n.pl), (n.__nw = undefined); // the verdict commits with the hold (scratch dropped)
    //@end
    vChange(n, lt, lc, pf, true);
  }
  //@opt
  // a landed pass that read ahead of a hold still out shows that verdict again
  for (const n of changed)
    if (n.readsAhead)
      for (const l of n.deps)
        if (l.obs === "l" && l.src.pv === NONE && l.src.dv !== NONE) p2(n);
  //@end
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
//@opt
// A hold with nothing left to wait on ends its guesses: each guessed slot's
// truth becomes an ordinary proposal, so the hold lands with what derives from it.
function endGuesses(g) {
  let changed = false;
  for (const n of g.members)
    if (n.pGuess && n.hold && root(n.hold) === g) {
      n.pGuess = false;
      if (n.pv !== n.v) (n.pt = ++clock), pChange(n), (changed = true);
    }
  return changed;
}
// A ready hold propagates the verdicts it turns back: each of their readers not
// already running for it gets a pass FOR this landing (via = the hold), which
// reads the verdict as landed. What that pass computes (a question, or a value
// its own readers then re-derive from, for the landing too) is the landing's.
// Passes reached by any other propagation read the screen's verdict, join
// nothing, and drop a landing's result for that node rather than adopt it.
function prepare(g) {
  let any = false;
  // readers ahead of a member that hold no pass for this landing: the landing
  // reaches them now, so their frame's question is asked before it commits (S-51)
  for (const m of g.members) {
    if (m.pv !== NONE && m.pv !== m.v)
      for (let l = m.sh; l; l = l.ns) {
        const s = l.sub;
        if ((l.role !== 1 && l.role !== 3) || l.obs || !s.readsAhead || s.kind === "e" || (s.hold && root(s.hold) === g) || s.pvia) continue;
        p1(s, g);
        any = true;
      }
    if (m.watched && m.cp && isPend(m))
      for (let l = m.sh; l; l = l.ns) {
        const s = l.sub;
        if ((l.role !== 1 && l.role !== 2) || l.obs !== "p" || s.kind === "e" || (s.hold && root(s.hold) === g)) continue; // its frame for this hold is computed (owned), or a question it has out read the screen's verdict
        p1(s, g); // reached by this landing: reads the verdict as it lands
        any = true; // its readers re-derive for the landing before it commits
      }
  }
  return any;
}
//@end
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
            //@opt
            !x.pvia && // a landing's result entangles nothing
            !laneWork(x) &&
            !shownRead(n, x) &&
            //@end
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
      //@opt
      !laneWork(n) && // lane work lands with its lane
      //@end
      1
    )
      groups.add(root(n.hold));
  if (F) groups.add(root(F));
  let any = false;
  //@opt
  L = null; // the previous round's landing propagation has run
  //@end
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
    //@opt
    // Ready landings propagate one at a time: one starts per round, the others
    // wait for the next round (the graph decides where they meet, not us)
    if (L && ready(g)) {
      reopen(g);
      continue;
    }
    if (ready(g) && (endGuesses(g) || prepare(g))) {
      reopen(g); // its readers re-derive the truth first; the hold lands after them
      revisit = true; // landing continues next round even if propagation queued nothing
      L = g;
      g.landing = true;
      continue;
    }
    //@end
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
  //@opt
  // a landing that met another landing's unfinished result continues there once
  // that result has landed or gone, one landing per round like any other
  for (const e of later)
    if (!L && (e[0].disposed || !e[0].pvia || !root(e[0].pvia).landing)) later.delete(e), root(e[1]).open--, touch(e[1]), p1(e[0], (L = root(e[1]))), (revisit = true);
  //@end
  for (let i = 0, n; (n = R[i]); i++) if (!n.hold && n.prev) keep(n); // pass dropped back to the committed value
  ran.clear();
  sealed = false;
  if (reframe.size) revisit = true; // a landing moved what an effect's frame read: next round
  stale.clear(); // an effect whose input committed is in fx now; a held one keeps its frame
  wake(false);
  return any;
}

//@opt
// The group carrying a staged latest() face landed: effects read the newest now.
// Each observation commits when its own lane lands.
function releaseFace(n, g) {
  if (n.face && root(n.face) === g) {
    n.face = null;
    const x = newest(n);
    n.lv = x !== n.v ? x : NONE; // latest()'s committed value while it is ahead of v
    for (let x = n.sh; x; x = x.ns) if (x.role === 1 && x.obs === "l" && x.sub.kind === "e") rerun(x.sub); // effects compare their output
  }
  if (n.pface && root(n.pface) === g) {
    n.pface = null;
    n.cp = isPend(n);
    // frame passes that ran for no hold of this verdict read the screen's verdict: it changed
    // (a frame's reveal: only readers outside that frame, the ones in it read it live)
    for (let x = n.sh; x; x = x.ns) {
      const r = x.sub;
      if (x.role === 1 && x.obs === "p" && r.kind !== "e" && !(r.hold && n.hold && root(r.hold) === root(n.hold)) && (g.lane || !(r.hold && root(r.hold) === g)))
        if (r.pvia) p1(r, r.pvia); // another hold's frame read it as the screen showed it
        else if (!r.ahead) p1(r);
    }
    for (let x = n.sh; x; x = x.ns) if (x.role === 1 && x.obs === "p" && x.sub.kind === "e") rerun(x.sub);
  }
}
function landLane(l) {
  const changed = [];
  const members = l.members;
  const t = stamp(l), lt = ++lid;
  l.members = new Set();
  for (const n of members) n.lt = lt;
  for (const n of members) {
    releaseFace(n, l);
    if (n.hold && root(n.hold) === l) l.members.add(n); // a hold merged into the lane lands in the commit step
    if (n.lane && root(n.lane) !== l) continue;
    n.lane = null;
    if (n.disposed || n.dPend || n.dv === NONE) continue;
    n.v = n.dv;
    n.dv = NONE;
    n.init = true;
    n.vt = n.ct = t; // the lane computed its members together: current as of its landing
    n.cclean = n.dclean;
    setRec(n, n.deps);
    if (n.dkids) swapKids(n, n.dkids), (n.dkids = null);
    if (!n.hold && n.pdeps !== null) unlinkAll(n.pdeps), (n.pdeps = null), (n.pv = NONE), (n.ahead = false); // no frame of its own: the proposal mirrored the old value
    changed.push(n);
  }
  for (const n of changed) {
    let pf = false;
    if (n.watched) (pf = isPend(n) !== n.pl), (n.pl = isPend(n)), n.pface || (n.cp = n.pl);
    vChange(n, lt, false, pf);
  }
  if (l.members.size) land(l); // proposals that were the lane's display commit with it
}
//@end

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
      //@opt
      drain(2, n => pass(n, "D")); // phase 2: the display
      if (G) openLanes.add(G), (G = null);
      let landed = false;
      for (const l of [...openLanes]) {
        openLanes.delete(l);
        const r = root(l);
        if (ready(r)) landLane(r), (landed = true);
        else openLanes.add(r);
      }
      if (landed) commitStep();
      if (queued(1) || queued(2) || landed) continue;
      //@end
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
//@opt
export const latest = g => read(g.node, "l");
export const isPending = g => read(g.node, "p");
// An optimistic write is a display input: the proposal keeps the truth and the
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
  join(root(n.hold), n);
  n.lane = merge(getG(), n.lane);
  root(n.lane).members.add(n);
  if (n.pdeps === null && n.kind !== "s") {
    n.pdeps = toRole(n.deps, 1);
    n.deps = relink(n.pdeps, 0);
  }
  if (n.kind !== "s") n.ahead = true;
  const was = n.dv !== NONE ? n.dv : n.v;
  n.dv = val;
  if (was !== val) dChange(n);
  schedule();
}
// Re-ask the same question inside the running action: quiet (F-9).
export function refresh(g) {
  const n = g.node;
  n.hold = merge(curHold || getF(), n.hold);
  join(root(n.hold), n);
  n.__quiet = true;
  n.cclean = false; // force the pass
  p1(n);
  schedule();
}
//@end
export const tick = () => new Promise(r => setTimeout(r, 0));
