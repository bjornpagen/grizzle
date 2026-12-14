||| Migrate.Admin's builders: `grizzle-ddl-admin` (no argument) checks the printed names and statements;
||| `grizzle-ddl-admin sql <root>` prints the internals schema and tables, then each history statement, one per line as
||| `<name>\t<parameter types>\t<statement>`, for test/pg/admin/admin.test.ts to install and run on PostgreSQL 19.
module AdminBuild

import Data.List
import Data.List1
import Data.String
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.Print
import Grizzle.Sql.PlPgSql
import Grizzle.Ddl.Object
import Grizzle.Ddl.Print
import Grizzle.Ddl.Drop
import Grizzle.Ddl.Role
import Grizzle.Migrate.Admin
import Grizzle.Program
import Grizzle.Migrate.AdminFunctions
import System
import System.File

%default total

0 Ev : DeclPath -> List LockKey -> Type
Ev _ _ = ()

statements : RootName -> List (String, AdminStmt)
statements r =
  [ ("applied", historyApplied r), ("receipt", historyReceipt r), ("install", historyInstall r), ("fence", historyFence r)
  , ("rollback", historyRollback r), ("serveFromReady", historyServeFromReady r), ("serveRetry", historyServeRetry r)
  , ("adviceMode", historyAdviceMode r), ("withdraw", historyWithdraw r), ("accept", historyAccept r)
  , ("generation", historyGeneration r), ("live", historyLive r), ("drain", historyDrain r), ("lease", leaseRegister r)
  , ("connectGrantable", historyConnectGrantable), ("installation", historyInstallation r), ("accepted", historyAccepted r), ("generations", historyGenerations r) ]

stmtLine : (String, AdminStmt) -> String
stmtLine (n, s) = n ++ "\t" ++ joinBy "," (map printType s.params) ++ "\t" ++ printSql s.statement

resultText : LoginResult -> String
resultText (OneValue ty) = printType ty
resultText (Rows cs) = "TABLE (" ++ joinBy ", " (map (\(n, ty) => identText n ++ " " ++ printType ty) (forget cs)) ++ ")"

raiseFields : InternalRaise -> List String
raiseFields x = [raiseSqlstate x, identText (spell (Fixed (raiseConstraint x)))]

-- An internals function as one line for test/pg/admin/admin.test.ts, which states it as N-EMIT's printer will (a SQL function for an
-- answer, PL/pgSQL for a refusing one): `fn <name> <param name type,...> <result> answer <select>`,
-- `fn ... fenced <code> <constraint> <guard select> <write first, or empty>` or `fn ... moved <code> <constraint> <update>`.
fnLine : LoginFn -> String
fnLine f =
  joinBy "\t" ([ "fn", identText (spell (Fixed f.fn))
                , joinBy "," (map (\p => identText p.name ++ " " ++ printType p.type) f.params), resultText f.result ] ++
    case f.body of
      Answer q => ["answer", printSql (StmtSelect q)]
      Fenced x g => ["fenced"] ++ raiseFields x ++ [printSql (StmtSelect g), ""]
      WriteFenced x i g => ["fenced"] ++ raiseFields x ++ [printSql (StmtSelect g), printSql (StmtInsert i)]
      Moved x u => ["moved"] ++ raiseFields x ++ [printSql (StmtUpdate u)])

-- The utility lock: its line has no parameter types, and the PG test runs it unprepared.
lockLine : RootName -> String
lockLine r = "lock\t\t" ++ printSql (historyLock r).statement

-- The test installation's one login: its role and its CONNECT on the database (Ddl.Object.GrantConnect), as an
-- installation creates them.
webLogin : RootName -> RoleObj
webLogin r = MkRoleObj (spell (LoginRole r (case userName "web" of { IsUserName u => u; _ => assert_total (idris_crash "web") }))) LoginRole

connectGrant : RootName -> DbObject Ev
connectGrant r = DbGrant LoginRole (GrantConnect (roleRef (webLogin r)))

ddl : RootName -> List String
ddl r = map (++ ";") (neToList (printDdl {lockEv = Ev} (DbSchema (spell (InternalsSchema r))))) ++
  concatMap (\o => map (++ ";") (neToList (printDdl {lockEv = Ev} o))) [DbRole (webLogin r), connectGrant r] ++
  concatMap (\t => map (++ ";") (neToList (printDdl {lockEv = Ev} (DbTable t)))) (internalTables r) ++
  concatMap (\k => map (++ ";") (neToList (printDdl {lockEv = Ev} (DbForeignKey k)))) (internalForeignKeys r)

checks : RootName -> List (String, Bool)
checks r =
  let tables = concat (ddl r)
      stmt = \n => maybe "" (\s => printSql s.statement) (lookup n (statements r))
      lock = printSql (historyLock r).statement
      fns = map fnLine (loginFunctions r ++ migrateFunctions r) in
  [ ("six internals tables, each with its own primary key", length (internalTables r) == 6 && isInfixOf "generation__pkey" tables)
  , ("a generation's ordinal and its folder are each unique under their own names",
      isInfixOf "generation__ordinal__key" tables && isInfixOf "generation__folder__key" tables)
  , ("a receipt's folder and file are unique together, its folder a generation's, and it holds no copy of the contract",
      isInfixOf "migration_history__folder__file__key" tables && isInfixOf "migration_history__folder__fkey" tables
        && not (isInfixOf "contract" (stmt "receipt")))
  , ("an accepted contract is a generation's", isInfixOf "accepted_contract__contract__fkey" tables)
  , ("the installation holds one row in a state and an advice mode no statement can leave",
      isInfixOf "installation__id__check" tables && isInfixOf "installation__state__check" tables && isInfixOf "installation__advice_mode__check" tables)
  , ("no ordinal is negative", isInfixOf "generation__ordinal__check" tables && isInfixOf "migration_history__ordinal__check" tables)
  , ("every column is NOT NULL under its own name", isInfixOf "contract__not_null" tables && isInfixOf "fingerprint__not_null" tables)
  , ("the lock is NOWAIT over every internals table the folder reads or writes, the leases included",
      isInfixOf "NOWAIT" lock && isInfixOf "binding_lease" lock && isInfixOf "installation" lock && isInfixOf "accepted_contract" lock)
  , ("every state move is one transition call, which raises GZ002 under its own constraint",
      all (\n => isInfixOf "transition(" (stmt n)) ["fence", "rollback", "serveFromReady", "serveRetry"]
        && any (\l => isInfixOf "\tmoved\tGZ002\tgrizzle__transition\t" l) fns)
  , ("install is the one insert of the installation's row", isInfixOf "INSERT" (stmt "install") && not (isInfixOf "ON CONFLICT" (stmt "install")))
  , ("live reads every lease as it stands: no join, no window",
      let s = stmt "live" in isInfixOf "binding_lease" s && not (isInfixOf "WHERE" s) && not (isInfixOf "JOIN" s))
  , ("two leases, a zero-file restamp and a rollback-only contract each resolve to exactly their generation",
      case indexGenerations gens of
        Right ix => case resolveLive [lease "prior" "A", lease "restamped" "C"] (MkNonEmpty (c "A") [c "C", c "R"]) ix of
          Right rs => map (\(_, g) => g.folder) rs == ["1_init", "2_restamp", "3_rollback"]
          Left _ => False
        Left _ => False)
  , ("a lease of a contract no generation holds is refused, never guessed",
      case indexGenerations gens of
        Right ix => case resolveLive [lease "stray" "Z"] (MkNonEmpty (c "A") []) ix of
          Left (MkNonEmpty (NoGeneration (Leased d) z) []) => d.id == "stray" && z.hex == "Z"
          _ => False
        Left _ => False)
  , ("two generations of one contract are refused, never one kept",
      case indexGenerations (MkGenerationRow (c "A") "9_again" 9 :: gens) of
        Left (MkNonEmpty (RepeatedContract a) []) => a.hex == "A"
        _ => False)
  , ("a committed Migrating reads as itself, and only a retry or a rollback leaves it",
      case readInstallation "migrating" ["A", "C"] of
        Right row => case (decide row.state Fence, decide row.state Apply, decide row.state Retry, decide row.state Rollback) of
          (Left AlreadyMigrating, Left MigrationPending, Right (), Right ()) => True
          _ => False
        Left _ => False)
  , ("a ready installation is neither retried nor rolled back, and a state no statement writes is refused",
      (case (decide Ready Rollback, decide Ready Retry) of { (Left NotMigrating, Left NotMigrating) => True; _ => False }) &&
      (case readInstallation "half" ["A"] of { Left (UnknownState "half") => True; _ => False }) &&
      (case readInstallation "ready" [] of { Left AcceptsNothing => True; _ => False }))
  , ("diagnose names a contract no generation holds NotInstalled, never a judgment it cannot make",
      any (\l => isInfixOf "\tdiagnose\t" l && isInfixOf "NotInstalled" l && not (isInfixOf "Incompatible" l)) fns)
  , ("the fence and the lease refuse with the fence's code, the transition with its own",
      length (filter (isInfixOf "\tGZ001\tgrizzle__fence\t") fns) == 2 && length (filter (isInfixOf "\tGZ002\t") fns) == 1)
  , ("lease_binding writes its lease before its guard reads, so a lease contending with a migration is checked after its COMMIT",
      case (leaseBinding r).body of { WriteFenced FenceRefused _ _ => True; _ => False }
        && any (\l => isInfixOf "\tlease_binding\t" l && isInfixOf "INSERT INTO" l && isInfixOf "ON CONFLICT" l) fns)
  , ("the fence reads only, and the transition moves the row from its source state or raises",
      (case (fence r).body of { Fenced FenceRefused _ => True; _ => False })
        && (case (transition r).body of { Moved TransitionRefused _ => True; _ => False }))
  , ("every move leaves or reaches ready: migrating to migrating is no edge",
      all (\m => case moveStates m of { (Migrating, Migrating) => False; _ => True }) [Fence, Apply, Retry, Rollback])
  , ("a login's CONNECT is granted and revoked by name on the database the statement runs in, through a DO block that first refuses an installer without the grant option",
      isInfixOf "has_database_privilege(pg_catalog.current_database(), ''CONNECT WITH GRANT OPTION'') THEN RAISE insufficient_privilege" tables
        && isInfixOf "format(E''GRANT CONNECT ON DATABASE %I TO %I'', pg_catalog.current_database(), E''l__Shop__web'')" tables
        && isInfixOf "format(E''REVOKE CONNECT ON DATABASE %I FROM %I'', pg_catalog.current_database(), E''l__Shop__web'')" (printDrop {lockEv = Ev} (connectGrant r)))
  , ("the internals handshake() answers the recorded advice mode alone: a definer cannot read the session's settings",
      any (\l => isInfixOf "\thandshake\t" l && isInfixOf "TABLE (recorded text)" l) fns)
  , ("the handshake statement reads every fact as the calling session, in the order packages/run reads, from one list",
      let h = stmtText (handshakeStmt r) in
      isInfixOf "current_setting(E'plan_cache_mode')" h && isInfixOf "AS recorded" h && isInfixOf "AS stash" h
        && map name (stmtColumns (handshakeStmt r)) == map handshakeText (forget allHandshakeFacts)) ]
  where
    c : String -> Contract
    c = MkContract
    lease : String -> String -> LeaseRow
    lease d k = MkLeaseRow (MkDeployment d) (MkContract k)
    gens : List GenerationRow
    gens = [MkGenerationRow (c "A") "1_init" 0, MkGenerationRow (c "C") "2_restamp" 1, MkGenerationRow (c "R") "3_rollback" 2]

-- Everything `sql <root>` prints, one line each.
printed : RootName -> List String
printed q = ddl q ++ ["-- statements", lockLine q, "revokeConnect\t\t" ++ printDrop {lockEv = Ev} (connectGrant q), "handshake\t\t" ++ stmtText (handshakeStmt q)] ++ map fnLine (loginFunctions q ++ migrateFunctions q) ++ map stmtLine (statements q)

goldenPath : String
goldenPath = "golden/admin.Shop.sql"

covering
main : IO ()
main = case userName "Shop" of
  IsUserName r => do
    args <- getArgs
    case drop 1 args of
      ["sql", root] => case userName root of
        IsUserName q => traverse_ putStrLn (printed q)
        _ => exitFailure
      [] => do
        Right golden <- readFile goldenPath
          | Left _ => do putStrLn ("FAILED: " ++ goldenPath ++ " is unreadable (run from compiler/ddl/test)"); exitFailure
        let fresh = unlines (printed r)
        let all = checks r ++ [("golden/admin.Shop.sql is exactly what `sql Shop` prints (regenerate: build/exec/grizzle-ddl-admin sql Shop > golden/admin.Shop.sql)", golden == fresh)]
        case filter (not . snd) all of
          [] => putStrLn ("grizzle-ddl-admin: every check holds (" ++ show (length all) ++ ")")
          fs => do traverse_ (\c => putStrLn ("FAILED: " ++ fst c)) fs; exitFailure
      _ => exitFailure
  _ => exitFailure
