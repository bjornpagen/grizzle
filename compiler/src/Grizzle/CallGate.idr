||| The call gate's lock, one text for every caller that opens a call on an installation: a login's served call
||| (Program.Login.callGate) and the watch hub's round (Watch.Hub.hubCallGate). `LOCK TABLE <internals>.call_gate IN
||| ACCESS SHARE MODE` sets no snapshot (PostgreSQL 19 pquery.c PlannedStmtRequiresSnapshot), so taken right after
||| BEGIN it waits behind a retirement's ACCESS EXCLUSIVE barrier (Migrate.Admin.historyRetirementLock) and the
||| call's snapshot is taken after that retirement commits.
module Grizzle.CallGate

import Data.List1
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.Print

%default total

||| The call gate's lock statement of the installation at `root`.
export
callGateText : RootName -> String
callGateText root = printSql (StmtLockTable (spellIn (InternalsSchema root) (Fixed CallGateView) ::: []) AccessShare Wait)
