# H2, input validity and shared links

Standalone checks. Nothing here changes the engine. Run each with node 22:

- `node h2-model.mjs 0` / `node h2-model.mjs 2 1`: two holds, each with a request keyed on a shared
  verdict-only memo. Enumerates every answer order, with any subset of requests never answering; the
  first argument is how often an unrelated third hold may open.
- `node places-fuzz.mjs 20000 1`: committed, hold and lane answers over one shared set of links, compared
  with full recomputation. `noread` as the third argument removes the read-time rule; it must fail.
- `node links-cost.mjs`: operations per read by read order, against the earlier prototype's scan.
- `h2.spec.tsx.txt`: the seven JSX cases. `traces/`: their output on main 889e7688, on the shared-graph
  prototype, and on the prototype with `settled-switch.patch` (`SETTLED=1`). Each line is
  `screen << requests made since the previous line`.

Limits: the fuzz has one hold and one lane at a time, synchronous nodes, and no nested passes, errors or
children. The settled switch is one line and is not a working implementation: X1 ends on a stale
`cal/M2[A:cal]|E2[B:cal]` with nothing pending, and some settled answers are asked for twice.
