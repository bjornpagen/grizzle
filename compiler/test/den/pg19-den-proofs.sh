#!/bin/bash
# den's behaviour on PostgreSQL 19 (lane R6c4 DEN), each over its golden's installation: withPending (request-captured),
# caller-key (app-request), the commit clock (commit-clock) and the idle precondition (admit-idle: sequential, a
# concurrent race on OthersOpenLock, and its one-seek bound). Usage, with PGHOST/PGPORT naming a PostgreSQL 19 server:
# `pg19-den-proofs.sh` from compiler/test/den after grizzle-den-request wrote its goldens, on a cluster of its own (another
# session's open transaction holds back the all-visible pages the idle bound's Heap Fetches 0 needs).
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
"$here/pg19/withpending.sh" "$here/golden/request-captured"
"$here/pg19/callerkey.sh" "$here/golden/app-request"
"$here/pg19/clock.sh" "$here/golden/commit-clock"
"$here/pg19/idle.sh" "$here/golden/admit-idle"
"$here/pg19/claim-bounds.sh" "$here/golden/sweeps"
