||| Compile-fail controls for bug class B09 (UNCOVERED-READ: a keyed read without a covering index): a plan's scan of a
||| table names its index as an element of the statement's index plan and is typed by the relation it reads, so a scan
||| of an index outside the plan, a table read by anything but its own index seek, and a planned seek minted outside
||| Analysis.Index are not programs. Each block must fail to type-check with the error it names, beside its control,
||| the same program without the bug, which elaborates; the Idris gate builds this module.
module SeekControl

import Data.List
import Data.List.Elem
import Data.List1
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Analysis.Cover
import Grizzle.Types
import Grizzle.Name
import Grizzle.Refusal
import Grizzle.Sql.Ast
import Grizzle.Analysis.Index
import Grizzle.Plan.Node
import Grizzle.Logical.Scan

%default total

-- ---------------------------------------------------------------------------------------------------------------
-- Fixtures: two tables' key indexes; an index plan holding only the first.

public export
TableA : QualName
TableA = MkQualName (MkSchemaName "t") "a"

public export
TableB : QualName
TableB = MkQualName (MkSchemaName "t") "b"

public export
IndexA : Index
IndexA = MkIndex TableA (MkNonEmpty 0 []) KeyIndex

public export
IndexB : Index
IndexB = MkIndex TableB (MkNonEmpty 0 []) KeyIndex

public export
PlanA : IndexPlan
PlanA = MkIndexPlan [IndexA]

public export
SpelledA : QualIdent
SpelledA = MkQualIdent (spell (SubplanName 0)) (spell (Alias 0))

-- ---------------------------------------------------------------------------------------------------------------
-- An index scan's index is an element of the statement's index plan.

||| The plan's own index, by its position in the plan.
memberOfPlan : Elem IndexA (indexes PlanA)
memberOfPlan = Here

-- bug B09 (control memberOfPlan): a scan seeks an index the installation's index plan does not hold, so the DDL never creates it
failing "Mismatch between: \"a\" and \"b\"."
  memberOutsidePlan : Elem IndexB (indexes PlanA)
  memberOutsidePlan = Here

-- ---------------------------------------------------------------------------------------------------------------
-- A scan is typed by the relation it reads: a table is read only by an index seek of its own.

||| A relation parameter's rows read by a values scan.
valuesOfParameter : {rows : RowsSpell} -> ScanFor PlanA (ParamArrays (MkOccId 0) rows)
valuesOfParameter = ValuesScan

-- bug B09 (control valuesOfParameter): a table read with no index seek (a values scan standing for a sequential scan)
failing "Mismatch between: ParamArrays ?occurrence ?rows and TableRel (MkOccId 0) TableA SpelledA."
  tableReadByValues : ScanFor PlanA (TableRel (MkOccId 0) TableA SpelledA)
  tableReadByValues = ValuesScan

-- ---------------------------------------------------------------------------------------------------------------
-- A planned seek is minted only by Analysis.Index's planner, which covers every demand it is given.

||| One walk of table a's key index, planned.
plannedA : Outcome (Planned [MkSeekDemand TableA [] [] TargetRow (MkDeclPath DeclSchema TableA) []])
plannedA = planIndexes [IndexA] (MkDependencies emptyMap []) [MkSeekDemand TableA [] [] TargetRow (MkDeclPath DeclSchema TableA) []]

-- bug B09 (control plannedA): a seek stated by hand, naming an index no planner chose for its demand
failing "MkPlannedSeek"
  forgedSeek : PlannedSeek PlanA (MkSeekDemand TableB [] [] TargetRow (MkDeclPath DeclSchema TableB) [])
  forgedSeek = MkPlannedSeek IndexA Here ExactPrefix 0

-- ---------------------------------------------------------------------------------------------------------------
-- Keyed restriction: a table seek binding no column (a read of every row) is planned only with its program's declared
-- scan. The bound: a seek binding a key or an index prefix reads O(log n + rows returned); a walk reads all n.

||| Table a probed by its key column, and table a walked, binding nothing.
public export
KeyedDemand : SeekDemand
KeyedDemand = MkSeekDemand TableA [0] [] TargetRow (MkDeclPath DeclSchema TableA) []

public export
WalkDemand : SeekDemand
WalkDemand = MkSeekDemand TableA [] [] TargetRow (MkDeclPath DeclSchema TableA) []

||| A seek binding table a's key column is restricted by it.
keyedRestricted : Restricted KeyedDemand
keyedRestricted = BindsColumn Refl

-- bug B09 (control keyedRestricted): an undeclared whole-table read, its walk claiming a bound column it lacks
failing "Mismatch between: False and True."
  walkRestricted : Restricted WalkDemand
  walkRestricted = BindsColumn Refl

-- bug B09 (control keyedRestricted): a whole-table read whose scan declaration the plan forges, not its program's
failing "Name Grizzle.Logical.Scan.IsDeclared is private."
  forgedScan : Restricted WalkDemand
  forgedScan = DeclaredWhole IsDeclared
