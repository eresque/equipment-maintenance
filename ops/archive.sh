#!/bin/sh
set -eu
set -o pipefail
umask 077
cd /archives
export PGOPTIONS="-c timezone=UTC -c statement_timeout=600000"
for n in "$KEEP" "$INTERVAL_SECONDS"; do
    case "$n" in ''|*[!0-9]*|0*) echo 'Expected a positive integer' >&2; exit 2;; esac
done

latest() {
    find . -maxdepth 1 -name 'dump-*.dump' -type f | sort | tail -1
}

snapshot() (
    flock -n 9 || exit 1
    stamp=$(date -u +%Y%m%dT%H%M%SZ)
    # Keep chronological order even if two manual snapshots start in one second.
    case "$(latest)" in
        "./dump-$stamp-"*) sleep 1; stamp=$(date -u +%Y%m%dT%H%M%SZ);;
    esac
    tmp=$(mktemp .pending-XXXXXX)
    file="dump-$stamp-${tmp#.pending-}.dump"
    trap 'rm -f -- "$tmp"' EXIT
    pg_dump --format=custom --no-owner --no-acl --exclude-table-data=public.sessions --file="$tmp"
    pg_restore --list "$tmp" >/dev/null
    hash=$(sha256sum "$tmp" | cut -d' ' -f1)
    printf '%s  %s\n' "$hash" "$file" > "$file.sha256"
    mv "$tmp" "$file"
    echo "backup=ok file=$file bytes=$(stat -c %s "$file")"
    # Expire only completed generations after publishing the new one.
    find . -maxdepth 1 -name 'dump-*.dump' -type f | sort -r | tail -n "+$((KEEP+1))" |
        while read -r old; do rm -f -- "$old" "$old.sha256"; done
) 9>.lock

fingerprint() {
    for table in requests request_events work_log audit; do
        digest=$(psql -X -v ON_ERROR_STOP=1 -d "$1" -Atc "COPY (SELECT * FROM $table ORDER BY id) TO STDOUT" | sha256sum | cut -d' ' -f1)
        count=$(psql -X -v ON_ERROR_STOP=1 -d "$1" -Atc "SELECT count(*) FROM $table")
        echo "$table $count $digest"
    done
}

restore() (
    flock -n 9 || exit 1
    file=${1:-$(latest)}
    file=${file#./}
    case "$file" in *[!A-Za-z0-9.-]*) exit 2;; esac
    echo "$file" | grep -Eq '^dump-[0-9]{8}T[0-9]{6}Z-[a-zA-Z0-9]{6}\.dump$' || exit 2
    [ -f "$file" ] && [ -f "$file.sha256" ] || exit 2
    expected=$(cut -d' ' -f1 "$file.sha256")
    [ "$expected" = "$(sha256sum "$file" | cut -d' ' -f1)" ] || { echo "checksum=failed" >&2; exit 1; }
    db=verify_$(date -u +%Y%m%d_%H%M%S)_$$
    createdb --template=template0 "$db"
    echo "target=$db"
    pg_restore --exit-on-error --single-transaction --no-owner --no-acl -d "$db" "$file"
    [ "$(psql -X -v ON_ERROR_STOP=1 -d "$db" -Atc 'SELECT count(*) FROM sessions')" = 0 ]
    copy=$(fingerprint "$db")
    echo "$copy"
    if [ "$2" = verify ]; then
        source=$(fingerprint "$PGDATABASE")
        [ "$source" = "$copy" ] || { echo "comparison=different" >&2; exit 1; }
        echo "comparison=equal sessions=0"
        dropdb "$db"
    fi
) 9>.lock

case "${1:-}" in
    now) snapshot ;;
    fresh)
        last=$(latest)
        [ -n "$last" ] && [ -s "$last.sha256" ] || exit 1
        age=$(( $(date +%s) - $(stat -c %Y "$last") ))
        [ "$age" -ge 0 ] && [ "$age" -le "$((INTERVAL_SECONDS + 120))" ]
        ;;
    verify|restore) restore "${2:-}" "$1" ;;
    schedule)
        while :; do
            if sh /ops/archive.sh now; then
                sleep "$INTERVAL_SECONDS"
            else
                echo "backup=failed retry=60s" >&2
                sleep 60
            fi
        done
        ;;
    *) echo "Use now, fresh, verify, restore or schedule" >&2; exit 2 ;;
esac
