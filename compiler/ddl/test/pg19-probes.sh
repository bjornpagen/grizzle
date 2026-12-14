#!/bin/bash
# Migrate.Axioms' lock and rewrite table observed on stock PostgreSQL 19.0: every probe `grizzle-ddl-test probes` prints
# (MigrateProbes, one per statement kind) runs in a database of its own on the server PGHOST/PGPORT name, and its
# statement's locks and costs are read back from the server, never restated here:
# - sameTransaction: fixture and setup committed; then BEGIN, the statement, and in the same transaction the pg_locks
#   rows of its own pid on relations, then COMMIT.
# - whileWaiting (a statement that runs outside any transaction block): a holder session keeps the observation's mode
#   on probe_t open; the statement runs in a second session until it waits; a third reads the second's pg_locks rows.
#   Its granted relation locks, read then and again after the holder commits until it ends (its later phases), are the
#   statement's, and its waiting request must be on no relation.
# A lock on an index, TOAST table or sequence counts as a lock on its table unless the row names that relation itself; a relation the statement itself created
# (seen by no other session until COMMIT) counts only where the row names it. Each expected table must hold locks whose
# conflicts are exactly its expected mode's (so the expected mode is held and nothing stronger); a fixture relation
# not expected may hold at most ACCESS SHARE. `relfilenode` of every fixture table before the statement and after its
# COMMIT changes exactly for the tables the row says it rewrites; an index changes only with its rewritten table.
# A counterexample probe runs again on a fresh database (fixture, the counterexample rows, setup, statement): the
# statement must end with exactly the stated SQLSTATE (00000: it succeeds).
# Exit 0 only when every probe holds; each failure is printed as a line starting FAIL. Databases are dropped after.
#
#   compiler/ddl/test/pg19-probes.sh [op...]     every probe, or those whose op number is given
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
exe="$here/build/exec/grizzle-ddl-test"
probes=$("$exe" probes)
n=$(jq length <<<"$probes")
only=("$@")
prefix="grizzle_mgate_$$"
psqlc() { psql -X -q -At -v ON_ERROR_STOP=1 "$@"; }
dbs=()
cleanup() { psqlc -d postgres -c "DROP ROLE IF EXISTS probe_r" -c "DROP ROLE IF EXISTS probe_l" >/dev/null 2>&1 || true; for d in "${dbs[@]}"; do psqlc -d postgres -c "DROP DATABASE IF EXISTS $d WITH (FORCE)" >/dev/null 2>&1 || true; done; }
trap cleanup EXIT

# conflicts <mode>: PostgreSQL 19 storage/lmgr/lock.c LockConflicts[] as a bit set over the eight modes, AccessShare = 1.
conflicts() {
	case $1 in
	AccessShareLock) echo 128 ;; RowShareLock) echo 192 ;; RowExclusiveLock) echo 240 ;;
	ShareUpdateExclusiveLock) echo 248 ;; ShareLock) echo 244 ;; ShareRowExclusiveLock) echo 252 ;;
	ExclusiveLock) echo 254 ;; AccessExclusiveLock) echo 255 ;; *) echo "unknown mode $1" >&2; exit 70 ;;
	esac
}

# The fixture's relations and their tables (an index, TOAST table or sequence by its table), and their relfilenodes.
relmap_sql="WITH u AS (SELECT c.oid, coalesce(i.indrelid, t.oid, c.oid) AS tbl, c.relkind, c.relfilenode FROM pg_class c
    LEFT JOIN pg_index i ON i.indexrelid = c.oid
    LEFT JOIN pg_class t ON t.reltoastrelid = c.oid)
  SELECT u.oid, u.tbl, u.relkind, u.relfilenode FROM u JOIN pg_class o ON o.oid = u.tbl
    JOIN pg_namespace n ON n.oid = o.relnamespace
  WHERE n.nspname NOT IN ('pg_catalog', 'information_schema') AND n.nspname NOT LIKE 'pg_toast%'"

fails=0
fail() { echo "FAIL op $op ($stmt): $*"; fails=$((fails + 1)); }

run_sql() { # db, json array of statements
	local db=$1 arr=$2
	jq -r '.[] | . + ";"' <<<"$arr" | psqlc -d "$db" >/dev/null
}

# check_locks <db> <locks file: oid|mode> <before relmap> <after relmap>
check_locks() {
	local db=$1 locks=$2 before=$3 after=$4
	declare -A owner held_conf named
	local rel0
	for rel0 in $(jq -r '.expected.locks[].relation' <<<"$probe"); do named[$(oid_of "$rel0")]=1; done
	# A relation the statement created is seen by no other session before its COMMIT: its locks stop no traffic, so
	# only the relations that existed before it, and those the row names, count. A composite type's own relation
	# (relkind c) holds no rows and no traffic locks it.
	while IFS='|' read -r oid tbl kind _; do [ "$kind" = c ] || owner[$oid]=$tbl; done <"$before"
	while IFS='|' read -r oid tbl kind _; do [ -n "${named[$oid]:-}" ] && owner[$oid]=$tbl; done <"$after"
	while IFS='|' read -r oid mode; do
		[ -n "$oid" ] || continue
		local tbl=${owner[$oid]:-}
		[ -n "$tbl" ] || continue # not a relation that existed before (catalogs, pg_locks itself, the statement's own)
		[ -n "${named[$oid]:-}" ] && tbl=$oid # a relation the row names (an index) is its own subject
		held_conf[$tbl]=$(( ${held_conf[$tbl]:-0} | $(conflicts "$mode") ))
	done <"$locks"
	declare -A expected
	local rel mode toid
	while IFS=$'\t' read -r rel mode; do
		toid=$(oid_of "$rel")
		[ -n "$toid" ] || { fail "expected table $rel resolves to no relation"; continue; }
		expected[$toid]=$(( ${expected[$toid]:-0} | $(conflicts "$mode") ))
		local want=${expected[$toid]} got=${held_conf[$toid]:-0}
		[ "$got" = "$want" ] || fail "$rel holds conflict set $got, its row says $mode ($want)"
	done < <(jq -r '.expected.locks[] | [.relation, .mode] | @tsv' <<<"$probe")
	for tbl in "${!held_conf[@]}"; do
		[ -n "${expected[$tbl]:-}" ] && continue
		[ "${held_conf[$tbl]}" -le 128 ] || fail "relation $(name_of "$tbl") not in the row holds conflict set ${held_conf[$tbl]} (beyond ACCESS SHARE)"
	done
}

declare -A oids names
oid_of() { echo "${oids[$1]:-}"; }
name_of() { echo "${names[$1]:-$1}"; }
resolve() { # db, when: names resolved now that are not yet resolved
	local db=$1 rel o
	for rel in $(jq -r '.expected.locks[].relation, .expected.rewrites[]' <<<"$probe" | sort -u); do
		[ -n "${oids[$rel]:-}" ] && continue
		o=$(psqlc -d "$db" -c "SELECT to_regclass('$rel')::oid")
		[ -n "$o" ] && { oids[$rel]=$o; names[$o]=$rel; }
	done
	true
}

check_rewrites() { # before, after relmap
	local before=$1 after=$2 oid tbl kind node rewritten=" "
	for rel in $(jq -r '.expected.rewrites[]' <<<"$probe"); do rewritten+="$(oid_of "$rel") "; done
	declare -A was
	while IFS='|' read -r oid tbl kind node; do was[$oid]=$node; done <"$before"
	while IFS='|' read -r oid tbl kind node; do
		[ -n "${was[$oid]:-}" ] || continue
		local changed=no
		[ "${was[$oid]}" = "$node" ] || changed=yes
		case "$kind" in
		r | m | p)
			if [[ "$rewritten" == *" $oid "* ]]; then
				[ $changed = yes ] || fail "table $(name_of "$oid") was not rewritten; its row says it is"
			else
				[ $changed = no ] || fail "table $(name_of "$oid") was rewritten; its row says it is not"
			fi ;;
		*)
			[ $changed = no ] || [[ "$rewritten" == *" $tbl "* ]] || fail "relation $oid of $(name_of "$tbl") was rebuilt, its table not rewritten" ;;
		esac
	done <"$after"
}

for ((i = 0; i < n; i++)); do
	probe=$(jq -c ".[$i]" <<<"$probes")
	op=$(jq -r .op <<<"$probe")
	if [ ${#only[@]} -gt 0 ] && [[ " ${only[*]} " != *" $op "* ]]; then continue; fi
	stmt=$(jq -r .statement <<<"$probe")
	oids=() names=()
	db="${prefix}_$op"
	dbs+=("$db")
	psqlc -d postgres -c "CREATE DATABASE $db" >/dev/null
	run_sql "$db" "$(jq -c .fixture <<<"$probe")"
	run_sql "$db" "$(jq -c .setup <<<"$probe")"
	resolve "$db"
	tmp=$(mktemp -d)
	psqlc -d "$db" -F '|' -c "$relmap_sql" >"$tmp/before"
	case $(jq -r .observe.kind <<<"$probe") in
	sameTransaction)
		if ! psqlc -d "$db" -F '|' >"$tmp/locks" 2>"$tmp/err" <<-SQL
			BEGIN;
			$stmt;
			SELECT relation, mode FROM pg_locks WHERE pid = pg_backend_pid() AND locktype = 'relation' AND granted;
			COMMIT;
		SQL
		then fail "the statement or its observation failed: $(tr '\n' ' ' <"$tmp/err")"; fi ;;
	whileWaiting)
		# Each phase of a statement outside a transaction block (CONCURRENTLY's) waits for the transactions before it:
		# a chain of holders keeps it waiting at every phase. At each wait its locks are read, a next holder takes the
		# same mode (in REPEATABLE READ, so its snapshot is one a later phase waits out), and the one before commits, so the
		# statement moves to its next phase and waits again, until it ends.
		holder=$(jq -r .observe.holder <<<"$probe")
		hmode=$(sed -E 's/Lock$//; s/([a-z])([A-Z])/\1 \2/g' <<<"$holder" | tr a-z A-Z)
		mine="SELECT l.relation, l.mode FROM pg_locks l JOIN pg_stat_activity a ON a.pid = l.pid WHERE a.application_name = 'mgate_probe'"
		holders=0
		open_holder() { # a holder session in its own transaction holding $holder on probe_t, held open on fd 9 or 8
			local fd=$1 fifo="$tmp/h$holders"
			mkfifo "$fifo"
			PGAPPNAME="mgate_holder_$holders" psqlc -d "$db" <"$fifo" >/dev/null 2>&1 &
			eval "exec $fd>\"$fifo\""
			echo "BEGIN ISOLATION LEVEL REPEATABLE READ; LOCK TABLE probe_t IN $hmode MODE; SELECT 1;" >&"$fd"
			local h
			for _ in $(seq 1 600); do
				h=$(psqlc -d "$db" -c "SELECT count(*) FROM pg_locks l JOIN pg_stat_activity a ON a.pid = l.pid WHERE a.application_name = 'mgate_holder_$holders' AND l.relation = 'probe_t'::regclass AND l.mode = '$holder' AND l.granted")
				[ "$h" != 0 ] && break
				sleep 0.02
			done
			holders=$((holders + 1))
		}
		close_holder() { echo "COMMIT;" >&"$1"; eval "exec $1>&-"; }
		waiting() { [ "$(psqlc -d "$db" -c "SELECT count(*) FROM pg_locks l JOIN pg_stat_activity a ON a.pid = l.pid WHERE a.application_name = 'mgate_probe' AND NOT l.granted")" != 0 ]; }
		open_holder 9
		cur=9 next=8
		PGAPPNAME=mgate_probe psql -X -q -d "$db" -v ON_ERROR_STOP=1 -c "$stmt" >"$tmp/sout" 2>&1 &
		spid=$!
		: >"$tmp/locks"
		phases=0
		while kill -0 "$spid" 2>/dev/null; do
			if waiting; then
				psqlc -d "$db" -F '|' -c "$mine AND l.locktype = 'relation' AND l.granted" >>"$tmp/locks"
				wr=$(psqlc -d "$db" -c "SELECT count(*) FROM pg_locks l JOIN pg_stat_activity a ON a.pid = l.pid WHERE a.application_name = 'mgate_probe' AND NOT l.granted AND l.locktype = 'relation'")
				[ "$wr" = 0 ] || fail "its waiting request in phase $phases is on a relation's lock"
				phases=$((phases + 1))
				open_holder "$next"
				close_holder "$cur"
				t=$cur; cur=$next; next=$t
				for _ in $(seq 1 100); do waiting && break; kill -0 "$spid" 2>/dev/null || break; sleep 0.02; done
			else
				sleep 0.02
			fi
		done
		close_holder "$cur"
		wait || true
		[ "$phases" -gt 0 ] || fail "the statement never waited behind the holder ($holder)"
		grep -q . "$tmp/sout" && fail "the statement failed: $(tr '\n' ' ' <"$tmp/sout")"
		echo "  op $op: locks read at $phases waits" ;;
	esac
	resolve "$db"
	psqlc -d "$db" -F '|' -c "$relmap_sql" >"$tmp/after"
	check_locks "$db" "$tmp/locks" "$tmp/before" "$tmp/after"
	check_rewrites "$tmp/before" "$tmp/after"
	if [ "$(jq -r .cost.kind <<<"$probe")" = counterexample ]; then
		want=$(jq -r .cost.sqlstate <<<"$probe")
		cdb="${db}_c"
		dbs+=("$cdb")
		psqlc -d postgres -c "CREATE DATABASE $cdb" >/dev/null
		run_sql "$cdb" "$(jq -c .fixture <<<"$probe")"
		run_sql "$cdb" "$(jq -c .cost.rows <<<"$probe")"
		run_sql "$cdb" "$(jq -c .setup <<<"$probe")"
		got=$({ psql -X -q -At -d "$cdb" -v VERBOSITY=verbose -c "$stmt" 2>&1 || true; } | sed -nE 's/^ERROR: +([0-9A-Z]{5}):.*/\1/p' | head -1)
		got=${got:-00000}
		[ "$got" = "$want" ] || fail "with its counterexample row it ended $got; its row says $want"
		psqlc -d postgres -c "DROP DATABASE $cdb WITH (FORCE)" >/dev/null
	fi
	run_sql "$db" "$(jq -c .teardown <<<"$probe")"
	psqlc -d postgres -c "DROP DATABASE $db WITH (FORCE)" >/dev/null
	rm -rf "$tmp"
done
if [ "$fails" -gt 0 ]; then echo "pg19-probes: $fails failures"; exit 1; fi
echo "pg19-probes: every probe holds on $(psqlc -d postgres -c 'SHOW server_version')"
