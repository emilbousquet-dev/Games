#!/bin/bash
# ============================================================
#  Makes a copy of SIGMA HOVER GP that can be published as a
#  claude.ai artifact (one folder, no files outside it).
#    - three.js loads from the jsdelivr CDN (the exact same file as ../lib/three.min.js)
#    - the online library is left out (artifacts can't connect to other computers)
#  Usage:  hover-gp/tools/build-artifact.sh <output folder>
# ============================================================
set -e
OUT="${1:?usage: build-artifact.sh <output folder>}"
HERE="$(cd "$(dirname "$0")/.." && pwd)"
mkdir -p "$OUT/js"
cp "$HERE"/js/*.js "$OUT/js/"
sed -e 's#<script src="\.\./lib/three\.min\.js"></script>#<script src="https://cdn.jsdelivr.net/npm/three@0.158.0/build/three.min.js" integrity="sha384-5UGTcMIxVUKFeJH0zOS3lqMAZNBG+fCXJbi3UglUq6ABO4MQJu6rxNa+MPP+qtwq" crossorigin="anonymous"></script>#' \
    -e '/peerjs\.min\.js/d' "$HERE/index.html" > "$OUT/index.html"
grep -q 'cdn.jsdelivr.net/npm/three@0.158.0' "$OUT/index.html" || { echo "could not switch three.js to the CDN" >&2; exit 1; }
echo "Artifact files are in $OUT"
