#!/bin/bash
# Consumer compare: qti-pie's generated migrations under grizzle at two revisions, diffed.
# usage: scripts/consumer-dump.sh side <name> <grizzle-sha> <workdir> <qti-pie-sha>
#                                                                  a copy of qti-pie <qti-pie-sha> at grizzle <sha>,
#                                                                  installed (the cutover's base: REPIN-5 44fb5e6d)
#        consumer-dump.sh clone <from> <to> <to-sha> <workdir>     <to> as <from>, its grizzle moved to <to-sha>
#        consumer-dump.sh generate <name> <workdir>                every grizzle config's migrations, generated anew
#        consumer-dump.sh diff <workdir>                           base's against new's
# Each side is a plain copy (ext4 on both sides, so no reflink: `cp -a`); never git or jj in ~/Documents/qti-pie or
# the copies, qti-pie's revision read from its .git files alone. A side's vendor/grizzle is set aside and replaced by
# grizzle's tree at one revision (`git archive` of the grizzle store), its own vendor/toolchain kept, and installed
# once online at qti-pie's lockfile (`--frozen-lockfile`, its release-age policy kept); a clone copies an installed
# side and rewrites only the files grizzle changes between the two revisions, so no package manifest moves. Generating
# sets each config's migrations folder aside first, so each is generated from nothing.
#
# A side's copy of qti-pie's sources is restated to its grizzle's public API (restate, below): qti-pie's checkout is
# pinned to an older grizzle, so a side at a grizzle that changed a spelling qti-pie writes holds the new spelling, and
# its configs load, and one at a grizzle that refuses a key qti-pie's checkout states holds the bound qti-pie declares
# at its repin (SET_FIELD_KEY). Restating only rewrites the copy, never ~/Documents/qti-pie.
#
# Fails loudly: generate exits 1 and prints <config>-FAILED with its log's tail when a config does not load or
# generate, and diff compares a config only when both sides generated it (their <side>-<config>.ok markers), printing
# <CONFIG>-NOT-COMPARED and exiting 1 otherwise, never a diff of two missing folders.
#
# Its helpers (the restate-* rewriters and qti-pie-cat-total.diff) are committed beside it, in scripts/consumer-dump/,
# read from the folder this script runs from. The grizzle revisions are read from the grizzle object store every
# workspace shares (G, read only, never its working copy); the qti-pie and toolchain mirrors and the qti-pie source
# trees under ~/.cache/grizzle are caches it makes again when they are missing.
# Every variable is a sha, a name, or a path under $HOME or a lane's workdir, none holding a blank, so they stand unquoted.
# shellcheck disable=SC2086
set -u
# The restater, shared with scripts/consumer-leg.sh.
# shellcheck source=scripts/consumer-dump/restate.sh
. "$(dirname "$(readlink -f "$0")")/consumer-dump/restate.sh"

case $1 in
side)
	side=$2
	sha=$3
	W=$4
	[ $# -eq 5 ] || { echo "consumer-dump.sh side <name> <grizzle-sha> <workdir> <qti-pie-sha>: the qti-pie sha is required" >&2; exit 2; }
	C=$W/${side:?}
	mkdir -p $W
	Q=$(qtiTree $5) || { echo "$side: QTI-PIE-FETCH-FAILED $5"; exit 1; }
	echo "$side: qti-pie $(basename $Q) grizzle $(git -C $QMIRROR ls-tree "$(basename $Q)" vendor/grizzle | awk '{print $3}')" | tee $W/$side.qti
	[ -e $C ] && rm -r -- $C
	cp -a $Q $C || exit 1
	[ -e $C/vendor/grizzle ] && rm -r -- $C/vendor/grizzle
	mkdir -p $C/vendor/grizzle
	git -C $G archive $sha | tar -x -C $C/vendor/grizzle || exit 1
	# Installed before the restates, which read the copy's own TypeScript; the restates move no manifest.
	(cd $C && pnpm install --frozen-lockfile > $W/$side-install.log 2>&1) || { echo "$side: INSTALL-FAILED"; exit 1; }
	echo "$side: installed"
	restate $C $sha "$(basename $Q)" || { echo "$side: RESTATE-FAILED"; exit 1; }
	echo "$side: grizzle $sha" | tee $C.grizzle
	;;
clone)
	from=$2
	to=$3
	sha=$4
	W=$5
	Q=$QSRC/$(cut -d' ' -f3 $W/$from.qti)
	[ -e $Q ] || { echo "$to: no qti-pie tree for $from ($W/$from.qti)"; exit 1; }
	cp $W/$from.qti $W/$to.qti
	[ -e $W/$to ] && rm -r -- "${W:?}/${to:?}"
	cp -a $W/$from $W/$to || exit 1
	was=$(cut -d' ' -f3 $W/$from.grizzle)
	git -C $G diff --name-status --no-renames $was $sha | while read -r st path; do
		if [ "$st" = D ]; then
			rm -r -- $W/$to/vendor/grizzle/$path
		else
			mkdir -p "$W/$to/vendor/grizzle/$(dirname $path)"
			git -C $G show $sha:$path > $W/$to/vendor/grizzle/$path
		fi
		echo "$to: $st $path"
	done
	restate $W/$to $sha "$(basename $Q)" || { echo "$to: RESTATE-FAILED"; exit 1; }
	echo "$to: grizzle $sha" | tee $W/$to.grizzle
	;;
generate)
	side=$2
	W=$3
	C=$W/${side:?}
	failed=0
	rm -f $W/$side-*.ok $W/$side-*.dir
	# Every grizzle config of the side's qti-pie, read from its tree (configsOf), each generated anew into the migrations
	# folder the config itself states (migrationsOf), which is set aside first, so a package that gains a config is
	# generated and compared without an edit here.
	for config in $(configsOf $C); do
		name=$(configName $config)
		NAME=${name^^}
		pkg=$(dirname $config)
		if ! dir=$(migrationsOf $C $config); then
			failed=1
			echo "$side: $NAME-FAILED, its config states no migrations folder it could read ($config)"
			continue
		fi
		[ -e $C/$dir ] && rm -r -- "${C:?}/$dir"
		if (cd $C/$pkg && node $C/vendor/grizzle/packages/grizzle/src/cli/bin.ts generate $(basename $config) --name cmp > $W/$side-$name.log 2>&1) && [ -n "$(find $C/$dir -type f 2>/dev/null | head -1)" ]; then
			echo $dir > $W/$side-$name.dir
			touch $W/$side-$name.ok
			echo "$side: $name generated"
		else
			failed=1
			echo "$side: $NAME-FAILED, no migrations generated ($W/$side-$name.log):"
			tail -20 $W/$side-$name.log | sed 's/^/    /'
		fi
	done
	exit $failed
	;;
diff)
	W=$2
	failed=0
	echo "qti-pie: base $(cut -d' ' -f3 $W/base.qti 2>/dev/null || echo UNKNOWN), new $(cut -d' ' -f3 $W/new.qti 2>/dev/null || echo UNKNOWN); grizzle: base $(cut -d' ' -f3 $W/base.grizzle 2>/dev/null), new $(cut -d' ' -f3 $W/new.grizzle 2>/dev/null)"
	# Every config either side's tree holds (configsOf), so a config one side lacks is reported, never skipped.
	for name in $({ configsOf $W/base; configsOf $W/new; } | while read -r config; do configName $config; done | sort -u); do
		NAME=${name^^}
		if [ ! -e $W/base-$name.ok ] || [ ! -e $W/new-$name.ok ]; then
			failed=1
			echo "$NAME-NOT-COMPARED: base generated: $([ -e $W/base-$name.ok ] && echo yes || echo NO), new generated: $([ -e $W/new-$name.ok ] && echo yes || echo NO); see $W/base-$name.log and $W/new-$name.log"
			continue
		fi
		{ echo "# qti-pie base $(cut -d' ' -f3 $W/base.qti) new $(cut -d' ' -f3 $W/new.qti); grizzle base $(cut -d' ' -f3 $W/base.grizzle) new $(cut -d' ' -f3 $W/new.grizzle)"; diff -r $W/base/$(cat $W/base-$name.dir) $W/new/$(cat $W/new-$name.dir); } > $W/$name.diff
		st=$?
		if [ $st -gt 1 ]; then
			failed=1
			echo "$NAME-NOT-COMPARED: diff exited $st"
			continue
		fi
		echo "$NAME-DIFF $st $(wc -l < $W/$name.diff) lines, $(find $W/new/$(cat $W/new-$name.dir) -type f | wc -l) files"
	done
	exit $failed
	;;
*)
	echo "consumer-dump.sh: side, clone, generate or diff" >&2
	exit 2
	;;
esac
