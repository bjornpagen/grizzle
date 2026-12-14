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
import Grizzle.Emit.TsAst
import Grizzle.Emit.Runtime
import Grizzle.Emit.Contract
import Grizzle.Emit.Codecs
import Grizzle.Migrate.Admin
import Grizzle.Check.Catalogue
import Grizzle.Ddl.Objects
import Grizzle.Ddl.Outcomes
import Data.List1
import Data.Vect

%default total

||| A history statement as the runtime's Statement: its content name, typed text, advice, parameter and column types.
prepared : AdminStmt -> Json
prepared (MkAdminStmt ps q cs) = statementJson (preparedStmt q noAdvice ps cs)

||| The lock as the runtime's UtilityStatement: run as itself, never prepared.
utility : UtilityStmt -> Json
utility u = JObject [("utility", JString (utilityText u))]

||| `grizzle migrate`'s statements (packages/run's AdminHistory), each by its verb.
export
historyJson : RootName -> List1 SqlIdent -> List Extension -> Json
historyJson r own es = JObject
  [ ("extensionsAbsent", prepared (historyExtensionsAbsent es))
  , ("installer", prepared historyInstaller)
  , ("unadministered", prepared historyUnadministered)
  , ("largeObjects", prepared historyLargeObjects)
  , ("unlinkLargeObjects", utility historyUnlinkLargeObjects)
  , ("ownerForeign", prepared (historyOwnerForeign own))
  , ("lock", utility (historyLock r))
  , ("applied", prepared (historyApplied r))
  , ("receipt", prepared (historyReceipt r))
  , ("install", prepared (historyInstall r))
  , ("fence", prepared (historyFence r))
  , ("rollback", prepared (historyRollback r))
  , ("serveFromReady", prepared (historyServeFromReady r))
  , ("serveRetry", prepared (historyServeRetry r))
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
  , ("members", prepared (historyMembers r)) ]

||| The admin module's data: its format and version, the installation's root and internals schema, and its history.
export
adminJson : RootName -> List1 SqlIdent -> List Extension -> Json
adminJson r own es = JObject
  [ ("format", JString "grizzle.admin")
  , ("version", JInt 1)
  , ("root", JString (userNameText r))
  , ("internals", JString (identText (spell (InternalsSchema r))))
  , ("history", historyJson r own es) ]

||| The schemas the installation owns: each layer's, its internals' and its reader's. The owner fence
||| (historyOwnerForeign) refuses a migrating role that owns any other.
export
ownSchemas : CheckedSchema -> Outcome (List1 SqlIdent)
ownSchemas s =
  let r = schemaRoot s in
  mapOutcome (\layers => spell (InternalsSchema r) ::: spell (ReaderSchema r) :: layers)
    (traverseO (\d => mapOutcome (spell . UserSchema) (userAt (declAt d ++ [AtKey "name"]) (declName d).name))
               (declarations s DeclSchema))

||| `admin/<root>.ts`: the runtime's import and `export const admin: R.Admin = R.frozen({...})`.
export
adminModule : RootName -> List1 SqlIdent -> List Extension -> TsModule
adminModule r own es = MkTsModule [DImport Runtime, DConst (tsNameLit "admin") (TRun TyAdmin Nil) (frozen (jsonExpr (adminJson r own es)))]

||| The admin module's text, as `grizzle generate` writes it.
export
adminText : RootName -> List1 SqlIdent -> List Extension -> String
adminText r own es = printTs Ts (adminModule r own es)
