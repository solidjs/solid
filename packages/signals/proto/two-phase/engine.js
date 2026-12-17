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
export class NotReady extends Error {}
const RESTART = new NotReady(); // a pass starts over (thrown through user code like NotReady)

let clock = 0;
let hid = 0;
let nid = 0;
let cur = null; // running pass {n, view, links, holds, lanes, kids, clean, loud}
let owner = null;
let curHold = null; // hold of the running action body
let F = null; // this flush's frame group
let flushing = false;
let scheduled = false;
const fx = new Set(); // render effects to re-run
const openHolds = new Set();
// Holds to judge again: a hold is reconsidered only when something about it
// changed (a question asked, answered or superseded, its action ended, its
// membership, or a reader lost by a node it holds); unrelated work judges none.
const dirty = new Set();
const touch = g => g && !(g = root(g)).lane && dirty.add(g); // lanes land in their own phase
const ran = new Set(); // nodes whose frame pass ran this flush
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

export const stats = { p: 0, d: 0, e: 0, ready: 0, visit: 0, land: 0, scan: 0, climb: 0, byName: {} };
function count(n, k) {
  stats[k]++;
  const b = (stats.byName[n.name] ||= { p: 0, d: 0, e: 0 });
  b[k]++;
}
export function resetStats() {
  stats.p = stats.d = stats.e = stats.ready = stats.visit = stats.land = stats.scan = stats.climb = 0;
  stats.byName = {};
}

// ---- heap: buckets by height; a node's bits say which phase wants it ----------------
const buckets = [];
let low = Infinity;
function enqueue(n, bit) {
  if (n.disposed || n.q & bit) return;
  n.q |= bit;
  if (!n.inQ) {
    n.inQ = true;
    (buckets[n.h] ||= []).push(n);
  }
  if (n.h < low) low = n.h;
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
const p2 = n => n.kind !== "e" && enqueue(n, 2);
//@end
function drain(bit, fn) {
  low = 0;
  while (low < buckets.length) {
    const h = low, list = buckets[h];
    low = Infinity;
    let n = list && list.find(n => n.q & bit);
    if (!n) { if (low === Infinity) low = h + 1; continue; }
    n.q &= ~bit;
    if (!n.q) { n.inQ = false; list.splice(list.indexOf(n), 1); }
    fn(n);
    if (low > h) low = h;
  }
  low = Infinity;
}
const queued = bit => buckets.some(l => l && l.some(n => n.q & bit));

// ---- holds and lanes: groups that land together --------------------------------------
class Group {
  constructor(lane) {
    this.id = ++hid;
    this.up = null;
    this.members = new Set();
    this.pending = new Set();
    this.open = 0;
    this.lane = lane;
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
const root = g => {
  while (g.up) g = g.up;
  return g;
};
function merge(a, b) {
  if (!a) return b && root(b);
  if (!b) return root(a);
  a = root(a);
  b = root(b);
  if (a === b) return a;
  for (const m of b.members) a.members.add(m);
  // an effect's frame computed one hold alone: merged, it shows the screen at the landing
  for (const m of a.members) if (m.kind === "e") (m.pv = NONE), reframe.add(m);
  for (const m of b.pending) a.pending.add(m);
  a.open += b.open;
  b.up = a;
  touch(a);
  return a;
}
const getF = () => (F && !F.up ? F : (F = new Group(false)));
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
    this.dormant = false;
    this.apply = NONE; // a render effect's landed frame value, applied in the effect phase // released: no reader, no links, computes again when read (F-3)
    this.deps = []; // display role
    this.rec = null; // links of the computation behind v (same array unless a display pass replaced deps)
    this.subs = new Set();
    this.psubs = new Set();
    this.csubs = null; // made on first use: committed links no live pass holds: entanglement only
    this.owner = owner;
    this.h = owner ? owner.h + 1 : 0; // children run after their owner
    this.q = 0;
    this.inQ = false;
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
    this.pPend = false;
    this.pq = 0;
    this.pKey = null;
    this.dKey = null;
    //@opt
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

function link(src, sub, obs, role, tell = true) {
  const l = { src, sub };
  //@opt
  if (obs) (l.obs = obs), src.watched || (src.cp = src.pl = isPend(src)), (src.watched = true);
  //@end
  (role ? src.psubs : src.subs).add(l);
  if (sub.h <= src.h) sub.h = src.h + 1;
  if (tell && (src.hold || src.pKey)) readersChanged(src); // a new reader of what a hold holds
  return l;
}
// `same`: the list that replaces this one. Links are reconciled by position: one
// at the same position reading the same source is no change, so a reader that
// reads what it read before tells nobody (no search for additions or removals).
function unlinkAll(list, same) {
  if (list)
    for (let i = 0; i < list.length; i++) {
      const l = list[i], s = l.src;
      s.subs.delete(l), s.psubs.delete(l), s.csubs && s.csubs.delete(l);
      if (s.kind === "m" && !s.subs.size && !s.psubs.size) idle.add(s); // maybe its last reader
      if (waits && !(same && same[i] && same[i].src === s)) lostReader(s); // it stopped reading it
    }
}
// a pass's new links; positions reading what `was` read at the same position tell nobody
function relinkTo(links, n, role, was) {
  return links.map((l, i) => link(l.src, n, l.obs, role, !(was && was[i] && was[i].src === l.src)));
}
// F-3: a memo nobody reads any more holds nothing. Checked after the readers'
// passes relinked, so a reader that re-runs and reads it again keeps it.
const idle = new Set();
function fresh(n) {
  const { ctx, value, err } = run(n, "S");
  disposeKids(ctx.kids);
  if (err || thenable(value)) throw new NotReady();
  return value;
}
function release() {
  for (const n of idle) {
    idle.delete(n);
    if (n.disposed || n.dormant || n.subs.size || n.psubs.size || (n.csubs && n.csubs.size)) continue;
    n.dormant = true;
    drop(n, "P");
    //@opt
    drop(n, "D");
    //@end
    unlinkAll(n.deps), unlinkAll(n.pdeps), unlinkAll(n.prev), unlinkAll(n.rec);
    (n.deps = n.rec || []), (n.pdeps = n.prev = null); // kept, unsubscribed: what its value was computed from
    n.q = 0;
  }
}
// Read again: it subscribes to what its value was computed from. If any of that
// committed since, its value no longer follows its inputs and a reader waits.
function rouse(n) {
  n.dormant = false;
  for (const l of n.deps) l.src.dormant && rouse(l.src), l.src.subs.add(l);
  if (!n.rec || n.rec.some(l => l.src.vt > n.ct || !l.src.init)) n.init = false;
  enqueue(n, 1);
}
// The committed computation's links keep the committed frame atomic until it is
// replaced: a link no live pass holds stays subscribed in the committed role.
function holdRec(n) {
  if (n.rec) for (const l of n.rec) if (!l.src.subs.has(l) && !l.src.psubs.has(l)) (l.src.csubs ||= new Set()).add(l);
}
function setRec(n, list) {
  if (n.rec && n.rec !== list) for (const l of n.rec) l.src.csubs && l.src.csubs.delete(l);
  n.rec = list;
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
    (role ? l.src.subs : l.src.psubs).delete(l);
    l.src.csubs && l.src.csubs.delete(l);
    (role ? l.src.psubs : l.src.subs).add(l);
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
  if (n.dormant) rouse(n), cur.view === "P" ? ((n.q &= ~1), pass(n, "P")) : cur.view === "D" && pass(n, "D"); // read again: it computes
  if (obs && diverged(n)) cur.clean = false; // a plain read joins the group that lands what it read
  for (const l of cur.links) if (l.src === n && l.obs === obs) return;
  if (n.h >= cur.n.h && cur.view !== "S") pull(n, cur.view === "P" ? 1 : 2, cur.n.h);
  cur.links.push({ src: n, sub: cur.n, obs, at: clock });
}
// A pass reads a node not yet settled in this order (a new or moved dependency):
// settle it first, as a height-ordered pull would.
function pull(x, bit, h) {
  if (x.h < h || x.kind === "e") return;
  for (const l of (bit === 1 && x.pdeps) || x.deps) pull(l.src, bit, h);
  if (x.q & bit) (x.q &= ~bit), pass(x, bit === 1 ? "P" : "D");
}
function read(n, obs) {
  if (!cur && n.dormant) return fresh(n); // read from outside: computes from the screen's values, stays asleep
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
    if (view === "P") for (const h of cur.holds) if (!runsFor(h)) throw (cur.restart = RESTART);
  }
  if (obs === "p") {
    // A frame pass reads a verdict as the hold it runs for lands it (false); any
    // other pass reads the verdict the screen shows. Which hold a pass runs for is
    // the propagation that reached it, not the read. It joins nothing (D-25).
    if (view === "P") {
      if (!(cur.via && n.hold && root(n.hold) === root(cur.via))) return n.pface ? n.cp : isPend(n);
      if (n.cp) cur.landing = true; // read as the landing turns it: the result is the landing's
      return false;
    }
    if (n.pface && view === "S") return n.cp; // every screen reader sees the committed verdict until its lane lands
    if (n.pface && cur) cur.lanes.add(n.pface);
    return isPend(n);
  }
  if (obs === "l") {
    // every screen reader sees latest()'s committed value until its lane lands
    if (n.face && view === "S") return n.lv !== NONE ? n.lv : n.v;
    if (n.face && cur) cur.lanes.add(n.face);
    const x = newest(n);
    if (x === NONE) throw new NotReady();
    return x;
  }
  //@end
  let P = view === "P";
  //@opt
  // a reader ahead reads a held value plainly as the screen shows it, unless it
  // runs for that hold: the frame's question waits for the hold (D-25, S-51)
  if (P && cur.ahead && n.hold && !n.pGuess && !laneWork(n) && !runsFor(n.hold)) P = false;
  else if (P && n.pvia) {
    if (cur.via && root(cur.via) === root(n.pvia)) cur.landing = true; // the landing's result: so is this one
    else P = false; // a landing's result, not this pass's
  }
  //@end
  if (P && cur.g && n.hold && root(n.hold) !== cur.g) P = false; // another hold's value: committed for this hold's effect
  if (P) {
    //@opt
    // a guessed slot is inert in the frame: it reads as shown, and while its
    // lane still carries it, the frame pass waits with that lane (S-57)
    if (n.pGuess && n.dv !== NONE) {
      cur.holds.add(n.lane);
      return n.dv;
    }
    //@end
    if (n.pPend) {
      if (n.hold) cur.holds.add(n.hold);
      //@opt
      if (!n.pQuiet) cur.loud = true;
      //@end
      throw new NotReady();
    }
    if (n.pv !== NONE && !n.pGuess) {
      if (n.hold)
        //@opt
        if (laneWork(n)) cur.lanes.add(n.hold); // lane work: read as the lane's display, it holds nothing
        else
        //@end
          cur.holds.add(n.hold);
      return n.pv;
    }

  }
  //@opt
  if (view === "D") {
    if (n.dv === NONE && !n.dPend && laneWork(n)) {
      cur.lanes.add(n.hold);
      if (n.pPend) throw new NotReady();
      if (n.pv !== NONE) return n.pv;
    }
    if (n.dv !== NONE || n.dPend) cur.lanes.add(n.lane);
    if (n.dPend) throw new NotReady();
    if (n.dv !== NONE) return n.dv;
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
  const g = !p && n.lane ? root(n.lane) : new Group(true);
  n.pface = g;
  g.members.add(n);
  openLanes.add(g);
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
  g.members.add(n);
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
function pChange(n, lc = true) {
  //@opt
  const pf = moved(n), lw = laneWork(n);
  //@end
  for (const l of n.psubs) if (!l.obs || (l.obs === "l" && lc)) p1(l.sub, n.hold);
  if (n.csubs) for (const l of n.csubs) {
    const s = l.sub;
    if (l.obs) continue; // an ahead observation of the committed frame entangles nothing
    if (s.kind === "e") continue; // an effect's committed frame is the screen: it re-runs when the input commits
    // atomic with the hold that will replace it; a landing's result is not a
    // replacement a write can join: the reader starts over for the write (D-25)
    if (
      s.hold &&
      //@opt
      !s.pvia &&
      //@end
      n.hold
    )
      n.hold = merge(n.hold, s.hold);
    else p1(s); // the committed frame re-derives (D-10)
  }
  for (const l of n.subs) {
    const s = l.sub;
    if (s.pdeps === null && (!l.obs || (l.obs === "l" && lc))) p1(s, n.hold); // undiverged: display links are proposal links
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
      if (s.pvia) p1(s, n.hold); // a landing's result starts over
      else
      //@end
        n.hold = merge(n.hold, s.hold); // D-10: a kept input entangles at once
    //@opt
    if (l.obs === "l" ? lc : l.obs ? pf : lw) p2(s);
    //@end
  }
}
//@opt
// The display proposal changed (phase 2).
function dChange(n, lc = true) {
  const pf = moved(n);
  for (const l of n.subs) {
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
  if (moved(n)) for (const l of n.subs) if (l.obs === "p" && l.sub.kind !== "e") p2(l.sub);
}
function moved(n) {
  if (!n.watched || isPend(n) === n.pl) return false;
  n.pl = !n.pl;
  stageVerdict(n);
  return true;
}
//@end
// The committed value changed. Readers committing in the same step are skipped.
function vChange(n, landing, lChanged, pFlip, fromP) {
  const both = n.pv === NONE; // the proposal moved with it
  for (const l of n.subs) {
    const s = l.sub;
    if (landing && landing.has(s)) continue;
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
    if (s.ahead || !both) {
      p2(s);
      continue;
    }
    //@end
    p1(s); // undiverged: both views; held: re-derive (D-10)
  }
  if (both)
    for (const { sub: s, obs } of n.psubs)
      if (landing && landing.has(s)) continue;
      // an effect's frame read another hold's value as committed: that hold landing changes it
      else if (s.kind === "e") s.hold && reframe.add(s);
      else if (obs !== "p" && (obs ? lChanged : !fromP)) p1(s); // a landed proposal reads the same to frame readers
}

// ---- one pass function for both views --------------------------------------------------------
const thenable = x => x && typeof x.then === "function";
function run(n, view, via, ahead = false, g = null) {
  const ctx = { n, view, via, g, links: [], holds: new Set(), lanes: new Set(), kids: null, clean: true, loud: false, ahead };
  const pc = cur,
    po = owner;
  cur = ctx;
  owner = n;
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
    return run(n, view, via, true, g);
  }
  n.readsAhead = ctx.ahead; // the current computation's posture, replaced by every pass
  //@end
  cur = pc;
  owner = po;
  ctx.kids = n.__kids || [];
  n.__kids = null;
  // a source that changed after this pass read it re-queues the pass
  for (const l of ctx.links) if (l.src.pt > l.at || l.src.vt > l.at) enqueue(n, view === "P" ? 1 : 2);
  if (err && !(err instanceof NotReady)) throw err;
  return { ctx, value, err };
}

//@opt
// A pass reached by a landing whose committed read differs from what that landing
// makes it (a verdict the screen shows pending, or a value the landing re-derived)
function landsFor(n, via) {
  if (!via || !n.rec) return false;
  const g = root(via);
  for (const { src: s, obs } of n.rec) if (obs === "p" ? s.cp && s.hold && root(s.hold) === g : s.pvia && root(s.pvia) === g) return true;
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
    if (o.kind === "e" ? stale.has(o) || fx.has(o) : ran.has(o) && o.pkids && !o.pkids.includes(k)) return true;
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
    if (via && root(via) === L) return void (root(L).open++, later.add([n, L]));
    drop(n, view);
  }
  //@end
  //@opt
  const lands = P && landsFor(n, via);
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
  else if (P ? n.ahead && !n.__quiet && (n.dFlight || n.dv !== NONE) && sameAsDisplay(n) : agrees(n))
    return P ? adoptDisplay(n) : drop(n, view);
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
  const { ctx, value, err } = run(n, view, via, false, g);
  if (g) {
    if (n.hold && root(n.hold) !== g) root(n.hold).members.delete(n); // it moves: its old hold's landing re-runs it as a reader
  } else for (const x of ctx.holds) g = merge(g, x);
  //@opt
  // it read something as a landing makes it: what it computes is the landing's
  // (F-1), and only passes that run for that landing see it
  if (ctx.landing) g = merge(g, via);
  //@end
  //@opt
  if (!g) for (const x of ctx.lanes) g = merge(g, x); // read only ahead: lane work (F-6)
  //@end
  if (P) {
    if (n.hold && n.kind !== "e") g = merge(g, n.hold);
    g ||= getF();
    if (n.pdeps !== null) {
      const old = n.pdeps;
      n.pdeps = relinkTo(ctx.links, n, 1, old);
      unlinkAll(old, n.pdeps);
    } else {
      // replace the display links; the committed ones wait in `prev` for the commit step
      if (n.prev === null) n.prev = n.deps;
      const old = n.deps === n.prev ? null : n.deps;
      for (const l of n.deps) l.src.subs.delete(l);
      n.deps = relinkTo(ctx.links, n, 0, n.prev);
      unlinkAll(old, n.deps);
    }
    if (n.pkids) disposeKids(n.pkids);
    n.pkids = ctx.kids;
    n.pt = ++clock;
    n.pclean = ctx.clean;
    n.hold = g;
    //@opt
    n.pvia = ctx.landing ? root(via) : null;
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
      n.deps = relinkTo(ctx.links, n, 0, n.pdeps);
    } else {
      const old = n.deps;
      if (n.deps === n.rec) for (const l of n.deps) l.src.subs.delete(l);
      n.deps = relinkTo(ctx.links, n, 0, old);
      if (old !== n.rec) unlinkAll(old, n.deps);
    }
    if (n.dkids) disposeKids(n.dkids);
    n.dkids = ctx.kids;
    n.dt = ++clock;
    n.dclean = ctx.clean;
    n.ahead = true;
    n.lane = g;
  }
  //@end
  g.members.add(n);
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
  h.members.add(n);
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
// The display would read what the proposal read: its value is the proposal's.
function agrees(n) {
  if ((n.pv === NONE && !n.pPend) || n.pGuess || !n.hold) return false;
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
//@end

// the screen changed under it: it computes again (a landed frame value is stale)
const rerun = e => ((e.apply = NONE), fx.add(e));
function execE(n) {
  if (n.disposed) return;
  if (n.apply !== NONE) {
    const v = n.apply;
    n.apply = NONE;
    if (!n.init || v !== n.v) (n.init = true), (n.v = v), n.cb(v);
    return;
  }
  count(n, "e");
  const { ctx, value, err } = run(n, "S");
  const old = n.deps; // link before unlinking: a source read again never looks unread
  n.deps = relinkTo(ctx.links, n, 0, old);
  unlinkAll(old, n.deps);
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
  n.q = 0;
  fx.delete(n);
}
function disposeKids(list) {
  if (list) for (const k of list) dispose(k);
}
// Children of a committed pass attach: their effects run.
function adopt(list) {
  if (list) for (const k of list) if (k.kind === "e" && !k.init && !k.disposed) fx.add(k);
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
  for (const { sub: s } of n.psubs) if (mine(s) && demanded(s, g)) { d = true; break; }
  if (!d) for (const { sub: s } of n.subs) if ((s.pdeps === null || s.ahead || !mine(s)) && demanded(s, g)) { d = true; break; }
  if (!d && n.csubs) for (const { sub: s } of n.csubs) if (!mine(s) && demanded(s, g)) { d = true; break; }
  seen.set(n, d);
  return d;
}
function ready(g) {
  if (g.up || g.open) return false;
  if (g.pending.size) (seen = new Map()), stats.ready++;
  for (const k of g.pending) if (demanded(k.n, g)) return false;
  //@opt
  // a lane that derives from a member's staged value keeps it (a blocked lane blocks its parent)
  for (const m of g.members)
    for (const f of [m.face, m.pface]) if (f) {
      const l = root(f);
      if (l !== g && (l.open || [...l.pending].some(k => !g.members.has(k.n)))) return false; // landing g supersedes its own members' display flights
    }
  //@end
  return true;
}
// One landing time per group per flush round: what lands together is current together.
let round = 0;
let revisit = false; // a hold postponed its landing this round
const stamp = g => (g.r === round ? g.t : ((g.r = round), (g.t = ++clock)));
function land(g) {
  if (g.pending.size) stats.land++; // a landing with questions still out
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
  const landing = g.members;
  const changed = [];
  g.members = new Set();
  for (const n of landing) {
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
      fx.add(n);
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
    n.__old = old;
    if (old !== n.v || n.equals === false) n.vt = g.t;
    changed.push(n);
  }
  // what stayed out no longer follows what landed under it: its committed value
  // is gone until its answer lands (a new reader waits, as for a born-held mount)
  if (out) {
    const gone = [...out].filter(n => n.init && n.rec && n.rec.some(l => l.src.vt > n.ct));
    for (const n of gone) n.init = false; // marked when queued: each node once
    for (const n of gone)
      for (const set of [n.subs, n.psubs, n.csubs || []]) for (const { sub: r } of set) r.kind === "m" && r.init && ((r.init = false), gone.push(r));
  }
  for (const n of changed) {
    let lc = n.v !== n.__old,
      pf = false;
    //@opt
    if (n.watched) (lc = newest(n) !== n.__nw), (pf = isPend(n) !== n.__pd), (n.pl = isPend(n)), n.pface || (n.cp = n.pl); // the verdict commits with the hold
    //@end
    vChange(n, out ? new Set([...landing, ...out]) : landing, lc, pf, true); // what stayed out read it already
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
  n.pdeps = toRole(n.deps, 1, root(n.hold));
  n.deps = n.prev;
  for (const l of n.deps) l.src.subs.add(l), l.src.csubs && l.src.csubs.delete(l);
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
  for (const m of [...g.members])
    if (m.pv !== NONE && m.pv !== m.v)
      for (const l of [...m.subs, ...(m.csubs || [])]) {
        const s = l.sub;
        if (l.obs || !s.readsAhead || s.kind === "e" || (s.hold && root(s.hold) === g) || s.pvia) continue;
        p1(s, g);
        any = true;
      }
  for (const m of [...g.members])
    if (m.watched && m.cp && isPend(m))
      for (const l of [...m.subs, ...m.psubs]) {
        const s = l.sub;
        if (l.obs !== "p" || s.kind === "e" || (s.hold && root(s.hold) === g)) continue; // a question it has out read the screen's verdict
        p1(s, g); // reached by this landing: reads the verdict as it lands
        any = true; // its readers re-derive for the landing before it commits
      }
  return any;
}
//@end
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
    for (const n of ran)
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
  for (const g of openHolds) stats.scan++, dirty.has(root(g)) && groups.add(g); // in the order they opened
  for (const g of dirty) groups.add(g);
  dirty.clear();
  for (const n of ran)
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
      openHolds.add(g), touch(g);
      if (queued(1)) revisit = true;
      else recheck = true;
      continue;
    }
    //@opt
    // Ready landings propagate one at a time: one starts per round, the others
    // wait for the next round (the graph decides where they meet, not us)
    if (L && ready(g)) {
      openHolds.add(g), touch(g);
      continue;
    }
    if (ready(g) && (endGuesses(g) || prepare(g))) {
      openHolds.add(g), touch(g); // its readers re-derive the truth first; the hold lands after them
      revisit = true; // landing continues next round even if propagation queued nothing
      L = g;
      continue;
    }
    //@end
    if (ready(g)) {
      for (const n of g.members) if (ran.has(n) && n.pv === n.v) keep(n);
      land(g);
      any = true;
    } else {
      openHolds.add(g);
      for (const n of g.members) if (ran.has(n)) park(n);
      if (ready(g)) revisit = true, touch(g); // parked links changed what it waits on: judge it again
    }
  }
  //@opt
  // a landing that met another landing's unfinished result continues there once
  // that result has landed or gone, one landing per round like any other
  for (const e of later)
    if (!L && (e[0].disposed || !e[0].pvia)) later.delete(e), root(e[1]).open--, touch(e[1]), p1(e[0], (L = root(e[1]))), (revisit = true);
  //@end
  for (const n of ran) if (!n.hold && n.prev) keep(n); // pass dropped back to the committed value
  ran.clear();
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
    for (const x of n.subs) if (x.obs === "l" && x.sub.kind === "e") rerun(x.sub); // effects compare their output
  }
  if (n.pface && root(n.pface) === g) {
    n.pface = null;
    n.cp = isPend(n);
    // frame passes that ran for no hold of this verdict read the screen's verdict: it changed
    for (const x of n.subs) {
      const r = x.sub;
      if (x.obs === "p" && r.kind !== "e" && !r.ahead && !(r.hold && n.hold && root(r.hold) === root(n.hold))) p1(r);
    }
    for (const x of n.subs) if (x.obs === "p" && x.sub.kind === "e") rerun(x.sub);
  }
}
function landLane(l) {
  const changed = [];
  const members = l.members;
  const t = stamp(l);
  l.members = new Set();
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
    vChange(n, members, false, pf);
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
    while (fx.size) {
      let e = null;
      for (const x of fx) if (!e || x.id < e.id) e = x;
      fx.delete(e);
      execE(e);
    }
    wake(true);
  } finally {
    flushing = false;
  }
  // effects let go of something, a hold must be judged again, or a question waited for them: the same flush
  // takes another commit step (no later flush is needed to release or land it)
  climbed.clear();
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
  if (!cur || cur.view === "S") fx.add(n);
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
  root(n.hold).members.add(n);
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
  root(n.hold).members.add(n);
  n.__quiet = true;
  n.cclean = false; // force the pass
  p1(n);
  schedule();
}
//@end
export const tick = () => new Promise(r => setTimeout(r, 0));
