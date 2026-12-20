# Compiler-created grouping: quick cost check (main 1b25ba4)

Stopped early by request (grouping cost is known). Local only; records engine untouched.

- `ungroup-env.patch`: native compiler, `SOLID_UNGROUP=1` gives each dynamic attribute binding its own effect.
- `gen.mjs` / `build.mjs` / `run.mjs`: Chromium bench, 1,000 rows (jsfb row and K = 1..16 bindings), prod bundles for time/heap, dev bundles for node/link counts.
- `table.txt`, `full.jsonl`, `jsfb-*.jsonl`: results.

jsfb row (class + 2 textContent): grouped 1 effect/row, split 3.
1k rows mount 4.1 -> 7.2 ms, heap 448 -> 908 B/row; 10k rows mount 39 -> 52 ms.
Size: split is smaller in code (todo app -65 B brotli; heldRead guard #4872 no longer needed).
Examples census: 97 effects, 39 grouped holding 118 bindings (split would be ~176 effects).
