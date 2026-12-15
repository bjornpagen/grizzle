#!/bin/bash
# An update program's answer on PostgreSQL 19 (lane HELPER-OUTCOME-TAG, QtiLower's golden/outcome): its generated DDL
# installs whole on a fresh database, and each write function is called as the module's call statement calls it, its
# one row's tag (o__1) and arm fields read back, every table's rows compared before and after the call.
#
# - seatTaken: Seat holds task 1 at (kind 5, seat 1); `seat` asked for (5, 1) by task 2 answers seatTaken with that
#   key, decided by its probe before any statement, and writes nothing; asked for (5, 2) by task 3 it commits.
# - alreadyEnded: Ended holds task 1 ended done; `end` of task 1 failed answers alreadyEnded with task 1 and writes
#   nothing; its replay done answers ended (an identical row is no conflict), writing nothing again.
# - leaseLost: `end` of task 3 by a holder whose claim it is not writes nothing, and its last, total arm answers
#   leaseLost; the holder of task 2's claim ends it and answers ended, Ended gaining its row.
#
# Usage (after grizzle-lower-qti's goldens hold), with PGHOST/PGPORT naming a PostgreSQL 19 server: `pg19-outcome.sh`.
set -euo pipefail
unset PGHOSTADDR PGOPTIONS PGSERVICE PGSERVICEFILE PGSSLMODE PGTARGETSESSIONATTRS PGCLIENTENCODING PGDATESTYLE PGTZ PSQLRC CDPATH
export LC_ALL=C.UTF-8
here=$(cd "$(dirname "$0")" && pwd)
g="$here/golden/outcome"
[ -f "$g/lease.ddl.sql" ] || { echo "pg19-outcome: $g/lease.ddl.sql is missing" >&2; exit 1; }

d=
roles=()
cleanup() {
	[ -z "$d" ] || psql -X -q -d postgres -c "DROP DATABASE IF EXISTS $d"
	for r in "${roles[@]}"; do psql -X -q -d postgres -c "DROP ROLE IF EXISTS \"$r\""; done
}
trap cleanup EXIT
run() { psql -X -q -A -t -d "$d" -v ON_ERROR_STOP=1 "$@"; }
expect() {
	if [ "$2" != "$3" ]; then
		printf 'pg19-outcome: %s answered %s, expected %s\n' "$1" "$2" "$3" >&2
		exit 1
	fi
	echo "pg19-outcome: $1 answers $2"
}

for r in $(sed -n 's/^CREATE ROLE "\([^"]*\)".*/\1/p' "$g/lease.ddl.sql"); do
	if [ -n "$(psql -X -q -A -t -d postgres -c "SELECT 1 FROM pg_roles WHERE rolname = '$r'")" ]; then
		echo "pg19-outcome: the role $r already exists on this cluster; another run holds it" >&2
		exit 1
	fi
	roles+=("$r")
done
d="grizzle_outcome_$$"
psql -X -q -d postgres -c "CREATE DATABASE $d"
run -f "$g/lease.ddl.sql" >/dev/null

# The two write functions, by their parameters: end's (holder int8, how text, task int8), seat's three int8 arrays.
end=$(sed -n 's/^CREATE FUNCTION \("[^"]*"\.w__[a-z0-9_]*\)(p__1 int8, p__2 text, p__3 int8,.*/\1/p' "$g/lease.ddl.sql")
seat=$(sed -n 's/^CREATE FUNCTION \("[^"]*"\.w__[a-z0-9_]*\)(p__1 int8\[\], p__2 int8\[\], p__3 int8\[\],.*/\1/p' "$g/lease.ddl.sql")
[ -n "$end" ] && [ -n "$seat" ] || { echo "pg19-outcome: no end or seat function in $g/lease.ddl.sql" >&2; exit 1; }

# Every table's rows, in one text: what a call that writes nothing leaves as it found.
state() {
	run -c "SELECT concat_ws(' | ',
		(SELECT string_agg(c::text, ',' ORDER BY c::text) FROM \"Lease\".\"Claim\" c),
		(SELECT string_agg(e::text, ',' ORDER BY e::text) FROM \"Lease\".\"Ended\" e),
		(SELECT string_agg(s::text, ',' ORDER BY s::text) FROM \"Lease\".\"Seat\" s))"
}
# call <function> <arguments> <OUT columns read back>: the call in its own transaction, as the module's call runs it.
call() {
	run -c "BEGIN" -c "SELECT set_config('grizzle_r.claims', '{}', true) IS NOT NULL" \
		-c "SELECT $3 FROM $1($2) AS c" -c "COMMIT" | sed -n 2p
}
# unchanged <name> <function> <arguments> <OUT columns> <answer>: the call answers, and every table holds what it held.
unchanged() {
	local before after
	before=$(state)
	expect "$1" "$(call "$2" "$3" "$4")" "$5"
	after=$(state)
	expect "$1: every table after it (zero effect)" "$after" "$before"
}

run -c "INSERT INTO \"Lease\".\"Seat\" VALUES (5, 1, 1)" \
	-c "INSERT INTO \"Lease\".\"Claim\" VALUES (7, 1), (7, 2)" \
	-c "INSERT INTO \"Lease\".\"Ended\" VALUES ('done', 1)"

unchanged "seatTaken: seat (5, 1) for task 2" "$seat" "ARRAY[5]::int8[], ARRAY[1]::int8[], ARRAY[2]::int8[]" "o__1, o__2, o__3" "seatTaken|{5}|{1}"
expect "seat (5, 2) for task 3" "$(call "$seat" "ARRAY[5]::int8[], ARRAY[2]::int8[], ARRAY[3]::int8[]" "o__1, o__2, o__3")" "committed|{}|{}"
expect "Seat after it" "$(run -c "SELECT string_agg(s::text, ',' ORDER BY s::text) FROM \"Lease\".\"Seat\" s")" "(5,1,1),(5,2,3)"

unchanged "alreadyEnded: end of task 1 failed" "$end" "7, 'failed', 1" "o__1, o__2, o__3, o__4" "alreadyEnded|{1}|{}|{}"
unchanged "a replay of task 1's end done" "$end" "7, 'done', 1" "o__1, o__2, o__3, o__4" "ended|{}|{done}|{}"

unchanged "leaseLost: end of task 3 by holder 9" "$end" "9, 'done', 3" "o__1, o__2, o__3, o__4" "leaseLost|{}|{}|{t}"
expect "end of task 2 by its holder" "$(call "$end" "7, 'done', 2" "o__1, o__2, o__3, o__4")" "ended|{}|{done}|{}"
expect "Ended after it" "$(run -c "SELECT string_agg(e::text, ',' ORDER BY e::text) FROM \"Lease\".\"Ended\" e")" "(done,1),(done,2)"
