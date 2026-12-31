||| Compile-fail controls for bug class B10 (PLAN-FREEDOM: a plan that leaves PostgreSQL to fix what its own plan
||| states wrongly): a region's plan states no sort above it only with the erased proof that its join plan delivers the
||| region's wanted order (Plan.Node's TopSort), so a plan claiming no sort over an order its scans do not deliver is
||| not a program. The block must fail to type-check with the error it names, beside its control, the same program
||| without the bug, which elaborates; the Idris gate builds this module.
module SortControl

import Data.Vect
import Data.List1
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Name
import Grizzle.Refusal
import Grizzle.Logical.Sql
import Grizzle.Sql.Ast
import Grizzle.Analysis.Index
import Grizzle.Check.Schema
import Grizzle.Analysis.Bounds
import Grizzle.Plan.Node
import Grizzle.Plan.Dml
import Grizzle.Plan.Statement
import Grizzle.Sql.Advice
import Grizzle.Analysis.Catalogue

%default total

-- ---------------------------------------------------------------------------------------------------------------
-- Fixtures: a region of one relation (a values list's rows, read by a values scan that delivers no order).

public export
NoIndexes : {0 s : CheckedSchema} -> IndexPlan s
NoIndexes = MkIndexPlan []

public export
Column : SqlIdent
Column = spell (Alias 0)

public export
Delta : {0 s : CheckedSchema} -> RegionRel {r} (NoIndexes {s}) 0 1
Delta = MkRegionRel (ArrayRows (MkOccId 0) (MkRowsSpell OfConstants (\_, a, _ => Done (FromCte a a)))) (MkHeading [] Refl) []
          (MkNonEmpty (MkAccess ValuesScan noRels NeedsEquality (atMost 1) [] NoPin) [])

||| The region over the delta, wanting `want`.
public export
Wanting : {0 s : CheckedSchema} -> List (SortKey 1) -> JoinRegion {r} (NoIndexes {s}) 0 1
Wanting want = MkJoinRegion (MkHeading [] Refl) (\_, _ => atMost 1) [Delta] [] [] [] []
                 want AllRows BagRows

||| A key of order over the delta's column.
public export
ByColumn : SortKey 1
ByColumn = MkSortKey (SortColumn (MkColRef FZ (MkOccId 0) Column)) SortAsc

-- ---------------------------------------------------------------------------------------------------------------
-- A plan states no sort only where its scans deliver the wanted order.

||| No order is wanted: the scan delivers it, and no sort runs.
unsortedUnwanted : {0 s : CheckedSchema} -> TopSort {r} (Wanting {s} []) (Scan FZ FirstAccess)
unsortedUnwanted = Unsorted Refl

-- bug B10 (control unsortedUnwanted): a plan states no sort above a scan that delivers no order while its statement wants one, so its contract claims an order the plan never makes
failing "Mismatch between: True and False."
  unsortedUndelivered : {0 s : CheckedSchema} -> TopSort {r} (Wanting {s} [ByColumn]) (Scan FZ FirstAccess)
  unsortedUndelivered = Unsorted Refl

-- ---------------------------------------------------------------------------------------------------------------
-- A statement leaves the planner only with the advice of the plan it was printed from.

||| A probe's statement from a SELECT its plan printed (Plan.Dml.projectSelect): its advice is that plan's.
advisedProbe : {0 s : CheckedSchema} -> PrintedSelect ar -> Stmt {r} (NoIndexes {s}) ar
advisedProbe p = MkStmt (BodySelect p.statement) p.advice p.advised [] [] zeroStmtCost

-- bug B10 (control advisedProbe): a statement prepared without the advice of its plan (here none at all), so PostgreSQL plans it freely
failing "Name Grizzle.Plan.Dml.FromItsPlan is private."
  unadvisedProbe : {0 s : CheckedSchema} -> SelectStmt ar -> Stmt {r} (NoIndexes {s}) ar
  unadvisedProbe st = MkStmt (BodySelect st) (MkAdvice []) FromItsPlan [] [] zeroStmtCost
