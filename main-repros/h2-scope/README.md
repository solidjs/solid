# Who can own a speculative execution

`node scope-model.mjs 6` (output in `scope.txt`). Replaces the conclusions of
`../h2-flags/lifetime-model.mjs`, which forced the memo to run again at every landing, never ran a
`prev`-dependent primitive, and built its "union" from per-request read maps.

Here a landing adopts an execution whose inputs have not changed, `prev` is one of those inputs, and
"shared deps" is one real membership on the memo with no per-execution reads.

Model only: two holds, up to two requests each, one third flag and one plain input; children are plain
objects with a disposed flag. The membership is cleared only by the end of the run.
