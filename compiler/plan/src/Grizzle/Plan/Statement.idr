||| The planned statement facts a lowering reads (NEXT cutover item 2): for each statement of the chosen plan, the relation
||| occurrences it reads or writes, each with its owner, its probe, its row lock mode and its residual filters; and
||| the statement's parameters in the order its text binds them ($1, $2, ...). The planner states these once, from the
||| plan it chose. A lowering maps them 1:1 and never reconstructs an owner, a seek, a filter, a lock or a binding
||| order from SQL, a description or a name.

module Grizzle.Plan.Statement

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
import Grizzle.Desc.Ast
import Grizzle.Analysis.Catalogue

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
||| position in the index plan is its proof, so the index the DDL creates is the one seeked), in the shape the planner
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
||| (each field is one array, unnested together), or a column a split read returned. A claim is never a parameter:
||| the caller would supply it; a statement reads it through its claim accessor (the statement spelling's), from the
||| one claims value its call holds.
public export
data StmtParam : Type where
  ScalarArg : (param : String) -> ScalarTy -> StmtParam
  RowsField : (param : String) -> (field : Attribute) -> StmtParam
  SplitColumn : (splitRead : Nat) -> (column : Attribute) -> StmtParam

||| A read's shape as its lowering serves it. This cut plans a flat unpaged read; a paged read gets its arm, with its
||| cursor's columns, when the planner plans it (Plan.Catalogue refuses it until then).
public export
data ReadShape = Flat

-- ---------------------------------------------------------------------------------------------------------------
-- Writes: each statement of a write function, in Analysis.Catalogue's order (catalogueOf): its split reads, one
-- statement per change in strata order (with the native foreign keys PostgreSQL checks as it writes), its read-back,
-- then the commit-time set-wise checks' probes. Each part's facts are its own typed arm, never read back off catalogue
-- facts.

||| How many rows a change's statement writes: one row, or a batch, locked and written in its key's order (the sort
||| columns the statement orders its rows by).
public export
data WriteArity = OneRowWritten | InKeyOrder (List1 SqlIdent)

||| Which unique index an insert's conflict arbiter is: its relation's primary key, or a declared unique key (by its
||| constraint and columns). No other arbiter exists.
public export
data Arbiter = OnPrimaryKey | OnUnique ConstraintRef (List1 SqlIdent)

||| A constraint a probe enforces, as a refusal names it: its identity, its spelled name, the relation it belongs to,
||| and whether its violation may disclose a row the caller cannot read.
public export
record Violation where
  constructor MkViolation
  ref : ConstraintRef
  name : SqlIdent
  owner : QualName
  disclosure : Disclosure

||| One statement's text and facts: its SQL and plan advice, the parameters it binds in $n order, the facts of
||| each occurrence it touches, and the lock groups whose key its terms bind.
public export
record Stmt (plan : IndexPlan) where
  constructor MkStmt
  sql : SqlStmt
  advice : Advice
  params : List StmtParam
  occurrences : List (Occurrence plan)
  binds : List GroupBinding

||| The native error a probe explains: a foreign key's (23503) or a unique key's (23505). STUB until N-EMIT's
||| Sql.PlPgSql.NativeCondition lands; then imported from there and this one deleted.
public export
data NativeCondition = ForeignKeyViolation | UniqueViolation

||| A native constraint's probe, its condition a type index: the violation it names (its spelled constraint) and one
||| SELECT whose select list is the caller's submitted projection that violates it, labelled as a commit probe's.
public export
record NativeProbe (0 condition : NativeCondition) (plan : IndexPlan) where
  constructor MkNativeProbe
  violation : Violation
  probe : Stmt plan

||| What an insert does with a submitted row whose key the relation already holds. A first-writer-wins insert reads the
||| stored row back. Every other insert skips it (ON CONFLICT DO NOTHING) and then accepts it only where the stored row
||| is identical: by its key alone where the relation stores nothing beyond its key, else by the probe of the submitted
||| keys whose stored row differs on some column, a unique violation (a replay of an identical row is accepted, a
||| different row under an existing key, or two submitted rows of one key, is refused whole).
public export
data ConflictRead : IndexPlan -> Type where
  FirstWriterWins : ConflictRead plan
  IdenticalByKey : ConflictRead plan
  ReplayIdentical : NativeProbe UniqueViolation plan -> ConflictRead plan

||| A computed attribute an insert's input also gives: the database stores the value it computes, never the given one,
||| and the write refuses the whole call (23514, under the check's name, Ddl.ConstraintName.computedCheckIdent) where a
||| given value is not the computed one. Its probe, run before the insert, is the submitted keys (as given) whose given
||| value differs; it reads the caller's own input alone, so its counterexamples disclose nothing.
public export
record ComputedCheck (plan : IndexPlan) where
  constructor MkComputedCheck
  relation : QualName
  attribute : String
  name : SqlIdent
  probe : Stmt plan

||| What a change's statement does to its relation: an insert's computed checks each run before it.
public export
data WriteAccess : IndexPlan -> Type where
  InsertRows : WriteArity -> Arbiter -> ConflictRead plan -> List (ComputedCheck plan) -> WriteAccess plan
  ||| An update or a delete by key, one statement (Plan.Catalogue.planKeyed): its rows each a submitted key no stored row
  ||| held (reason 1) or one submitted twice (reason 2), in (reason, key) order; the lowering refuses the call on any.
  UpdateByKey : WriteArity -> UpdateReach -> WriteAccess plan
  DeleteByKey : WriteArity -> WriteAccess plan

||| A native foreign key PostgreSQL checks as a change writes (ri_FastPathCheck, FOR KEY SHARE on the parent): its
||| facts, the parent occurrence it locks, the refusal it raises, and its probe, which names the submitted rows it refuses.
public export
record NativeCheck (plan : IndexPlan) where
  constructor MkNativeCheck
  violation : Violation
  parent : Occurrence plan
  ||| The submitted foreign-key projection no parent row holds: the counterexamples a 23503 names.
  probe : NativeProbe ForeignKeyViolation plan

||| One statement of a write function, by its part.
public export
data PlannedStmt : IndexPlan -> Type where
  SplitReadAt : (change : Nat) -> Stmt plan -> PlannedStmt plan
  ||| Returns violating keys. Any row refuses the call before its first change.
  GuardBeforeEffects : Violation -> Stmt plan -> PlannedStmt plan
  ChangeStmt : (change : Nat) -> WriteAccess plan -> Stmt plan -> (checks : List (NativeCheck plan)) -> PlannedStmt plan
  ReadBackStmt : Stmt plan -> PlannedStmt plan
  CommitProbeOf : Violation -> Stmt plan -> PlannedStmt plan
