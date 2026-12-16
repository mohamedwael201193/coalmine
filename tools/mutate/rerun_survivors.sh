#!/bin/sh
# usage: tools/mutate/rerun_survivors.sh p/sealcore   (re-runs only mutants that survived and are not marked equivalent)
pkg=$1
ids=$(python - "$pkg" <<'PY'
import json,sys
pkg=sys.argv[1]
d=json.load(open('tools/mutate/results/'+pkg.replace('/','_')+'.json'))
print(','.join(str(r['id']) for r in d['results'] if r['status']=='survived' and not r.get('equivalent')))
PY
)
[ -z "$ids" ] && { echo "no open survivors in $pkg"; exit 0; }
python tools/mutate/mutate.py --jobs 8 --only "$ids" "$pkg"
