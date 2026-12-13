module Grizzle.Lower.Load

-- A load: the client COPYs each relation parameter's rows into its installed staging table (Ddl.Staging), then calls
-- the program's apply function `a_…` once, in the same transaction. The apply runs the program's changes as set-wise
-- statements reading the staging rows of this transaction (Lower.Input's ViaStaging, planned as the staged source,
-- an index seek on `__xact`), then deletes those rows, so a staging table holds no row past its transaction. The
-- apply is a write function in every other respect (Lower.Write.functionsFor: lock statement, one per principal).
-- Refused by name: scalar parameters, read-backs, and every change form Lower.Change refuses.

import Data.List
import Data.List1
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Name
import Grizzle.Scalar.Sql
import Grizzle.Sql.Ast
import Grizzle.Sql.Advice
import Grizzle.Sql.PlPgSql
import Grizzle.Program
import Grizzle.Logical.Write
import Grizzle.Logical.Sql
import Grizzle.Check.Schema
import Grizzle.Ddl.Object
import Grizzle.Ddl.Role
import Grizzle.Ddl.Staging
import Grizzle.Analysis.Catalogue
import Grizzle.Analysis.Robust
import Grizzle.Analysis.LockId
import Grizzle.Analysis.Storage
import Grizzle.Analysis.Storage.Decide
import Grizzle.Access.Endpoint
import Grizzle.Lower.Input
import Grizzle.Lower.Change
import Grizzle.Lower.Write

%default total

-- One relation parameter's staging table: its object, its COPY entry and how the apply reads it.
record Staged where
  constructor MkStaged
  laid : LaidRows
  copy : StagingTableCopy
  object : StagingTableObj

stageOne : CheckedSchema -> RootName -> DeclPath -> JsonPath -> SqlNames -> ParamSpec -> Outcome Staged
stageOne _ _ _ at _ (ScalarParam name _) = faultOutcome at (Unsupported ("a scalar parameter of a load (" ++ name ++ ")"))
stageOne cs root path at names (RowsParam name h) =
  andThen (stagingTable cs root path h) $ \(t, obj) =>
    -- stagingColumns lists exactly the heading's attributes, in its order.
    case zip (neToList (stagingColumns obj)) (map (sqlTypeOf names . attributeTy) (attributes h)) of
      [] => faultOutcome at (Broken ("a staging table of no column for " ++ name))
      (c :: cs') => if length cs' + 1 == length (attributes h)
        then Done (MkStaged (MkLaidRows name h (ViaStaging t (stagingXactIndex obj))) (MkStagingTableCopy t (c ::: cs')) obj)
        else faultOutcome at (Broken ("the staging table of " ++ name ++ " does not hold its heading's columns"))

-- `DELETE FROM st AS l_0 WHERE l_0.__xact = pg_current_xact_id()`: this transaction's staging rows, once applied.
clearStaging : QualIdent -> PlStmt
clearStaging t =
  let a = spell (LowerAlias 0) in
  PlRun noAdvice (BodyDelete (MkDeleteStmt [] t a []
    (DmlWhereExpr (EBinOp OpEq (ECol a (spell (Fixed XactColumn))) (EFnCall (Catalog FnPgCurrentXactId) [])))
    NoRowsReturned)) NoCapture

||| A load: its staging tables and their COPY entries, its apply functions, and each change's footprint.
export
lowerLoad : WriteContext -> CheckedSchema -> {cat : Catalogue} -> (rp : RobustPlan cat) -> AccessProofs -> DdlRoles
         -> (w : WriteIR) -> {0 d : Digest}
         -> Outcome (Program w.path d CapLoad, List (DbObject (InstallationLocks rp)), List Footprint)
lowerLoad ctx cs rp proofs roles w =
  case (w.mode, w.readBacks, w.params) of
    (CallMode, _, _) => Internal (MkIce "Lower.Load: a call reached the load's lowering")
    (LoadMode, _ :: _, _) => faultOutcome w.at (Unsupported "a load's read-back")
    (LoadMode, [], []) => faultOutcome w.at (Unsupported "a load of no relation parameter")
    (LoadMode, [], p :: ps) =>
      andThen (gatherAll (stageOne cs ctx.root w.path w.at ctx.catalogue.sqlNames) (p :: ps)) $ \staged =>
      either (faultOutcome w.at) Done $ do
        case maintenanceOf ctx.storage w.path of
          [] => Right ()
          _ => Left (Unsupported "a load maintaining a stored relation")
        let l = MkLaid (map (.laid) staged)
        stmts <- lowerChanges (MkWriteEnv w.path ctx.demands ctx.planned ctx.catalogue l ctx.indexIdent) (writeChanges w)
        let clears = map (\s => clearStaging s.copy.table) staged
        (calls, objs) <- functionsFor ctx ApplyFunction rp proofs roles w l (map (.statement) stmts ++ clears)
        copies <- case map (.copy) staged of
          [] => Left (Broken "a load staged no relation parameter")
          (c :: cs') => Right (c ::: cs')
        Right ( LoadProgram (metaOf ctx w calls) copies calls []
              , map (DbStagingTable . (.object)) staged ++ objs
              , map (.footprint) stmts )
