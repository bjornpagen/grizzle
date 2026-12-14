||| The planned evidence a lowering reads (NEXT cutover item 2): for each statement of the chosen plan, the relation
||| occurrences it reads or writes, each with its owner, its probe, its row lock mode and its residual filters; and
||| the statement's parameters in the order its text binds them ($1, $2, ...). The planner states these once, from the
||| plan it chose. A lowering maps them 1:1 and never reconstructs an owner, a seek, a filter, a lock or a binding
||| order from SQL, a description or a name.

module Grizzle.Plan.Evidence

import Data.List1
import Data.List.Elem
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.Advice
import Grizzle.Logical.Write
import Grizzle.Analysis.Index
import Grizzle.Plan.Node

%default total

||| The relation an occurrence reads or writes, by its owning installation: here, this installation's own relation (its
||| logical name and its spelled table). An occurrence of another installation's publication is that publication's
||| import view, which a consumer's catalogue holds as its own relation.
public export
data Owner : Type where
  OwnRelation : (relation : QualName) -> (table : QualIdent) -> Owner
  ||| Another installation's publication, read through this installation's import view of it.
  Imported : (view : QualIdent) -> Owner
  ||| A relation parameter's rows, or a delta's: the statement's own, owned by no relation.
  StatementRows : Owner

||| How an occurrence finds its rows: a seek of one of the installation's planned indexes, the plan's own element (its
||| place in the index plan is its proof, so the index the DDL creates is the one seeked), in the shape the planner
||| chose (a key seek, a prefix seek, a filtered seek, an index walk); or a scan of a relation parameter's rows (its
||| arrays, unnested), or of a fence's rows.
public export
data Probe : (plan : IndexPlan) -> Type where
  IndexSeek : (index : Index) -> (member : Elem index plan.indexes) -> (spelled : QualIdent) -> (shape : SeekShape)
           -> Probe plan
  RowsScan : Probe plan

||| The row lock an occurrence's statement takes on what it touches: none (a read, or a plain probe), a locking read's
||| mode, or a write's (FOR NO KEY UPDATE where no key column changes, FOR UPDATE otherwise; an insert locks its new
||| row as PostgreSQL does).
public export
data LockMode = Unlocked | KeyShare | Share | NoKeyUpdate | Update

||| A predicate the statement applies at an occurrence's scan, as the statement spells it. Today every local predicate
||| of the occurrence (its seek's index conditions among them); N-KEYS' access-path proof splits the seek's own
||| equalities from the residual filter.
public export
record ScanPredicate where
  constructor MkScanPredicate
  predicate : SqlExpr NotNull

||| One relation occurrence of a statement of the chosen plan.
public export
record Occurrence (plan : IndexPlan) where
  constructor MkOccurrence
  occurrence : Bits32
  owner : Owner
  probe : Probe plan
  lock : LockMode
  atScan : List ScanPredicate

||| One parameter a statement's text binds, in its $n order: a scalar parameter, or one field of a relation parameter
||| (each field is one array, unnested together). A write's statement may bind a claim, or a column a split read
||| returned.
public export
data StmtParam : Type where
  ScalarArg : (param : String) -> ScalarTy -> StmtParam
  RowsField : (param : String) -> (field : Attribute) -> StmtParam
  ClaimArg : (claims : String) -> (field : String) -> ScalarTy -> StmtParam
  SplitColumn : (splitRead : Nat) -> (column : Attribute) -> StmtParam

||| A read's shape as its lowering serves it. This cut plans a flat unpaged read; a paged read gets its arm, with its
||| cursor's columns, when the planner plans it (Plan.Catalogue refuses it until then).
public export
data ReadShape = Flat
