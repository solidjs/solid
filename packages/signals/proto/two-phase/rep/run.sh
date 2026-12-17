#!/bin/bash
# rep/run.sh <engine> [modes...]: all benches, each mode
E=$1; shift; for m in ${@:-none flight hold deep}; do node --expose-gc --min-semi-space-size=128 --max-semi-space-size=128 $(dirname $0)/bench.mjs $E $m; done
