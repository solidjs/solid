// One node, one graph; executions per hold only where a hold's landing differs
// from the screen. Sync and async memos, owned children, prev, dynamic reads.
//
// A hold is a set of source changes (its writes, and the revert of its own
// flag) plus the async consumers its branch mounts. Its landing frame is the
// screen with those changes. It lands when every async node demanded by that
// frame has the answer to that frame's question: its own branch AND everything
// already on screen, branches landed earlier included (F-1, F-2).
const PENDING = Symbol("pending");
export const text = v => (v !== null && typeof v === "object" ? v.t : String(v));

export class Graph {
  // prev: "oracle" (n.usesPrev) | "always" | "never" | "length" (n.declaresPrev)
  // join: holds that both need a new answer from one async node on screen settle as one (D-9)
  constructor({ prev = "always", join = false } = {}) {
    Object.assign(this, { prev, join, src: new Map(), roots: [], holds: [], n: 0 });
    this.stat = { runs: 0, asks: 0, repeats: 0, prevOnly: 0, peakExec: 0, peakLinks: 0, peakKids: 0, lands: [], joins: 0, disposedInUse: 0 };
  }
  source(v) { const s = { id: this.n++, source: true }; this.src.set(s, v); return s; }
  memo(fn, o = {}) { return { id: this.n++, fn, screen: null, ...o }; }
  // The answer of n in hold h's landing frame (h null: the screen).
  value(h, n) {
    if (n.source) return h && h.changes.has(n) ? h.changes.get(n) : this.src.get(n);
    return this.exec(h, n).v;
  }
  same(h, e) { for (const [d, v] of e.reads) if (this.value(h, d) !== v) return false; return true; }
  exec(h, n) {
    if (!h) { if (n.screen && this.same(null, n.screen)) return n.screen; return (n.screen = this.run(null, n, n.screen)); }
    const seen = h.seen.get(n); if (seen) return seen;
    let e = h.execs.get(n);
    if (n.screen && this.same(h, n.screen)) { h.seen.set(n, n.screen); return n.screen; } // shared
    if (e) {
      const inputs = this.same(h, e), track = this.prev === "always" || (this.prev === "oracle" && n.usesPrev) || (this.prev === "length" && n.declaresPrev);
      const moved = track && e.prev !== (n.screen ? n.screen.v : undefined);
      if (inputs && !moved) { h.seen.set(n, e); return e; }
      if (inputs) this.stat.prevOnly++;
    }
    const r = this.run(h, n, e);
    h.execs.set(n, r); h.seen.set(n, r); return r;
  }
  run(h, n, old) {
    this.stat.runs++;
    const e = { n, reads: new Map(), kids: [], prev: n.screen ? n.screen.v : undefined, v: PENDING, key: null };
    const prev = e.prev;
    try {
      const v = n.fn(d => { const v = this.value(h, d); e.reads.set(d, v); if (v === PENDING) throw PENDING; return v; }, prev,
        t => { const o = { t, dead: false }; for (let i = 0; i < (n.kids ?? 1); i++) e.kids.push(o); return o; });
      if (n.async) { this.stat.asks++; e.key = v; if (old && old.key === v) this.stat.repeats++; }
      else e.v = v;
    } catch (x) { if (x !== PENDING) throw x; }
    if (old && old !== n.screen) old.kids.forEach(k => (k.dead = true));
    if (old && !n.async && old.v === e.v) e.kids.length || (e.v = old.v);
    return e;
  }
  hold(changes, mounts = [], name = "") { const h = { name, changes: new Map(changes), mounts, execs: new Map(), seen: new Map() }; this.holds.push(h); return h; }
  demand(h) { return h ? [...this.roots, ...h.mounts] : this.roots; }
  evaluate(h) {
    h.seen = new Map(); let ready = true;
    for (const r of this.demand(h)) if (this.exec(h, r).v === PENDING) ready = false;
    for (const [n, e] of h.execs) if (h.seen.get(n) !== e) { e.kids.forEach(k => (k.dead = true)); h.execs.delete(n); }
    return ready;
  }
  measure() {
    let ex = 0, links = 0, kids = 0;
    for (const h of this.holds) for (const e of h.execs.values()) { ex++; links += e.reads.size; kids += e.kids.length; }
    const s = this.stat; s.peakExec = Math.max(s.peakExec, ex); s.peakLinks = Math.max(s.peakLinks, links); s.peakKids = Math.max(s.peakKids, kids);
  }
  land(h) {
    for (const [s, v] of h.changes) this.src.set(s, v);
    for (const [n, e] of h.execs) { if (n.screen) n.screen.kids.forEach(k => (k.dead = true)); n.screen = e; }
    this.roots.push(...h.mounts); this.holds.splice(this.holds.indexOf(h), 1); this.stat.lands.push(h.name);
    for (const r of this.roots) for (const v of r.screen.reads.values()) if (v && v.dead) this.stat.disposedInUse++;
    this.onLand?.(h);
  }
  settle() {
    for (let again = true; again; ) {
      again = false;
      const ready = this.holds.filter(h => this.evaluate(h)); this.measure();
      if (this.join) {
        // One pass: every hold that needs a new answer from the same async node on screen.
        const by = new Map(), to = new Map(), find = h => { while (to.has(h)) h = to.get(h); return h; };
        for (const h of this.holds) for (const n of h.execs.keys()) if (n.async && n.screen) {
          const o = by.get(n); if (!o) { by.set(n, h); continue; }
          const p = find(o), q = find(h); if (p !== q) to.set(q, p);
        }
        for (const h of [...this.holds]) if (to.has(h)) { const o = find(h);
          for (const [s, v] of h.changes) o.changes.set(s, v);
          o.mounts.push(...h.mounts); for (const [m, e] of h.execs) if (!o.execs.has(m)) o.execs.set(m, e); else e.kids.forEach(k => (k.dead = true));
          o.name += "+" + h.name; this.holds.splice(this.holds.indexOf(h), 1); this.stat.joins++; again = true; }
        if (again) continue;
      }
      if (ready.length) { this.land(ready[0]); again = true; }
    }
  }
  out() { const l = []; for (const h of this.holds) for (const [n, e] of h.execs) if (n.async && e.key !== null && e.v === PENDING) l.push({ h, n, e }); return l; }
  answer(f) { f.e.v = "<" + f.e.key + ">"; }
}
export { PENDING };
