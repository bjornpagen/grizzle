#!/usr/bin/env bash
# Two writers whose changes meet in a stored join (lane C-DELTA, with C-LOCKS's lock rule), on PostgreSQL 19: j = p ⋈ q
# on p.f = q.f (MaintainTest's case 1). T1 inserts p(1, 7), T2 inserts q(7, 0); each runs the maintenance statement
# before the other commits. Unlocked, each misses the other's row and the joined row is lost: the delta equation must
# fail. With the lock C-LOCKS's catalogue derives (an exclusive transaction advisory lock on the stored relation's join
# class value, f = 7, taken first by both), T2 waits for T1 and the equation must hold.
# Usage: compiler/analysis/test/maintain-concurrent.sh   (PGHOST/PGPORT name the server; build first)
set -euo pipefail
test=$(cd "$(dirname "$0")" && pwd)
out=$(mktemp -d)
db=grizzle_concurrent_$$
trap 'rm -rf "$out"; dropdb --if-exists $db >/dev/null 2>&1 || true' EXIT
"$test/build/exec/grizzle-maintain-test" "$out" 1
createdb $db
temps=$(grep "CREATE TEMP TABLE" "$out/case-1.tables.sql")
maintain=$(cat "$out/case-1.maintain.sql")
equation=$(cat "$out/case-1.equation.sql")

# run <locked: 0|1>: the schedule; prints the delta equation's value after both commit.
run() {
	local lock=""
	[ "$1" = 1 ] && lock="SELECT pg_advisory_xact_lock(hashtext('j'), 7);"
	psql -X -q -d $db -f "$out/case-1.tables.sql" > /dev/null
	coproc S1 { psql -X -q -A -t -d $db 2>&1; }
	coproc S2 { psql -X -q -A -t -d $db 2>&1; }
	local mark
	say() { # say <session fd in> <session fd out> <sql>: run it and wait until the session has.
		mark="m$RANDOM"
		printf '%s\n\\echo %s\n' "$3" "$mark" >&"$1"
		while read -r line <&"$2"; do [ "$line" = "$mark" ] && break; done
	}
	send() { printf '%s\n' "$2" >&"$1"; } # without waiting (a statement that may block)
	say ${S1[1]} ${S1[0]} "$temps"
	say ${S2[1]} ${S2[0]} "$temps"
	say ${S1[1]} ${S1[0]} "BEGIN; $lock WITH w AS (INSERT INTO \"m\".\"p\" VALUES (1, 7) RETURNING *) INSERT INTO dp_1 SELECT * FROM w;"
	if [ "$1" = 1 ]; then
		# T2 blocks on the lock until T1 commits.
		send ${S2[1]} "BEGIN; $lock WITH w AS (INSERT INTO \"m\".\"q\" VALUES (7, 0) RETURNING *) INSERT INTO dp_2 SELECT * FROM w;"
		say ${S1[1]} ${S1[0]} "$maintain COMMIT;"
		say ${S2[1]} ${S2[0]} "$maintain COMMIT;"
	else
		say ${S2[1]} ${S2[0]} "BEGIN; $lock WITH w AS (INSERT INTO \"m\".\"q\" VALUES (7, 0) RETURNING *) INSERT INTO dp_2 SELECT * FROM w;"
		say ${S1[1]} ${S1[0]} "$maintain"
		say ${S2[1]} ${S2[0]} "$maintain"
		say ${S1[1]} ${S1[0]} "COMMIT;"
		say ${S2[1]} ${S2[0]} "COMMIT;"
	fi
	exec {S1[1]}>&- {S2[1]}>&-
	wait
	psql -X -q -A -t -d $db -c "$equation"
}
# chain <locked: 0|1>: k = p ⋈ q ⋈ u on p.f = q.f, q.g = u.g (case 4), q(7, 0) stored; T1 inserts p(1, 7), T2 inserts
# u(0, 5). They share no class value, so the lock is reached by a read: T1 reads q at f = 7 (g = 0) and locks both
# classes it binds, (f, 7) and (g, 0); T2 locks (g, 0) and reads q at g = 0 (f = 7) for (f, 7). Locks in class order.
chain() {
	local lock1="" lock2=""
	if [ "$1" = 1 ]; then
		lock1="SELECT pg_advisory_xact_lock(hashtext('k.f'), 7); SELECT pg_advisory_xact_lock(hashtext('k.g'), g::int4) FROM \"m\".\"q\" WHERE f = 7;"
		lock2="SELECT pg_advisory_xact_lock(hashtext('k.f'), f::int4) FROM \"m\".\"q\" WHERE g = 0; SELECT pg_advisory_xact_lock(hashtext('k.g'), 0);"
	fi
	psql -X -q -d $db -f "$out/case-4.tables.sql" > /dev/null
	# k is empty with q alone (no p, no u row), so the stored table starts equal to its definition.
	psql -X -q -d $db -c 'INSERT INTO "m"."q" VALUES (7, 0)' > /dev/null
	local temps4 maintain4
	temps4=$(grep "CREATE TEMP TABLE" "$out/case-4.tables.sql")
	maintain4=$(cat "$out/case-4.maintain.sql")
	coproc S1 { psql -X -q -A -t -d $db 2>&1; }
	coproc S2 { psql -X -q -A -t -d $db 2>&1; }
	local mark
	say() { mark="m$RANDOM"; printf '%s\n\\echo %s\n' "$3" "$mark" >&"$1"; while read -r line <&"$2"; do [ "$line" = "$mark" ] && break; done; }
	send() { printf '%s\n' "$2" >&"$1"; }
	say ${S1[1]} ${S1[0]} "$temps4"
	say ${S2[1]} ${S2[0]} "$temps4"
	say ${S1[1]} ${S1[0]} "BEGIN; $lock1 WITH w AS (INSERT INTO \"m\".\"p\" VALUES (1, 7) RETURNING *) INSERT INTO dp_1 SELECT * FROM w;"
	if [ "$1" = 1 ]; then
		send ${S2[1]} "BEGIN; $lock2 WITH w AS (INSERT INTO \"m\".\"u\" VALUES (0, 5) RETURNING *) INSERT INTO dp_3 SELECT * FROM w;"
		say ${S1[1]} ${S1[0]} "$maintain4 COMMIT;"
		say ${S2[1]} ${S2[0]} "$maintain4 COMMIT;"
	else
		say ${S2[1]} ${S2[0]} "BEGIN; WITH w AS (INSERT INTO \"m\".\"u\" VALUES (0, 5) RETURNING *) INSERT INTO dp_3 SELECT * FROM w;"
		say ${S1[1]} ${S1[0]} "$maintain4"
		say ${S2[1]} ${S2[0]} "$maintain4"
		say ${S1[1]} ${S1[0]} "COMMIT;"
		say ${S2[1]} ${S2[0]} "COMMIT;"
	fi
	exec {S1[1]}>&- {S2[1]}>&-
	wait
	psql -X -q -A -t -d $db -c "$(cat "$out/case-4.equation.sql")"
}
unlocked=$(run 0)
locked=$(run 1)
chainUnlocked=$(chain 0)
chainLocked=$(chain 1)
echo "one hop: unlocked $unlocked (must be f), locked $locked (must be t); two hops: unlocked $chainUnlocked (must be f), locked $chainLocked (must be t)"
[ "$unlocked" = f ] && [ "$locked" = t ] && [ "$chainUnlocked" = f ] && [ "$chainLocked" = t ]
