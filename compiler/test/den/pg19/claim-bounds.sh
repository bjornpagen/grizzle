#!/bin/bash
# O(1) rows-read and behavioral proof for ClaimAttempt and SpendAttempt on PG19 (golden/sweeps) over a task with
# 2,000 historical claim -> spent -> requeue cycles:
#   - ClaimAttempt Stratum 0 (`ready` let) reads stored ReadyFirst/ReadyAgain, never scanning Claim/Task/Requeue.
#   - ClaimAttempt `mine` and `held` read-backs read Lease (<= 1 row), never scanning Claim + NOT EXISTS AttemptEnd.
#   - ClaimAttempt `due` read-back reads ReadyFirst/ReadyAgain (<= 1 row), never scanning Task/Requeue + NOT EXISTS Claim.
#   - SpendAttempt `prior` let caps spent-ladder counting via LIMIT 4 on AttemptEnd__how__root__task__attempt__idx
#     (<= 4 rows even with 2,000+ prior spent ends) and sets due = now + 800000ms (terminal rung).
#   - ClaimAttempt, SpendAttempt, RequeueAttempt, LapseAttempt, and Commit end-to-end semantics hold over Lease & ReadyAgain.
set -euo pipefail
g=$1; d=den_claim_bounds_$$
run() { psql -X -q -A -t -v ON_ERROR_STOP=1 -d "$d" "$@"; }
roles=$(sed -n 's/^CREATE ROLE "\([^"]*\)".*/\1/p' "$g/installation.sql")
for r in $roles; do psql -X -q -d postgres -c "DROP ROLE IF EXISTS \"$r\"" >/dev/null 2>&1 || true; done
psql -X -q -d postgres -c "CREATE DATABASE $d" >/dev/null
trap 'psql -X -q -d postgres -c "DROP DATABASE IF EXISTS $d WITH (FORCE)" >/dev/null; for r in $roles; do psql -X -q -d postgres -c "DROP ROLE IF EXISTS \"$r\"" >/dev/null 2>&1 || true; done' EXIT
run -f "$g/installation.sql" >/dev/null

s='"__grizzle__Jobs"'
fn() { for f in $(grep -o "CREATE FUNCTION $s.w__[a-z0-9]*" "$g/installation.sql" | sed 's/.*\.//'); do line=$(grep "CREATE FUNCTION $s.$f(" "$g/installation.sql"); ok=1; for p in "$@"; do grep -q -- "$p" <<<"$line" || ok=0; done; [ $ok = 1 ] && echo "$f"; done; true; }
req=$(fn 'INSERT INTO "Jobs"."SweepsSweepRequest"' | sed -n 1p)
req_ty=$(grep "CREATE FUNCTION $s.$req(" "$g/installation.sql" | sed -n 's/.*(p__1 \([^,]*\)\[\],.*/\1/p')
admit=$(fn 'INSERT INTO "Jobs"."SweepsRoot"' | sed -n 1p)
finish=$(fn 'INSERT INTO "Jobs"."SweepsTask"' | sed -n 1p)
claim=$(fn 'INSERT INTO "Jobs"."SweepsClaim"' 'p__4 int8' | sed -n 1p)
spend=$(fn 'LIMIT 4::int8' 'INSERT INTO "Jobs"."SweepsRequeue"' | sed -n 1p)
requeue=$(fn 'INSERT INTO "Jobs"."SweepsRequeue"' 'p__5 "Jobs"."SweepsHow"' | sed -n 1p)
lapse=$(fn 'INSERT INTO "Jobs"."SweepsRequeue"' 'p__3 bytea, OUT o__0' | sed -n 1p)
commit=$(fn 'INSERT INTO "Jobs"."SweepsResult"' '0::"Jobs"."SweepsHow"' | sed -n 1p)
for v in req req_ty admit finish claim spend requeue lapse commit; do
	[ -n "${!v}" ] || { echo "claim-bounds: $v not found"; exit 1; }
done

q() { run -c "SET grizzle_r.claims = '{}'" -c "$1"; }

# Create 1 root and 1 finish task via the real Den programs.
q "SELECT 1 FROM $s.$req(ARRAY[ROW('heavy-task')::$req_ty])" >/dev/null
q "SELECT 1 FROM $s.$admit()" >/dev/null
q "SELECT 1 FROM $s.$finish()" >/dev/null
read -r root task < <(q "SELECT encode(root,'hex') || ' ' || encode(task,'hex') FROM \"Jobs\".\"SweepsTask\"")

# Seed 2,000 historical Claim -> AttemptEnd(spent) -> Requeue cycles on this single (root, task),
# leaving ReadyFirst empty and ReadyAgain holding the single 2,001st attempt due in the future (+10 min).
q "
WITH RECURSIVE chain(n, att) AS (
	SELECT 0, pg_catalog.sha256(pg_catalog.int8send(32::int8) || decode('$root','hex') || (pg_catalog.int8send(32::int8) || decode('$task','hex')))
	UNION ALL
	SELECT n + 1, pg_catalog.sha256(pg_catalog.int8send(32::int8) || att)
	FROM chain WHERE n < 1999
),
ins_claim AS (
	INSERT INTO \"Jobs\".\"SweepsClaim\" (root, task, attempt, holder, at, until)
	SELECT decode('$root','hex'), decode('$task','hex'), att, sha256(int8send(n)),
	       now() - interval '2 hours' + (n * interval '1 second'),
	       now() - interval '2 hours' + (n * interval '1 second') + interval '60 seconds'
	FROM chain
),
ins_end AS (
	INSERT INTO \"Jobs\".\"SweepsAttemptEnd\" (root, task, attempt, how, at)
	SELECT decode('$root','hex'), decode('$task','hex'), att, 5::\"Jobs\".\"SweepsHow\",
	       now() - interval '2 hours' + (n * interval '1 second') + interval '500 milliseconds'
	FROM chain
)
INSERT INTO \"Jobs\".\"SweepsRequeue\" (root, task, attempt, kind, due)
SELECT decode('$root','hex'), decode('$task','hex'), att, 0::\"Jobs\".\"SweepsTaskKind\",
       CASE WHEN n = 1999 THEN now() + interval '10 minutes'
            ELSE now() - interval '2 hours' + ((n + 1) * interval '1 second') END
FROM chain;
DELETE FROM \"Jobs\".\"SweepsReadyFirst\" WHERE root = decode('$root','hex') AND task = decode('$task','hex');
INSERT INTO \"Jobs\".\"SweepsReadyAgain\" (root, task, attempt, kind, due)
SELECT root, task, next, kind, due FROM \"Jobs\".\"SweepsRequeue\"
WHERE root = decode('$root','hex') AND task = decode('$task','hex') AND due > now();
" >/dev/null

run -c 'VACUUM (ANALYZE) "Jobs"."SweepsClaim", "Jobs"."SweepsAttemptEnd", "Jobs"."SweepsRequeue", "Jobs"."SweepsTask", "Jobs"."SweepsLease", "Jobs"."SweepsReadyFirst", "Jobs"."SweepsReadyAgain"' >/dev/null

# Verify seeded counts: 2000 historical rows, 1 tip row in ReadyAgain, 0 in ReadyFirst / Lease.
counts=$(q 'SELECT (SELECT count(*) FROM "Jobs"."SweepsClaim") || '"'"' '"'"' || (SELECT count(*) FROM "Jobs"."SweepsAttemptEnd") || '"'"' '"'"' || (SELECT count(*) FROM "Jobs"."SweepsRequeue") || '"'"' '"'"' || (SELECT count(*) FROM "Jobs"."SweepsReadyAgain") || '"'"' '"'"' || (SELECT count(*) FROM "Jobs"."SweepsLease")')
[ "$counts" = "2000 2000 2000 1 0" ] || { echo "claim-bounds: unexpected seed counts: $counts"; exit 1; }

# Extract the compiled SQL statements directly from ClaimAttempt and SpendAttempt bodies and EXPLAIN ANALYZE each
# over the 2,000-attempt task (both while ReadyAgain holds a row and while Lease holds a row).
extract_stmts() {
	perl -ne '
		my $fn = $ENV{TARGET_FN};
		next unless index($_, "CREATE FUNCTION \"__grizzle__Jobs\".$fn(") == 0;
		my ($body) = /AS E\x27(.*)\x27;$/;
		$body =~ s/\x27\x27/\x27/g; $body =~ s/\\n/\n/g; $body =~ s/\\t/\t/g;
		while ($body =~ /(?:(WITH .*?) )?SELECT coalesce\(array_agg.*?INTO p__\d+(?:, p__\d+)* FROM \((SELECT .*?)\) AS __c\([^)]+\);/g) {
			my $with = defined($1) ? "$1 " : "";
			print "LET\t$with$2\n";
		}
		while ($body =~ /OPEN __p NO SCROLL FOR (SELECT .*?);/g) {
			print "RB\t$1\n";
		}
	' "$g/installation.sql"
}

check_plan() {
	local label=$1 max_rows=$2 sql=$3
	# Replace positional params $1..$4 with concrete literals for the 2,000-attempt task.
	local bound
	bound=$(node -e '
		let s = process.argv[1];
		const [root, task, holder, att] = process.argv.slice(2);
		s = s.replace(/\$1\b/g, `decode(\x27${root}\x27,\x27hex\x27)`)
		     .replace(/\$2\b/g, `decode(\x27${task}\x27,\x27hex\x27)`)
		     .replace(/\$3\b/g, `decode(\x27${holder}\x27,\x27hex\x27)`)
		     .replace(/\$4\b/g, `decode(\x27${att}\x27,\x27hex\x27)`);
		process.stdout.write(s);
	' "$sql" "$root" "$task" "$(q "SELECT encode(sha256('holder-a'), 'hex')")" "$(q "SELECT encode(attempt, 'hex') FROM \"Jobs\".\"SweepsReadyAgain\"")")
	local plan_json
	plan_json=$(run -c "SET enable_seqscan = off" -c "EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) $bound")
	node -e '
		const [label, maxRowsStr, raw] = process.argv.slice(1);
		const maxRows = Number(maxRowsStr);
		const plan = JSON.parse(raw)[0].Plan;
		let scanRows = 0;
		const scans = [];
		const seqScans = [];
		function walk(n) {
			if (!n) return;
			const nt = n["Node Type"] || "";
			if (nt === "Seq Scan") seqScans.push(n["Relation Name"]);
			if (nt.includes("Scan") && n["Relation Name"]) {
				const rows = (n["Actual Rows"] || 0) * (n["Actual Loops"] || 1);
				scanRows += rows;
				scans.push(`${n["Relation Name"]}:${nt}(${n["Index Name"] || ""})=${rows}`);
			}
			for (const c of n.Plans || []) walk(c);
		}
		walk(plan);
		if (seqScans.length > 0) {
			console.error(`claim-bounds: FAIL ${label}: Seq Scan on ${seqScans.join(",")}`);
			process.exit(1);
		}
		if (scanRows > maxRows) {
			console.error(`claim-bounds: FAIL ${label}: scanned ${scanRows} rows > bound ${maxRows} (${scans.join(", ")})`);
			process.exit(1);
		}
		console.log(`claim-bounds: ${label}: total scanned rows=${scanRows} (bound <= ${maxRows}) [${scans.join(", ")}]`);
	' "$label" "$max_rows" "$plan_json"
}

# 1) ClaimAttempt while task is queued (due > now): ready let + due read-back + behavioral check
mapfile -t claim_lines < <(TARGET_FN="$claim" extract_stmts)
claim_ready_sql=$(printf '%s\n' "${claim_lines[@]}" | awk -F'\t' '$1=="LET"{print $2; exit}')
claim_mine_sql=$(printf '%s\n' "${claim_lines[@]}" | awk -F'\t' '$1=="RB"{c++; if(c==1) print $2}')
claim_held_sql=$(printf '%s\n' "${claim_lines[@]}" | awk -F'\t' '$1=="RB"{c++; if(c==2) print $2}')
claim_due_sql=$(printf '%s\n' "${claim_lines[@]}" | awk -F'\t' '$1=="RB"{c++; if(c==4) print $2}')

check_plan "ClaimAttempt.ready (2000 history, due>now)" 2 "$claim_ready_sql"
check_plan "ClaimAttempt.due (2000 history, due>now)" 2 "$claim_due_sql"

# Behavioral check 1: ClaimAttempt when due > now() returns due (1), claimed (0), held (0), resulted (0)
res=$(q "SELECT cardinality(o__1)||' '||cardinality(o__3)||' '||cardinality(o__5)||' '||cardinality(o__7) FROM $s.$claim(decode('$root','hex'), decode('$task','hex'), sha256('holder-a'), 60000)")
[ "$res" = "0 0 0 1" ] || { echo "claim-bounds: expected future due (0 0 0 1), got $res"; exit 1; }

# Make attempt 2001 due now, verify ClaimAttempt.ready plan (<= 2 rows) and claim it!
q "UPDATE \"Jobs\".\"SweepsReadyAgain\" SET due = now() - interval '1 second'" >/dev/null
q "UPDATE \"Jobs\".\"SweepsRequeue\" SET due = now() - interval '1 second' WHERE due > now()" >/dev/null
check_plan "ClaimAttempt.ready (2000 history, due<=now)" 2 "$claim_ready_sql"

read -r claimed_att claimed_cnt held_cnt due_cnt < <(q "SELECT encode(o__1[1],'hex')||' '||cardinality(o__1)||' '||cardinality(o__3)||' '||cardinality(o__7) FROM $s.$claim(decode('$root','hex'), decode('$task','hex'), sha256('holder-a'), 60000)")
[ "$claimed_cnt $held_cnt $due_cnt" = "1 0 0" ] || { echo "claim-bounds: expected claimed (1 0 0), got $claimed_cnt $held_cnt $due_cnt"; exit 1; }
[ "$(q 'SELECT count(*) FROM "Jobs"."SweepsLease"')" = "1" ] || { echo "claim-bounds: expected 1 Lease row"; exit 1; }
[ "$(q 'SELECT count(*) FROM "Jobs"."SweepsReadyAgain"')" = "0" ] || { echo "claim-bounds: expected 0 ReadyAgain rows after claim"; exit 1; }

# 2) ClaimAttempt while task is leased by holder-a: mine/held plans must scan <= 1 row from Lease (never Claim!)
check_plan "ClaimAttempt.mine (2000 history, active lease)" 1 "$claim_mine_sql"
check_plan "ClaimAttempt.held (2000 history, active lease)" 1 "$claim_held_sql"

# Behavioral check 2: same holder replay returns claimed (1); other holder returns held (1)
replay=$(q "SELECT cardinality(o__1)||' '||cardinality(o__3)||' '||cardinality(o__7) FROM $s.$claim(decode('$root','hex'), decode('$task','hex'), sha256('holder-a'), 60000)")
[ "$replay" = "1 0 0" ] || { echo "claim-bounds: expected replay claimed (1 0 0), got $replay"; exit 1; }
other=$(q "SELECT cardinality(o__1)||' '||cardinality(o__3)||' '||cardinality(o__7) FROM $s.$claim(decode('$root','hex'), decode('$task','hex'), sha256('holder-b'), 60000)")
[ "$other" = "0 1 0" ] || { echo "claim-bounds: expected held by other (0 1 0), got $other"; exit 1; }

# 3) SpendAttempt over 2,000 prior spent ends: prior let must scan <= 4 rows (LIMIT 4)!
mapfile -t spend_lines < <(TARGET_FN="$spend" extract_stmts)
spend_prior_sql=$(printf '%s\n' "${spend_lines[@]}" | awk -F'\t' '$1=="LET"{print $2; exit}')
check_plan "SpendAttempt.prior (2000 prior spent ends, LIMIT 4)" 4 "$spend_prior_sql"

# Execute SpendAttempt and verify terminal ladder rung (800,000 ms), Lease deleted, ReadyAgain populated
read -r end_cnt end_how lost_cnt < <(q "SELECT cardinality(o__1)||' '||o__2[1]::int2||' '||cardinality(o__3) FROM $s.$spend(decode('$root','hex'), decode('$task','hex'), decode('$claimed_att','hex'), sha256('holder-a'))")
[ "$end_cnt $end_how $lost_cnt" = "1 5 0" ] || { echo "claim-bounds: expected SpendAttempt ended spent (1 5 0), got $end_cnt $end_how $lost_cnt"; exit 1; }
[ "$(q 'SELECT count(*) FROM "Jobs"."SweepsLease"')" = "0" ] || { echo "claim-bounds: Lease not deleted by SpendAttempt"; exit 1; }
[ "$(q 'SELECT count(*) FROM "Jobs"."SweepsReadyAgain"')" = "1" ] || { echo "claim-bounds: ReadyAgain not populated by SpendAttempt"; exit 1; }
rung_ok=$(q "SELECT abs(extract(epoch FROM (r.due - e.at)) * 1000 - 800000) < 5 FROM \"Jobs\".\"SweepsRequeue\" r JOIN \"Jobs\".\"SweepsAttemptEnd\" e USING (root, task, attempt) WHERE r.attempt = decode('$claimed_att','hex')")
[ "$rung_ok" = "t" ] || { echo "claim-bounds: SpendAttempt did not use terminal 800000ms ladder rung"; exit 1; }

# 4) Verify RequeueAttempt, LapseAttempt, and Commit end-to-end on the next attempts
# SweepsHow ordinals (alphabetical): 0=done, 1=failed, 2=fenced, 3=lapsed, 4=later, 5=spent, 6=transient
q "UPDATE \"Jobs\".\"SweepsReadyAgain\" SET due = now() - interval '1 second'" >/dev/null
q "UPDATE \"Jobs\".\"SweepsRequeue\" SET due = now() - interval '1 second' WHERE due > now()" >/dev/null
att2=$(q "SELECT encode(o__1[1],'hex') FROM $s.$claim(decode('$root','hex'), decode('$task','hex'), sha256('holder-c'), 60000)")
rq_res=$(q "SELECT cardinality(o__1)||' '||o__2[1]::int2 FROM $s.$requeue(decode('$root','hex'), decode('$task','hex'), decode('$att2','hex'), sha256('holder-c'), 6::\"Jobs\".\"SweepsHow\", 0)")
[ "$rq_res" = "1 6" ] || { echo "claim-bounds: RequeueAttempt failed: $rq_res"; exit 1; }

att3=$(q "SELECT encode(o__1[1],'hex') FROM $s.$claim(decode('$root','hex'), decode('$task','hex'), sha256('holder-d'), 60000)")
q "UPDATE \"Jobs\".\"SweepsLease\" SET until = now() - interval '1 second' WHERE attempt = decode('$att3','hex')" >/dev/null
lp_res=$(q "SELECT cardinality(o__1)||' '||o__2[1]::int2 FROM $s.$lapse(decode('$root','hex'), decode('$task','hex'), decode('$att3','hex'))")
[ "$lp_res" = "1 3" ] || { echo "claim-bounds: LapseAttempt failed: $lp_res"; exit 1; }

att4=$(q "SELECT encode(o__1[1],'hex') FROM $s.$claim(decode('$root','hex'), decode('$task','hex'), sha256('holder-e'), 60000)")
cm_res=$(q "SELECT cardinality(o__1)||' '||o__2[1]::int2 FROM $s.$commit(decode('$root','hex'), decode('$task','hex'), decode('$att4','hex'), sha256('holder-e'))")
[ "$cm_res" = "1 0" ] || { echo "claim-bounds: Commit failed: $cm_res"; exit 1; }
[ "$(q 'SELECT count(*) FROM "Jobs"."SweepsLease"')" = "0" ] || { echo "claim-bounds: Lease not empty after Commit"; exit 1; }
after_commit=$(q "SELECT cardinality(o__1)||' '||cardinality(o__3)||' '||cardinality(o__5)||' '||cardinality(o__7) FROM $s.$claim(decode('$root','hex'), decode('$task','hex'), sha256('holder-f'), 60000)")
[ "$after_commit" = "0 0 1 0" ] || { echo "claim-bounds: expected resulted (0 0 1 0) after Commit, got $after_commit"; exit 1; }

echo "claim-bounds: all O(1) bounds and end-to-end Claim/Spend/Requeue/Lapse/Commit behaviors verified over 2000 historical attempts"
