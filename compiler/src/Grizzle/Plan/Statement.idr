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
import Grizzle.Sql.PlPgSql
import Grizzle.Logical.Write
import Grizzle.Logical.Sql
import Grizzle.Analysis.Index
import Grizzle.Check.Schema
import Grizzle.Schema.Env
import Grizzle.Plan.Node
import Grizzle.Plan.Dml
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
  Imported : (relation : QualName) -> (view : QualIdent) -> Owner
  ||| A relation parameter's rows, or a delta's: the statement's own, owned by no relation.
  StatementRows : Owner

||| How an occurrence finds its rows: a seek of one of the installation's planned indexes, the plan's own element (its
||| position in the index plan is its proof, so the index the DDL creates is the one seeked), in the shape the planner
||| chose (a key seek, a prefix seek, a filtered seek, an index walk); or a scan of a relation parameter's rows (its
||| arrays, unnested), or of a fence's rows.
||| A table its program declares it reads whole is read by a sequential scan of it (TableScan).
public export
data Probe : {0 r : Roster} -> {0 s : CheckedSchema} -> (plan : IndexPlan s) -> Type where
  IndexSeek : (index : Index s) -> (member : Elem index plan.indexes) -> (spelled : QualIdent) -> (shape : SeekShape)
           -> Probe {r} plan
  RowsScan : Probe {r} plan
  TableScan : Probe {r} plan

||| The row lock an occurrence's statement takes on what it touches: none (a read, or a plain probe), a locking read's
||| mode, or a write's (FOR NO KEY UPDATE where no key column changes, FOR UPDATE otherwise; an insert locks its new
||| row as PostgreSQL does).
public export
data LockMode = Unlocked | KeyShare | Share | NoKeyUpdate | Update

||| A predicate the statement applies at an occurrence's scan, unspelled (Plan.Node's (Spell r)). Today every local predicate
||| of the occurrence (its seek's index conditions among them); N-KEYS' access-path proof splits the seek's own
||| equalities from the residual filter.
public export
record ScanPredicate (0 r : Roster) where
  constructor MkScanPredicate
  predicate : PredSpell r

||| One relation occurrence of a statement of the chosen plan.
public export
record Occurrence {0 r : Roster} {0 s : CheckedSchema} (plan : IndexPlan s) where
  constructor MkOccurrence
  occurrence : OccId
  owner : Owner
  probe : Probe {r} plan
  lock : LockMode
  atScan : List (ScanPredicate r)

||| One parameter a statement's text binds, in its $n order: a scalar parameter, a relation parameter (one array of its
||| heading's row type, ROW-ABI: a write's arity is its inputs', never its fields'), or a column a split read returned. A claim is never a parameter:
||| the caller would supply it; a statement reads it through its claim accessor (the statement spelling's), from the
||| one claims value its call holds.
||| The rows a stored relation's maintenance function holds one array a column: its reached keys, the places of the
||| groups the call reaches whole, and the rows its kernels captured (those they removed, those they added), each read
||| by its own parameter name (Plan.Catalogue's paramAt: `reached`, `#whole`, `#removed`, `#added`).
public export
data MaintainedRows = ReachedKeys | WholeGroupRows | RemovedCaptured | AddedCaptured

public export
data StmtParam : (0 r : Roster) -> Type where
  ScalarArg : (param : String) -> (ScalarTy r) -> (StmtParam r)
  RowsArg : (param : String) -> (heading : Heading r) -> (StmtParam r)
  ||| One column of rows a stored relation's maintenance function holds one array a column, by their name: its reached
  ||| keys' (its caller passes the key columns it gathered), its whole groups' places, and its kernels' captured rows'
  ||| (internals to internals, no caller's input).
  ColumnOf : (rows : MaintainedRows) -> (column : (Attribute r)) -> (StmtParam r)
  SplitColumn : (splitRead : Nat) -> (column : (Attribute r)) -> (StmtParam r)
  ||| One column of the tuples the write's change of `relation` added (Logical.Rel's RowsAdded): an array the write
  ||| function fills as that change's statement returns its rows, read by every statement after it.
  AddedColumn : (relation : QualName) -> (column : (Attribute r)) -> (StmtParam r)
  ||| One column of a nested read's parent rows (Logical.Rel's RowsOfParent): an array of the parent result's cells of
  ||| that column, one per parent row in the parent's order.
  ParentField : (field : (Attribute r)) -> (StmtParam r)
  ||| A keyset page statement's own parameter (Logical.Sql's (PageParam r)): its rows, or a part of its anchor.
  PageArg : (PageParam r) -> (StmtParam r)

-- Two maintained row sets are one set.
sameRows : MaintainedRows -> MaintainedRows -> Bool
sameRows ReachedKeys ReachedKeys = True
sameRows WholeGroupRows WholeGroupRows = True
sameRows RemovedCaptured RemovedCaptured = True
sameRows AddedCaptured AddedCaptured = True
sameRows _ _ = False

||| Two parameters are one when they bind the same value: a read-back child's own parameters are found among its write's
||| (Lower.Program), so the function binds each once.
export
Eq (StmtParam r) where
  ScalarArg n t == ScalarArg m u = n == m && t == u
  RowsArg n h == RowsArg m g = n == m && h == g
  ColumnOf x a == ColumnOf y b = sameRows x y && a == b
  SplitColumn n a == SplitColumn m b = n == m && a == b
  AddedColumn q a == AddedColumn p b = q == p && a == b
  ParentField a == ParentField b = a == b
  PageArg x == PageArg y = x == y
  _ == _ = False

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

||| What a probe's refusal says was violated: a constraint of the catalogue, a unique index of the catalogue (by the constraint it
||| stands for: a write meeting it refused 23505 under its own identity, beside any other refusal its constraint has), a write's guard (by its write program),
||| or a computed attribute's check of a submitted value (by its relation and attribute).
public export
data Violated : Type where
  ViolatesConstraint : ConstraintRef -> Violated
  ViolatesUnique : ConstraintRef -> Violated
  ViolatesGuard : (write : QualName) -> Violated
  ViolatesComputed : (relation : QualName) -> (attribute : IdentName) -> Violated

||| A constraint a probe enforces, as a refusal names it: what it violates, its spelled name and the relation it
||| belongs to. Whether its refusal may disclose a row its caller cannot read is the write's error channel, proved
||| before planning (Access.ErrorChannel), never a fact a plan carries.
public export
record Violation where
  constructor MkViolation
  ref : Violated
  name : SqlIdent
  owner : QualName

||| Static cost metrics of one planned statement, aggregated from its chosen `PlanEntry` and any DML/probe seeks.
public export
record StmtCost where
  constructor MkStmtCost
  indexSeeks : Nat
  heapFetches : Nat
  growth : Growth
  unboundedPasses : Nat
  materializations : Nat

export
zeroStmtCost : StmtCost
zeroStmtCost = MkStmtCost 0 0 OConst 0 0

export
addStmtCost : StmtCost -> StmtCost -> StmtCost
addStmtCost a b =
  MkStmtCost
    (a.indexSeeks + b.indexSeeks)
    (a.heapFetches + b.heapFetches)
    (maxGrowth a.growth b.growth)
    (a.unboundedPasses + b.unboundedPasses)
    (a.materializations + b.materializations)

export
maxStmtCost : StmtCost -> StmtCost -> StmtCost
maxStmtCost a b =
  MkStmtCost
    (max a.indexSeeks b.indexSeeks)
    (max a.heapFetches b.heapFetches)
    (maxGrowth a.growth b.growth)
    (max a.unboundedPasses b.unboundedPasses)
    (max a.materializations b.materializations)

||| One statement's text and facts: its SQL and plan advice, the facts of each occurrence it touches, and the lock
||| groups whose key its terms bind. The parameters it binds are its write's, one list for every statement of the write
||| (Plan.Catalogue's PlannedWrite), never a statement's own: `ar` is their count, so its SQL states no other.
public export
record Stmt {0 r : Roster} {0 s : CheckedSchema} (plan : IndexPlan s) (ar : Nat) where
  constructor MkStmt
  sql : SqlBody ar
  advice : Advice
  ||| That its advice is its plan's, as Plan.Dml's projections printed both (B10): no statement leaves the planner
  ||| with advice of anyone's making, or with none.
  0 advised : PlanAdvised sql advice
  occurrences : List ((Occurrence {r}) plan)
  binds : List GroupBinding
  cost : StmtCost

||| A native constraint's probe, its condition a type index: the violation it names (its spelled constraint) and one
||| SELECT whose select list is the caller's submitted projection that violates it, labelled as a commit probe's.
public export
record NativeProbe {0 r : Roster} {0 s : CheckedSchema} (0 condition : NativeCondition) (plan : IndexPlan s) (ar : Nat) where
  constructor MkNativeProbe
  violation : Violation
  probe : Stmt {r} plan ar

||| A native secondary-index or overlap-exclusion probe attached to a put or keyed update: caught by `PlNative` /
||| `PlKeyed` when PostgreSQL raises 23505 or 23P01 naming its constraint, answering the caller's violating keys.
public export
data IndexProbe : {0 r : Roster} -> {0 s : CheckedSchema} -> IndexPlan s -> Nat -> Type where
  UniqueNativeProbe : NativeProbe {r} UniqueViolation plan ar -> IndexProbe {r} plan ar
  ExclusionNativeProbe : NativeProbe {r} ExclusionViolation plan ar -> IndexProbe {r} plan ar

||| What an insert does with a submitted row whose key the relation already holds. A first-writer-wins insert reads the
||| stored row back. Every other insert skips it (ON CONFLICT DO NOTHING) and then accepts it only where the stored row
||| is identical: by its key alone where the relation stores nothing beyond its key, else by the probe of the submitted
||| keys whose stored row differs on some column, a unique violation (a replay of an identical row is accepted, a
||| different row under an existing key, or two submitted rows of one key, is refused whole).
public export
data ConflictRead : {0 r : Roster} -> {0 s : CheckedSchema} -> IndexPlan s -> Nat -> Type where
  FirstWriterWins : ConflictRead {r} plan ar
  IdenticalByKey : ConflictRead {r} plan ar
  ReplayIdentical : NativeProbe {r} UniqueViolation plan ar -> ConflictRead {r} plan ar
  ||| A put replaces these non-key attributes. Its keys must occur at most once in the input, and any secondary unique,
  ||| partial unique, or overlap key the relation holds carries its native conflict probe.
  ReplaceByKey : List1 SqlIdent -> NativeProbe {r} UniqueViolation plan ar -> List (IndexProbe {r} plan ar) -> ConflictRead {r} plan ar

||| A check over the submitted rows alone. It raises 23514 under the check's name with the offending keys
||| before the insert: a supplied value differs from the computed one, or the row violates a tuple constraint.
public export
record InputCheck {0 r : Roster} {0 s : CheckedSchema} (plan : IndexPlan s) (ar : Nat) where
  constructor MkInputCheck
  violation : Violation
  probe : Stmt {r} plan ar

||| The refusals of an update or delete by key, both under its relation's key constraint: a submitted key no stored row
||| held, and a key submitted twice.
public export
record KeyedRefusals where
  constructor MkKeyedRefusals
  missing : Violation
  twice : Violation

||| What a change's statement does to its relation: an insert's input checks each run before it, and the labels of the
||| columns it answers per added row (`added`: every column of the relation's heading, in its order, where a read-back
||| reads the tuples it adds; none else), which the write function captures.
public export
data WriteAccess : {0 r : Roster} -> {0 s : CheckedSchema} -> IndexPlan s -> Nat -> Type where
  InsertRows : WriteArity -> Arbiter -> ConflictRead {r} plan ar -> List (InputCheck {r} plan ar) -> (added : List SqlIdent) -> WriteAccess {r} plan ar
  ||| An update or a delete by key, one statement (Plan.Catalogue.planKeyed): its rows each a submitted key no stored row
  ||| held (reason 1) or one submitted twice (reason 2), in (reason, key) order; the lowering refuses the call on any,
  ||| by the refusal of its reason (KeyedRefusals). Any touched secondary unique, partial unique, or overlap key carries
  ||| its native conflict probe.
  UpdateByKey : WriteArity -> UpdateReach -> KeyedRefusals -> List (IndexProbe {r} plan ar) -> WriteAccess {r} plan ar
  DeleteByKey : WriteArity -> KeyedRefusals -> WriteAccess {r} plan ar

||| A native foreign key PostgreSQL checks as a change writes (ri_FastPathCheck, FOR KEY SHARE on the parent): its
||| facts, the parent occurrence it locks, the refusal it raises, and its probe, which names the submitted rows it refuses.
public export
record NativeCheck {0 r : Roster} {0 s : CheckedSchema} (plan : IndexPlan s) (ar : Nat) where
  constructor MkNativeCheck
  violation : Violation
  parent : (Occurrence {r}) plan
  ||| The submitted foreign-key projection no parent row holds: the counterexamples a 23503 names.
  probe : NativeProbe {r} ForeignKeyViolation plan ar

||| One statement of a write function's body, by its part, in the order it runs. A commit-time probe is no body
||| statement: it is the write's PlannedProbe, a check run after the body.
public export
data PlannedStmt : {0 r : Roster} -> {0 s : CheckedSchema} -> IndexPlan s -> Nat -> Type where
  ||| Returns violating keys. Any row refuses the call before its first change.
  GuardBeforeEffects : Violation -> Stmt {r} plan ar -> PlannedStmt {r} plan ar
  ChangeStmt : (change : Nat) -> WriteAccess {r} plan ar -> Stmt {r} plan ar -> (checks : List (NativeCheck {r} plan ar)) -> PlannedStmt {r} plan ar
  ||| A statement of a change appending to a family, run for its effect before the change (Plan.Catalogue.planAppend):
  ||| the lock of each owner the change appends under, taken in key order, or each owner advanced by its new members
  ||| (its count and its folds' ends combined with their steps, one keyed update an owner).
  AppendRun : (change : Nat) -> Stmt {r} plan ar -> PlannedStmt {r} plan ar
  ||| A check of a change appending to a family, run before the change under its owners' locks, every row it answers
  ||| a counterexample refusing the call: each owner whose new members' positions are not its count, count + 1, ….
  AppendCheck : (change : Nat) -> Violation -> Stmt {r} plan ar -> PlannedStmt {r} plan ar
  ||| A call of a stored derived relation's maintenance (Plan.Catalogue's PlannedMaintenance), run for its effect after
  ||| every change of the write and before its commit-time probes, over the keys one of its changes reaches: the stored
  ||| table's rows at those keys set equal to its definition's there.
  MaintainCall : (relation : QualName) -> Stmt {r} plan ar -> PlannedStmt {r} plan ar
  ||| A check of an insert's rows against one unique index of its relation beside its primary key, run after every
  ||| statement: the inserted rows the index skipped (its insert skips any conflict), each a row its index already holds
  ||| under another primary key, refusing the call 23505 under the index's name with their keys.
  UniqueCheck : (change : Nat) -> NativeProbe {r} UniqueViolation plan ar -> PlannedStmt {r} plan ar
  ||| After the other indexes have answered, a missing key of a retained insert-only table
  ||| with exactly one exclusion names a conflict of that exclusion (23P01).
  ExclusionCheck : (change : Nat) -> Violation -> Stmt {r} plan ar -> PlannedStmt {r} plan ar

||| A split read: the stored rows a change writes from, read by their own statement (Analysis.Catalogue's SplitRead,
||| numbered in change order), before the write's lock statement where its lock point is late and right after it
||| otherwise. Its statement projects exactly `heading`, in heading order; the change reads its rows as the write's
||| `SplitColumn n col` parameters, one per column, n its place in the write's split reads.
public export
record SplitRead {0 r : Roster} {0 s : CheckedSchema} (plan : IndexPlan s) (ar : Nat) where
  constructor MkSplitRead
  feeds : SplitFeeds
  heading : (Heading r)
  stmt : Stmt {r} plan ar

||| A commit-time probe: one SELECT, run after the write's body, every row it answers a counterexample of its violation.
public export
record PlannedProbe {0 r : Roster} {0 s : CheckedSchema} (plan : IndexPlan s) (ar : Nat) where
  constructor MkPlannedProbe
  violation : Violation
  probe : Stmt {r} plan ar
