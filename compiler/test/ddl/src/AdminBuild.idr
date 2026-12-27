||| Migrate.Admin's builders: `grizzle-ddl-admin` (no argument) checks the printed names and statements;
||| `grizzle-ddl-admin sql <root>` prints the internals schema and tables, then each history statement, one per line as
||| `<name>\t<parameter types>\t<statement>`, for test/pg/admin/admin.test.ts to install and run on PostgreSQL 19.
module AdminBuild

import Grizzle.PgAxiom
import Data.List
import Data.List1
import Data.Vect
import Data.String
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.Print
import Grizzle.Sql.PlPgSql
import Grizzle.Ddl.Function
import Grizzle.Ddl.Object
import Grizzle.Ddl.Print
import Grizzle.Ddl.Drop
import Grizzle.Ddl.Role
import Grizzle.Migrate.Admin
import Grizzle.Ddl.Key
import TestDesc
import Grizzle.Program
import Grizzle.CallGate
import Grizzle.Migrate.AdminFunctions
import Grizzle.Ddl.Snapshot
import Grizzle.Encoding.Sha256
import Grizzle.Encoding.Text
import Grizzle.Base.Bytes
import Grizzle.Scalar.Registry
import System
import System.File

-- A Vect's toList alone: its list syntax stays the List's.
%hide Data.Vect.Nil
%hide Data.Vect.(::)

%default total
-- An object's statements as text.
printDdl : DbObject ev -> NonEmpty String
printDdl o = neMap render (ddlSql o)

-- An object's drop as text.
printDrop : DbObject ev -> String
printDrop o = render (dropSql o)


0 Ev : Evidence
Ev = NoBodies

statements : RootName -> List (String, AdminStmt)
statements r =
  [ ("applied", historyApplied r), ("receipt", historyReceipt r), ("install", historyInstall r), ("fence", historyFence r)
  , ("rollback", historyRollback r), ("serveFromReady", historyServeFromReady r), ("serveRetry", historyServeRetry r)
  , ("advanceStaging", historyAdvanceStaging r), ("enterApplying", historyEnterApplying r)
  , ("advanceApplying", historyAdvanceApplying r), ("finishApplying", historyFinishApplying r)
  , ("adviceMode", historyAdviceMode r), ("withdraw", historyWithdraw r), ("accept", historyAccept r)
  , ("contract", historyContract r), ("member", historyMember r)
  , ("generation", historyGeneration r), ("live", historyLive r), ("drain", historyDrain r)
  , ("connectGrantable", historyConnectGrantable), ("installation", historyInstallation r), ("accepted", historyAccepted r), ("generations", historyGenerations r), ("members", historyMembers r) ]

stmtLine : (String, AdminStmt) -> String
stmtLine (n, s) = n ++ "\t" ++ joinBy "," (map printType (toList s.params)) ++ "\t" ++ printBody s.statement

-- The utility lock: its line has no parameter types, and the PG test runs it unprepared.
lockLine : RootName -> String
lockLine r = "lock\t\t" ++ utilityText (historyLock r)

-- The test installation's one login: its role and its CONNECT on the database (Ddl.Object.GrantConnect), as an
-- installation creates them.
webLogin : RootName -> RoleObj
webLogin r = MkRoleObj (spell (LoginRole r (identLit (userNameLit "web")))) LoginRole (MkConnLimit 4 Refl Refl)

connectGrant : RootName -> DbObject Ev
connectGrant r = DbGrant LoginRole (GrantConnect (roleRef (webLogin r)))

webRef : RootName -> RoleRef LoginRole
webRef r = roleRef (webLogin r)

-- The internals functions as the installation prints them (CREATE, PUBLIC revoked, EXECUTE, owner), each one line.
functionsDdl : RootName -> List String
functionsDdl r =
  let owner = the (RoleRef InternalsRole) (roleRef (MkRoleObj (spell (InternalsRole r)) InternalsRole ())) in
  map (\f => joinBy "; " (neToList (printDdl {ev = Ev} (DbFunction (functionObject r owner [webRef r] AdviceOff f))))) (internalFunctions r)

-- The test installation's DDL: its login, the login's CONNECT, then every object of its internals, as an installation
-- creates them (Migrate.AdminFunctions.internalsObjects), one statement a line.
ddl : RootName -> List String
ddl r = concatMap (\o => map (++ ";") (neToList (printDdl {ev = Ev} o))) ([DbRole (webLogin r), connectGrant r] ++ internalsObjects r [webRef r] AdviceOff)

-- The test's members: each label's, the SHA-256 of `member <label>`.
memberOf : String -> Digest
memberOf l = sha256Utf8 ("member " ++ l)

webName : RootName -> String
webName r = identText (roleIdent (roleRef (webLogin r)))

-- One installation contract of the given (login, member label) pairs.
contractOf : List1 (String, String) -> Either String InstallationContract
contractOf ps = case mkContract (map (\(l, m) => MkMember (testLogin l) (memberOf m)) ps) of
  ContractIs c => Right c
  RepeatedLogin l => Left ("a test contract repeats " ++ catalogText l)

-- The test's contracts by label: A, C, D, W and Q each the web login's own member, X another login's member.
fixtures : RootName -> List (String, InstallationContract)
fixtures r =
  map (\l => (l, singleContract (MkMember (testLogin (webName r)) (memberOf l)))) ["A", "C", "D", "W", "Q"]
    ++ [("X", singleContract (MkMember (testLogin "l__Shop__other") (memberOf "X")))]

-- `fixture <label> <id> <login> <member>`, one line per member, for test/pg/admin/admin.test.ts.
contractLines : RootName -> List String
contractLines r =
  concatMap (\(l, c) => map (\m => joinBy "\t" ["fixture", l, digestHex (contractId c), catalogText m.login, digestHex m.member]) (forget (contractMembers c))) (fixtures r)

-- The framing's vectors, `vector <label> <part hex,...> <digest hex>`: no part, a multi-byte login and a member, and a
-- contract of two members (its parts, in login order), which test/pg/admin/admin.test.ts recomputes in PostgreSQL.
framedVectors : RootName -> Either String (List (String, List Bytes))
framedVectors r = do
  pair <- contractOf ((webName r, "A") ::: [("l__Shop__other", "C")])
  Right
    [ ("empty", [])
    , ("multibyte", [bytesFromUtf8 "l__Shop__w\233b\10003", digestBytes (memberOf "A")])
    , ("contract", concatMap (\m => [bytesFromUtf8 (catalogText m.login), digestBytes m.member]) (forget (contractMembers pair))) ]

framedLines : RootName -> Either String (List String)
framedLines r = map (map (\(l, ps) => joinBy "\t" ["vector", l, joinBy "," (map hex ps), digestHex (framedSha256 ps)])) (framedVectors r)

checks : RootName -> List (String, Bool)
checks r =
  let tables = concat (ddl r)
      stmt = \n => maybe "" (\s => printBody s.statement) (lookup n (statements r))
      lock = utilityText (historyLock r)
      fns = functionsDdl r in
  [ ("ten internals tables including format_history, each with its own primary key, plus seven lifecycle types/domains",
      let upg = formatUpgradeSql r in
      length (internalTables r) == 10 && length (internalLifecycleTypeObjects {ev = Ev} r) == 7
        && isInfixOf "generation__pkey" tables && isInfixOf "format_history__pkey" tables
        && isInfixOf "installation_lifecycle__arms" tables
        && isInfixOf "pg_catalog.array_position" tables
        && not (any (isInfixOf "DROP COLUMN state") upg.ddlAfterUpdate)
        && any (isInfixOf "DROP COLUMN state") upg.ddlPhase2
        && isInfixOf "generation" (utilityText (installationExclusiveLock r))
        && isInfixOf "state, advice_mode" (printBody (v1HistoryInstall r).statement)
        && isInfixOf "(ordinal, folder, contract)" (printBody (v1HistoryGeneration r).statement))
  , ("a generation's generation_ordinal is its key and its folder unique; its contract is not, so a folder may keep or return to a contract",
      isInfixOf "generation__folder__key" tables && not (isInfixOf "generation__contract__key" tables))
  , ("a contract's id and every member are SHA-256's 32 bytes, by CHECK",
      isInfixOf "contract__id__check" tables && isInfixOf "contract_member__member__check" tables)
  , ("a member, a generation and an accepted contract each name a contract the internals hold",
      isInfixOf "contract_member__contract__fkey" tables && isInfixOf "generation__contract__fkey" tables && isInfixOf "accepted_contract__contract__fkey" tables)
  , ("holding a contract, a member or an acceptance again changes nothing",
      all (\n => isInfixOf "ON CONFLICT" (stmt n) && isInfixOf "DO NOTHING" (stmt n)) ["contract", "member", "accept"])
  , ("a contract's id is the framed digest of its members in login order, whatever order they are given in",
      case (mkContract (MkMember (testLogin "b") (memberOf "1") ::: [MkMember (testLogin "a") (memberOf "2")]), mkContract (MkMember (testLogin "a") (memberOf "2") ::: [MkMember (testLogin "b") (memberOf "1")])) of
        (ContractIs x, ContractIs y) => contractId x == contractId y
          && contractId x == framedSha256 [bytesFromUtf8 "a", digestBytes (memberOf "2"), bytesFromUtf8 "b", digestBytes (memberOf "1")]
        _ => False)
  , ("a login is one member of a contract: given twice, it is refused, never dropped",
      case mkContract (MkMember (testLogin "a") (memberOf "1") ::: [MkMember (testLogin "a") (memberOf "2")]) of { RepeatedLogin n => catalogText n == "a"; _ => False })
  , ("two logins with one member are two members, and the id is the login's too",
      case contractOf (("a", "1") ::: [("b", "1")]) of
        Right ab =>
          let a1 = singleContract (MkMember (testLogin "a") (memberOf "1"))
              b1 = singleContract (MkMember (testLogin "b") (memberOf "1")) in
          contractId ab /= contractId a1 && contractId a1 /= contractId b1
        Left _ => False)
  , ("a receipt's folder and file are unique together, its folder a generation's, and it holds no copy of the contract",
      isInfixOf "migration_history__folder__file__key" tables && isInfixOf "migration_history__folder__fkey" tables
        && not (isInfixOf "contract" (stmt "receipt")))
  , ("the installation holds one row with lifecycle sum cell, internals_version = 2 and advice mode",
      isInfixOf "installation__id__check" tables && isInfixOf "installation__internals_version__check" tables
        && isInfixOf "installation__advice_mode__check" tables && isInfixOf "lifecycle__not_null" tables)
  , ("no ordinal is negative and format_history version >= 2",
      isInfixOf "generation__generation_ordinal__check" tables && isInfixOf "migration_history__ordinal__check" tables
        && isInfixOf "format_history__version__check" tables)
  , ("every column is NOT NULL under its own name", isInfixOf "contract__not_null" tables && isInfixOf "member__not_null" tables && isInfixOf "login__not_null" tables)
  , ("the lock is NOWAIT over every internals table the folder reads or writes, the leases and format_history included",
      isInfixOf "NOWAIT" lock && isInfixOf "binding_lease" lock && isInfixOf "installation" lock && isInfixOf "accepted_contract" lock
        && isInfixOf "contract_member" lock && isInfixOf "format_history" lock)
  , ("every crossing move is one transition call and every lifecycle helper raises GZ002 under its own constraint",
      all (\n => isInfixOf "transition(" (stmt n)) ["fence", "rollback", "serveFromReady", "serveRetry"]
        && isInfixOf "advance_staging(" (stmt "advanceStaging")
        && isInfixOf "enter_applying(" (stmt "enterApplying")
        && isInfixOf "advance_applying(" (stmt "advanceApplying")
        && isInfixOf "finish_applying(" (stmt "finishApplying")
        && any (\l => isInfixOf ".transition(" l && isInfixOf (raised "GZ002" "grizzle__transition") l && isInfixOf "IF NOT FOUND THEN" l) fns)
  , ("install inserts cache_probe, format_history and the installation row in one statement",
      isInfixOf "INSERT" (stmt "install") && isInfixOf "format_history" (stmt "install") && not (isInfixOf "ON CONFLICT" (stmt "install")))
  , ("live reads every lease as it stands: no join, no window",
      let s = stmt "live" in isInfixOf "binding_lease" s && not (isInfixOf "WHERE" s) && not (isInfixOf "JOIN" s))
  , ("a live lease is covered by an accepted contract holding its login with its member, else refused, never guessed",
      let accepted = map snd (filter (\(l, _) => l == "A" || l == "C") (fixtures r))
          web = webName r in
      (case resolveLive [lease "prior" web "A", lease "restamped" web "C"] accepted of { Right () => True; _ => False })
        && (case resolveLive [lease "stray" web "D", lease "prior" web "A"] accepted of
              Left (MkNonEmpty l []) => l.deployment.id == "stray"
              _ => False)
        && (case resolveLive [lease "moved" "l__Shop__other" "C"] accepted of { Left _ => True; _ => False }))
  , ("a committed MigratingCrossing reads as itself (only a retry or a rollback leaves it: Move's type)",
      case readInstallation "migrating_crossing" ["A", "C"] of
        Right row => case row.state of { MigratingCrossing => True; Ready => False }
        Left _ => False)
  , ("a state no statement writes is refused",
      (case readInstallation "half" ["A"] of { Left (UnknownState "half") => True; _ => False }) &&
      (case readInstallation "ready" [] of { Left AcceptsNothing => True; _ => False }))
  , ("diagnose names a contract no generation holds NotInstalled, never a judgment it cannot make",
      any (\l => isInfixOf ".diagnose(" l && isInfixOf "NotInstalled" l && not (isInfixOf "Incompatible" l)) fns)
  , ("the fence and the lease refuse with GZ001, transition and the 4 lifecycle helpers with GZ002",
      length (filter (isInfixOf (raised "GZ001" "grizzle__fence")) fns) == 2 && length (filter (isInfixOf "GZ002") fns) == 5)
  , ("lease_binding writes its lease before its guard reads, so a lease contending with a migration is checked after its COMMIT",
      case (leaseBinding r).body of { Refuses FenceRefused (WriteFenced _ _) => True; _ => False }
        && any (\l => isInfixOf ".lease_binding(" l && isInfixOf "INSERT INTO" l && isInfixOf "ON CONFLICT" l) fns)
  , ("the fence reads only, and transition plus the 4 lifecycle helpers move the row or raise",
      (case (fence r).body of { Refuses FenceRefused (Fenced _) => True; _ => False })
        && (case (transition r).body of { Refuses TransitionRefused (Moved _) => True; _ => False })
        && (case (advanceStaging r).body of { Refuses TransitionRefused (Moved _) => True; _ => False })
        && (case (enterApplying r).body of { Refuses TransitionRefused (Moved _) => True; _ => False })
        && (case (advanceApplying r).body of { Refuses TransitionRefused (Moved _) => True; _ => False })
        && (case (finishApplying r).body of { Refuses TransitionRefused (Moved _) => True; _ => False }))
  , ("a login's CONNECT is granted and revoked by name on the database the statement runs in, through a DO block that first refuses an installer without the grant option",
      isInfixOf "has_database_privilege(pg_catalog.current_database(), ''CONNECT WITH GRANT OPTION'') THEN RAISE insufficient_privilege" tables
        && isInfixOf "format(E''GRANT CONNECT ON DATABASE %I TO %I'', pg_catalog.current_database(), E''l__Shop__web'')" tables
        && isInfixOf "format(E''REVOKE CONNECT ON DATABASE %I FROM %I'', pg_catalog.current_database(), E''l__Shop__web'')" (printDrop {ev = Ev} (connectGrant r)))
  , ("the internals handshake() answers the recorded advice mode alone: a definer cannot read the session's settings",
      any (\l => isInfixOf ".handshake()" l && isInfixOf "RETURNS TABLE (recorded text)" l) fns)
  , ("the handshake statement reads every fact as the calling session, in the order packages/run reads, from one list",
      let h = stmtText (handshakeStmt r) in
      isInfixOf "current_setting(E'plan_cache_mode')" h && isInfixOf "AS recorded" h && isInfixOf "AS stash" h
        && map name (stmtColumns (handshakeStmt r)) == map handshakeText (forget allHandshakeFacts))
  , ("the cache probe is one row, written by install in the installation row's own statement, its counter moved only by cache_probe_bump (VOLATILE SQL, one UPDATE answering the new count) and read by the login itself, which may SELECT that column alone",
      isInfixOf "cache_probe__id__check" tables && isInfixOf "\"__grizzle__Shop\".cache_probe" (stmt "install")
        && any (\l => isInfixOf ".cache_probe_bump()" l && isInfixOf "RETURNS int8 LANGUAGE sql VOLATILE SECURITY DEFINER" l
                      && isInfixOf "RETURNING g__0.n" l && isInfixOf "TO \"l__Shop__web\"" l) fns
        && isInfixOf "GRANT SELECT (n) ON TABLE \"__grizzle__Shop\".cache_probe TO \"l__Shop__web\"" tables
        && isInfixOf "FROM \"__grizzle__Shop\".cache_probe" (stmtText (cacheProbeReadStmt r)))
  , ("record_plan_verdict replaces the verdict a mode and statement hold (VOLATILE SQL, one upsert), callable by the logins",
      any (\l => isInfixOf ".record_plan_verdict(" l && isInfixOf "LANGUAGE sql VOLATILE" l
                   && isInfixOf "ON CONFLICT (mode, statement) DO UPDATE SET verdict = excluded.verdict, notes = excluded.notes" l
                   && isInfixOf "TO \"l__Shop__web\"" l) fns)
  , ("only grizzle migrate calls transition and the 4 lifecycle helpers: no login holds EXECUTE on them",
      all (\name => any (\l => isInfixOf ("." ++ name ++ "(") l && not (isInfixOf "GRANT EXECUTE" l)) fns)
          ["transition", "advance_staging", "enter_applying", "advance_applying", "finish_applying"])
  , ("formatUpgradeSql emits bare-domain ADD COLUMN (zero rewrite), RENAME COLUMN ordinal TO generation_ordinal, separate ddlPhase2 DROP COLUMN state, and both Off/On function replacements",
      let u = formatUpgradeSql r
          beforeTxt = concat u.ddlBeforeUpdate
          afterTxt = concat u.ddlAfterUpdate
          phase2Txt = concat u.ddlPhase2 in
      isInfixOf "ADD COLUMN lifecycle" beforeTxt && not (isInfixOf "DEFAULT" beforeTxt)
        && isInfixOf "RENAME COLUMN ordinal TO generation_ordinal" afterTxt
        && not (isInfixOf "DROP COLUMN state" afterTxt)
        && isInfixOf "DROP COLUMN state" phase2Txt
        && not (null u.functionsOff) && not (null u.functionsOn) && not (null u.invokerFunctions)) ]
  where
    raised : String -> String -> String
    raised code constraint = "ERRCODE = E''" ++ code ++ "'', CONSTRAINT = E''" ++ constraint ++ "''"

    lease : String -> String -> String -> LeaseRow
    lease d l m = MkLeaseRow (MkDeployment d) l (memberOf m)

-- Everything `sql <root>` prints, one line each.
printed : RootName -> Either String (List String)
printed q = map (\fl => ddl q ++ ["-- statements", lockLine q, "revokeConnect\t\t" ++ printDrop {ev = Ev} (connectGrant q), "handshake\t\t" ++ stmtText (handshakeStmt q), "callGate\t\t" ++ printSql (callGateStmt q), "retirementLock\t\t" ++ utilityText (historyRetirementLock q)] ++ ["cacheProbeRead\t\t" ++ stmtText (cacheProbeReadStmt q), "cacheProbeBump\t\t" ++ stmtText (cacheProbeBumpStmt q), "recordVerdict\t" ++ joinBy "," (map printType (stmtParams (recordVerdictStmt q))) ++ "\t" ++ stmtText (recordVerdictStmt q)] ++ map stmtLine (statements q) ++ contractLines q ++ fl) (framedLines q)

goldenPath : String
goldenPath = "golden/admin.Shop.sql"

-- bug B16 (control webLogin): a login role was created with no CONNECTION LIMIT, its sessions unbounded (N-REVIEWSQL's census
-- ruling 3): a login's role object holds its limit, a NOLOGIN role's nothing.
failing "Mismatch between: () and ConnLimit"
  unboundedLogin : RootName -> RoleObj
  unboundedLogin r = MkRoleObj (roleIdent (roleRef (webLogin r))) LoginRole ()

-- Every move leaves or reaches ready: a fence leaves ready for migrating_crossing.
fenceFromReady : Move Ready MigratingCrossing
fenceFromReady = Fence

-- bug B18 (control fenceFromReady): migrating_crossing to migrating_crossing, a second fence of a fenced installation
failing "Mismatch between: Ready and MigratingCrossing"
  fenceFromMigrating : Move MigratingCrossing MigratingCrossing
  fenceFromMigrating = Fence

covering
main : IO ()
main = case identName "Shop" of
  IsIdentName r => do
    args <- getArgs
    case drop 1 args of
      ["sql", root] => case identName root of
        IsIdentName q => case printed q of
          Right ls => traverse_ putStrLn ls
          Left err => do putStrLn ("FAILED: " ++ err); exitFailure
        _ => exitFailure
      [] => do
        Right golden <- readFile goldenPath
          | Left _ => do putStrLn ("FAILED: " ++ goldenPath ++ " is unreadable (run from compiler/test/ddl)"); exitFailure
        Right freshLines <- pure (printed r)
          | Left err => do putStrLn ("FAILED: " ++ err); exitFailure
        let fresh = unlines freshLines
        let all = checks r ++ [("golden/admin.Shop.sql is exactly what `sql Shop` prints (regenerate: ../build/tools/grizzle-ddl-admin sql Shop > golden/admin.Shop.sql)", golden == fresh)]
        case filter (not . snd) all of
          [] => putStrLn ("grizzle-ddl-admin: every check holds (" ++ show (length all) ++ ")")
          fs => do traverse_ (\c => putStrLn ("FAILED: " ++ fst c)) fs; exitFailure
      _ => exitFailure
  _ => exitFailure
