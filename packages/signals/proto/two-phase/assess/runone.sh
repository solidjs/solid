#!/bin/bash
cd "$(dirname "$0")/.."  # run from a vitest dir holding src/index.js = adapter.js and run/ = test copies
f=$1
timeout 40 npx vitest run run/$f --reporter=json --outputFile=out/$f.json > out/$f.txt 2>&1
echo "$? $f" >> out/_status.txt
