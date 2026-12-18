// main's graph.ts link() + trimStaleDeps, transliterated; plus the held-effect rule:
//  keepP: a display pass does not restamp a link whose _gen === sub._pGen
//  display end: walk the tail after _depsTail, unlink links with _gen !== _pGen
//  landing: unlink every link with _gen !== _pGen
const src = n => ({ n, _subs: null, _subsTail: null });
const S = { x: src('x'), label: src('label'), m: src('m'), y: src('y') };
const e = { _deps: null, _depsTail: null, _depGen: 0, _pGen: -1, _flags: 0 };
function link(dep, sub, keepP) {
  const prevDep = sub._depsTail;
  if (prevDep !== null && prevDep._dep === dep) return;
  let nextDep = prevDep !== null ? prevDep._nextDep : sub._deps;
  if (nextDep !== null && nextDep._dep === dep) {
    if (!(keepP && nextDep._gen === sub._pGen)) nextDep._gen = sub._depGen;
    return (sub._depsTail = nextDep);
  }
  const prevSub = dep._subsTail;
  if (prevSub !== null && prevSub._sub === sub && prevSub._gen === sub._depGen) return;
  const l = (sub._depsTail = dep._subsTail = { _dep: dep, _sub: sub, _nextDep: nextDep, _prevSub: prevSub, _nextSub: null, _gen: sub._depGen });
  if (prevDep !== null) prevDep._nextDep = l; else sub._deps = l;
  if (prevSub !== null) prevSub._nextSub = l; else dep._subs = l;
}
function unlinkSub(l) { // remove from dep's subs list
  const d = l._dep;
  if (l._prevSub) l._prevSub._nextSub = l._nextSub; else d._subs = l._nextSub;
  if (l._nextSub) l._nextSub._prevSub = l._prevSub; else d._subsTail = l._prevSub;
}
function removeIf(sub, from, pred) { // unlink links after `from` (null = whole list) matching pred
  let prev = from, l = from ? from._nextDep : sub._deps;
  while (l) { const nx = l._nextDep;
    if (pred(l)) { unlinkSub(l); if (prev) prev._nextDep = nx; else sub._deps = nx; } else prev = l;
    l = nx; }
}
function pass(role, reads) {
  e._depsTail = null; e._depGen++;
  if (role === 'P') e._pGen = e._depGen;
  for (const r of reads) link(S[r], e, role === 'D');
  if (role === 'D') removeIf(e, e._depsTail, l => l._gen !== e._pGen);
  if (role === 'C') removeIf(e, e._depsTail, () => true); // committed pass: main's trimStaleDeps
}
function land() { removeIf(e, null, l => l._gen !== e._pGen); e._pGen = -1; }
const show = () => { const a = []; for (let l = e._deps; l; l = l._nextDep) a.push(`${l._dep.n}@${l._gen}${l._gen === e._pGen ? 'P' : ''}${l === e._depsTail ? '^' : ''}`); return '[' + a.join(' ') + ']'; };
const subsOf = () => Object.values(S).filter(s => { for (let l = s._subs; l; l = l._nextSub) if (l._sub === e) return true; }).map(s => s.n).join(',');
const pset = () => [...new Set((() => { const a = []; for (let l = e._deps; l; l = l._nextDep) if (l._gen === e._pGen) a.push(l._dep.n); return a; })())].sort().join(',');
function run(name, steps) {
  for (const k in e) e[k] = k === '_pGen' ? -1 : k === '_depGen' || k === '_flags' ? 0 : null;
  for (const s of Object.values(S)) s._subs = s._subsTail = null;
  console.log(`\n== ${name}`);
  let truthP = null, truthD = null;
  for (const [role, reads] of steps) {
    if (role === 'L') { land(); console.log(`  land          -> ${show()}  subscribed {${subsOf()}}  expect {${truthP}}`); continue; }
    pass(role, reads);
    if (role === 'P') truthP = [...new Set(reads)].sort().join(',');
    if (role !== 'P') truthD = [...new Set(reads)].sort().join(',');
    const want = [...new Set([...(truthP ? truthP.split(',') : []), ...(truthD ? truthD.split(',') : [])])].filter(Boolean).sort().join(',');
    console.log(`  ${role} [${reads.join(',')}]`.padEnd(16) + `-> ${show()}  proposal {${pset()}} (truth {${truthP ?? ''}})  subscribed {${subsOf()}} (need {${want}})`);
  }
}
run('overlap: P [x,label], D [x,label] x3', [['C', ['x', 'label']], ['P', ['x', 'label']], ['D', ['x', 'label']], ['D', ['x', 'label']], ['D', ['x', 'label']], ['L']]);
run('proposal reads only x: P [x], D [x,label] x2', [['C', ['x', 'label']], ['P', ['x']], ['D', ['x', 'label']], ['D', ['x', 'label']], ['L']]);
run('reordered: P [x,label], D [label,x], D [x,label], D [label,x]', [['C', ['x', 'label']], ['P', ['x', 'label']], ['D', ['label', 'x']], ['D', ['x', 'label']], ['D', ['label', 'x']], ['L']]);
run('removed: P [x,m,label], D [x,label], D [label], D [], D [y]', [['C', ['x', 'label']], ['P', ['x', 'm', 'label']], ['D', ['x', 'label']], ['D', ['label']], ['D', []], ['D', ['y']], ['L']]);
run('display only reads part of proposal, then re-proposal', [['C', ['x', 'label']], ['P', ['x', 'm']], ['D', ['label']], ['P', ['x', 'label', 'm']], ['D', ['label', 'y']], ['D', ['x']], ['L']]);
run('repeated alternation growth check', [['C', ['x', 'label']], ['P', ['x', 'label']], ...Array.from({ length: 6 }, (_, i) => ['D', i % 2 ? ['x', 'label', 'y'] : ['y', 'label']]), ['L']]);
