# Would per-hold execution records remove main's special cases? (model, not an engine)

- `graph.mjs`: the chain model with a narrower join (both holds have nothing of
  their own in flight and wait on the same async node that something on screen
  reads), three ways to time a request, and guesses or verdicts as holds that
  show ahead of the hold they belong to.
- `cases.mjs` / `cases.txt`: requests, round trips, joins and progress per join rule.
- `repairs.mjs` / `repairs.txt`: 15 scenarios main handles with a mechanism of its
  own. 13 match the expected frames and requests. Expected results come from the
  rulings and main's source comments; they were not rerun on main.
  `repairs-plain.txt`: the same with guesses as ordinary unrelated holds (8 differ).
- `fuzz.mjs` / `fuzz.txt`: `node fuzz.mjs <N> <prev> [prevnodes|x] [join] [ask] [lanes]`.
- `ledger/`: the groups measured by subtraction on main f61fcd27, on top of the
  2026-12-20 mechanism ledger (needs its `spec.py`).

Verdicts are fed in as values. Not modelled: errors, boundaries, stores, effects'
apply phase, cleanup order, scheduling cost.
