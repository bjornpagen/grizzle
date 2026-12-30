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
import Grizzle.Migrate.AdminFunctions
import Grizzle.Check.Catalogue
import Grizzle.Roster
import Grizzle.Schema.Env
import Grizzle.Ddl.Objects
import Grizzle.Ddl.Outcomes
import Data.List1
import Data.Vect

%default total

||| A history statement as the runtime's Statement: its content name, typed text, advice, parameter and column types.
prepared : AdminStmt -> Json
prepared (MkAdminStmt ps q cs {internalsOnly}) = statementJson (preparedStmt {ev = NoBodies} q (Internal internalsOnly) ps cs)

||| The lock as the runtime's UtilityStatement: run as itself, never prepared.
utility : UtilityStmt -> Json
utility u = JObject [("utility", JString (utilityText u))]

||| The v1 -> v2 format upgrade statements (compiler-printed from the exact v2 DDL ASTs) for `root`, plus the v1
||| install/generation statements used only when applying committed v1-drafted folders before the format upgrade.
formatUpgradeJson : RootName -> Json
formatUpgradeJson r =
  let u = formatUpgradeSql r
      sqlList = \ss => JArray (map (\s => JObject [("utility", JString s)]) ss) in
  JObject
    [ ("formatVersion", JInt internalsFormatVersion)
    , ("formatDigest", JString internalsFormatV2Hex)
    , ("v1Lock", utility (v1HistoryLock r))
    , ("installationLock", utility (installationExclusiveLock r))
    , ("v1Install", prepared (v1HistoryInstall r))
    , ("v1Generation", prepared (v1HistoryGeneration r))
    , ("v1Installation", prepared (v1HistoryInstallation r))
    , ("v1Generations", prepared (v1HistoryGenerations r))
    , ("ddlBeforeUpdate", sqlList u.ddlBeforeUpdate)
    , ("updateRow", sqlList u.updateRow)
    , ("ddlAfterUpdate", sqlList u.ddlAfterUpdate)
    , ("ddlPhase2", sqlList u.ddlPhase2)
    , ("functionsOff", sqlList u.functionsOff)
    , ("functionsOn", sqlList u.functionsOn)
    , ("invokerFunctions", sqlList u.invokerFunctions) ]

||| `grizzle migrate`'s statements (packages/run's AdminHistory), each by its verb.
export
historyJson : RootName -> List1 SqlIdent -> List Extension -> (migrationLocks : Nat) -> Json
historyJson r own es locks = JObject
  [ ("migrationLocks", JInt (natToInteger locks))
  , ("lockCapacity", prepared historyLockCapacity)
  , ("extensionsAbsent", prepared (historyExtensionsAbsent es))
  , ("installer", prepared historyInstaller)
  , ("unadministered", prepared historyUnadministered)
  , ("largeObjects", prepared historyLargeObjects)
  , ("ownerForeign", prepared (historyOwnerForeign own))
  , ("lock", utility (historyLock r))
  , ("retirement", JObject [("lock", utility (historyRetirementLock r))])
  , ("applied", prepared (historyApplied r))
  , ("receipt", prepared (historyReceipt r))
  , ("install", prepared (historyInstall r))
  , ("fence", prepared (historyFence r))
  , ("rollback", prepared (historyRollback r))
  , ("serveFromReady", prepared (historyServeFromReady r))
  , ("serveRetry", prepared (historyServeRetry r))
  , ("advanceStaging", prepared (historyAdvanceStaging r))
  , ("enterApplying", prepared (historyEnterApplying r))
  , ("advanceApplying", prepared (historyAdvanceApplying r))
  , ("finishApplying", prepared (historyFinishApplying r))
  , ("adviceMode", prepared (historyAdviceMode r))
  , ("withdraw", prepared (historyWithdraw r))
  , ("accept", prepared (historyAccept r))
  , ("contract", prepared (historyContract r))
  , ("member", prepared (historyMember r))
  , ("generation", prepared (historyGeneration r))
  , ("live", prepared (historyLive r))
  , ("drain", prepared (historyDrain r))
  , ("connectGrantable", prepared historyConnectGrantable)
  , ("installation", prepared (historyInstallation r))
  , ("accepted", prepared (historyAccepted r))
  , ("generations", prepared (historyGenerations r))
  , ("members", prepared (historyMembers r))
  , ("formatUpgrade", formatUpgradeJson r) ]

||| The admin module's data: its format and version, the installation's root and internals schema, its position in the
||| bundle's one apply order (Migrate.Coordinated.applyOrder: `grizzle migrate` applies the installations' folders in
||| it, publishers before readers, in the one transaction), and its history.
export
adminJson : RootName -> Nat -> List1 SqlIdent -> List Extension -> Nat -> Json
adminJson r position own es locks = JObject
  [ ("format", JString "grizzle.admin")
  , ("version", JInt 4)
  , ("root", JString (identNameText r))
  , ("internals", JString (identText (spell (InternalsSchema r))))
  , ("position", JInt (cast position))
  , ("history", historyJson r own es locks) ]

||| The schemas the installation owns: each layer's, its internals', its reader's, and its published and imports schemas
||| (Ddl.Published's, named for its root alone, so no other installation's). The owner fence (historyOwnerForeign)
||| refuses a migrating role that owns any schema outside the installations it migrates together.
export
ownSchemas : CheckedSchema -> Outcome (List1 SqlIdent)
ownSchemas s =
  let e = envOf s
      r = schemaRoot e in
  mapOutcome (\layers => spell (InternalsSchema r) ::: spell (ReaderSchema r) :: spell (PublishedSchema r) :: spell (ImportsSchema r) :: nubSql [] layers)
    (traverseO (\d => Done (spell (UserSchema (pgSchemaOf e d))))
               (declarations e KLayer))
  where
    nubSql : List SqlIdent -> List SqlIdent -> List SqlIdent
    nubSql _ [] = []
    nubSql seen (x :: xs) = if elem x seen then nubSql seen xs else x :: nubSql (x :: seen) xs

||| `admin/<root>.ts`: the runtime's import and `export const admin: R.Admin = R.frozen({...})`.
export
adminModule : RootName -> Nat -> List1 SqlIdent -> List Extension -> Nat -> TsModule
adminModule r n own es locks =
  MkTsModule [DImport Runtime, DConst (tsNameLit "admin") (TRun TyAdmin Nil) (frozen (jsonExpr (adminJson r n own es locks)))]

||| The admin module's text, as `grizzle generate` writes it.
export
adminText : RootName -> Nat -> List1 SqlIdent -> List Extension -> Nat -> String
adminText r n own es locks = printTs Ts (adminModule r n own es locks)
