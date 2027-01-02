# Running the repository's signals tests unchanged against the prototype

Nothing in `tests/` is edited. `../src/index.js` is aliased to `proto/turns/adapter/index.js`.

    mkdir /tmp/vt && cd /tmp/vt && npm i vitest@3        # outside the repository
    cp <here>/* /tmp/vt/
    node classify.mjs                                    # sorts files by what they import -> classified.json
    node -e '...applicable list...' > files.txt          # see classified.json ("applicable")
    xargs -P 4 -I{} ./one.sh {} < files.txt              # one file per process, 45 s limit (three files hang)
    node sum2.mjs 40                                     # totals and the files with failures

A file is "unsupported" when it imports something the prototype does not have (stores, boundaries, projections,
dev diagnostics, other source modules). A test is "unsupported at run time" when it reaches an adapter function
that throws `UNSUPPORTED by the prototype`. "order only" means expected and actual hold the same items in another order.
