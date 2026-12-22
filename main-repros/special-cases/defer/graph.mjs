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
  // join: which holds settle as one (D-9)
  //   false        never
  //   "broad"      both have an execution of an async node that has a committed one
  //   "attempting" both have nothing of their own left in flight, and both wait on
  //                the same async node that something on screen reads
  // ask: when a hold asks an async node that is on screen for its own landing
  //   "eager"      at once
  //   "lazy"       only when the hold has nothing of its own left in flight
  //   "contended"  at once, unless another open hold already asked that node
  constructor({ prev = "always", join = false, ask = "eager", relate = true, share = true } = {}) {
    if (join === true) join = "broad";
    Object.assign(this, { prev, join, ask, relate, share, shown: new Set(), src: new Map(), roots: [], holds: [], n: 0 });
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
    if (e && !e.deferred) {
      const inputs = this.same(h, e), track = this.prev === "always" || (this.prev === "oracle" && n.usesPrev) || (this.prev === "length" && n.declaresPrev);
      const moved = track && e.prev !== (n.screen ? n.screen.v : undefined);
      if (inputs && !moved) { h.seen.set(n, e); return e; }
      if (inputs) this.stat.prevOnly++;
    }
    // The lane of a hold and that hold may ask the same question: one execution.
    if (this.share) for (const o of this.holds) if (o !== h && (o.of === h || h.of === o)) { const x = o.execs.get(n);
      if (x && x.key !== null && !x.deferred && this.same(h, x)) { if (e) { e.kids.forEach(k => (k.dead = true)); h.execs.delete(n); } h.seen.set(n, x); return x; } }
    // Running an async memo sends its request, so waiting means not running it. All
    // that is known is that an input of the last execution differs in this landing.
    if (n.async && this.defer(h, n)) {
      const w = e && e.deferred ? e : { n, reads: new Map(), kids: [], prev: undefined, v: PENDING, key: null, deferred: true, last: e ? e.key : null };
      if (e && e !== w) e.kids.forEach(k => (k.dead = true));
      h.execs.set(n, w); h.seen.set(n, w); return w;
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
      if (n.async) { e.key = v; e.again = !!old && old.key === v && !old.deferred;
        this.request(e); }
      else e.v = v;
    } catch (x) { if (x !== PENDING) throw x; }
    if (old && old !== n.screen) old.kids.forEach(k => (k.dead = true));
    if (old && !n.async && old.v === e.v) e.kids.length || (e.v = old.v);
    return e;
  }
  request(e) { e.deferred = false; this.stat.asks++; if (e.again) this.stat.repeats++; }
  defer(h, n) {
    if (h.go) return false;
    if (this.ask === "eager" || !this.shown.has(n)) return false;
    return this.ask === "lazy" || this.holds.some(o => o !== h && o.execs.get(n)?.key != null && !o.execs.get(n).deferred);
  }
  // Everything something on screen reads, through committed executions only.
  display() {
    const s = (this.shown = new Set()), visit = n => { if (n.source || s.has(n) || !n.screen) return; s.add(n); for (const d of n.screen.reads.keys()) visit(d); };
    this.roots.forEach(visit);
  }
  // The on-screen async nodes h waits on, or null while a request of its own is out.
  attempting(h) {
    const w = [];
    for (const [n, e] of h.execs) if (n.async && (e.key !== null || e.deferred) && e.v === PENDING) { if (!this.shown.has(n)) return null; w.push(n); }
    return w;
  }
  hold(changes, mounts = [], name = "", of = null) { const h = { of, name, changes: new Map(changes), mounts, execs: new Map(), seen: new Map() }; this.holds.push(h); return h; }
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
    // An execution shared with its lane, or its lane's with it, moves with whoever lands.
    if (this.share) for (const [n, e] of h.seen) if (e !== n.screen && h.execs.get(n) !== e) { h.execs.set(n, e); for (const o of this.holds) if (o !== h && o.execs.get(n) === e) o.execs.delete(n); }
    // What a hold shows ahead is not a new `prev` for that hold's own work: a rerun
    // would repeat the hold's question at every reveal.
    if (h.of && this.relate) for (const [n, e] of h.of.execs) if (h.execs.has(n) && e.prev === (n.screen ? n.screen.v : undefined)) e.prev = h.execs.get(n).v;
    for (const [n, e] of h.execs) { if (n.screen) n.screen.kids.forEach(k => (k.dead = true)); n.screen = e; }
    this.roots.push(...h.mounts); this.holds.splice(this.holds.indexOf(h), 1); this.stat.lands.push(h.name);
    if (this.relate) for (const l of this.holds.filter(l => l.of === h)) { for (const e of l.execs.values()) e.kids.forEach(k => (k.dead = true)); this.holds.splice(this.holds.indexOf(l), 1); } // shown no longer
    for (const r of this.roots) for (const v of r.screen.reads.values()) if (v && v.dead) this.stat.disposedInUse++;
    this.onLand?.(h);
  }
  settle() {
    for (let again = true; again; ) {
      again = false;
      this.display();
      const ready = this.holds.filter(h => this.evaluate(h)); this.measure();
      if (this.join) {
        // One pass, so a group of holds becomes one hold before anything is asked for it.
        const by = new Map(), to = new Map(), find = h => { while (to.has(h)) h = to.get(h); return h; };
        // A hold that shows a guess or a verdict ahead of hold P (h.of = P) never
        // joins P: F-6 lets it reveal first. So plain holds group first, then those.
        const kin = (h, o) => { const P = h.of && find(h.of); return P && (P === find(o) || (o.of && P === find(o.of))); };
        for (const h of [...this.holds].sort((a, b) => !!a.of - !!b.of)) for (const n of this.join === "broad" ? [...h.execs.keys()].filter(n => n.async && n.screen) : this.attempting(h) ?? []) {
          const o = by.get(n); if (!o) { by.set(n, h); continue; }
          if (this.relate && kin(h, o)) continue;
          const p = find(o), q = find(h); if (p !== q) to.set(q, p);
        }
        for (const h of [...this.holds]) if (to.has(h)) { const o = find(h);
          for (const [s, v] of h.changes) o.changes.set(s, v);
          o.mounts.push(...h.mounts); for (const [m, e] of h.execs) if (!o.execs.has(m)) o.execs.set(m, e); else e.kids.forEach(k => (k.dead = true));
          o.name += "+" + h.name; this.holds.splice(this.holds.indexOf(h), 1); this.stat.joins++; again = true; }
        if (again) { for (const h of this.holds) if (h.of) h.of = find(h.of); continue; }
      }
      if (ready.length) { this.land(ready[0]); again = true; continue; }
      // Nothing of its own left in flight: run what waited, for one evaluation.
      if (this.ask !== "eager") for (const h of this.holds) {
        const w = [...h.execs].filter(([, e]) => e.deferred);
        if (!w.length || !(this.attempting(h) || w.some(([n]) => !this.shown.has(n)))) continue;
        h.go = true; this.evaluate(h); h.go = false; again = true; break;
      }
    }
  }
  out() { const l = []; for (const h of this.holds) for (const [n, e] of h.execs) if (n.async && e.key !== null && !e.deferred && e.v === PENDING) l.push({ h, n, e }); return l; }
  answer(f) { f.e.v = "<" + f.e.key + ">"; }
}
export { PENDING };
