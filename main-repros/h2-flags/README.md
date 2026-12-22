# H2 with optimistic flags, and the lifetime of a prospective answer

Nothing here changes the engine. Follows `../h2`.

- `h2-flags.spec.tsx.txt`: H2 with two `createOptimistic` flags read through `latest`, no `isPending`.
  `traces/`: output on main 889e7688 and on the shared-graph prototype, as
  `screen << requests made since the previous line`. Exploratory: no expectations are asserted.
- `node lifetime-model.mjs 6`: one shared memo, two holds each waiting on a request keyed on it, 5,461
  event orders per memo kind and retention rule. Frames are always exact.
- `node lifetime-cases.mjs`: two requests of one hold sharing an object, and `prev`.

The model assumes both holds' data has answered. Owned children are plain objects with a disposed flag,
not real owners, so it covers when they are created and disposed, not what they do.
