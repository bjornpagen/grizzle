<<<<<<< a1bf98ddf84faa9291886a40a9ccc64af4766843
#!/bin/bash
# grizzle's Idris gate: the structural rule (compiler/test/structure.sh: no package cycle) and the compile-fail tests'
# rule (compiler/test/negatives.sh: each names its error and its positive control, is built, and holds its bug class),
# then every package of compiler/ built and installed, in dependency order, into a scratch prefix
# (`idris2 --install`, every manifest stating `opts = "--total"` and listing at least one module), the engine
# (grizzle-compile) answering a request, and every test package built and each one with an executable run. Any error,
# any totality miss, any listed module left unbuilt, any test exiting other than 0, any test package tests.list names
# missing, fails it. land-push runs it on every landing (turbo task //#idris), so
# no landing, Idris or TypeScript, leaves next uncompilable.
#
# Content-addressed, so a rebase re-gates in seconds: every package (and test package) is built from a private
# snapshot of its manifest and sources, keyed by the SHA-256 of the idris2 build (the bytes of the pinned Idris 2 and
# its Chez), the manifest, each source file's path and bytes, and the keys of the packages it depends on. A package
# whose key has a complete build under ~/.cache/grizzle/idris-ttc/<key> takes that build, exactly this source's; any
# other is built from its snapshot with the checkout's build (its binaries of modules no longer listed deleted,
# those of changed sources too), so Idris re-checks only the modules whose source or imports changed, and its build is
# then stored under its key by one rename and sealed (compiler/test/snapshot.sh; snapshot-store.sh and, with the
# pinned Idris, snapshot-idris.sh hold it). A sealed hit launches no Idris: its install is the copy Idris makes and its
# executable the sealed one; every test still runs. The gate stays complete: every listed module of exactly this source
# has its .ttc, built --total, and no package cycle.
#
# The Idris 2 it runs is the pinned one (compiler/test/idris2.sh).
=======
#!/usr/bin/env bash
# Build the compiler once. Each phase's tests use its exact TTCs in their own module namespace.
>>>>>>> 1d352205edeebcaf57a7bb43ebfeb96df7de88d9
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
"$compiler/test/structure.sh"
"$compiler/test/snapshot-store.sh"
"$compiler/test/snapshot-idris.sh" "$idris2"
"$compiler/test/edsl/counterparts-loud.sh"
build_engine
<<<<<<< a1bf98ddf84faa9291886a40a9ccc64af4766843
# An executable test package's executable, kept out of its directory's build, which the next test package of that
# directory replaces: the gate's own compiler/test/build/tools/<package>/<exe> (its launcher and its _app), what a test
# outside compiler/ runs (a run test's too: test/pg/watch runs grizzle-watch-test's print-hub). Kept by package and
# name, so two packages' programs of one name (ir's and analysis's grizzle-catalogue-test) are two tools, and a second
# test package of one package keeping a name already kept fails the gate, never replacing the first's.
declare -A kept
keep_tool() {
	local package=${test#"$compiler"/}
	package=${package%%/*}
	if [ -n "${kept[$package/$1]:-}" ]; then
		echo "idris: $test and ${kept[$package/$1]} both build $package's $1: name one of them otherwise" >&2
		exit 1
	fi
	kept[$package/$1]=$test
	mkdir -p "$compiler/test/build/tools/$package"
	rm -rf "$compiler/test/build/tools/$package/$1" "$compiler/test/build/tools/$package/${1}_app"
	cp -a "$snap/build/exec/$1" "$snap/build/exec/${1}_app" "$compiler/test/build/tools/$package/"
}
# The list is read on its own descriptor, so no test reads it as its input; every test's input is empty.
while read -r test how <&3 || [ -n "${test:-}" ]; do
	test="$compiler/$test"
	dir=$(dirname "$test")
	build_snapshot "$(basename "$test")" "$dir" "$test" --build
	case "$how" in
		proved)
			if [ -n "$(executable_of "$test")" ]; then
				echo "idris: $(basename "$test") is listed proved but builds an executable: list it run" >&2
				exit 1
			fi
			;;
		run)
			exe=$(executable_of "$test")
			if [ -z "$exe" ] || [ ! -x "$snap/build/exec/$exe" ]; then
				echo "idris: $(basename "$test") is listed run but built no executable" >&2
				exit 1
			fi
			rm -f "$prefix/test.out"
			if ! (cd "$dir" && "$snap/build/exec/$exe" < /dev/null > "$prefix/test.out" 2>&1); then
				cat "$prefix/test.out" >&2
				echo "idris: $(basename "$test") failed" >&2
				exit 1
			fi
			echo "idris: $(basename "$test") ran: $(tail -1 "$prefix/test.out")"
			keep_tool "$exe"
			;;
		built)
			# A tool beside the tests (it takes arguments a gate has none of): built, its executable required, not run.
			exe=$(executable_of "$test")
			if [ -z "$exe" ] || [ ! -x "$snap/build/exec/$exe" ]; then
				echo "idris: $(basename "$test") is listed built but built no executable" >&2
				exit 1
			fi
			keep_tool "$exe"
			;;
		*) echo "idris: tests.list: $test is neither run, proved nor built" >&2; exit 1 ;;
	esac
	# Kept under its key only once it passed.
	publish
	give_back
	test=
done 3< <(echo "$held_tests")
# The Idris API's counterparts, against the packages installed above.
=======
build_id=$snap_key
tools="$snapshot_root/tools"
mkdir "$tools"
# Every phase built, every run line run.
for phase in $(awk '!/^#/ && NF {print $1}' "$compiler/test/tests.list" | sort -u); do
	build_phase "$phase" '' "$tools"
done
>>>>>>> 1d352205edeebcaf57a7bb43ebfeb96df7de88d9
"$compiler/test/edsl/counterparts.sh" "$idris2"
rm -rf "$compiler/test/build/tools"
mv "$tools" "$compiler/test/build/tools"
