#!/usr/bin/env bash
# Build the compiler once. Each phase's tests use its exact TTCs in their own module namespace.
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
"$compiler/test/structure.sh"
"$compiler/test/snapshot-store.sh"
"$compiler/test/pack-provenance.sh"
"$compiler/test/edsl/counterparts-loud.sh"
build_engine
build_id=$snap_key
tools="$snapshot_root/tools"
mkdir "$tools"
# Every phase built, every run line run.
for phase in $(awk '!/^#/ && NF {print $1}' "$compiler/test/tests.list" | sort -u); do
	build_phase "$phase" '' "$tools"
done
"$compiler/test/edsl/counterparts.sh" "$idris2"
rm -rf "$compiler/test/build/tools"
mv "$tools" "$compiler/test/build/tools"
