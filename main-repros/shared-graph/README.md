# Shared dependency graph with per-place memberships (experiment, not for merge)

Patch base: main 3ac4e7b6. One node, one link per (dependency, reader), one R3 entry.
Each link says which place reads it: committed, hold or lane.

- `acceptance.spec.tsx.txt`: 26 cases, each pinning the screen and the requests at every step
  (K1 and O1 also pin cleanup and disposal). Run cases one at a time.
- `lost-dependency.spec.tsx.txt`: plain repro of the withdrawal bug, fails on main 889e7688.
- `shared-graph-proto.patch`: the prototype, with debug logging and `ABL=links|value|flight|pending|dirty`,
  which makes one mechanism shared again.

| Run | Pass of 26 |
|---|---|
| main 3ac4e7b6 | 9 |
| prototype | 22 |
| dependency membership shared | 15 |
| input validity shared | 10 |
| flight shared | 14 |
| pending status shared | 20 |
| dirty mark shared | 17 |

Prototype failures: K1 (a display pass aborts the hold's request), O1 (a display pass disposes the
component the hold built), H2 (two open holds need different answers from one verdict-only memo), and
"A's thread answers first" (a landing shows its value before the request its verdict flip opens).

Result: it converges on a bounded execution record per place. The full signals suite was not run.
