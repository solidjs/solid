# v20 against main's signals tests (engine frozen at v20, 9462d130)

- `files.txt`: the 123 test files of main (59c0ad9c) whose imports the prototype can serve.
- `adapter.js`: main's API over engine.js. Missing features throw `UNSUPPORTED <name>`
  (or are recorded and reported after the test by `setup.js`), adapter gaps throw `ADAPTER`.
  Thunk forms `isPending(() => x())` / `latest(() => x())` were rewritten to the accessor;
  other thunks are ADAPTER. Expectations are unchanged.
- `runone.sh`: per-file vitest run with a 40 s limit (two files hang); `summ.py` groups failures.
- `results.tsv`: passed/total per file.
- `repros.mjs`: one minimal reproduction per distinct cause (`node assess/repros.mjs`); the
  `main` line is the value main's test pins for that shape.
