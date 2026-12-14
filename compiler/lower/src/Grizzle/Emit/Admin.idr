||| An installation's admin module, `admin/<root>.ts`: its one export `admin` (packages/run's Admin), the statements the
||| deploy verbs run over the installation's internals, every one the engine's (Grizzle.Migrate.Admin), none written by
||| hand. A prepared statement is a SqlBody printed with its parameters cast to their types and named by its content,
||| exactly as a login's statements are (Program.preparedStmt, Emit.Contract.statementJson); the lock is a utility
||| statement, its text alone, since PostgreSQL cannot PREPARE it. The module states only the verbs the engine
||| implements: `grizzle migrate`'s history.
module Grizzle.Emit.Admin

import Grizzle.Name
import Grizzle.Refusal
import Grizzle.Json
import Grizzle.Types
import Grizzle.Program
import Grizzle.Sql.Ast
import Grizzle.Sql.Print
import Grizzle.Sql.Advice
import Grizzle.Sql.PlPgSql
import Grizzle.Emit.TsAst
import Grizzle.Emit.Runtime
import Grizzle.Emit.Contract
import Grizzle.Emit.Codecs
import Grizzle.Migrate.Admin
import Grizzle.Check.Catalogue
import Grizzle.Roster
import Grizzle.Schema.Env
import Grizzle.Ddl.Objects
import Grizzle.Ddl.Outcomes
import Data.List1
import Data.Vect

%default total

||| A history statement as the runtime's Statement: its content name, typed text, advice, parameter and column types.
prepared : RootName -> AdminStmt -> Outcome Json
prepared r (MkAdminStmt ps q cs) =
  mapOutcome (\a => statementJson (preparedStmt {ev = NoBodies} q a ps cs)) (internalAdvice InEmitCodecs r q)

||| The lock as the runtime's UtilityStatement: run as itself, never prepared.
utility : UtilityStmt -> Json
utility (MkUtilityStmt q) = JObject [("utility", JString (printSql q))]

||| `grizzle migrate`'s statements (packages/run's AdminHistory), each by its verb.
export
historyJson : RootName -> List1 SqlIdent -> List Extension -> Outcome Json
historyJson r own es = mapOutcome JObject $ traverseO (\(k, j) => mapOutcome (\v => (k, v)) j)
  [ ("extensionsAbsent", prepared r (historyExtensionsAbsent es))
  , ("ownerForeign", prepared r (historyOwnerForeign own))
  , ("lock", Done (utility (historyLock r)))
  , ("applied", prepared r (historyApplied r))
  , ("receipt", prepared r (historyReceipt r))
  , ("install", prepared r (historyInstall r))
  , ("fence", prepared r (historyFence r))
  , ("rollback", prepared r (historyRollback r))
  , ("serveFromReady", prepared r (historyServeFromReady r))
  , ("serveRetry", prepared r (historyServeRetry r))
  , ("adviceMode", prepared r (historyAdviceMode r))
  , ("withdraw", prepared r (historyWithdraw r))
  , ("accept", prepared r (historyAccept r))
  , ("contract", prepared r (historyContract r))
  , ("member", prepared r (historyMember r))
  , ("generation", prepared r (historyGeneration r))
  , ("live", prepared r (historyLive r))
  , ("drain", prepared r (historyDrain r))
  , ("connectGrantable", prepared r historyConnectGrantable)
  , ("installation", prepared r (historyInstallation r))
  , ("accepted", prepared r (historyAccepted r))
  , ("generations", prepared r (historyGenerations r))
  , ("members", prepared r (historyMembers r)) ]

||| The admin module's data: its format and version, the installation's root and internals schema, the installations it
||| reads from (its publishers, whose folders `grizzle migrate` applies before its own in the one transaction), and its
||| history.
export
adminJson : RootName -> List RootName -> List1 SqlIdent -> List Extension -> Outcome Json
adminJson r publishers own es = mapOutcome (\h => JObject
  [ ("format", JString "grizzle.admin")
  , ("version", JInt 2)
  , ("root", JString (userNameText r))
  , ("internals", JString (identText (spell (InternalsSchema r))))
  , ("publishers", JArray (map (JString . userNameText) publishers))
  , ("history", h) ]) (historyJson r own es)

||| The schemas the installation owns: each layer's, its internals', its reader's, and its published and imports schemas
||| (Ddl.Published's, named for its root alone, so no other installation's). The owner fence (historyOwnerForeign)
||| refuses a migrating role that owns any schema outside the installations it migrates together.
export
ownSchemas : CheckedSchema -> Outcome (List1 SqlIdent)
ownSchemas s =
  let e = envOf s
      r = schemaRoot e in
  mapOutcome (\layers => spell (InternalsSchema r) ::: spell (ReaderSchema r) :: spell (PublishedSchema r) :: spell (ImportsSchema r) :: layers)
    (traverseO (\d => mapOutcome (spell . UserSchema) (userAt (declAt e d ++ [AtKey "name"]) (declName e d).name))
               (declarations e KLayer))

||| `admin/<root>.ts`: the runtime's import and `export const admin: R.Admin = R.frozen({...})`.
export
adminModule : RootName -> List RootName -> List1 SqlIdent -> List Extension -> Outcome TsModule
adminModule r ps own es =
  mapOutcome (\j => MkTsModule [DImport Runtime, DConst (tsNameLit "admin") (TRun TyAdmin Nil) (frozen (jsonExpr j))]) (adminJson r ps own es)

||| The admin module's text, as `grizzle generate` writes it.
export
adminText : RootName -> List RootName -> List1 SqlIdent -> List Extension -> Outcome String
adminText r ps own es = mapOutcome (printTs Ts) (adminModule r ps own es)
