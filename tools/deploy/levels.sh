#!/bin/bash
# usage: levels.sh <onyx|mainnet> "p/a p/b" "r/c" ... ; submits each level together, then waits until every package in it is enabled.
net=$1; shift; D=$(cd "$(dirname "$0")" && pwd)
A=g1ae4tram78uupm0zteed05hdq88f49sg52t5a26; B=${GNO_BIN:-$(dirname "$(command -v gnokey)")}
if [ "$net" = mainnet ]; then R=https://rpc.gno.land:443; else R=https://rpc.onyx.testnets.gno.land:443; fi
for lvl in "$@"; do
  NOWAIT=1 "$D/deploy.sh" $net $lvl
  for i in $(seq 1 600); do
    left=""
    for kn in $lvl; do
      $B/gnokey query vm/qfile --data "gno.land/${kn%%/*}/$A/${kn#*/}" -remote $R 2>&1 | grep -q -E "not available|not found|Error" && left="$left $kn"
    done
    [ -z "$left" ] && { echo "$(date -u +%H:%M:%S) level enabled: $lvl"; break; }
    [ $((i % 10)) = 1 ] && echo "$(date -u +%H:%M:%S) waiting:$left"
    sleep 30
  done
done
