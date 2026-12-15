<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
||| The call gate's lock, one text for every caller that opens a call on an installation: a login's served call
=======
||| The call gate's lock, one statement for every caller that opens a call on an installation: a login's served call
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
||| The call gate's lock, one statement for every caller that opens a call on an installation: a login's served call
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
||| The call gate's lock, one statement for every caller that opens a call on an installation: a login's served call
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| (Program.Login.callGate) and the watch hub's round (Watch.Hub.hubCallGate). `LOCK TABLE <internals>.call_gate IN
||| ACCESS SHARE MODE` sets no snapshot (PostgreSQL 19 pquery.c PlannedStmtRequiresSnapshot), so taken right after
||| BEGIN it waits behind a retirement's ACCESS EXCLUSIVE barrier (Migrate.Admin.historyRetirementLock) and the
||| call's snapshot is taken after that retirement commits.
module Grizzle.CallGate

import Data.List1
import Grizzle.Name
import Grizzle.Sql.Ast
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
import Grizzle.Sql.Print
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

%default total

||| The call gate's lock statement of the installation at `root`.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
callGateText : RootName -> String
callGateText root = printSql (StmtLockTable (spellIn (InternalsSchema root) (Fixed CallGateView) ::: []) AccessShare Wait)
=======
callGateStmt : RootName -> SqlStmt 0
callGateStmt root = StmtLockTable (spellIn (InternalsSchema root) (Fixed CallGateView) ::: []) AccessShare Wait
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
callGateStmt : RootName -> SqlStmt 0
callGateStmt root = StmtLockTable (spellIn (InternalsSchema root) (Fixed CallGateView) ::: []) AccessShare Wait
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
callGateStmt : RootName -> SqlStmt 0
callGateStmt root = StmtLockTable (spellIn (InternalsSchema root) (Fixed CallGateView) ::: []) AccessShare Wait
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
