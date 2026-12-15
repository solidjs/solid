#!/bin/bash
# Runs every repro in repros.mjs on main and on v20, each in its own process
# with a time limit. MAIN = an esbuild bundle of main's packages/signals/src
# (59c0ad9c): esbuild src/index.ts --bundle --format=esm
#   --define:__DEV__=false --define:__OBSERVE__=false --define:__TEST__=false
# V20 = adapter.js (main's API over ../engine.js).
cd "$(dirname "$0")"
MAIN=${MAIN:-/tmp/claude-0/m59/main59.mjs}
V20=${V20:-$PWD/adapter.js}
for lib in main v20; do
  [ $lib = main ] && L=$MAIN || L=$V20
  for r in "ORDER" "C2" "C1" "C3" "V1" "R1" "W1" "T1" "M " "U " "L1"; do
    out=$(LIB=$L ONLY="$r" timeout 8 node --input-type=module -e "globalThis.__DEV__=true;globalThis.__UNSUPPORTED__=new Set();await import('./repros.mjs')" 2>&1 | tail -3)
    [ -z "$out" ] && out="$r: HANGS (killed after 8 s)"
    echo "$lib  $out"
  done
done
