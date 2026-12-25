#!/bin/sh
set -eu
[ "${DRILL_ONLY:-}" = 1 ] || exit 2
cd /archives
set -- dump-*.dump
[ "$#" -eq 2 ]
testfile=dump-20000101T000000Z-XXXXXX.dump
[ ! -e "$testfile" ] && [ ! -e "$testfile.sha256" ] || exit 2
trap 'rm -f -- "$testfile" "$testfile.sha256"' EXIT
printf 'broken' > "$testfile"
cp "$1.sha256" "$testfile.sha256"
if result=$(sh /ops/archive.sh verify "$testfile" 2>&1); then
    echo "Damaged backup accepted" >&2
    exit 1
fi
[ "$result" = "checksum=failed" ] || exit 1
echo "retained=2 damaged_copy=rejected"
