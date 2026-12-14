#!/bin/bash
# Stamped instants on PostgreSQL 19: grizzle-ddl-instant's installation (lock groups Unit {account} and Child
# {account, device}, SignIn and SignOut stamped in Unit, Note in Child, Visit holding a stored instant of a SignIn)
# applies to a scratch database, and its stamp functions, called by the writer role as a write's statement calls
# them, hold the instants' law, in sessions run side by side:
# - a key's first stamp is the transaction's reading (microseconds since the Unix epoch) exactly;
# - every stamp of one transaction at one key is one instant, across relations and statements, and a stored
#   instant naming it is held by its foreign key;
# - a writer cannot write a head;
# - two transactions stamping one key take turns, and the later, whose reading is older than the earlier's instant,
#   stamps the earlier's instant + 1 (a stale or repeated reading never repeats or reverses an instant);
# - a transaction stamping another key, or a key of another lock group under the same account, waits on nothing;
# - a rolled-back stamp leaves the head as it was, and so does one rolled back to a savepoint;
# - instants at one key rise strictly in commit order, the head holds the last, and stored rows keep theirs.
# Usage (from compiler/ddl/test, after the Idris gate built it): instant/instant.sh, with PGHOST/PGPORT naming a
# PostgreSQL 19 server and a role that may create databases and roles.
set -euo pipefail
here=$(cd "$(dirname "$0")/.." && pwd)
exe="$here/build/exec/grizzle-ddl-instant"
"$exe"
db="instant_$$"
work=$(mktemp -d)
writer='"w_Clock_Clock"'
internals='"Clock_internals"'
cleanup() {
	for f in "$work"/*.fd; do [ -e "$f" ] && exec {fd}>&- 2>/dev/null || true; done
	jobs -p | xargs -r kill 2>/dev/null || true
	wait 2>/dev/null || true
	psql -X -q -d postgres -c "DROP DATABASE IF EXISTS $db WITH (FORCE)" >/dev/null
	psql -X -q -d postgres -c "DROP ROLE IF EXISTS $writer" -c "DROP ROLE IF EXISTS $internals" >/dev/null
	rm -rf "$work"
}
trap cleanup EXIT
psql -X -q -d postgres -v ON_ERROR_STOP=1 -c "CREATE DATABASE $db" -c "CREATE ROLE $internals NOLOGIN" -c "CREATE ROLE $writer NOLOGIN"
{
	"$exe" sql
	# What the installation grants beside these objects: the schemas' usage, and the writer's writes of its relations.
	echo "GRANT USAGE ON SCHEMA \"__grizzle_Clock\" TO $internals, $writer;"
	echo "GRANT USAGE ON SCHEMA \"Clock\" TO $writer;"
	echo "GRANT SELECT, INSERT ON ALL TABLES IN SCHEMA \"Clock\" TO $writer;"
} | psql -X -q -d "$db" -v ON_ERROR_STOP=1 >/dev/null
fail=0
ok() { echo "ok   $1"; }
no() { echo "FAIL $1"; fail=1; }
holds() { if [ "$2" = true ]; then ok "$1"; else no "$1 ($3)"; fi; }
q() { psql -X -q -At -d "$db" -v ON_ERROR_STOP=1 -c "$1"; }
# A stamp in Unit at `account`, as a write's statement takes it: one call of the group's stamp function over the keys.
stampUnit() { echo "SELECT s.__instant FROM \"__grizzle_Clock\".\"i_Unit\"(ARRAY[$1]) AS s;"; }
reading="SELECT (pg_catalog.extract('epoch', pg_catalog.transaction_timestamp()) * 1000000)::int8;"
signIn() { echo "INSERT INTO \"Clock\".\"$1\" SELECT $2, $3, s.__instant FROM \"__grizzle_Clock\".\"i_Unit\"(ARRAY[$2]) AS s RETURNING \"at\";"; }

# Sessions: a psql reading statements from a pipe, as the writer role, its output one value a line.
open_session() {
	mkfifo "$work/$1.in"
	PGAPPNAME="$1" psql -X -q -At -d "$db" -v ON_ERROR_STOP=0 < "$work/$1.in" > "$work/$1.out" 2>&1 &
	exec {fd}> "$work/$1.in"
	eval "fd_$1=$fd"
	send "$1" "SET ROLE $writer;"
}
send() { local v="fd_$1"; echo "$2" >&"${!v}"; }
# next <session> <variable>: the next line the session prints after its last read one (a value, or an error), into
# <variable>, waiting up to 10 s (never in a subshell, which would lose the count of lines read).
declare -A seen
next() {
	local n=${seen[$1]:-0} i
	printf -v "$2" '%s' TIMEOUT
	for i in $(seq 1 500); do
		if [ "$(wc -l < "$work/$1.out")" -gt "$n" ]; then
			seen[$1]=$((n + 1))
			printf -v "$2" '%s' "$(sed -n "$((n + 1))p" "$work/$1.out")"
			return
		fi
		sleep 0.02
	done
}
# Whether session $1 waits on a lock another session holds, within 5 s.
blocked() {
	local i
	for i in $(seq 1 250); do
		[ "$(q "SELECT count(*) FROM pg_stat_activity WHERE application_name = '$1' AND wait_event_type = 'Lock'")" = 1 ] && return 0
		sleep 0.02
	done
	return 1
}

# A writer cannot write a head: the stamp function, its definer, alone does.
out=$(psql -X -q -At -d "$db" -c "SET ROLE $writer" -c "INSERT INTO \"__grizzle_Clock\".\"h_Unit\" VALUES (9, 0, '0')" 2>&1 || true)
holds "a writer cannot write a head (42501)" "$([[ "$out" == *"permission denied"* ]] && echo true || echo false)" "$out"

# One call: a first stamp at account 1, reused by every statement and relation of the call, and a stored instant.
open_session a
send a "BEGIN;"; send a "$reading"; next a r
send a "$(signIn SignIn 1 5)"; next a a1
send a "$(signIn SignIn 1 6)"; next a a2
send a "$(signIn SignOut 1 7)"; next a a3
send a "INSERT INTO \"Clock\".\"Visit\" SELECT 51, 1, 5, \"at\" FROM \"Clock\".\"SignIn\" WHERE account = 1 AND device = 5 RETURNING \"at\";"; next a a4
send a "SELECT count(*) FROM \"__grizzle_Clock\".\"i_Unit\"(ARRAY[1, 1, 2]);"; next a dup
send a "COMMIT;"
holds "a key's first stamp is the transaction's reading" "$([ "$a1" = "$r" ] && echo true || echo false)" "$a1 vs $r"
holds "one call stamps one instant at one key across statements and relations" "$([ "$a2" = "$a1" ] && [ "$a3" = "$a1" ] && echo true || echo false)" "$a1 $a2 $a3"
holds "a stored instant holds the stamp it names (its foreign key)" "$([ "$a4" = "$a1" ] && echo true || echo false)" "$a4"
holds "a stamp call answers one instant per distinct key" "$([ "$dup" = 2 ] && echo true || echo false)" "$dup"

# Turns at one key: b begins first (an older reading), a stamps and holds; b waits, then stamps a's instant + 1.
open_session b
send b "BEGIN;"; send b "$reading"; next b rb
sleep 0.05
send a "BEGIN;"; send a "$reading"; next a ra
send a "$(signIn SignIn 1 8)"; next a aa
send b "$(signIn SignOut 1 9)"
if blocked b; then ok "a second stamp at one key waits for the first's transaction"; else no "the second stamp at one key did not wait"; fi
# Meanwhile another key, and a key of the child lock group under the same account, wait on nothing.
out=$(psql -X -q -At -d "$db" -v ON_ERROR_STOP=1 -c "SET ROLE $writer" -c "SET lock_timeout = '2s'" -c "$(signIn SignIn 2 5)" 2>&1 || true)
holds "a stamp at another key waits on nothing" "$([[ "$out" =~ ^[0-9]+$ ]] && echo true || echo false)" "$out"
out=$(psql -X -q -At -d "$db" -v ON_ERROR_STOP=1 -c "SET ROLE $writer" -c "SET lock_timeout = '2s'" \
	-c "INSERT INTO \"Clock\".\"Note\" SELECT 1, 5, s.__instant FROM \"__grizzle_Clock\".\"i_Child\"(ARRAY[1], ARRAY[5]) AS s RETURNING \"at\";" 2>&1 || true)
holds "a stamp in the child lock group under the same account waits on nothing" "$([[ "$out" =~ ^[0-9]+$ ]] && echo true || echo false)" "$out"
send a "COMMIT;"
next b ab
send b "COMMIT;"
holds "the earlier reading's transaction, stamping after, takes the head + 1" \
	"$([ "$rb" -lt "$aa" ] && [ "$ab" = "$((aa + 1))" ] && echo true || echo false)" "rb $rb aa $aa ab $ab"

# A rolled-back stamp leaves the head as it was: b, waiting on it, stamps from the head before it.
send b "BEGIN;"; send b "$reading"; next b rb2
sleep 0.05
send a "BEGIN;"; send a "$(signIn SignIn 1 10)"; next a ar
send b "$(signIn SignIn 1 11)"
blocked b || no "the stamp behind a rollback did not wait"
send a "ROLLBACK;"
next b ab2
send b "COMMIT;"
want=$(( rb2 > ab + 1 ? rb2 : ab + 1 ))
holds "a rolled-back stamp leaves no head advance" "$([ "$ab2" = "$want" ] && [ "$ab2" -lt "$ar" ] && echo true || echo false)" "ab2 $ab2 want $want ar $ar"

# A stamp rolled back to a savepoint leaves the head as it was; the transaction stamps the same instant again.
send a "BEGIN;"; send a "SAVEPOINT s;"; send a "$(stampUnit 3)"; next a x
send a "ROLLBACK TO SAVEPOINT s;"; send a "$(stampUnit 3)"; next a y
send a "RELEASE SAVEPOINT s;"; send a "$(stampUnit 3)"; next a z
send a "COMMIT;"
holds "a savepoint's rolled-back stamp is stamped again as itself" "$([ "$x" = "$y" ] && [ "$y" = "$z" ] && echo true || echo false)" "$x $y $z"

# Keys in ascending order: c, stamping 5, 4, 3, 2 and 1 behind a's held 1, waits holding none of them, so d stamps 2
# at once. A call never holds a later key while it waits on an earlier one, so two calls never wait on each other.
open_session c
send a "BEGIN;"; send a "$(stampUnit 21)"; next a h21
send c "BEGIN;"; send c "SELECT count(*) FROM \"__grizzle_Clock\".\"i_Unit\"(ARRAY[25, 24, 23, 22, 21]);"
blocked c || no "a stamp behind a held key did not wait"
out=$(psql -X -q -At -d "$db" -v ON_ERROR_STOP=1 -c "SET ROLE $writer" -c "SET lock_timeout = '2s'" -c "$(stampUnit 22)" 2>&1 || true)
holds "a call stamps its keys in ascending order, holding none past the one it waits on" "$([[ "$out" =~ ^[0-9]+$ ]] && echo true || echo false)" "$out"
send a "COMMIT;"; next c n5; send c "COMMIT;"
holds "the waiting call then stamps every key" "$([ "$n5" = 5 ] && echo true || echo false)" "$n5"

# Commit order at account 1: the call's first instant, then a's, b's and b's again: strictly rising, the head the last.
head=$(q "SELECT __instant FROM \"__grizzle_Clock\".\"h_Unit\" WHERE account = 1")
holds "instants at one key rise strictly in commit order" "$([ "$a1" -lt "$aa" ] && [ "$aa" -lt "$ab" ] && [ "$ab" -lt "$ab2" ] && echo true || echo false)" "$a1 $aa $ab $ab2"
holds "the head holds the key's last instant" "$([ "$head" = "$ab2" ] && echo true || echo false)" "$head"
kept=$(q "SELECT count(*) FROM \"Clock\".\"SignIn\" WHERE account = 1 AND device IN (5, 6) AND \"at\" = $a1")
holds "stored rows keep their instants (none restamped)" "$([ "$kept" = 2 ] && echo true || echo false)" "$kept"
perTx=$(q "SELECT count(DISTINCT \"at\") FROM (SELECT \"at\" FROM \"Clock\".\"SignIn\" WHERE account = 1 UNION ALL SELECT \"at\" FROM \"Clock\".\"SignOut\" WHERE account = 1) u")
holds "account 1's rows hold one instant per committed transaction (four)" "$([ "$perTx" = 4 ] && echo true || echo false)" "$perTx"
send a "\\q"; send b "\\q"; send c "\\q"
exit $fail
