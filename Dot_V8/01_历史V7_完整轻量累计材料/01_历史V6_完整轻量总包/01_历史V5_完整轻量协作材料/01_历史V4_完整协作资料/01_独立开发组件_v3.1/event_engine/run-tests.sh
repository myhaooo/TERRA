#!/bin/sh
set -eu
if [ "$#" -ne 1 ]; then echo "usage: sh run-tests.sh V7.zip-or-extracted-directory" >&2; exit 2; fi
source_path=$1
dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT HUP INT TERM
python3 "$dir/load_v7.py" "$source_path" "$tmp/data.json"
V7_EVENT_DATA="$tmp/data.json" node --test "$dir/event_engine.test.mjs"
