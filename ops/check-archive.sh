#!/bin/sh
set -eu
[ "${DRILL_ONLY:-}" = 1 ] || exit 2
cd /archives
set -- dump-*.dump
[ "$#" -eq 2 ]
testfile=dump-20000101T000000Z-XXXXXX.dump
printf 'broken' > "$testfile"
cp "$1.sha256" "$testfile.sha256"
if sh /ops/archive.sh verify "$testfile"; then
    echo "Damaged backup accepted" >&2
    exit 1
fi
echo "retained=2 damaged_copy=rejected"
