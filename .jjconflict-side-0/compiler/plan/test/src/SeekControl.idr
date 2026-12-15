||| Compile-fail controls for bug class B09 (UNCOVERED-READ: a keyed read without a covering index): a plan's scan of a
||| table names its index as an element of the statement's index plan and is typed by the relation it reads, so a scan
||| of an index outside the plan, a table read by anything but its own index seek, and a planned seek minted outside
||| Analysis.Index are not programs. Each block must fail to type-check with the error it names, beside its control,
||| the same program without the bug, which elaborates; the Idris gate builds this module.
module SeekControl

import Data.List.Elem
import Data.List1
import Data.List
import Grizzle.Logical.Scan
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Analysis.Cover
import Grizzle.Types
import Grizzle.Name
import Grizzle.Refusal
import Grizzle.Sql.Ast
import Grizzle.Check.Schema
import Grizzle.Schema.Env
import Grizzle.Analysis.Index
import Grizzle.Plan.Node

%default total

-- ---------------------------------------------------------------------------------------------------------------
-- Fixtures: two tables of a checked catalogue, each with a key index on one of its columns; an index plan holding
-- only the first.

public export
TableA : QualName
TableA = MkQualName (MkSchemaName "t") "a"

public export
SpelledA : QualIdent
SpelledA = MkQualIdent (spell (SubplanName 0)) (spell (Alias 0))

||| Relation a's key index on column ca.
public export
IndexA : {0 s : CheckedSchema} -> (a : Decl (envOf s) KRelation) -> Column s a -> Index s
IndexA a ca = MkIndex a (MkNonEmpty ca []) PrimaryKeyIndex

||| An index plan holding only relation a's key index.
public export
PlanA : {0 s : CheckedSchema} -> (a : Decl (envOf s) KRelation) -> Column s a -> IndexPlan s
PlanA a ca = MkIndexPlan [IndexA a ca]

-- ---------------------------------------------------------------------------------------------------------------
-- An index scan's index is an element of the statement's index plan.

||| The plan's own index, by its position in the plan.
memberOfPlan : {0 s : CheckedSchema} -> {a : Decl (envOf s) KRelation} -> {ca : Column s a}
            -> Elem (IndexA a ca) (indexes (PlanA a ca))
memberOfPlan = Here

-- bug B09 (control memberOfPlan): a scan seeks an index the installation's index plan does not hold, so the DDL never creates it
failing "Mismatch between: PrimaryKeyIndex and PlannedIndex [] []."
  memberOutsidePlan : {0 s : CheckedSchema} -> {a : Decl (envOf s) KRelation} -> {ca : Column s a}
                   -> Elem (MkIndex a (MkNonEmpty ca []) (PlannedIndex [] [])) (indexes (PlanA a ca))
  memberOutsidePlan = Here

-- ---------------------------------------------------------------------------------------------------------------
-- A scan is typed by the relation it reads: a table is read only by an index seek of its own.

||| A relation parameter's rows read by a values scan.
valuesOfParameter : {0 s : CheckedSchema} -> {a : Decl (envOf s) KRelation} -> {ca : Column s a} -> {rows : (RowsSpell r)}
                 -> ScanFor {r} (PlanA a ca) (ArrayRows (MkOccId 0) rows)
valuesOfParameter = ValuesScan

-- bug B09 (control valuesOfParameter): a table read with no index seek (a values scan standing for a sequential scan)
failing "Mismatch between: ArrayRows ?occurrence ?rows and TableRel (MkOccId 0) TableA SpelledA."
  tableReadByValues : {0 s : CheckedSchema} -> {a : Decl (envOf s) KRelation} -> {ca : Column s a}
                   -> ScanFor {r} (PlanA a ca) (TableRel (MkOccId 0) TableA SpelledA)
  tableReadByValues = ValuesScan

-- ---------------------------------------------------------------------------------------------------------------
-- A planned seek is minted only by Analysis.Index's planner, which covers every demand it is given.

||| One walk of a relation's key index, planned.
plannedA : (s : CheckedSchema) -> (a : Decl (envOf s) KRelation)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
        -> Outcome (Planned s [MkSeekDemand a [] NoRange [] TargetRow (MkDeclPath DeclSchema TableA) [] []])
plannedA s a = planIndexes s (MkDependencies emptyMap []) [MkSeekDemand a [] NoRange [] TargetRow (MkDeclPath DeclSchema TableA) [] []]
=======
        -> Outcome (Planned s [MkSeekDemand a [] NoRange [] TargetRow (MkDeclPath DeclSchema TableA) []])
plannedA s a = planIndexes s (MkDependencies emptyMap []) [MkSeekDemand a [] NoRange [] TargetRow (MkDeclPath DeclSchema TableA) []]
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
        -> Outcome (Planned s [MkSeekDemand a [] NoRange [] TargetRow (MkDeclPath DeclSchema TableA) []])
plannedA s a = planIndexes s (MkDependencies emptyMap []) [MkSeekDemand a [] NoRange [] TargetRow (MkDeclPath DeclSchema TableA) []]
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- bug B09 (control plannedA): a seek stated by hand, naming an index no planner chose for its demand
failing "MkPlannedSeek"
  forgedSeek : {0 s : CheckedSchema} -> {a, b : Decl (envOf s) KRelation} -> {ca : Column s a}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
            -> PlannedSeek (PlanA a ca) (MkSeekDemand b [] NoRange [] TargetRow (MkDeclPath DeclSchema TableA) [] [])
=======
            -> PlannedSeek (PlanA a ca) (MkSeekDemand b [] NoRange [] TargetRow (MkDeclPath DeclSchema TableA) [])
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
            -> PlannedSeek (PlanA a ca) (MkSeekDemand b [] NoRange [] TargetRow (MkDeclPath DeclSchema TableA) [])
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  forgedSeek = MkPlannedSeek (IndexA a ca) Here Refl ExactPrefix 0

-- ---------------------------------------------------------------------------------------------------------------
-- Keyed restriction: a table seek binding no column (a read of every row) is planned only with its program's declared
-- scan. The bound: a seek binding a key or an index prefix reads O(log n + rows returned); a walk reads all n.

||| Relation a probed by its key column ca.
public export
KeyedDemand : {0 s : CheckedSchema} -> (a : Decl (envOf s) KRelation) -> Column s a -> SeekDemand s
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
KeyedDemand a ca = MkSeekDemand a [ca] NoRange [] TargetRow (MkDeclPath DeclSchema TableA) [] []
=======
KeyedDemand a ca = MkSeekDemand a [ca] NoRange [] TargetRow (MkDeclPath DeclSchema TableA) []
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
KeyedDemand a ca = MkSeekDemand a [ca] NoRange [] TargetRow (MkDeclPath DeclSchema TableA) []
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| Relation a walked, binding nothing.
public export
WalkDemand : {0 s : CheckedSchema} -> (a : Decl (envOf s) KRelation) -> SeekDemand s
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
WalkDemand a = MkSeekDemand a [] NoRange [] TargetRow (MkDeclPath DeclSchema TableA) [] []
=======
WalkDemand a = MkSeekDemand a [] NoRange [] TargetRow (MkDeclPath DeclSchema TableA) []
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
WalkDemand a = MkSeekDemand a [] NoRange [] TargetRow (MkDeclPath DeclSchema TableA) []
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| A seek binding relation a's key column is restricted by it.
keyedRestricted : {0 s : CheckedSchema} -> {a : Decl (envOf s) KRelation} -> {ca : Column s a} -> Restricted (KeyedDemand a ca)
keyedRestricted = BindsColumn Refl

-- bug B09 (control keyedRestricted): an undeclared whole-table read, its walk claiming a bound column it lacks
failing "Mismatch between: False and True."
  walkRestricted : {0 s : CheckedSchema} -> {a : Decl (envOf s) KRelation} -> Restricted (WalkDemand a)
  walkRestricted = BindsColumn Refl

-- bug B09 (control keyedRestricted): a whole-table read whose scan declaration the plan forges, not its program's
failing "Name Grizzle.Logical.Scan.IsDeclared is private."
  forgedScan : {0 s : CheckedSchema} -> {a : Decl (envOf s) KRelation} -> Restricted (WalkDemand a)
  forgedScan = DeclaredWhole IsDeclared
