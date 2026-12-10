#!/usr/bin/env bash
# Pre-seed pgx's `.theseus` PostgreSQL installation at image build time.
# Usage: prewarm-pg.sh <version> <tarball-name> <sha256>
set -euo pipefail
version="${1:?version}"
tarball="${2:?tarball}"
sha="${3:?sha256}"
dest="/var/lib/peri-swarm-mini/.theseus/postgresql/$version"
url="https://github.com/theseus-rs/postgresql-binaries/releases/download/$version/$tarball"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

curl -fsSL --retry 3 --retry-all-errors --retry-delay 2 \
    --connect-timeout 30 --max-time 180 -o "$tmp/pg.tar.gz" "$url"
echo "$sha  $tmp/pg.tar.gz" | sha256sum -c -
mkdir -p "$tmp/extract" "$dest"
tar -xzf "$tmp/pg.tar.gz" -C "$tmp/extract"

# The release tarball may have one top-level directory or the PostgreSQL
# directories at its root. Handle both without guessing.
top="$(tar -tzf "$tmp/pg.tar.gz" | sed 's|^\./||' | awk -F/ '$1 != "" && $1 != "." {print $1; exit}')"
count="$(tar -tzf "$tmp/pg.tar.gz" | sed 's|^\./||' | awk -F/ '$1 != "" && $1 != "." {print $1}' | sort -u | wc -l)"
if [ "$count" -eq 1 ] && [ -d "$tmp/extract/$top" ]; then
    src="$tmp/extract/$top"
else
    src="$tmp/extract"
fi
cp -a "$src"/. "$dest"/
test -x "$dest/bin/postgres"
test -x "$dest/bin/psql"
printf 'prewarmed PostgreSQL %s at %s\n' "$version" "$dest"
