#!/bin/bash
f="$1"; o="/tmp/vt/out/$(echo "$f" | tr '/' '_').json"
cd /tmp/vt && FILES="tests/$f" REP=/tmp/vt/rep.mjs OUT="$o" timeout 45 node_modules/.bin/vitest run --config /tmp/vt/vitest.config.mjs > /dev/null 2>&1
[ -f "$o" ] || echo "{\"hang\":true}" > "$o"
