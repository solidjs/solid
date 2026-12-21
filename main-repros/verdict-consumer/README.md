# Verdict consumer tear (main f61fcd27, 2026-12-21)

`verdict-consumer-tear.spec.tsx.txt`: drop into `packages/web/test/` as a
`.spec.tsx`. On main f61fcd27: E2, E2m, E2p, E2g, H2p fail; E2n, E2o, E2g0,
H2o (controls) pass. Every test asserts the exact screen once the hold's own
questions have answered, and the final screen, so a stuck hold fails.

- E2g: the guess-lane analog (createOptimistic guess in the key). Main never
  lands: every request answered, the screen stays "u1 [p1]".
- H2p: `<>{isPending(a) ? "… " : ""}{A()} | {B()}</>` at the root = ONE
  render effect, a stale reader of both holds. Main keeps A2 back until B2
  answers. Traced 12-21: a's landing clears the reader's one
  REACTIVE_FRAME_READ bit (`reruns`, scheduler.ts), b is judged in the same
  seam with no observer and lands with B in flight, and the reader's re-run
  opens a new hold that parks the landed A2. Without the probe (H2o) the
  effect is a's own pending observer, never cleared, and A2 lands alone. In
  separate spans (not in this file) both forms land independently.

Shape: `busy = isPending(id)`; `query = { id: id(), stale: busy() }` (a verdict
reader by D-25: it reads a memo that probes); an async memo keys a fetch on
`query`.

## E2m trace (instrumented; tx = the pass's `_x._transaction`)

```
setId(2)            ask user2
                    busy -> true; query -> {1,s} (no tx, CONFIG_VERDICT)
                    Posts#1 (existing, display asker, S-51) asks posts1s
answer user2        keyed Show mounts Posts#2 in the landing frame
                    query re-runs SEATED IN THE VERDICT LANE (tx=lane, HELD|STAGED)
                      -> {1,s}: the lane serves held `id` as the screen's 1
                    Posts#2 (born, no tx) reads that staged value, asks posts1s
                    screen unchanged: the frame waits on Posts#2's flight
answer posts1s      landing commits user u2 with Posts#2 = p1s     <-- F-2 / F-1
                    busy -> false; query -> {2}; Posts#2 asks posts2 (new hold)
screen              "u2 [p1s]"   (E2 with spinner: "spin u2 [p1s]", the lane's
                    spin revealed with the landing; busy=false held with posts2)
```

Cause: the verdict lane stages its pass of `query` in `_pendingValue`
(lanes.ts header: "A lane pass's derivation is staged in `_pendingValue`
until the lane reveals"), the same slot the hold's own work reads. The
branch the landing mounts reads the lane's display answer as if it were the
hold's, asks the display's question, and the frame adopts that flight as
its own pending. D-25 requires the frame's question to be asked at the
landing and waited for; F-2: "the change never lands on the answer to a
question asked of the value the screen keeps".

E2p (second shape): an existing async reader `p0` of the consumer stays
mounted. Main asks old2 before the landing but lands without it:
"o1s | u2 [p2]".

Controls: E2n (no earlier async reader of `query`) and E2o (earlier reader
is a sync binding) land "u2 [p2]" after asking posts2 before the landing.
