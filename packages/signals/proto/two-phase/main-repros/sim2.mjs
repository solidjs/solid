// main's graph.ts link() + trimStaleDeps, with explicit membership bits on each link
// (D = read by the displayed evaluation, P = read by the held proposal), used only
// while the effect holds a proposal. Ordinary passes: main's positional trim, bits 0.
// park(): the flush that ran the proposal parks. Links of that pass -> P; every
//   link -> D (the committed display's set is not recoverable for links the proposal
//   reused: over-approximated, corrected exactly by the first display pass).
// D/P pass: reuse keeps the other bit, sets own; new links get own bit; at the end
//   every link of this role not read this pass loses the bit; a link with no bit unlinks.
// land(): links without P unlink, bits clear.
const D = 1, P = 2;
const src = n => ({ n, _subs: null, _subsTail: null });
let S, e;
function link(dep, sub, role) {
  const prevDep = sub._depsTail;
  if (prevDep !== null && prevDep._dep === dep) return;
  let nextDep = prevDep !== null ? prevDep._nextDep : sub._deps;
  if (nextDep !== null && nextDep._dep === dep) { nextDep._gen = sub._depGen; nextDep._m |= role; return (sub._depsTail = nextDep); }
  const prevSub = dep._subsTail;
  if (prevSub !== null && prevSub._sub === sub && prevSub._gen === sub._depGen) return;
  const l = (sub._depsTail = dep._subsTail = { _dep: dep, _sub: sub, _nextDep: nextDep, _prevSub: prevSub, _nextSub: null, _gen: sub._depGen, _m: role });
  if (prevDep !== null) prevDep._nextDep = l; else sub._deps = l;
  if (prevSub !== null) prevSub._nextSub = l; else dep._subs = l;
}
function unlinkSub(l) { const d = l._dep;
  if (l._prevSub) l._prevSub._nextSub = l._nextSub; else d._subs = l._nextSub;
  if (l._nextSub) l._nextSub._prevSub = l._prevSub; else d._subsTail = l._prevSub; }
function sweep(sub, keep) { let prev = null, l = sub._deps;
  while (l) { const nx = l._nextDep; if (!keep(l)) { unlinkSub(l); if (prev) prev._nextDep = nx; else sub._deps = nx; if (sub._depsTail === l) sub._depsTail = prev; } else prev = l; l = nx; } }
function pass(role, reads) {
  e._depsTail = null; e._depGen++;
  const bit = role === 'D' ? D : role === 'P' && e.held ? P : 0;
  for (const r of reads) link(S[r], e, bit);
  // Not held: main. A pass that owes a run (any effect pass but the committed
  // setup 'C') keeps its tail until the run applies; 'C' trims positionally.
  if (!e.held && role !== 'C') return;
  if (!e.held) { let t = e._depsTail ? e._depsTail._nextDep : e._deps; while (t) { const nx = t._nextDep; unlinkSub(t); t = nx; } if (e._depsTail) e._depsTail._nextDep = null; else e._deps = null; return; }
  sweep(e, l => { if (l._gen !== e._depGen) l._m &= ~bit; return l._m !== 0; });
}
function park() { e.held = true; for (let l = e._deps; l; l = l._nextDep) l._m = (l._gen === e._depGen ? P : 0) | D; }
function land() { sweep(e, l => l._m & P); for (let l = e._deps; l; l = l._nextDep) l._m = 0; e.held = false; }
let exactD = false;
const show = () => { const a = []; for (let l = e._deps; l; l = l._nextDep) a.push(`${l._dep.n}:${l._m & D ? 'D' : ''}${l._m & P ? 'P' : ''}`); return '[' + a.join(' ') + ']'; };
const subs = () => Object.values(S).filter(s => { for (let l = s._subs; l; l = l._nextSub) if (l._sub === e) return true; }).map(s => s.n).sort().join(',');
const count = () => { let n = 0; for (let l = e._deps; l; l = l._nextDep) n++; return n; };
const set = (m) => { const a = new Set(); for (let l = e._deps; l; l = l._nextDep) if (l._m & m) a.add(l._dep.n); return [...a].sort().join(','); };
function run(name, steps, quiet) {
  S = {}; for (const k of 'x label m y z'.split(' ')) S[k] = src(k);
  e = { _deps: null, _depsTail: null, _depGen: 0, held: false };
  console.log(`\n== ${name}`); let tp = '', td = '', fails = 0;
  steps.forEach(([role, reads], i) => {
    if (role === 'park') { park(); exactD = false; } else if (role === 'land') { land(); td = tp; tp = ''; } else { pass(role, reads); const t = [...new Set(reads)].sort().join(','); if (role === 'P') tp = t; else { td = t; if (e.held) exactD = true; } }
    const need = [...new Set([...tp.split(','), ...td.split(',')].filter(Boolean))].sort().join(',');
    const has = subs().split(','), sup = need.split(',').filter(Boolean).every(k => has.includes(k));
    // Held: P exact; subscriptions cover both sets; exact once a display pass ran.
    // Before park (main's unheld pass) the old tail is kept: only coverage is checked.
    const ok = !e.held ? sup && (role !== 'land' || subs() === need) : set(P) === tp && sup && (!exactD || (set(D) === td && subs() === need));
    if (!ok) fails++;
    if (!quiet || i >= steps.length - 2) console.log(`  ${(role + (reads ? ' [' + reads.join(',') + ']' : '')).padEnd(18)} ${show().padEnd(34)} P {${set(P)}} want {${tp}}  D {${set(D)}} want {${td}}  subs {${subs()}} need {${need}}  links ${count()}`);
  });
  console.log(`  checks failed: ${fails}`);
}
// Ryan's case 1: consecutive proposals, no display pass
const alt = n => Array.from({ length: n }, (_, i) => ['P', i % 2 ? ['x', 'y'] : ['x', 'm']]);
for (const n of [10, 100, 1000]) run(`consecutive proposals x${n}`, [['C', ['x', 'label']], ['P', ['x', 'm']], ['park'], ...alt(n)], true);
// Ryan's case 2: same link state today, different committed sets
run('committed [x], proposal [x,label], re-proposal [x,m]', [['C', ['x']], ['P', ['x', 'label']], ['park'], ['P', ['x', 'm']], ['D', ['x']], ['land']]);
run('committed [x,label], proposal [x,label], re-proposal [x,m]', [['C', ['x', 'label']], ['P', ['x', 'label']], ['park'], ['D', ['x', 'label']], ['P', ['x', 'm']], ['D', ['x', 'label']], ['land']]);
// earlier six
run('overlap', [['C', ['x', 'label']], ['P', ['x', 'label']], ['park'], ['D', ['x', 'label']], ['D', ['x', 'label']], ['land']]);
run('reordered', [['C', ['x', 'label']], ['P', ['x', 'label']], ['park'], ['D', ['label', 'x']], ['D', ['x', 'label']], ['D', ['label', 'x']], ['land']]);
run('removed', [['C', ['x', 'label']], ['P', ['x', 'm', 'label']], ['park'], ['D', ['x', 'label']], ['D', ['label']], ['D', []], ['D', ['y']], ['land']]);
run('alternating display x1000', [['C', ['x', 'label']], ['P', ['x', 'label']], ['park'], ...Array.from({ length: 1000 }, (_, i) => ['D', i % 2 ? ['x', 'label', 'y'] : ['y', 'label']]), ['land']], true);
run('interleaved proposals and displays x1000', [['C', ['x', 'label']], ['P', ['x', 'm']], ['park'], ...Array.from({ length: 1000 }, (_, i) => [i % 2 ? 'D' : 'P', [['y', 'x'], ['label', 'z'], ['x', 'm', 'label'], ['z']][i % 4]]), ['land']], true);
