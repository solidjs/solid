import { members, C, H, L, Node, put, run, flush, adopt, drop, see, stat, opt } from "./places.mjs";
const N = Number(process.argv[2] ?? 20000), seed0 = Number(process.argv[3] ?? 1);
opt.onRead = process.argv[4] !== "noread";
let r; const rnd = n => ((r = (Math.imul(r, 1664525) + 1013904223) >>> 0), Math.floor((r / 2 ** 32) * n));
let structs = 0, checks = 0, bad = 0, first;
for (let g = 0; g < N; g++) {
  r = (seed0 * 1e6 + g) >>> 0; rnd(2);
  const S = 2 + rnd(3), M = 2 + rnd(6), nodes = [];
  for (let i = 0; i < S; i++) nodes.push(new Node(i, null, rnd(3)));
  for (let i = S; i < S + M; i++) {
    const salt = rnd(1000), steps = 1 + rnd(5), mod = 2 + rnd(3), from = nodes.slice();
    // Every read decides the next one, so dependencies differ by place.
    nodes.push(new Node(i, read => { let v = salt; for (let k = 0; k < steps; k++) v = (v * 7 + 3 + read(from[(v * 5 + k * salt) % from.length]) * 11) % 997; return v % mod; }));
  }
  for (const n of nodes) if (n.fn) run(n, C);
  const log = [];
  outer: for (let s = 0; s < 14; s++) {
    for (let k = 1 + rnd(3); k--; ) {
      const n = nodes[rnd(S)], v = rnd(3), o = rnd(10);
      if (o < 3) put(n, C, v), log.push(`C${n.i}=${v}`);
      else if (o < 6) put(n, H, v), log.push(`H${n.i}=${v}`);
      else if (o < 8) put(n, L, v), log.push(`L${n.i}=${v}`);
      else put(n, L, undefined), log.push(`L${n.i} ends`);
    }
    flush(nodes); log.push("flush");
    const o = rnd(8);
    if (o === 0) adopt(nodes, H), log.push("land"); else if (o === 1) adopt(nodes, L), log.push("reveal");
    else if (o === 2) drop(nodes, L), log.push("drop lane"); else if (o === 3) drop(nodes, H), log.push("drop hold");
    flush(nodes);
    for (const p of [C, H, L]) { const full = []; for (const n of nodes) { full[n.i] = n.fn ? n.fn(d => full[d.i]) : see(n, p); checks++;
      if (full[n.i] !== see(n, p)) { bad++; first ??= `graph ${g} place ${"CHL"[p]} node ${n.i}: ${see(n, p)} should be ${full[n.i]}\n  ${log.join(" ")}`; break outer; } } }
    // Structure: each place's membership is exactly what its last pass read.
    for (const n of nodes) if (n.fn) for (const p of [C, H, L]) { const e = members(n, p); structs++; if (e) { bad++; first ??= `graph ${g}: ${e}\n  ${log.join(" ")}`; break outer; } }
  }
}
console.log(`${structs} memberships compared`);
console.log(`${N} graphs, ${checks} answers compared, ${bad} graphs wrong; ${stat.runs} passes, ${stat.redundant} with unchanged inputs (${(100 * stat.redundant / stat.runs).toFixed(1)}%)`);
if (first) console.log(first);
