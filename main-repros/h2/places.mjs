// Shared links with per-place membership, and validity as one mark per place
// on the reader. No input value is stored on a link. Checked against full
// recomputation after every flush.
export const C = 0, H = 1, L = 2;
const NOT_C = 1, IN = [0, 2, 4], BITS = 7, STEP = 8;
export const stat = { ops: 0, maps: 0, links: 0, runs: 0, redundant: 0 };
export const opt = { onRead: true, scan: false };

export class Node {
  constructor(i, fn, v) { this.i = i; this.fn = fn; this.v = v; this.rec = null; // [_, hold, lane]
    this.deps = this.depsTail = this.subs = this.subsTail = null; this.gen = 0; this.dirty = 0; this.snap = []; }
}
const has = (n, p) => p !== C && n.rec !== null && n.rec[p] !== undefined;
export const see = (n, p) => (has(n, p) ? n.rec[p].v : n.v);
// A reader with no answer of its own in a place inherits its committed membership.
const reads = (l, p) => (p !== C && has(l.sub, p) ? (l.gen & IN[p]) !== 0 : (l.gen & NOT_C) === 0);

function unlink(l) {
  stat.ops++;
  if (l.nextSub) l.nextSub.prevSub = l.prevSub; else l.dep.subsTail = l.prevSub;
  if (l.prevSub) l.prevSub.nextSub = l.nextSub; else l.dep.subs = l.nextSub;
}
function add(dep, sub, after, before, gen) {
  stat.ops++; stat.links++;
  const l = { dep, sub, nextDep: before, prevSub: dep.subsTail, nextSub: null, gen };
  if (after) after.nextDep = l; else sub.deps = l;
  if (dep.subsTail) dep.subsTail.nextSub = l; else dep.subs = l;
  return (dep.subsTail = l);
}
let map = null, multi = false;
// Today's algorithm, unchanged, for a node with committed state only.
function linkOne(dep, sub) {
  stat.ops++;
  const prev = sub.depsTail;
  if (prev && prev.dep === dep) return;
  const next = prev ? prev.nextDep : sub.deps;
  if (next && next.dep === dep) { next.gen = sub.gen; sub.depsTail = next; return; }
  const t = dep.subsTail;
  if (t && t.sub === sub && t.gen === sub.gen) return;
  sub.depsTail = add(dep, sub, prev, next, sub.gen);
}
// A node with a hold or lane record: cursor while the order repeats, then one
// local Map. `gen` above the low bits says "read by this pass".
function linkMany(dep, sub) {
  stat.ops++;
  const prev = sub.depsTail;
  if (prev && prev.dep === dep) return;
  let l;
  if (opt.scan) { for (l = sub.deps; l && l.dep !== dep; l = l.nextDep) stat.ops++; }
  else {
    if (!map) {
      const next = prev ? prev.nextDep : sub.deps;
      if (next && next.dep === dep) l = next;
      else { map = new Map(); stat.maps++; for (let k = sub.deps; k; k = k.nextDep) { stat.ops++; if (!map.has(k.dep)) map.set(k.dep, k); } }
    }
    if (map) l = map.get(dep);
  }
  if (!l) {
    let end = sub.last ?? null; if (!end) for (end = sub.deps; end && end.nextDep; end = end.nextDep) stat.ops++;
    l = sub.last = add(dep, sub, end, null, NOT_C); map?.set(dep, l);
  }
  l.gen = sub.gen | (l.gen & BITS);
  if (!map) sub.depsTail = l;
}
function finish(sub, p) {
  if (!multi) {
    let l = sub.depsTail ? sub.depsTail.nextDep : sub.deps;
    if (sub.depsTail) sub.depsTail.nextDep = null; else sub.deps = null;
    for (; l; l = l.nextDep) unlink(l);
    return;
  }
  sweep(sub, l => {
    const read = (l.gen & ~BITS) === sub.gen, b = l.gen & BITS;
    return p === C ? (read ? b & ~NOT_C : b | NOT_C) : read ? b | IN[p] : b & ~IN[p];
  });
}
function sweep(sub, f) {
  let prev = null;
  for (let l = sub.deps; l; l = l.nextDep) {
    stat.ops++;
    const b = f(l);
    l.gen = (l.gen & ~BITS) | b;
    if (b === NOT_C) { unlink(l); if (prev) prev.nextDep = l.nextDep; else sub.deps = l.nextDep; }
    else prev = l;
  }
  sub.depsTail = prev;
}
const mark = (n, p) => { n.dirty |= 1 << p; };
// `n`'s visible answer in place p changed. The source judged equality itself.
function notify(n, p) {
  for (let l = n.subs; l; l = l.nextSub) {
    if (reads(l, p)) mark(l.sub, p);
    // Readers with their own hold or lane answer that read n's committed one.
    if (p === C) for (const q of [H, L]) if (has(l.sub, q) && !has(n, q) && reads(l, q)) mark(l.sub, q);
  }
}
export function put(n, p, v) {
  const old = see(n, p);
  if (p === C) n.v = v;
  else if (v === undefined) { if (has(n, p)) n.rec[p] = undefined; }
  else (n.rec ??= [])[p] = { v };
  if (see(n, p) !== old) notify(n, p);
}
export function run(n, p) {
  n.dirty &= ~(1 << p); stat.runs++;
  if (p !== C && !has(n, p)) (n.rec ??= [])[p] = { v: n.v }; // starts from what it showed there
  const before = see(n, p), was = n.snap[p] ?? n.snap[C];
  multi = has(n, H) || has(n, L); map = null; n.depsTail = null; n.last = null;
  n.gen += STEP;
  const seen = new Map();
  const v = n.fn(d => {
    (multi ? linkMany : linkOne)(d, n);
    // Reading something with a hold answer, with none of one's own: that place
    // no longer inherits. (One test on the branch that already has a record.)
    if (opt.onRead && p === C && d.rec) for (const q of [H, L]) if (has(d, q) && !has(n, q)) mark(n, q);
    const x = see(d, p); seen.set(d, x); return x;
  });
  finish(n, p);
  // Statistics only: did any input this place had read really change?
  if (was && was.size === seen.size && [...seen].every(([d, x]) => was.has(d) && was.get(d) === x)) stat.redundant++;
  n.snap[p] = seen;
  if (p === C) n.v = v; else n.rec[p].v = v;
  if (v !== before) notify(n, p);
}
export function flush(nodes) {
  for (const n of nodes) if (n.fn) for (const p of [C, H, L]) if (n.dirty & (1 << p)) run(n, p);
}
// The hold lands (or the lane reveals): its answers and memberships become the committed ones.
export function adopt(nodes, p) {
  const o = p === H ? L : H, moved = nodes.filter(n => has(n, p)), changed = [];
  for (const n of moved) {
    const v = n.rec[p].v; if (v !== n.v) changed.push(n);
    n.v = v; n.rec[p] = undefined; n.snap[C] = n.snap[p] ?? n.snap[C]; n.snap[p] = undefined;
    if (n.fn) sweep(n, l => ((l.gen & BITS & IN[o]) | (l.gen & IN[p] ? 0 : NOT_C)));
    if (n.fn && opt.onRead && !has(n, o)) for (let l = n.deps; l; l = l.nextDep) if (has(l.dep, o)) mark(n, o);
    if (n.rec && !has(n, o)) n.rec = null;
  }
  const landed = new Set(moved);
  for (const n of changed) for (let l = n.subs; l; l = l.nextSub) {
    if (!landed.has(l.sub) && reads(l, C)) mark(l.sub, C);
    if (has(l.sub, o) && !has(n, o) && reads(l, o)) mark(l.sub, o);
  }
}
export function drop(nodes, p) {
  for (const n of nodes) if (has(n, p)) {
    n.rec[p] = undefined; n.snap[p] = undefined; n.dirty &= ~(1 << p);
    if (n.fn) sweep(n, l => l.gen & BITS & ~IN[p]);
    if (!has(n, H) && !has(n, L)) n.rec = null;
  }
}
// Checking only: compares a node's links with what its last pass in p read.
export function members(n, p) {
  if (p !== C && !has(n, p)) return null;
  const got = new Set(), want = n.snap[p]; let prev = null;
  for (let l = n.deps; l; l = l.nextDep) {
    if (reads(l, p)) got.add(l.dep);
    if ((l.gen & BITS) === NOT_C) return `node ${n.i} keeps a link no place holds`;
    let k = l.dep.subs; while (k && k !== l) k = k.nextSub; if (!k) return `node ${n.i} link missing from its source`;
    prev = l;
  }
  if (got.size !== want.size || [...got].some(d => !want.has(d))) return `node ${n.i} place ${p}: links [${[...got].map(d => d.i)}] read [${[...want.keys()].map(d => d.i)}]`;
  return null;
}
