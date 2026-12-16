#!/bin/bash
# usage: deploy.sh <onyx|mainnet> <p|r>/<name> ... ; deploys gno/<k>/<name> in order, waiting for each to be enabled.
# Password is read from $KEYPASS via stdin and never printed.
set -u
net=$1; shift
A=g1ae4tram78uupm0zteed05hdq88f49sg52t5a26
B=${GNO_BIN:-$(dirname "$(command -v gnokey)")}
if [ "$net" = mainnet ]; then R=https://rpc.gno.land:443; C=gnoland-1; else R=https://rpc.onyx.testnets.gno.land:443; C=onyx-1; fi
cd "$(dirname "$0")/../../gno"
for kn in "$@"; do
  path=gno.land/${kn%%/*}/$A/${kn#*/}
  if $B/gnokey query vm/qfile --data "$path" -remote $R >/dev/null 2>&1 && ! $B/gnokey query vm/qfile --data "$path" -remote $R 2>&1 | grep -q "not available\|not found\|rror"; then echo "$(date -u +%H:%M:%S) $path already enabled"; continue; fi
  echo "$(date -u +%H:%M:%S) deploying $path"
  { cat ${KEYPASS:?set KEYPASS to a file holding the key password}; echo; } | $B/gnokey maketx addpkg -pkgpath $path -pkgdir ./$kn -gas-fee 900000ugnot -gas-wanted 800000000 -max-deposit 30000000ugnot -broadcast -chainid $C -remote $R -home ${GNOKEY_HOME:-$HOME/.gno} -insecure-password-stdin tavern-test 2>&1 | grep -v -i password | grep -E "OK|GAS USED|TX HASH|Data:|deposit" | head -4
  [ "${NOWAIT:-0}" = 1 ] && continue
  for i in $(seq 1 ${WAITN:-100}); do
    out=$($B/gnokey query vm/qfile --data "$path" -remote $R 2>&1)
    if ! echo "$out" | grep -q -E "not available|not found|Error"; then echo "$(date -u +%H:%M:%S) ENABLED $path"; break; fi
    sleep 30
  done
done
