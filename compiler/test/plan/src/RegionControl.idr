||| Compile-fail control for bug class B23 (PARTIAL-ICE: an internal error a user's program reaches): a rule of no atom
||| was made a join problem of no relation, which the enumerator has no plan of (dphyp's frontier is empty: the
||| planner's internal error "the planner failed a read", on QTI's floorWrite and mediaSupersedeWrite). A join problem
||| is built only of a region of at least one relation (Plan.Rel's finishRegion takes `JoinRegion ip fv (S w)`), and a
||| rule of no atom (alone, beside its existence tests, or a union's arm) is Plan.Node's ConstRow, so the buggy program
||| is not one. The block must fail to type-check
||| with the error it names, beside its control, the same program over a region of one relation, which elaborates; the
||| Idris gate builds this module.
module RegionControl

import Data.Vect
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
import Grizzle.Plan.Select
import Grizzle.Plan.Rel
import Grizzle.Logical.Rel
import Grizzle.Logical.Expr

%default total

-- ---------------------------------------------------------------------------------------------------------------
-- Fixtures: a write's captured delta (one relation), and a region over it or over nothing.

public export
NoIndexes : {0 s : CheckedSchema} -> IndexPlan s
NoIndexes = MkIndexPlan []

public export
Column : SqlIdent
Column = spell (Alias 0)

public export
Out : (Heading r)
Out = MkHeading [] Refl

public export
Delta : {0 s : CheckedSchema} -> RegionRel {r} (NoIndexes {s}) 0 1
Delta = MkRegionRel (ArrayRows (MkOccId 0) (MkRowsSpell OfConstants (\_, a, _ => Done (FromCte a a)))) (MkHeading [] Refl) []
          (MkNonEmpty (MkAccess ValuesScan noRels NeedsEquality (atMost 1) [] NoPin) [])

||| A region of `n` relations, its output Out, no edge, predicate or wanted order.
public export
Over : {0 s : CheckedSchema} -> Vect n (RegionRel {r} (NoIndexes {s}) 0 n) -> JoinRegion {r} (NoIndexes {s}) 0 n
Over rels = MkJoinRegion Out (\_, _ => atMost 1) rels [] [] [] [] [] AllRows BagRows

-- ---------------------------------------------------------------------------------------------------------------
-- A join problem is built only of a region of at least one relation.

||| The term a region here stands for: a rule of no atom, whose rows are a bag.
NoAtom : (SomeRel r)
NoAtom = MkSomeRel [] [] (MkHeading [] Refl) (mkJoin (MkHeading [] Refl) AtomsNil [] ProjNil BagHead)

||| A region of one relation is a join problem.
oneRelation : {0 s : CheckedSchema} -> Either PlanRefusal (Prepared {r} (NoIndexes {s}) Out)
oneRelation = finishRegion {q = NoAtom} DefaultSeeding (Over [Delta]) (MkRegionSql [] []) (MkPlanName 0) RowsMayRepeat Lin

||| A rule of no atom is an arm of its own kind, a row (Plan.Select's RowBody), never a problem.
rowArm : {0 s : CheckedSchema} -> ArmInput {r} (NoIndexes {s}) Out
rowArm = MkArmInput (MkPlanName 0) (RowBody (MkConstRow (MkRegionSql [] []) [] [] AllRows NoPin))

-- bug B23 (control oneRelation): a rule of no atom made a join problem of no relation, which the enumerator has no plan of, so the planner's internal error reached the author ("the planner failed a read")
failing "Mismatch between: 0 and S ?w."
  noRelation : {0 s : CheckedSchema} -> Either PlanRefusal (Prepared {r} (NoIndexes {s}) Out)
  noRelation = finishRegion {q = NoAtom} DefaultSeeding (Over {n = 0} Data.Vect.Nil) (MkRegionSql [] []) (MkPlanName 0) RowsMayRepeat Lin
