||| Compile-fail control for bug class B08 (SCOPE: a reference bound at the wrong level), its planner instance: grizzle
||| 9a61a3e6 printed a materialized fence's select list over its whole region, so `q__16`'s select list named
||| `g__14."at"`, a relation its FROM read only inside NOT EXISTS, and qti-pie's write failed at its call with PostgreSQL's
||| 42P01 "missing FROM-clause entry for table g__14". Plan.Project prints a column only through a relation of the
||| printed FROM's scope, its membership proved (colExpr's `Member sc.inScope`), and a scope holds what `scopeOf` the
||| plan printed gives: an antijoin's outer side alone, its inner side a scope of its own inside the NOT EXISTS. So the
||| buggy program, a column of the antijoin's inner relation named beside the FROM the antijoin stands in, does not
||| type-check. The block must fail with the error it names, beside its control, the outer relation's column in the same
||| scope, which elaborates; the Idris gate builds this module.
module ScopeControl

import Data.List.Elem
import Data.Vect
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Roster
import Grizzle.Name
import Grizzle.Refusal
import Grizzle.Logical.Sql
import Grizzle.Sql.Ast
import Grizzle.Analysis.Index
import Grizzle.Check.Schema
import Grizzle.Analysis.Bounds
import Grizzle.Plan.Node
import Grizzle.Plan.Project

%default total

-- ---------------------------------------------------------------------------------------------------------------
-- Fixtures: two relations, the second the first's antijoin.

public export
NoIndexes : {0 s : CheckedSchema} -> IndexPlan s
NoIndexes = MkIndexPlan []

public export
Column : SqlIdent
Column = spell (Alias 0)

public export
NoOut : (Heading r)
NoOut = MkHeading [] Refl

||| Constant rows read as occurrence `o`, one column.
public export
Rows : {0 s : CheckedSchema} -> {n : Nat} -> OccId -> RegionRel {r} (NoIndexes {s}) 0 n
Rows o = MkRegionRel (ArrayRows o (MkRowsSpell OfConstants (\_, a, _ => Done (FromCte a a)))) (MkHeading [] Refl) [(o, Column)]
           (MkNonEmpty (MkAccess ValuesScan noRels NeedsEquality (atMost 1) [] NoPin) [])

||| g_0 and g_1, neither joined to the other but by the plan.
public export
Two : {0 s : CheckedSchema} -> JoinRegion {r} (NoIndexes {s}) 0 2
Two = MkJoinRegion NoOut (\_, _ => atMost 1) [Rows (MkOccId 0), Rows (MkOccId 1)] [] [] [] [] [] AllRows BagRows

||| `g_0 WHERE NOT EXISTS (SELECT 1 FROM g_1 ...)`: an antijoin, g_1 its inner side.
public export
Anti : {0 s : CheckedSchema} -> JoinPlan {r} (Two {s})
Anti = Join NestedLoopPlain ShapeAnti [] (Scan FZ FirstAccess) (Scan (FS FZ) FirstAccess)

||| The outer relation's column, named where the FROM the antijoin stands in is printed: g_0 is in its scope.
outerColumn : {0 r : Roster} -> {0 s : CheckedSchema} -> Either ProjectionFault (SqlExpr 0 NotNull)
outerColumn = colExpr (scopeAt (Two {r} {s}) (Anti {r} {s})) (MkMember FZ Here) (MkOccId 0) Column

-- bug B08 (control outerColumn): an antijoin's inner relation named beside the FROM its NOT EXISTS stands in (9a61a3e6's q__16 select list naming g__14, 42P01 at the call)
failing "Mismatch between: FZ and FS FZ."
  innerColumn : {0 r : Roster} -> {0 s : CheckedSchema} -> Either ProjectionFault (SqlExpr 0 NotNull)
  innerColumn = colExpr (scopeAt (Two {r} {s}) (Anti {r} {s})) (MkMember (FS FZ) Here) (MkOccId 1) Column
