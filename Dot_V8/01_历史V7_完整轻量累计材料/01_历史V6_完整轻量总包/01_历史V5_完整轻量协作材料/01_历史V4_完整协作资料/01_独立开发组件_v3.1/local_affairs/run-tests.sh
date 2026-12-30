#!/bin/sh
set -eu
[ "$#" -eq 1 ] || { echo "usage: sh run-tests.sh V7.zip-or-extracted-directory" >&2; exit 2; }
dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT HUP INT TERM
python3 "$dir/extract_spec.py" "$1" "$tmp/data.json"
V7_LOCAL_DATA="$tmp/data.json" node --test "$dir/local_affairs.test.mjs"
