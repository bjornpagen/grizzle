||| The plans of an installation's proved reads: every read program the access proofs hold, optimized
||| (Opt.Passes.optimizeRead; Logical.Build hands every root already ordered as its result leaves the database, and
||| the optimizer drops the order of a root proved to hold at most one row), and planned (Plan.Rel.planRel) against the installation's one index plan
||| (Analysis.Index.planIndexes over every program's demands, so a read seeks only an index the DDL creates), then
||| projected to its statement and its plan advice (Plan.Project.projectPlan).
|||
||| A planned read is indexed by the access proofs it was planned from and carries its principals' proofs, so no
||| statement leaves the planner for a program no proof covers, and none is paired with another catalogue's proofs.
||| What is the lowering's stays the lowering's: the catalogue's spelling, each statement's spelling of its columns,
||| parameters and claims, a relation parameter's arrays, and each index's name (Ddl's), all passed in `(Spelling r)`.
|||
||| A read is one statement, a keyset page two, and each child of a nested read one more over its parent's rows; every
||| form Plan.Rel does not plan yet is refused NotImplemented at the program's node. A guarded write's decision
||| precedes its changes under the program's own proved lock plan.
module Grizzle.Plan.Catalogue

import Decidable.Equality
import Data.List
import Data.Singleton
import Data.Vect
import Data.List1
import Data.Fin
import Data.List.Elem
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.TypeSpelling
import Grizzle.Refusal
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.Advice
import Grizzle.Logical.Rel
import Grizzle.Logical.Expr
import Grizzle.Logical.Sql
import Grizzle.Logical.Program
import Grizzle.Logical.Scan
import Grizzle.Check.Program
import Grizzle.Logical.Build
import Grizzle.Analysis.Storage
import Grizzle.Analysis.Storage.Decide
import Grizzle.Ddl.Object
import Grizzle.Logical.Write
import Grizzle.Check.Schema
import Grizzle.Check.Schema.Derived
import Grizzle.Check.Schema.SetWise
import Grizzle.Analysis.Cover
import Grizzle.Analysis.Index
import Grizzle.Analysis.Cardinality
import Grizzle.Analysis.Closure
import Grizzle.Analysis.Bounds
import Grizzle.Analysis.Bounds.Term
import Grizzle.Access.Views
import Grizzle.Access.Terms
import Grizzle.Access.Program
import Grizzle.Access.ReadWrite
import Grizzle.Access.Endpoint
import Grizzle.Opt.Passes
import Grizzle.Opt.Inclusion
import Grizzle.Plan.Node
import Grizzle.Plan.Select
import Grizzle.Plan.Enumerate
import Grizzle.Plan.Project
import Grizzle.Plan.Rel
import Grizzle.Plan.Statement
import Grizzle.Sql.PlPgSql
import Grizzle.Plan.WriteFacts
import Grizzle.Plan.Dml
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
import Grizzle.Watch.Tables
import Grizzle.Watch.Append
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Grizzle.Watch.Tables
import Grizzle.Watch.Append
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Grizzle.Watch.Tables
import Grizzle.Watch.Append
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Opt.Rules.Region
import Grizzle.Opt.Rewrite
import Grizzle.Opt.Rules.Existence
import Grizzle.Opt.Rewrite
import Grizzle.Logical.Tuple
import Grizzle.Check.Schema.Computed
import Grizzle.Check.Access
import Grizzle.Check.Catalogue
import Grizzle.Schema.Env
import Grizzle.Schema.Names
import Grizzle.Logical.SetWiseCheck
import Grizzle.Check.Schema.SetWise
import Grizzle.Logical.Definitions
import Grizzle.Logical.DerivedCheck
import Grizzle.Desc.Ast
import Grizzle.Analysis.Catalogue as AC
import Grizzle.Analysis.Delta
import Grizzle.Analysis.Delta.Term
import Grizzle.Analysis.Storage
import Grizzle.Analysis.Storage.Decide
import Grizzle.Base.Bytes
import Grizzle.Scalar.Sql
import Grizzle.Sql.Print
import Grizzle.Analysis.Robust
import Grizzle.Analysis.LockId
import Grizzle.Scalar.Registry
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
import Grizzle.Sql.Rank
import Grizzle.Sql.RankName
import Grizzle.Plan.Positioned
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Grizzle.Sql.Rank
import Grizzle.Sql.RankName
import Grizzle.Plan.Positioned
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Grizzle.Sql.Rank
import Grizzle.Sql.RankName
import Grizzle.Plan.Positioned
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

%default total

||| What the planner reads of the lowering: the catalogue's spelling (Logical.Build.baseRender), each read's statement
||| half for its claims, stamp and correlation rows, and each planned index's name (Ddl.Objects.indexName). A read's
||| parameters are the planner's own: it binds them $1, $2, ... in the read's parameter order (each field of a relation
||| parameter one array) and states that order as the read's params, so no lowering spells a parameter.
public export
record Spelling (0 r : Roster) where
  constructor MkSpelling
  catalogue : (CatalogRender r)
  ||| A statement's half, by the claims side its program reads: a read's ReaderClaims, a write function's WriterClaims.
  statement : {0 a : Nat} -> ClaimSide -> (StatementSpelling r) a
  ||| A declared constraint's name as the DDL spells it (Ddl.ConstraintName.constraintIdent), the name a refusal of
  ||| its violation carries.
  constraintIdent : ConstraintRef -> Outcome SqlIdent
  ||| A computed attribute's check of a given value, by its relation and attribute
  ||| (Ddl.ConstraintName.computedCheckIdent): the name a write raises 23514 under.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< a76059a9bd4809c00233b3a36df8e8d6878aec07:.jjconflict-side-1/compiler/plan/src/Grizzle/Plan/Catalogue.idr
  computedCheckIdent : QualName -> UserName -> Outcome SqlIdent
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
  computedCheckIdent : QualName -> IdentName -> Outcome SqlIdent
>>>>>>> 80974e9f6c25ef7bfde492b5e5e32d3c6f16d2ed:compiler/plan/src/Grizzle/Plan/Catalogue.idr
  ||| Where each watched table's changes append (Watch.Tables.watchedOf, from the installation's checked watches): every
  ||| change statement the planner prints asks it (Plan.Dml.projectDml).
  watched : Watched
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  computedCheckIdent : QualName -> UserName -> Outcome SqlIdent
  ||| Where each watched table's changes append (Watch.Tables.watchedOf, from the installation's checked watches): every
  ||| change statement the planner prints asks it (Plan.Dml.projectDml).
  watched : Watched
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| One child of a nested read planned as its own statement, driven by its parent's rows: its name and cardinality (the
||| OutChild's), the parent's result columns it reads (`parent`, in heading order) and their positions in the parent's
||| result heading (the read's root heading for a child, its parent child's `chosenHead` for a grandchild), its
||| parameters (the read's own, then a `ParentField` per `parent` column), its printed statement (leading
||| Plan.Project's `nestOrdinal`, then `chosenHead`'s columns, ordered by the ordinal then the child's result order),
||| its occurrences and its chosen plan, and its own children, each driven by this child's rows. Public, so a lowering
||| recurses on `children` structurally.
public export
record PlannedChild {0 r : Roster} {0 s : CheckedSchema} (plan : IndexPlan s) where
  constructor MkPlannedChild
  name : String
  card : Cardinality
  parent : (Heading r)
  parentPositions : List Nat
  params : List (StmtParam r)
  printed : PrintedSelect (length params)
  occurrences : List ((Occurrence {r}) plan)
  chosenHead : (Heading r)
  chosen : PlanEntry {r} plan chosenHead
  children : List (PlannedChild {r} plan)

||| One read planned: the program it plans (its path and the digest its proofs are indexed by), the proofs of every
||| principal serving it (Access.Endpoint's ProvedRead: each at that same reference, by its type), its statement and its
||| advice. Built by `planCatalogue` alone, read through its fields.
||| A keyset page's statement after an anchor: its parameters (the read's, then the page's rows, then each part of the
||| anchor), its statement printed with its advice (Plan.Dml.PrintedSelect, B10), its occurrences and its chosen plan,
||| as the first page's are in PlannedRead.
export
record AfterAnchorStmt {0 r : Roster} {0 s : CheckedSchema} (plan : IndexPlan s) where
  constructor MkAfterAnchorStmt
  params : List (StmtParam r)
  printed : PrintedSelect (length params)
  occurrences : List ((Occurrence {r}) plan)
  chosenHead : (Heading r)
  chosen : PlanEntry {r} plan chosenHead

||| How a read is paged: not at all, its one statement its whole result; or by keyset, its statement the first page
||| (its read's parameters, then the page's rows) and `after` the page past an anchor, over its cursor: the result's
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
||| columns the page's order reads, in that order, each anchor part one of them.
=======
||| columns the page's order reads, in that order, each anchor part one of them; or by position.
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
||| columns the page's order reads, in that order, each anchor part one of them; or by position.
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
||| columns the page's order reads, in that order, each anchor part one of them; or by position.
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
public export
data PlannedPage : {0 r : Roster} -> {0 s : CheckedSchema} -> IndexPlan s -> Type where
  NoPage : PlannedPage {r} plan
  KeysetPage : (after : AfterAnchorStmt {r} plan) -> (cursor : List1 (Attribute r)) -> PlannedPage {r} plan
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ||| A positioned page: its one statement (the read's parameters, then its position and its rows) reads from the row
  ||| at its position, which its rank index's Select finds (Sql.Rank: O(log n) nodes, then one seek of its order's
  ||| index), so it reads O(log n + k) rows at any position, never OFFSET; the index is `rank`, in `direction`.
  PositionedPage : (rank : RankShape) -> (direction : Grizzle.Logical.Rel.Direction) -> PlannedPage {r} plan
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

export
record PlannedRead {0 r : Roster} {0 s : CheckedSchema} (0 views : (PolicyViews r)) (plan : IndexPlan s) where
  constructor MkPlannedRead
  ref : ProgramRef
  ||| The read as it runs (optimized): its parameters, result type, cardinality and node, which its lowering spells
  ||| beside the statement, never re-derived from it.
  ir : (ReadIR r)
  proved : NonEmpty (ReadProof views ref)
  ||| The parameters the statement binds, in $n order.
  params : List (StmtParam r)
  statement : SelectStmt (length params)
  advice : Advice
  ||| That its advice is its plan's (Plan.Dml.projectSelect printed both; B10).
  0 advised : PlanAdvised (BodySelect statement) advice
  page : PlannedPage {r} plan
  ||| Each relation occurrence of the chosen plan: its owner, its probe, its lock and its scan predicates.
  occurrences : List ((Occurrence {r}) plan)
  ||| The chosen plan itself, over the read's result heading: every problem's join plan, its sort and its bound, so a
  ||| read's plan is held by what it is (a plan contract), never re-derived from its printed statement.
  chosenHead : (Heading r)
  chosen : PlanEntry {r} plan chosenHead
  ||| Each child of a nested read, planned as its own statement over this read's rows (none for a flat read).
  children : List (PlannedChild {r} plan)

||| Who reads a derived relation's every row as its owner: a principal's release (the reader owner's entry, Ddl.Reader), a
||| publication of it (its publisher's source view, Ddl.Published), or its own stored table's fill (Analysis.Storage: the
||| rows the table is created with, Ddl.Objects).
public export
data ReaderKind = ForRelease | ForPublication | ForFill

||| A publication of a derived relation: the publication and the derived relation it publishes.
public export
record PublishedDerived where
  constructor MkPublishedDerived
  publication : QualName
  relation : QualName

||| What a derived read of each kind is planned for: a release, proved; a publication of the relation.
public export
ReaderOf : ReaderKind -> PolicyViews r -> Type
ReaderOf ForRelease views = Released views
ReaderOf ForPublication _ = PublishedDerived
ReaderOf ForFill _ = QualName

||| A derived relation's every row read as its owner, planned: for a release, the statement the reader owner's entry runs
||| (Ddl.Reader); for a publication, the body of its publisher's source view (Ddl.Published). It is the derived
||| relation's body selecting its every row, projected on its whole heading. It binds no parameter and reads under no
||| claim. `columnsRead` holds each relation the statement reads with the attributes it reads of it, what the owner's
||| SELECT grants are cut from. Built by `planCatalogue` alone, from a Released proof or a publication.
export
record PlannedDerivedRead {0 r : Roster} {0 s : CheckedSchema} (k : ReaderKind) (0 views : PolicyViews r) (plan : IndexPlan s) where
  constructor MkPlannedDerivedRead
  released : ReaderOf k views
  head : Heading r
  ||| The relation's gates, as every program reading it holds them (Check.Program inheritedGates).
  derivedGates : List (Expr {r} [] TyBool)
  statement : SelectStmt 0
  advice : Advice
  0 advised : PlanAdvised (BodySelect statement) advice
  occurrences : List (Occurrence {r} plan)
  chosen : PlanEntry {r} plan head
  columnsRead : List (QualName, List (Attribute r))

||| The release a derived read plans: its principal and its derived relation.
export
derivedReadReleased : PlannedDerivedRead {r} ForRelease v p -> Released {r} v
derivedReadReleased = (.released)

||| The publication a publication's derived read is planned for.
export
derivedReadPublication : PlannedDerivedRead {r} ForPublication v p -> PublishedDerived
derivedReadPublication = (.released)

||| The derived relation's heading, the statement's result.
export
derivedReadHead : PlannedDerivedRead {r} k v p -> Heading r
derivedReadHead = (.head)

||| The reader owner's entry as it must be built: the derived relation's gates (its own and every derived relation's its
||| body reads, typed over the caller's claims and literals alone), checked before the statement runs, and the statement,
||| binding no parameter. The statement is reachable only here, beside its gates, so no entry is built without them.
public export
record GatedEntry (0 r : Roster) where
  constructor MkGatedEntry
  gates : List (Expr {r} [] TyBool)
  statement : SelectStmt 0

export
derivedReadEntry : PlannedDerivedRead {r} k v p -> GatedEntry r
derivedReadEntry d = MkGatedEntry d.derivedGates d.statement

||| A reader entry a psql login may call: a GatedEntry with no gate. A psql login holds no claims setting, and a claim
||| its caller would supply (an argument) is a forged credential, so an entry over a gated relation has no psql form: one
||| is constructed only with the proof that its gates are none, which `psqlEntry` alone decides.
public export
data PsqlEntry : (0 r : Roster) -> Type where
  MkPsqlEntry : (e : GatedEntry r) -> (0 ungated : e.gates = []) -> PsqlEntry r

||| The statement a PsqlEntry carries, ungated by its proof.
export
psqlStatement : PsqlEntry r -> SelectStmt 0
psqlStatement (MkPsqlEntry e _) = e.statement

||| A released relation's psql entry: Found only where it states no gate (its own or any its body reads); a gated one
||| is Missing, and the reader refuses it at generate (never a claim argument).
export
psqlEntry : (e : GatedEntry r) -> Lookup (PsqlEntry r)
psqlEntry e with (e.gates) proof none
  _ | [] = Found (MkPsqlEntry e none)
  _ | (_ :: _) = Missing

export
derivedReadAdvice : PlannedDerivedRead {r} k v p -> Advice
derivedReadAdvice = (.advice)

export
derivedReadOccurrences : PlannedDerivedRead {r} k v p -> List (Occurrence {r} p)
derivedReadOccurrences = (.occurrences)

||| Each relation the statement reads with the attributes it reads of it: the reader owner's SELECT grants.
export
derivedReadColumns : PlannedDerivedRead {r} k v p -> List (QualName, List (Attribute r))
derivedReadColumns = (.columnsRead)

-- A late lock would move a split read across its declared lock point.
lockedAtEntry : RobustPlan cat -> ProgramIx cat dp -> AC.RelRef -> Bool
lockedAtEntry rp ix src =
  lockPointOf rp ix == 0 && any (\t => takeGroup t == WholeRelation src) (lockTakes rp ix)

data Decision : {0 r : Roster} -> {0 s : CheckedSchema} -> IndexPlan s -> RobustPlan cat -> ProgramIx cat dp -> Nat -> Type where
  Direct : Decision {r} p rp ix ar
  Require : (source : AC.RelRef) -> (0 underLock : lockedAtEntry rp ix source = True)
         -> Violation -> Stmt {r} p ar -> Decision {r} p rp ix ar

||| A write's read-back planned: a read of the state after its changes, run inside the write function after its last
||| statement (Lower.Program), so it reads the write's rows and the tuples its changes added (`added R`, the function's
||| AddedColumn arrays) in the call's one round trip. Its parameters are the write's own (`ar`, every statement's), and
||| it reads under the writer side's claims, the caller's, as every statement of the function does.
public export
record PlannedReadBack {0 r : Roster} {0 s : CheckedSchema} (plan : IndexPlan s) (ar : Nat) where
  constructor MkPlannedReadBack
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
  name : IdentName
=======
  name : UserName
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  name : UserName
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  head : (Heading r)
  statement : SelectStmt ar
  advice : Advice
  ||| That its advice is its plan's (Plan.Dml.projectSelect printed both; B10).
  0 advised : PlanAdvised (BodySelect statement) advice
  ||| Each relation occurrence of the chosen plan.
  occurrences : List ((Occurrence {r}) plan)

||| A write planned: the program (its reference, its IR), its position in the installation's catalogue (the index its lock
||| statement is proved for), the proofs of every principal serving it, the parameters every statement of it binds (one
||| list, in $n order), its body's statements in Analysis.Catalogue's order, each its part's typed facts
||| (Plan.Statement.PlannedStmt), and its commit-time probes. Built by the planner alone.
export
record PlannedWrite {0 r : Roster} {0 s : CheckedSchema} (0 views : (PolicyViews r)) (plan : IndexPlan s) (cat : AC.Catalogue) (rp : RobustPlan cat) where
  constructor MkPlannedWrite
  ref : ProgramRef
  ir : (WriteIR r)
  ix : ProgramIx cat ref.path
  proved : NonEmpty (WriteProof views ref)
  params : List (StmtParam r)
  decision : Decision {r} plan rp ix (length params)
  ||| The stored rows each split change writes from, in change order.
  splitReads : List (SplitRead {r} plan (length params))
  statements : List (PlannedStmt {r} plan (length params))
  probes : List (PlannedProbe {r} plan (length params))
  ||| Its read-backs, in the program's order, each run in the function after its last statement.
  readBacks : List (PlannedReadBack {r} plan (length params))
  ||| Its outcome arms' reads, in the program's order (each the arm of its place in its IR's answer), each proved to yield at
  ||| most one row.
  arms : List (PlannedReadBack {r} plan (length params))

export
writeRef : PlannedWrite {r} v p c rp -> ProgramRef
writeRef = (.ref)

export
writeIR : PlannedWrite {r} v p c rp -> (WriteIR r)
writeIR = (.ir)

export
writeProofs : (w : PlannedWrite {r} v p c rp) -> NonEmpty (WriteProof v (writeRef w))
writeProofs w = w.proved

||| The parameters every statement of the write binds, in $n order.
export
writeParams : PlannedWrite {r} v p c rp -> List (StmtParam r)
writeParams = (.params)

export
writeStatements : (w : PlannedWrite {r} v p c rp) -> List (PlannedStmt {r} p (length (writeParams w)))
writeStatements w = case w.decision of
  Direct => w.statements
  Require _ _ v s => GuardBeforeEffects v s :: w.statements

||| The write's split reads, in change order (each `SplitColumn n` parameter names the n-th).
export
writeSplitReads : (w : PlannedWrite {r} v p c rp) -> List (SplitRead {r} p (length (writeParams w)))
writeSplitReads w = w.splitReads

||| The write's commit-time probes, run after its body.
export
writeProbes : (w : PlannedWrite {r} v p c rp) -> List (PlannedProbe {r} p (length (writeParams w)))
writeProbes = (.probes)

||| The write's read-backs, in the program's order.
export
writeReadBacks : (w : PlannedWrite {r} v p c rp) -> List (PlannedReadBack {r} p (length (writeParams w)))
writeReadBacks = (.readBacks)

||| The write's outcome arms' reads, in the program's order.
export
writeArms : (w : PlannedWrite {r} v p c rp) -> List (PlannedReadBack {r} p (length (writeParams w)))
writeArms = (.arms)

||| The write's program in the installation's catalogue, the index its lock statement is proved for.
export
writeProgramIx : (w : PlannedWrite {r} v p c rp) -> ProgramIx c (writeRef w).path
writeProgramIx w = w.ix

export
readParams : PlannedRead {r} v p -> List (StmtParam r)
readParams rg = rg.params

export
readPage : PlannedRead {r} v p -> PlannedPage {r} p
readPage = (.page)

||| An after-anchor statement's parts, read through its fields.
export
afterParams : AfterAnchorStmt {r} p -> List (StmtParam r)
afterParams = (.params)

||| The after-anchor statement and its plan's advice, as the planner printed both.
export
afterPrinted : (a : AfterAnchorStmt {r} p) -> PrintedSelect (length (afterParams a))
afterPrinted a = a.printed

export
afterHead : AfterAnchorStmt {r} p -> (Heading r)
afterHead = (.chosenHead)

export
afterPlan : (a : AfterAnchorStmt {r} p) -> PlanEntry {r} p (afterHead a)
afterPlan a = a.chosen

export
readOccurrences : PlannedRead {r} v p -> List ((Occurrence {r}) p)
readOccurrences = (.occurrences)

||| The read's result heading, as its chosen plan delivers it.
export
readHead : PlannedRead {r} v p -> (Heading r)
readHead = (.chosenHead)

||| The read's chosen plan.
export
readPlan : (rg : PlannedRead {r} v p) -> PlanEntry {r} p (readHead rg)
readPlan rg = rg.chosen

||| A nested read's children, each its own statement over the read's rows (none for a flat read).
export
readChildren : PlannedRead {r} v p -> List (PlannedChild {r} p)
readChildren = (.children)

export
readRef : PlannedRead {r} v p -> ProgramRef
readRef = (.ref)

export
readIR : PlannedRead {r} v p -> (ReadIR r)
readIR = (.ir)

export
readProofs : (rg : PlannedRead {r} v p) -> NonEmpty (ReadProof v (readRef rg))
readProofs rg = rg.proved

||| The read's statement and its plan's advice, as the planner printed both.
export
readPrinted : (rg : PlannedRead {r} v p) -> PrintedSelect (length (readParams rg))
readPrinted rg = MkPrintedSelect rg.statement rg.advice rg.advised

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
-- 0, 1, …, n - 1, as positions of n.
finsOf : (n : Nat) -> List (Fin n)
finsOf Z = []
finsOf (S k) = FZ :: map FS (finsOf k)

=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A maintenance function's first statement: one exclusive transaction-scoped advisory lock per reached key, taken in
||| lock id order, so two writes reaching one key recompute it one after the other (each statement after it reads what
||| the other committed: READ COMMITTED takes a new snapshot per statement), and two writes never wait on each other
||| both ways. A key's id is hashtextextended of the relation's qualified name and the key's row text: two keys sharing
||| an id only wait on each other, never miss each other.
||| `SELECT pg_advisory_xact_lock(d.id) FROM (SELECT DISTINCT hashtextextended('<rel>' || ROW(r.k1, …)::text, 0) AS id
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
|||  FROM unnest($1, …) AS r(k1, …)) AS d ORDER BY d.id` (PostgreSQL evaluates a volatile select-list call after the sort).
maintenanceLock : QualName -> {n : Nat} -> Vect n SqlIdent -> Lookup (SelectStmt n)
maintenanceLock rel {n} keys = case (textLit (rel.schema.schemaText ++ "." ++ rel.name), keys, finsOf n) of
    (IsTextLit tag, k :: ks, f :: fs) =>
      let r = aliasIdent (MkOccId 0)
          d = aliasIdent (MkOccId 1)
          ident = spell (FenceColumn 0)
          keyRow = ECast (ERow (map (ECol r) (k ::: toList ks))) (TyBuiltin TText)
          hashed = EFnCall (Catalog FnHashTextExtended) [EBinOp OpConcat (ELit tag) keyRow, ELit (LitInt 0)]
          ids = MkSelectStmt [] (BodySingle (MkSelectCore SelectDistinctAll (SelectExpr hashed (Labelled ident) ::: [])
                  [FromUnnest (map EParam (f ::: fs)) r (FnCols (k :: toList ks))] NoWhere [] NoHaving)) [] NoLimit NoOffset in
=======
|||  FROM unnest($1, …) AS r(k1, …)) AS d ORDER BY d.id` (PostgreSQL evaluates a volatile select-list call after the sort),
||| `arrays` the reached keys' arrays among the function's statement parameters, one a key column `keys`.
maintenanceLock : QualName -> List1 SqlIdent -> List1 (SqlExpr n NotNull) -> Lookup (SelectStmt n)
maintenanceLock rel (k ::: ks) arrays = case textLit (rel.schema.schemaText ++ "." ++ rel.name.userNameText) of
=======
|||  FROM unnest($1, …) AS r(k1, …)) AS d ORDER BY d.id` (PostgreSQL evaluates a volatile select-list call after the sort),
||| `arrays` the reached keys' arrays among the function's statement parameters, one a key column `keys`. A call reaching
||| whole groups (`whole`, the groups' places, not empty) takes no key lock: its groups' exclusive locks (groupLock)
||| exclude every call reaching keys.
maintenanceLock : QualName -> List1 SqlIdent -> List1 (SqlExpr n NotNull) -> SqlExpr n NotNull -> Lookup (SelectStmt n)
maintenanceLock rel (k ::: ks) arrays whole = case textLit (rel.schema.schemaText ++ "." ++ rel.name) of
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
|||  FROM unnest($1, …) AS r(k1, …)) AS d ORDER BY d.id` (PostgreSQL evaluates a volatile select-list call after the sort),
||| `arrays` the reached keys' arrays among the function's statement parameters, one a key column `keys`.
maintenanceLock : QualName -> List1 SqlIdent -> List1 (SqlExpr n NotNull) -> Lookup (SelectStmt n)
maintenanceLock rel (k ::: ks) arrays = case textLit (rel.schema.schemaText ++ "." ++ rel.name) of
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    IsTextLit tag =>
      let r = aliasIdent (MkOccId 0)
          d = aliasIdent (MkOccId 1)
          ident = spell (FenceColumn 0)
          keyRow = ECast (ERow (map (ECol r) (k ::: ks))) (TyBuiltin TText)
          hashed = EFnCall (Catalog FnHashTextExtended) [EBinOp OpConcat (ELit tag) keyRow, ELit (LitInt 0)]
          ids = MkSelectStmt [] (BodySingle (MkSelectCore SelectDistinctAll (SelectExpr hashed (Labelled ident) ::: [])
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
                  [FromUnnest arrays r (FnCols (k :: ks))] NoWhere [] NoHaving)) [] NoLimit NoOffset in
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
                  [FromUnnest arrays r (FnCols (k :: ks))]
                  (WhereExpr (Holds (EBinOp OpEq (EFnCall (Catalog FnCardinality) [whole]) (ELit (LitInt 0))) ::: [])) [] NoHaving)) [] NoLimit NoOffset in
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
                  [FromUnnest arrays r (FnCols (k :: ks))] NoWhere [] NoHaving)) [] NoLimit NoOffset in
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      Found (MkSelectStmt [] (BodySingle (MkSelectCore SelectAll
               (SelectExpr (EFnCall (Catalog FnAdvisoryXactLock) [ECol d ident]) DerivedLabel ::: [])
               [FromSubquery NonLateral ids d] NoWhere [] NoHaving))
             [MkOrderItem (ECol d ident) SortAsc] NoLimit NoOffset)
    _ => Missing

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
||| A stored relation's maintenance function planned: its relation, its reached keys' heading (its parameters are the
||| reached keys' arrays, one a key attribute in heading order, $1 … $k), its kernel's statements in order, each with its plan's advice,
||| and its name in the installation's internals, the digest of exactly what it runs (a changed body is another
||| function, as a write's is).
=======
=======
||| A maintenance function's locks of its relation's groups (each arm's constants, Plan.Catalogue's armGroup): one a
||| group, in lock id order, exclusive where the call reaches the group whole (its place among the groups in `whole`,
||| the call's int4 array) and shared elsewhere, before any key's lock, so a call reaching a group whole excludes every
||| call reaching keys of the relation, and calls reaching keys exclude only each other, by key. Their count is the
||| schema's (the relation's arms), never the data's.
||| `SELECT CASE WHEN g.i = ANY(whole) THEN pg_advisory_xact_lock(g.id) ELSE pg_advisory_xact_lock_shared(g.id) END
|||  FROM unnest(ARRAY[<id>, …], ARRAY[0, …]) AS g(id, i) ORDER BY g.id`, a group's id hashtextextended of the relation's
||| qualified name, `#` and the row text of its constants.
groupLock : QualName -> List1 (List1 (SqlExpr n NotNull)) -> SqlExpr n NotNull -> Lookup (SelectStmt n)
groupLock rel groups whole = case textLit (rel.schema.schemaText ++ "." ++ rel.name ++ "#") of
    IsTextLit tag =>
      let g = aliasIdent (MkOccId 0)
          idCol = spell (FenceColumn 0)
          ixCol = spell (FenceColumn 1)
          idOf = \cs => EFnCall (Catalog FnHashTextExtended) [EBinOp OpConcat (ELit tag) (ECast (ERow cs) (TyBuiltin TText)), ELit (LitInt 0)]
          ids = EArray (TyBuiltin TInt8) (map idOf (forget groups))
          places = EArray (TyBuiltin TInt4) (map (\(i, _) => ELit (LitInt (cast i))) (indexed (forget groups)))
          locked = ECase ((EEqAny (ECol g ixCol) whole, EFnCall (Catalog FnAdvisoryXactLock) [ECol g idCol]) ::: [])
                         (EFnCall (Catalog FnAdvisoryXactLockShared) [ECol g idCol]) in
      Found (MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (SelectExpr locked DerivedLabel ::: [])
               [FromUnnest (ids ::: [places]) g (FnCols [idCol, ixCol])] NoWhere [] NoHaving))
             [MkOrderItem (ECol g idCol) SortAsc] NoLimit NoOffset)
    _ => Missing

>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A row hook of a stored relation: a function the relation's maintenance performs once, after its kernels, over the
||| rows they removed and then those they added, each as one array a column (`columns`, positions in the stored
||| heading, in the hook's own order), so a structure kept beside the table (a rank index's counts) moves with its rows
||| in the same transaction, by the same keys, never by a trigger.
public export
record RowHook where
  constructor MkRowHook
  function : QualIdent
  columns : List1 Nat


||| The hooks' columns, each once, in heading order.
export
hookedColumns : List RowHook -> List Nat
hookedColumns hs = sort (nub (concatMap (\h => forget h.columns) hs))

||| A stored relation's maintenance function planned: its relation, its reached keys' heading, its statements'
||| parameters (the reached keys' arrays, one a key attribute in heading order, the function's own, $1 … $k; then the
||| captured rows' arrays, removed and added for each captured column, its locals: `captured`), its kernel's statements in
||| order, each with its plan's advice, each dependent stored relation's maintenance called over the keys the captured
||| rows reach of it (its cascades), and its name in the installation's internals, the digest of exactly what it runs (a
||| changed body is another function, as a write's is).
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
public export
record PlannedMaintenance {0 r : Roster} {0 s : CheckedSchema} (plan : IndexPlan s) where
  constructor MkPlannedMaintenance
  relation : QualName
  keys : Heading r
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  ||| Its first statement: the reached keys' locks (maintenanceLock).
  lock : SelectStmt (length (attributes keys))
  statements : List (KernelStatement, Stmt {r} plan (length (attributes keys)))
  name : Obj
=======
  params : List (StmtParam r)
  ||| Its first statement: the reached keys' locks (maintenanceLock).
  lock : SelectStmt (length params)
=======
  params : List (StmtParam r)
  ||| Its first statements: its groups' locks (groupLock, where it has groups), then the reached keys' (maintenanceLock).
  locks : List1 (SelectStmt (length params))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  params : List (StmtParam r)
  ||| Its first statement: the reached keys' locks (maintenanceLock).
  lock : SelectStmt (length params)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  statements : List (KernelStatement, Stmt {r} plan (length params))
  cascades : List (QualName, Stmt {r} plan (length params))
  name : Obj
  ||| The stored relation's heading, and the row hooks its kernels feed (each kernel's RETURNING of `hooked`, the
  ||| captured columns by heading position, labelled `c_<j>` in `hooked`'s order: removed rows' first, an update's added
  ||| ones' after them, `c_<length hooked + j>`): every column where a dependent's cascade reads them, else the hooks'.
  stored : Heading r
  hooks : List RowHook
  hooked : List Nat

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162


||| A publication of a derived relation read binding its declared key's first `bound` columns, planned: its advice.
public export
record KeyPrefixAdvice where
  constructor MkKeyPrefixAdvice
  publication : QualName
  bound : Nat
  advice : Advice

||| Every proved read of an installation planned against its one index plan. Built by `planCatalogue` alone.
export
record PlannedCatalogue {0 r : Roster} (0 s : CheckedSchema) (ap : (AccessProofs r)) where
  constructor MkPlannedCatalogue
  installationIndexes : (IndexPlan s)
  ||| Each index of the plan with its name, spelled once ((Spelling r).indexName): the names every read's advice holds, the
  ||| ones the DDL creates.
  indexNames : IndexNames installationIndexes.indexes
  reads : List (PlannedRead {r} (proofViews ap) installationIndexes)
  ||| Every release planned, in `releasedReads`' order: the reader owner's entries.
  derivedReads : List (PlannedDerivedRead {r} ForRelease (proofViews ap) installationIndexes)
  ||| Every publication of a derived relation planned, in the publications' order: its source views' bodies.
  publicationReads : List (PlannedDerivedRead {r} ForPublication (proofViews ap) installationIndexes)
  ||| Each publication of a derived relation's read at each prefix of its declared key, planned: its advice.
  publicationKeyAdvice : List KeyPrefixAdvice
  ||| Every stored derived relation's fill (Analysis.Storage), one each: the rows its table is created with.
  fillReads : List (PlannedDerivedRead {r} ForFill (proofViews ap) installationIndexes)
  ||| The installation's catalogue (Analysis.Catalogue.catalogueOf) and its lock plan (Analysis.Robust.planLocks), built
  ||| once here: every lowering reads them, none derives them again.
  catalogue : AC.Catalogue
  robust : RobustPlan catalogue
  ||| Each stored relation's maintenance function, every write that changes it calling it.
  maintenance : List (PlannedMaintenance {r} installationIndexes)
  writes : List (PlannedWrite {r} (proofViews ap) installationIndexes catalogue robust)

||| The installation's index plan: the indexes the DDL creates, the ones every planned read seeks.
export
catalogueIndexes : (PlannedCatalogue {r} cs) ap -> (IndexPlan cs)
catalogueIndexes = installationIndexes

||| Each index of the plan with the one name its advice and its DDL spell.
export
catalogueIndexNames : (pc : (PlannedCatalogue {r} cs) ap) -> IndexNames (catalogueIndexes pc).indexes
catalogueIndexNames pc = pc.indexNames

||| Every planned read, in the catalogue's program order.
export
plannedReads : (pc : (PlannedCatalogue {r} cs) ap) -> List (PlannedRead {r} (proofViews ap) (catalogueIndexes pc))
plannedReads pc = pc.reads

||| Every planned release, one reader-owner entry each.
export
plannedDerivedReads : (pc : (PlannedCatalogue {r} cs) ap) -> List (PlannedDerivedRead {r} ForRelease (proofViews ap) (catalogueIndexes pc))
plannedDerivedReads pc = pc.derivedReads

||| Every stored derived relation's fill, as the DDL creates its table with it: the relation, the relations its statement
||| reads, and the statement.
export
plannedFills : (PlannedCatalogue {r} cs) ap -> List PlannedFill
plannedFills pc = map (\d => MkPlannedFill d.released (map fst d.columnsRead) d.statement) pc.fillReads

||| Every planned publication of a derived relation, one source view body each.
export
plannedPublicationReads : (pc : (PlannedCatalogue {r} cs) ap) -> List (PlannedDerivedRead {r} ForPublication (proofViews ap) (catalogueIndexes pc))
plannedPublicationReads pc = pc.publicationReads

||| Each publication of a derived relation's keyed reads' advice, one per prefix of its declared key.
export
plannedPublicationKeyAdvice : (PlannedCatalogue {r} cs) ap -> List KeyPrefixAdvice
plannedPublicationKeyAdvice pc = pc.publicationKeyAdvice

||| The installation's catalogue, as the planner built it.
export
plannedCatalogueOf : (PlannedCatalogue {r} cs) ap -> AC.Catalogue
plannedCatalogueOf = (.catalogue)

||| The installation's lock plan over that catalogue.
export
plannedRobust : (pc : (PlannedCatalogue {r} cs) ap) -> RobustPlan (plannedCatalogueOf pc)
plannedRobust pc = pc.robust

||| Every planned write, in the catalogue's program order.
export
plannedWrites : (pc : (PlannedCatalogue {r} cs) ap) ->
  List (PlannedWrite {r} (proofViews ap) (catalogueIndexes pc) (plannedCatalogueOf pc) (plannedRobust pc))
plannedWrites pc = pc.writes

||| Each stored relation's maintenance function the catalogue plans.
export
plannedMaintenance : (pc : (PlannedCatalogue {r} cs) ap) -> List (PlannedMaintenance {r} (catalogueIndexes pc))
plannedMaintenance pc = pc.maintenance

refuseAt : JsonPath -> RefusalKind -> Outcome a
refuseAt p k = Refused (MkNonEmpty (MkRefusal (InDescription p) k) [])

-- A planner's answer as the pipeline's: a form it does not plan yet (a wide region's fence whose own accesses leave
-- one of its relations unreached) is NotImplemented at the program's node, a term the closure refuses keeps its
-- refusals, and every other answer is the planner's own error (a malformed problem, a missing seek, a plan that fails its
-- validation, a projection fault): an internal compiler error naming it.
planned : JsonPath -> Either PlanRefusal a -> Outcome a
planned _ (Right x) = Done x
planned at (Left (FormNotPlanned what)) = refuseAt at (NotImplemented what)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
planned at (Left (PositionedNotBounded why)) = refuseAt at (PositionedUnbounded why)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
planned at (Left (PositionedNotBounded why)) = refuseAt at (PositionedUnbounded why)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
planned at (Left (PositionedNotBounded why)) = refuseAt at (PositionedUnbounded why)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
planned _ (Left (TermRefused rs)) = Refused rs
planned _ (Left (TermBroken ice)) = Internal ice
planned at (Left RegionUnclosed) = refuseAt at (NotImplemented PlanUnclosedSelection)
planned at (Left (FenceUnbuilt (FenceUngrounded _))) = refuseAt at (NotImplemented PlanUngroundedFence)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
planned at (Left x) = refuseAt at (NotImplemented (CallWhereConcurrencyProofReads (dbgWhy x)))
  where
    dbgWhy : PlanRefusal -> String
    dbgWhy (FenceUnbuilt _) = "DBG FenceUnbuilt"
    dbgWhy (ProblemMalformed _) = "DBG ProblemMalformed"
    dbgWhy (NoCompletePlan _) = "DBG NoCompletePlan"
    dbgWhy (PlanInvalid _ _) = "DBG PlanInvalid"
    dbgWhy (SeekNotPlanned n) = "DBG SeekNotPlanned " ++ show n
    dbgWhy (PositionPastRegion n) = "DBG PositionPastRegion " ++ show n
    dbgWhy ArmNotSet = "DBG ArmNotSet"
    dbgWhy _ = "DBG other"
=======
planned at (Left _) = Internal (MkIce InPlanCatalogue (Rejected PlanFailed (SubjectNode at)))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
planned at (Left _) = Internal (MkIce InPlanCatalogue (Rejected PlanFailed (SubjectNode at)))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
planned at (Left _) = Internal (MkIce InPlanCatalogue (Rejected PlanFailed (SubjectNode at)))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- A term Logical.Sql refuses to spell is the author's (its refusals), a nested child whose parent rows its top region
-- does not read a form not planned yet (at the program's node); every other fault is the planner's own error.
projected : {0 ar : Nat} -> JsonPath -> (StatementSpelling r) ar -> SelectShape ar -> PlanEntry {r} ip h -> Outcome (PrintedSelect ar)
projected at st shape e = case projectSelect st shape e of
  Right p => Done p
  Left (TermRefused rs) => Refused rs
  Left (TermInternal ice) => Internal ice
  Left ParentRowsBelowTop => refuseAt at (NotImplemented PlanChildBelowTop)
  Left _ => Internal (MkIce InPlanCatalogue (Rejected PlanNotProjecting WholeInstallation))

-- The atom sizes of a read's outermost term: no let binding encloses it.
topSizes : SizeEnv -> AtomSizes
topSizes sz = MkAtomSizes (const (Unknown UnreadableView)) sz.callRows sz.relationRows

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
-- How a ready read is planned: as one statement, its whole result, or as a keyset page's two.
data ReadPaging = WholeRead | KeysetRead
=======
-- How a ready read is planned: as one statement, its whole result, or as a keyset page's two, or as a positioned
-- page's one, from the row its rank index finds at its position.
data ReadPaging = WholeRead | KeysetRead | PositionedRead RankDemand
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
-- How a ready read is planned: as one statement, its whole result, or as a keyset page's two, or as a positioned
-- page's one, from the row its rank index finds at its position.
data ReadPaging = WholeRead | KeysetRead | PositionedRead RankDemand
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
-- How a ready read is planned: as one statement, its whole result, or as a keyset page's two, or as a positioned
-- page's one, from the row its rank index finds at its position.
data ReadPaging = WholeRead | KeysetRead | PositionedRead RankDemand
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- A nested read's child made ready to plan as its own statement: its name and cardinality, the heading of the parent
-- columns it is sent (those it reads) and their positions in its parent's result, its term (those rows dependently joined to its relation,
-- ordered by its result order, then optimized, so lateral decorrelation fuses the join into one region and each parent
-- row drives the child's keyed reads), the term's demands and its own children, each over its rows.
data ReadyChild : {0 r : Roster} -> (0 s : CheckedSchema) -> Type where
  MkReadyChild : String -> Cardinality -> (sent : Heading r) -> (positions : List Nat) -> (head : Heading r) -> Rel {r} [] [] head
              -> List (SeekDemand s) -> List (ReadyChild {r} s) -> ReadyChild {r} s

-- Every demand of children and their children, each child's own, then its children's, in order.
childDemands : List (ReadyChild {r} s) -> List (SeekDemand s)
childDemands [] = []
childDemands (MkReadyChild _ _ _ _ _ _ ds kids :: more) = ds ++ (childDemands kids ++ childDemands more)

-- A read made ready to plan: optimized (its root as Logical.Build ordered it), its root's keyed reads, its children,
-- its node and the proofs of every principal serving it.
record Ready {0 r : Roster} (0 s : CheckedSchema) (0 views : (PolicyViews r)) where
  constructor MkReady
  ref : ProgramRef
  proved : NonEmpty (ReadProof views ref)
  ir : (ReadIR r)
  at : JsonPath
  sizes : SizeEnv
  head : (Heading r)
  term : Rel {r} [] [] head
  rootDemands : List (SeekDemand s)
  children : List (ReadyChild {r} s)
  paged : ReadPaging

-- A ready read's demands: its root's, then its children's.
readyDemands : (Ready {r} s) v -> List (SeekDemand s)
readyDemands rd = rd.rootDemands ++ childDemands rd.children

-- Thinning the rows above a parent away.
dropAll : (rows : List (Heading r)) -> Thin {r} [] rows
dropAll [] = ThinId
dropAll (_ :: rows) = Drop (dropAll rows)

-- A child's parent rows as a relation: the rows its statement is sent (Logical.Rel's RowsOfParent), a bag (two parent
-- rows may agree on every column it is sent).
parentRowsRel : (p : Heading r) -> Rel {r} [] [] p
parentRowsRel p = mkJoin p (AtomsSnoc AtomsNil (AtomRows RowsOfParent p)) [] (identityProj {ctx = []} p) BagHead

-- The heading of `p`'s attributes at the positions `keep` names.
keptHeading : (p : Heading r) -> List Nat -> Outcome (Heading r)
keptHeading p keep =
  case mkHeading (map snd (filter (\(i, _) => elem i keep) (zip (natsBelow (length p.attributes)) p.attributes))) of
    HeadingOk h _ => Done h
    AttributeTwice _ => Internal (MkIce InPlanCatalogue (Rejected PlanFailed WholeInstallation))

-- A column of `p` as the column of its name in `p'` (a heading of some of `p`'s attributes), where `p'` keeps it.
keptCol : {p : Heading r} -> (p' : Heading r) -> {0 tp : ScalarTy r} -> ColIx p tp -> Lookup (ColIx p' tp)
keptCol {p} p' (MkColIx pos tp _) = case indexList pos p.attributes of
  Found a => case lookupColNamed p' a.attributeName of
    ColFound t c => case decEq t tp of
      Yes Refl => Found c
      No _ => Missing
    ColMissing => Missing
  Missing => Missing

-- The positions of the columns of its parent row a child reads: a column is read when the child does not move to its
-- parent row without it. A child reading none is sent its parent rows' first column, whose length numbers them.
columnsRead : (p : Heading r) -> Rel {r} [] [p] ch -> Outcome (List Nat)
columnsRead p own =
  let every = natsBelow (length p.attributes) in
  andThen (gatherAll (\i => mapOutcome (\without => readWithout i without) (keptHeading p (filter (/= i) every))) every) $ \reads =>
  Done (case the (List Nat) (concat reads) of
          [] => take 1 every
          is => is)
  where
    -- column `i` when the child does not move to its parent row without it
    readWithout : Nat -> Heading r -> List Nat
    readWithout i without = case strengthenRel (Narrow (keptCol without) (Thinned ThinId)) own of
      StrongRel _ => Prelude.Nil
      RelReadsDropped => [i]

-- Each child of a parent of heading `p` made ready, `above` the rows over that parent: the child's relation reads its
-- parent's row as correlation row 0, so dependently joined to the parent rows it is a relation of its own. It is sent
-- only the parent columns it reads (its correlation row narrowed to them, `sent`, at their positions `read` in the
-- parent's result); one reading a row above its parent (which its parent rows do not carry) is not planned yet. Beside
-- the children, the relations their terms read whole (termReads), which the read's declared scans must each meet.
readyChildren : (cs : CheckedSchema) -> {kids : List (OutChild (rosterOf (envOf cs)))} -> Dependencies -> DeclaredScans -> OptFacts (rosterOf (envOf cs)) -> DeclPath -> JsonPath -> (p : Heading (rosterOf (envOf cs)))
             -> (above : List (Heading (rosterOf (envOf cs)))) -> Children {r = rosterOf (envOf cs)} [] (p :: above) kids -> Outcome (List (ReadyChild {r = rosterOf (envOf cs)} cs), List QualName)
readyChildren _ _ _ _ _ _ _ _ NoChildren = Done ([], [])
readyChildren cs deps scans facts path at p above (Child n card (MkNestedPlan {h = ch} root order grand) more) =
  case strengthenRel (Thinned (Keep (dropAll above))) root of
    RelReadsDropped => refuseAt at (NotImplemented PlanChildReadsAncestor)
    StrongRel whole =>
      andThen (columnsRead p whole) $ \read =>
      andThen (keptHeading p read) $ \sent =>
      case strengthenRel (Narrow (keptCol sent) (Thinned ThinId)) whole of
        RelReadsDropped => Internal (MkIce InPlanCatalogue (Rejected PlanFailed (SubjectNode at)))
        StrongRel own =>
          let joined = orderedRootBy (resultOrderBy ch order own) (mkDJoin DInner (parentRowsRel sent) own (InnerOut ch (identityProj {ctx = [sent]} ch))) in
          andThen (optimizeRel facts joined) $ \o =>
          let term = optimizedTerm o in
          -- its seeks are demanded of the regions its plan reads (a grouped child's one fused region, Plan.Rel)
          andThen (planned at (plannedRegions term)) $ \(RegionsOf regions) =>
          andThen (termReads cs deps scans path at regions) $ \tr =>
          andThen (readyChildren cs deps scans facts path at ch (p :: above) grand) $ \(grandkids, gw) =>
          mapOutcome (\(others, ow) => (MkReadyChild n card sent read ch term tr.demands grandkids :: others, tr.wholes ++ gw ++ ow))
            (readyChildren cs deps scans facts path at p above more)

-- One proved read made ready: optimized (Opt.Passes), an unpaged root and its children or a flat keyset page, its
-- demands read off the terms that run (so the installation's index plan serves exactly what runs), and each scan it
-- declares read whole by one of them (scansUsed). Its proofs are its own by their type.
ready : Dependencies -> (cs : CheckedSchema) -> Definitions (rosterOf (envOf cs)) -> {0 v : PolicyViews (rosterOf (envOf cs))} -> OptFacts (rosterOf (envOf cs)) -> ProvedRead {r = rosterOf (envOf cs)} v -> Outcome ((Ready {r = rosterOf (envOf cs)} cs) v)
ready deps cs defs facts pr =
  -- a derived relation the read still reads by its name (a test's inner side) is read through its definition, bound
  -- once as a let of its own statement, before the read is optimized
  andThen (optimizeRead (declaredCallBounds cs) facts ({ readPlan $= boundPlan } (provedReadIR pr))) $ \o =>
  case optimizedRead o of
    ir@(MkReadIR path at card _ _ (MkNestedPlan {h} root order kids) Unpaged _ scans premise) =>
      andThen (provedCardinality cs path.declName at card premise root) $ \_ =>
      andThen (termReads cs deps scans path at root) $ \tr =>
      andThen (readyChildren cs deps scans facts path at h [] kids) $ \(children, cw) =>
      mapOutcome (\_ => MkReady (provedReadRef pr) (provedReadProofs pr) ir at (optimizedSizes o) h root tr.demands children WholeRead)
        (scansUsed path at scans (tr.wholes ++ cw))
    ir@(MkReadIR path at card _ _ (MkNestedPlan {h} root order NoChildren) (Paged PageKeyset) _ scans premise) =>
      andThen (provedCardinality cs path.declName at card premise root) $ \_ =>
      andThen (termReads cs deps scans path at root) $ \tr =>
      mapOutcome (\_ => MkReady (provedReadRef pr) (provedReadProofs pr) ir at (optimizedSizes o) h root tr.demands [] KeysetRead)
        (scansUsed path at scans tr.wholes)
    MkReadIR _ at _ _ _ (MkNestedPlan _ _ (Child _ _ _ _)) (Paged _) _ _ _ => refuseAt at (NotImplemented PlanPagedNestedRead)
    MkReadIR _ at _ _ _ _ (Paged PageBidirectional) _ _ _ => refuseAt at (NotImplemented PlanBidirectionalPage)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    MkReadIR _ at _ _ _ _ (Paged PagePositioned) _ _ _ => refuseAt at (NotImplemented PlanPositionedPage)
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    ir@(MkReadIR path at card _ _ (MkNestedPlan {h} root order NoChildren) (Paged PagePositioned) _ scans premise) =>
      andThen (provedCardinality cs path.declName at card premise root) $ \_ =>
      andThen (rankDemandOf at root) $ \d =>
      andThen (termReads cs deps scans path at root) $ \tr =>
      mapOutcome (\_ => MkReady (provedReadRef pr) (provedReadProofs pr) ir at (optimizedSizes o) h root tr.demands [] (PositionedRead d))
        (scansUsed path at scans tr.wholes)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  where
    boundPlan : NestedPlan {r = rosterOf (envOf cs)} [] [] t -> NestedPlan {r = rosterOf (envOf cs)} [] [] t
    boundPlan (MkNestedPlan root order kids) = MkNestedPlan (bindDerivedReads defs root) order kids

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
-- A read's parameters in $n order: each scalar parameter one, each field of a relation parameter one array.
stmtParamsOf : List (ParamSpec r) -> List (StmtParam r)
stmtParamsOf = concatMap (\p => case p of
  ScalarParam n t => [ScalarArg n t]
  RowsParam n h => map (RowsField n) h.attributes)
=======
-- A read's parameters in $n order: each scalar parameter one, each relation parameter one array of its row type.
stmtParamsOf : List (ParamSpec r) -> List (StmtParam r)
stmtParamsOf = concatMap (\p => case p of
  ScalarParam n t => [ScalarArg n t]
  RowsParam n h => [RowsArg n h])
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- The program parameters of `ps` a statement's term reads (Logical.Rel's relParams), in their order, its own ones (a
-- page's, a child's parent rows) kept: a statement binds exactly what it reads, so no `$n` of it is one no term of it
-- types (a sibling statement's parameter, which PostgreSQL could not type: 42P18 at its Parse).
readBy : Rel {r} [] cenv h -> List (StmtParam r) -> List (StmtParam r)
readBy term ps = filter bound ps
  where
    reads : List (ParamRead r)
    reads = relParams term
    bound : StmtParam r -> Bool
    bound (ScalarArg n t) = elem (ReadsScalar (KParam n t)) reads
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
    bound (RowsField n _) = elem (ReadsRows (RowsOfParam n)) reads
=======
    bound (RowsArg n _) = elem (ReadsRows (RowsOfParam n)) reads
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    bound _ = True

||| The rows split read n feeds its change: its columns (`SplitColumn n`), named by a rows name no author's parameter
||| can spell (`#` is no name character).
public export
data SplitRows = MkSplitRows Nat

export
Show SplitRows where
  show (MkSplitRows n) = "#split" ++ show n

||| A relation over the program's lets (`ls`, the latest first) with each let read as its split read's rows (`ns`, each
||| let's split read's number, aligned with `ls`), so every statement reading a let reads the one fill of its columns,
||| never its body again.
export
closeLets : (ls : List (Heading r)) -> Vect (length ls) Nat -> Rel {r} ls c h -> Rel {r} [] c h
closeLets [] [] q = q
closeLets (l :: ls) (n :: ns) q = closeLets ls ns (replaceLetAtom q (ClosedRows (RowsOfParam (show (MkSplitRows n))) l))

||| Each let's split read's number aligned with the lets' relation environment (the latest first), from the catalogue's
||| numbers (the first let first); lengths that differ are the catalogue disagreeing with the program it was built of.
export
letNumbers : (ls : List (Heading r)) -> List Nat -> Outcome (Vect (length ls) Nat)
letNumbers ls ns = go ls (reverse ns)
  where
    go : (xs : List (Heading r)) -> List Nat -> Outcome (Vect (length xs) Nat)
    go [] [] = Done []
    go (_ :: xs) (n :: rest) = mapOutcome (n ::) (go xs rest)
    go _ _ = Internal (MkIce InPlanCatalogue (LengthsDiffer PairSplitReads WholeInstallation))

mutual
  ||| A nested plan over the program's lets with each let read as its split read's rows (closeLets), at every depth.
  export
  closePlan : (ls : List (Heading r)) -> Vect (length ls) Nat -> NestedPlan {r} ls c t -> NestedPlan {r} [] c t
  closePlan ls ns (MkNestedPlan root o kids) = MkNestedPlan (closeLets ls ns root) o (closeKids ls ns kids)

  closeKids : (ls : List (Heading r)) -> Vect (length ls) Nat -> Children {r} ls c cs -> Children {r} [] c cs
  closeKids _ _ NoChildren = NoChildren
  closeKids ls ns (Child n card p ks) = Child n card (closePlan ls ns p) (closeKids ls ns ks)

||| A change over the program's lets with its input read as their split reads' rows (closeLets); its guards and
||| assignment read the input row alone.
export
closeChange : (ls : List (Heading r)) -> Vect (length ls) Nat -> Change r ls -> Change r []
closeChange ls ns (MkChange op th tref ih input gs asg) = MkChange op th tref ih (closeLets ls ns input) gs asg

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
=======
||| The name of a stored relation's maintenance function's keys parameter: the reached keys, one array per key attribute
||| (ColumnOf).
export
reachedParam : String
reachedParam = "reached"

||| The rows a stored relation's maintenance captured, as a dependent's maintenance reads them: the rows its kernels
||| removed (an update's rows before it), and those they added (after it), each one array a captured column, each a rows
||| parameter of a name no author's parameter can spell (`#` is no name character).
public export
data CapturedRows = RemovedRows | AddedRows

export
Show CapturedRows where
  show RemovedRows = "#removed"
  show AddedRows = "#added"

>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- The $n of each binding, by its position in the statement's parameters: a scalar parameter's one slot, of the type
-- its term states; a relation parameter's one array per field, exactly its heading's fields in its heading's order.
-- A name the statement does not bind, or binds at another type or heading, is an internal error: its terms are its
-- program's own, typed by the same check that made its parameters.
export
paramAt : (ps : List (StmtParam r)) -> ParamKey -> (k : (ParamKind r)) -> Outcome (ParamSql (length ps) k)
paramAt {r} ps key (ParamScalar t) = mapOutcome EParam (go ps)
  where
    go : (qs : List (StmtParam r)) -> Outcome (Fin (length qs))
    go [] = Internal (MkIce InPlanCatalogue (Missed (LookupMember MParameter WholeInstallation)))
    go (ScalarArg m t' :: rest) =
      if ByName m == key
        then if t' == t then Done FZ else Internal (MkIce InPlanCatalogue (Mistyping (TermType (icedTy t) (icedTy t'))))
        else mapOutcome FS (go rest)
    go (_ :: rest) = mapOutcome FS (go rest)
paramAt {r} ps _ (ParamPage pp) = mapOutcome EParam (go ps)
  where
    go : (qs : List (StmtParam r)) -> Outcome (Fin (length qs))
    go [] = Internal (MkIce InPlanCatalogue (Missed (LookupMember MParameter WholeInstallation)))
    go (PageArg pp' :: rest) = if pp' == pp then Done FZ else mapOutcome FS (go rest)
    go (_ :: rest) = mapOutcome FS (go rest)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
paramAt {r} ps key (ParamRows h) = case go ps of
  (f :: fs) => if map fst (f :: fs) == h.attributes
                 then Done (map (EParam . snd) (f ::: fs))
                 else Internal (MkIce InPlanCatalogue (Mistyping (TwoHeadings WholeInstallation)))
  [] => Internal (MkIce InPlanCatalogue (Missed (LookupMember MParameter WholeInstallation)))
  where
    go : (qs : List (StmtParam r)) -> List ((Attribute r), Fin (length qs))
    go [] = []
    go (RowsField m a :: rest) = if ByName m == key then (a, FZ) :: map (map FS) (go rest) else map (map FS) (go rest)
    go (SplitColumn rg a :: rest) = if ByName (show (MkSplitRows rg)) == key then (a, FZ) :: map (map FS) (go rest) else map (map FS) (go rest)
    go (AddedColumn q a :: rest) = if AddedKey q == key then (a, FZ) :: map (map FS) (go rest) else map (map FS) (go rest)
    go (ParentField a :: rest) = if ParentKey == key then (a, FZ) :: map (map FS) (go rest) else map (map FS) (go rest)
=======
paramAt {r} ps key (ParamRows h) = case rowArg ps of
  Found (h', k) => if h'.attributes == h.attributes then Done (RowArray (EParam k))
                   else Internal (MkIce InPlanCatalogue (Mistyping (TwoHeadings WholeInstallation)))
  Missing => case go ps of
    (f :: fs) => if map fst (f :: fs) == h.attributes
                   then Done (ColumnArrays (map (EParam . snd) (f ::: fs)))
                   else Internal (MkIce InPlanCatalogue (Mistyping (TwoHeadings WholeInstallation)))
    [] => Internal (MkIce InPlanCatalogue (Missed (LookupMember MParameter WholeInstallation)))
  where
    -- a relation parameter of the key's name: its one row-typed array
    rowArg : (qs : List (StmtParam r)) -> Lookup (Heading r, Fin (length qs))
    rowArg [] = Missing
    rowArg (RowsArg m h' :: rest) = if ByName m == key then Found (h', FZ) else mapLookup (map FS) (rowArg rest)
    rowArg (_ :: rest) = mapLookup (map FS) (rowArg rest)
    -- the function's filled columns of the key: one array a column
    go : (qs : List (StmtParam r)) -> List ((Attribute r), Fin (length qs))
    go [] = []
    go (SplitColumn rg a :: rest) = if ByName (show (MkSplitRows rg)) == key then (a, FZ) :: map (map FS) (go rest) else map (map FS) (go rest)
    go (AddedColumn q a :: rest) = if AddedKey q == key then (a, FZ) :: map (map FS) (go rest) else map (map FS) (go rest)
    go (ParentField a :: rest) = if ParentKey == key then (a, FZ) :: map (map FS) (go rest) else map (map FS) (go rest)
    go (ColumnOf m a :: rest) = if ByName (case m of { ReachedKeys => reachedParam; RemovedCaptured => show RemovedRows; AddedCaptured => show AddedRows }) == key then (a, FZ) :: map (map FS) (go rest) else map (map FS) (go rest)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    go (_ :: rest) = map (map FS) (go rest)

-- A statement's spelling over its parameters: the program's claims and stamp (the lowering's), each parameter the
-- `$n` its position binds.
paramSpelling : (Spelling r) -> ClaimSide -> (ps : List (StmtParam r)) -> (StatementSpelling r) (length ps)
paramSpelling sp side ps = { stmtParam := paramAt ps } (sp.statement side)

-- Every relation occurrence of a region's chosen plan, with its owner, probe and scan predicates; a fence's
-- occurrences are its chosen plan's, found by walking the fences before the region reading it, each move into a
-- shorter telescope. A seek's index is its scan's own element of the installation's index plan.
mutual
  occurrencesIn : {n, fv : Nat} -> (ixp : IndexPlan cs) -> Tele (FencePlan {r} ixp) fv -> (region : JoinRegion {r} ixp fv n) -> JoinPlan {r} region
               -> Outcome (List ((Occurrence {r}) ixp))
  occurrencesIn ixp env region (Join _ _ _ o i) =
    andThen (occurrencesIn ixp env region o) $ \a =>
    mapOutcome (a ++) (occurrencesIn ixp env region i)
  occurrencesIn ixp env region (Scan rg k) =
    scanned (relAt region rg).source (accessAt (relAt region rg).accesses k)
    where
      one : OccId -> Owner -> Probe {r} ixp -> Outcome (List ((Occurrence {r}) ixp))
      one occ owner probe = Done [MkOccurrence occ owner probe Unlocked (map MkScanPredicate (scanPredicates region rg))]
  
      -- A table is read by its own index seek, by its type.
      scanned : (source : RelSource {r} fv) -> Access {r} ixp n source -> Outcome (List ((Occurrence {r}) ixp))
      scanned (FencedRel _ f) _ = fenceOccurrences ixp env f
      scanned (TableRel occ rel spelled) acc = case acc.scan of
        IndexScan ts => one occ (OwnRelation rel spelled) (IndexSeek ts.index ts.member ts.spelled ts.shape)
        WholeScan _ => one occ (OwnRelation rel spelled) TableScan
      scanned (ArrayRows occ _) _ = one occ StatementRows RowsScan
      scanned (BuiltinRows occ _) _ = one occ StatementRows RowsScan
      scanned (ImportView occ _ v _) _ = one occ (Imported v) RowsScan

  fenceOccurrences : {fv : Nat} -> (ixp : IndexPlan cs) -> Tele (FencePlan {r} ixp) fv -> Fin fv -> Outcome (List ((Occurrence {r}) ixp))
  fenceOccurrences {fv = Z} _ Lin f = absurd f
  fenceOccurrences {fv = S j} ixp (t :< fp) f = case peel f of
    LastOne => case fp of
      MkFencePlan (MkFence _ _ (RegionBody _ _) _) (ChosenRegion rp) => occurrencesIn ixp t rp.region rp.plan
      -- a statement fence's occurrences are its own problems', which occurrencesOf walks (problemsOf)
      MkFencePlan (MkFence _ _ (StatementBody _ _) _) ChosenStatement => Done []
    Earlier e => fenceOccurrences ixp t e

-- The occurrences of a planned statement: every part's (its own, each arm's, each statement fence's); a problem's are
-- its join plan's, then its constant probes' (each its relation's own key seek); a row's its constant probes' alone.
occurrencesOf : (ixp : IndexPlan cs) -> PlanEntry {r} ixp h -> Outcome (List ((Occurrence {r}) ixp))
occurrencesOf {r} ixp e = mapOutcome concat (gatherAll (\(_, p) => partOccurrences p) (problemsOf e.node))
  where
    -- a probe over one relation is its key seek's occurrence; one over a sublink fence has none of its own (the fence's
    -- statement's occurrences are its problems', which problemsOf walks)
    probeOccurrence : ConstProbe {r} ixp fv -> List ((Occurrence {r}) ixp)
    probeOccurrence (BySeek p) = [MkOccurrence p.occurrence (OwnRelation p.relation p.table)
                                    (IndexSeek p.seek.index p.seek.member p.seek.spelled p.seek.shape) Unlocked [MkScanPredicate p.pred.spell]]
    probeOccurrence (ByFence _ _) = []
    problemOccurrences : ProblemPlan {r} ixp h' -> Outcome (List ((Occurrence {r}) ixp))
    problemOccurrences pp = mapOutcome (++ concatMap probeOccurrence pp.top.region.probes) (occurrencesIn ixp pp.fences pp.top.region pp.top.plan)
    partOccurrences : PlanPart {r} ixp -> Outcome (List ((Occurrence {r}) ixp))
    partOccurrences (ProblemPart pp) = problemOccurrences pp
    partOccurrences (RowPart row) = Done (concatMap probeOccurrence row.rowProbes)

-- A keyset page's cursor: the result columns its root region's wanted order reads (Analysis.Closure's, each key
-- the output column it orders by), in that order; the planner's anchor compares its parts with exactly these keys.
cursorOf : JsonPath -> (h : (Heading r)) -> Rel {r} [] [] h -> Outcome (List1 (Attribute r))
cursorOf at h rg = andThen (decompose rg) (\rs => case rs.regions of
  (e :: _) => case e.want of
    Wants ks => andThen (gatherAll (\k => case indexList (keyOutput k) h.attributes of
                                            Found a => Done a
                                            Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn (SubjectNode at)))) ks) (\as =>
      case as of
        (a :: rest) => Done (a ::: rest)
        [] => refuseAt at (NotImplemented PageOfAtMostOneRow))
    WantUnplanned _ => refuseAt at (NotImplemented PageOrderOfNoColumn)
  [] => Internal (MkIce InPlanCatalogue (WasEmpty (EmptyOf MRegion) WholeInstallation)))

||| One import's barrier views: its publisher, the publication it reads, each offered principal's view by the
||| principal's name, and how the publisher holds the rows.
public export
record ImportBarriers where
  constructor MkImportBarriers
  publisher : String
  publication : QualName
  views : TotalMap String QualIdent
  plan : ImportPlan

||| Each imported relation's barrier views (Ddl.Published, one per principal its publication is offered to): its
||| publisher, and each offered principal's view by the principal's name. An installation importing nothing has none.
public export
record ImportViews where
  constructor MkImportViews
  consumer : String
  byRelation : TotalMap QualName ImportBarriers

||| No import.
export
noImports : String -> ImportViews
noImports root = MkImportViews root emptyMap

-- One ready read planned against the installation's index plan with its own seeks there: its statement and advice
-- projected, its parameters bound $1.. by the planner, and the facts of every occurrence of the chosen plan. A keyset
-- page is two statements: its first page (the read's parameters, then the page's rows) and its page after an anchor
-- (then each anchor part, the cursor's columns at their types), each planned so. A read of an import is planned once
-- per principal, each plan reading that principal's barrier views; any other read once for all its principals. Each
-- child of a nested read is its own statement over its parent's rows (planChildren).
planReady : {cs : CheckedSchema} -> {ixp : IndexPlan cs} -> {0 v : PolicyViews (rosterOf (envOf cs))} -> IndexNames ixp.indexes -> (Spelling (rosterOf (envOf cs))) -> ImportViews -> (rd : (Ready {r = rosterOf (envOf cs)} cs) v) -> Seeks ixp (readyDemands rd)
         -> Outcome (List (PlannedRead {r = rosterOf (envOf cs)} v ixp))
planReady names sp iv rd seeks =
  case reads of
    [] => mapOutcome (\p => [p]) (planFor emptyMap rd.proved)
    _ :: _ => gatherAll (\p => andThen (viewsOf p) (\vs => planFor vs (neSingleton p))) (neToList rd.proved)
  where
    -- the imported relations the read reads (every principal's proof reads the one IR, so the first's touches)
    reads : List QualName
    reads = nub (concatMap (\t => case t of
              TouchRead q _ => case lookupMap q iv.byRelation of { Found _ => [q]; Missing => [] }
              _ => []) (readReport rd.proved.neHead).readTouches)
    -- each import the read reads, through this principal's barrier view: refused where its publication is not
    -- offered to the principal
    viewsOf : ReadProof v rd.ref -> Outcome (TotalMap QualName ImportTarget)
    viewsOf p =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
      let u = (readPrincipal p).declName.name.userNameText in
=======
      let u = (readPrincipal p).declName.name in
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      let u = (readPrincipal p).declName.name in
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      mapOutcome mapFromList (gatherAll (\q => case lookupMap q iv.byRelation of
        Found b => case lookupMap u b.views of
          Found view => Done (q, MkImportTarget view b.plan)
          Missing => refuseAt rd.at (NotARecipient iv.consumer u b.publisher b.publication)
        Missing => Internal (MkIce InPlanCatalogue (Missed (LookupDecl (MkDeclPath DeclRelation q))))) reads)
    rootSeeks : Seeks ixp rd.rootDemands
    rootSeeks = fst (splitSeeks {xs = rd.rootDemands} seeks)
    childSeeks : Seeks ixp (childDemands rd.children)
    childSeeks = snd (splitSeeks {xs = rd.rootDemands} seeks)
    -- each child planned over its parent's rows: its statement binds the read's parameters, then a ParentField per
    -- parent column (sent at their positions in the parent's result), and leads with its parent-row number (Project's
    -- UnderParents); its own children likewise, over its rows
    planChildren : TotalMap QualName ImportTarget -> (kids : List (ReadyChild {r = rosterOf (envOf cs)} cs)) -> Seeks ixp (childDemands kids)
                -> Outcome (List (PlannedChild {r = rosterOf (envOf cs)} ixp))
    planChildren _ [] _ = Done []
    planChildren imports (MkReadyChild n card p positions ch term ds grand :: more) ss =
      let (mine, rest1) = splitSeeks {xs = ds} ss
          (theirs, rest) = splitSeeks {xs = childDemands grand} rest1
          ps = readBy term (stmtParamsOf rd.ir.readParams) ++ map ParentField p.attributes
          statement = paramSpelling sp ReaderClaims ps
          inputs = MkPlanInputs (Val cs) rd.ref.path rd.ir.readScans ds mine (topSizes rd.sizes) sp.catalogue (nameAt names) 0 WholeResult imports [] 0 [] in
      andThen (planned rd.at (planRel inputs term)) $ \pr =>
      andThen (occurrencesOf ixp pr.entry) $ \occs =>
      andThen (projected rd.at statement UnderParents pr.entry) $ \printed =>
      andThen (planChildren imports grand theirs) $ \grandkids =>
      mapOutcome (\others => MkPlannedChild n card p positions ps printed occs ch pr.entry grandkids :: others)
        (planChildren imports more rest)
    planOne : TotalMap QualName ImportTarget -> (ps : List (StmtParam (rosterOf (envOf cs)))) -> PageStmt
           -> Outcome (PrintedSelect (length ps), List ((Occurrence {r = rosterOf (envOf cs)}) ixp), PlannedRel {r = rosterOf (envOf cs)} ixp rd.head)
    planOne imports ps page =
      let statement = paramSpelling sp ReaderClaims ps
          inputs = MkPlanInputs (Val cs) rd.ref.path rd.ir.readScans rd.rootDemands rootSeeks (topSizes rd.sizes) sp.catalogue (nameAt names) 0 page imports [] 0 [] in
      andThen (planned rd.at (planRel inputs rd.term)) $ \pr =>
      andThen (occurrencesOf ixp pr.entry) $ \occs =>
      mapOutcome (\p => (p, occs, pr)) (projected rd.at statement AsPlanned pr.entry)
    planFor : TotalMap QualName ImportTarget -> NonEmpty (ReadProof v rd.ref) -> Outcome (PlannedRead {r = rosterOf (envOf cs)} v ixp)
    planFor imports proved =
      let base = readBy rd.term (stmtParamsOf rd.ir.readParams) in
      case rd.paged of
        WholeRead =>
          andThen (planOne imports base WholeResult) $ \(p, occs, pr) =>
          mapOutcome (MkPlannedRead rd.ref rd.ir proved base p.statement p.advice p.advised NoPage occs rd.head pr.entry)
            (planChildren imports rd.children childSeeks)
        KeysetRead =>
          let first = base ++ [PageArg PageRows] in
          andThen (cursorOf rd.at rd.head rd.term) $ \cursor =>
          let after = first ++ zipWith (\j, a => PageArg (AnchorPart j a.attributeTy)) (natsBelow (length (forget cursor))) (forget cursor) in
          andThen (planOne imports first FirstPage) $ \(p, occs, pr) =>
          mapOutcome (\(p', occs', pr') =>
                        MkPlannedRead rd.ref rd.ir proved first p.statement p.advice p.advised
                          (KeysetPage (MkAfterAnchorStmt after p' occs' rd.head pr'.entry) cursor) occs rd.head pr.entry [])
            (planOne imports after AfterAnchor)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
        PositionedRead d =>
          let ps = base ++ [PageArg PagePosition, PageArg PageRows] in
          andThen (rankShapeOf rd.at cs sp.catalogue d) $ \shape =>
          let root = sp.catalogue.sqlNames.root
              at = MkRankAt (rankFnName root shape (RankSelect (rankDirection d.direction))) (rankFnName root shape (RankSelect SortAsc))
                     (rankFnName root shape (RankCount Below)) (rankFnName root shape (RankCount AtOrBelow)) d.scope in
          andThen (planOne imports ps (AtPosition at)) $ \(p, occs, pr) =>
          Done (MkPlannedRead rd.ref rd.ir proved ps p.statement p.advice p.advised (PositionedPage shape d.direction) occs rd.head pr.entry [])
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- Every read's demands, then the writes': the one demand list the installation's index plan is planned over, each-- read's own seeks split off its front in order (Analysis.Index.splitSeeks).
allDemands : List ((Ready {r} cs) v) -> List (SeekDemand cs) -> List (SeekDemand cs)
allDemands [] ws = ws
allDemands (rd :: rds) ws = readyDemands rd ++ allDemands rds ws

planAll : {cs : CheckedSchema} -> {ixp : IndexPlan cs} -> {0 v : PolicyViews (rosterOf (envOf cs))} -> IndexNames ixp.indexes -> (Spelling (rosterOf (envOf cs))) -> ImportViews -> (rds : List ((Ready {r = rosterOf (envOf cs)} cs) v)) -> {ws : List (SeekDemand cs)}
       -> Seeks ixp (allDemands rds ws) -> Outcome (List (PlannedRead {r = rosterOf (envOf cs)} v ixp), Seeks ixp ws)
planAll _ _ _ [] ss = Done ([], ss)
planAll names sp iv (rd :: rds) ss =
  let (mine, rest) = splitSeeks {xs = readyDemands rd} ss in
  andThen (planReady names sp iv rd mine) (\p => mapOutcome (\(ps, left) => (p ++ ps, left)) (planAll names sp iv rds rest))

-- A native foreign key PostgreSQL checks as an insert writes its child: the inclusion's declaration, its child and
-- parent, projected once from the catalogue's native Immediate inclusion out of the child.
export
record NativeFk (0 r : Roster) where
  constructor MkNativeFk
  fkConstraint : ConstraintRef
  fkChild : QualName
  fkParent : QualName
  ||| Each (child, parent) position pair, in the constraint's order.
  fkPairs : List (Nat, Nat)
  fkParentHeading : (Heading r)
  fkParentRef : RelRef {r} fkParentHeading

-- The relation a write's target names: the IR names its relations until slice 5 carries their declarations, so a
-- target reaches the catalogue here, at Check.Catalogue's one name boundary (relationNamed).
relationAt : (cs : CheckedSchema) -> QualName -> Outcome (Decl (envOf cs) KRelation)
relationAt cs q = case relationNamed cs q of
  Found rg => Done rg
  Missing => Internal (MkIce InPlanCatalogue (Missed (LookupDecl (MkDeclPath DeclRelation q))))

-- The native foreign keys out of a relation, in declaration order: each native inclusion the check enforces
-- Immediate (on a key's index); one enforced AtCommit is a commit-time probe, and a set-wise one its own. A write's
-- target is its declaration, so no relation is without its foreign keys.
export
nativeFksOf : (cs : CheckedSchema) -> Decl (envOf cs) KRelation -> List (NativeFk (rosterOf (envOf cs)))
nativeFksOf cs rg = concatMap native (inclusionsOut cs rg)
  where
    native : CheckedInclusion cs -> List (NativeFk (rosterOf (envOf cs)))
    native (NativeInclusion i) = case nativeEnforcement i of
      Immediate _ => [MkNativeFk (declaredRef cs (nativePath i)) (declName (envOf cs) (nativeChild i)) (declName (envOf cs) (nativeParent i))
                                 (map (\p => (childPos p, parentPos p)) (neToList (nativePairs i)))
                                 (heading (envOf cs) (nativeParent i)) (relRef cs (nativeParent i))]
      AtCommit => []
    native (SetWise _) = []

-- ---------------------------------------------------------------------------------------------------------------
-- Writes

-- Every element found, or Missing.
everyFound : (a -> Lookup b) -> List a -> Lookup (List b)
everyFound _ [] = Found []
everyFound f (x :: xs) = case f x of
  Found y => mapLookup (y ::) (everyFound f xs)
  Missing => Missing

-- Each attribute of `fs` by its name's term, typed at the attribute's type; Missing where a name has none.
projNamed : (fs : List (Attribute r)) -> (AttrName -> Lookup (AnyExpr {r} ctx)) -> Lookup (Proj {r} ctx fs)
projNamed [] _ = Found ProjNil
projNamed (f :: fs) at = case at (attributeName f) of
  Found e => case asTyped (attributeTy f) e of
    IsTyped t => mapLookup (ProjCons t) (projNamed fs at)
    NotTyped _ => Missing
  Missing => Missing

-- What an insert's input gives for one attribute: its term, the term of a computed attribute the write checks, or
-- nothing (the database fills it, or a change other than an insert keeps it).
data Given : {0 r : Roster} -> List (Heading r) -> Type where
  Written : AnyExpr {r} ctx -> Given {r} ctx
  CheckedGiven : AnyExpr {r} ctx -> Given {r} ctx
  ||| The writing transaction's time, which the insert writes itself.
  TransactionNow : Given {r} ctx
  NotGiven : Given {r} ctx
  ||| A stamp the database fills from its clock's head, its source as the write states it.
  StampFilled : StampFill -> Given {r} ctx

givenOf : (fs : List (Attribute r)) -> Assignment {r} ctx fs -> List (AttrName, Given {r} ctx)
givenOf [] AssignNil = []
givenOf (f :: fs) (AssignFrom e rest) = (attributeName f, Written (MkAnyExpr (attributeTy f) e)) :: givenOf fs rest
givenOf (f :: fs) (AssignChecked e rest) = (attributeName f, CheckedGiven (MkAnyExpr (attributeTy f) e)) :: givenOf fs rest
givenOf (f :: fs) (AssignNow _ rest) = (attributeName f, TransactionNow) :: givenOf fs rest
givenOf (f :: fs) (AssignFilled rest) = (attributeName f, NotGiven) :: givenOf fs rest
givenOf (f :: fs) (AssignStamped fill rest) = (attributeName f, StampFilled fill) :: givenOf fs rest
givenOf (f :: fs) (AssignKept rest) = (attributeName f, NotGiven) :: givenOf fs rest

||| A computed column's term spelled over a statement's row, each stored column given by the caller
||| (Check.Schema.Computed.computedSqlOver).
record SpellOver (0 r : Roster) where
  constructor MkSpellOver
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
  spellOver : {0 a : Nat} -> (CatalogRender r) -> (SqlIdent -> SqlExpr a NotNull) -> Outcome (SqlExpr a NotNull)

-- A relation's computed attributes, each its term over the stored row (the catalogue's Computed role) and its spelling: none, the
-- stored row its whole heading, or the stored row's heading and each.
computedTerms : (cs : CheckedSchema) -> Decl (envOf cs) KRelation -> (th : (Heading (rosterOf (envOf cs)))) -> (sh ** List (IdentName, AnyExpr {r = rosterOf (envOf cs)} [sh], (SpellOver (rosterOf (envOf cs)))))
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  spellOver : {0 a : Nat} -> (CatalogRender r) -> (SqlIdent -> Outcome (SqlExpr a NotNull)) -> Outcome (SqlExpr a NotNull)

-- A relation's computed attributes, each its term over the stored row (the catalogue's Computed role) and its spelling: none, the
-- stored row its whole heading, or the stored row's heading and each.
computedTerms : (cs : CheckedSchema) -> Decl (envOf cs) KRelation -> (th : (Heading (rosterOf (envOf cs)))) -> (sh ** List (UserName, AnyExpr {r = rosterOf (envOf cs)} [sh], (SpellOver (rosterOf (envOf cs)))))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
computedTerms cs rg th = case concatMap computedOf (neToList (columns cs rg)) of
    [] => (th ** [])
    terms => (storedHeading (envOf cs) rg ** terms)
  where
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
    computedOf : Column cs rg -> List (IdentName, AnyExpr {r = rosterOf (envOf cs)} [storedHeading (envOf cs) rg], (SpellOver (rosterOf (envOf cs))))
=======
    computedOf : Column cs rg -> List (UserName, AnyExpr {r = rosterOf (envOf cs)} [storedHeading (envOf cs) rg], (SpellOver (rosterOf (envOf cs))))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    computedOf : Column cs rg -> List (UserName, AnyExpr {r = rosterOf (envOf cs)} [storedHeading (envOf cs) rg], (SpellOver (rosterOf (envOf cs))))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    computedOf c = case columnRole cs c of
      Computed rt => [(columnName cs c, MkAnyExpr (columnType cs c) rt.term, MkSpellOver (\cat, col => computedSqlOver cat col rt))]
      _ => []

||| An insert's rows from its input row (row 0 of `[ih]`): the stored row it writes (each attribute the database does
||| not compute, its input's term), each computed attribute's term over that stored row (the database's to fill), the
||| relation's full row (a computed attribute by its term over the written terms: the value the database stores), the
||| row as the caller gave it (a checked attribute as given), and each checked attribute's given value differing from
||| its computed one.
record InsertRow {0 r : Roster} (ih : (Heading r)) (th : (Heading r)) where
  constructor MkInsertRow
  stored : (Heading r)
  written : Proj {r} [ih] (attributes stored)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
  computed : List (IdentName, AnyExpr {r} [stored])
  computedSql : List (IdentName, (SpellOver r))
  full : Proj {r} [ih] (attributes th)
  given : Proj {r} [ih] (attributes th)
  differs : List (IdentName, Expr {r} [ih] TyBool)
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  computed : List (UserName, AnyExpr {r} [stored])
  computedSql : List (UserName, (SpellOver r))
  full : Proj {r} [ih] (attributes th)
  given : Proj {r} [ih] (attributes th)
  differs : List (UserName, Expr {r} [ih] TyBool)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ||| The attributes the caller gives (written from the input, or given and checked): what an identical replay repeats.
  callerGiven : List AttrName

-- A projected transaction reading is new on replay even when the caller's rows are
-- identical. Only the transaction time itself through immutable operations with
-- literal operands qualifies. A parameter, claim, row or call remains compared.
literalArgs : Args {r} ctx ts -> Bool
literalArgs ArgNil = True
literalArgs (ArgCons (ELit _ _) rest) = literalArgs rest
literalArgs _ = False

mutual
  transactionTerm : Expr {r} ctx t -> Bool
  transactionTerm ETransactionTime = True
  transactionTerm (EApply f args) = case fnStability f of
    IsImmutable => transactionArgs args
    IsStable _ => False
  transactionTerm _ = False

  transactionArgs : Args {r} ctx ts -> Bool
  transactionArgs ArgNil = False
  transactionArgs (ArgCons x xs) = transactionTerm x && literalArgs xs

||| Each accumulator of a relation that is a family's owner's (a sequence's count, a fold's end), at the identity of its
||| monoid: what an insert of the owner writes, the value over no member (Check.Catalogue.accumulatorAt).
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
ownerStarts : (cs : CheckedSchema) -> {0 ctx : List (Heading (rosterOf (envOf cs)))} -> Decl (envOf cs) KRelation -> List (IdentName, AnyExpr {r = rosterOf (envOf cs)} ctx)
ownerStarts cs rg = concatMap start (neToList (columns cs rg))
  where
    start : Column cs rg -> List (IdentName, AnyExpr {r = rosterOf (envOf cs)} ctx)
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
ownerStarts : (cs : CheckedSchema) -> {0 ctx : List (Heading (rosterOf (envOf cs)))} -> Decl (envOf cs) KRelation -> List (UserName, AnyExpr {r = rosterOf (envOf cs)} ctx)
ownerStarts cs rg = concatMap start (neToList (columns cs rg))
  where
    start : Column cs rg -> List (UserName, AnyExpr {r = rosterOf (envOf cs)} ctx)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    start c = case columnRole cs c of
      Accumulated => case accumulatorAt cs c of
        Found (OwnerAccumulator v) => [(columnName cs c, MkAnyExpr (columnType cs c) (ELit (columnType cs c) (LitInteger v)))]
        _ => []
      _ => []

-- Read the given term through its input projection before deciding replay identity.
insertRow : (cs : CheckedSchema) -> {0 ctx : List (Heading (rosterOf (envOf cs)))} -> Decl (envOf cs) KRelation -> (ih : (Heading (rosterOf (envOf cs)))) -> (th : (Heading (rosterOf (envOf cs)))) -> Assignment {r = rosterOf (envOf cs)} [ih] (attributes th)
         -> Subst {r = rosterOf (envOf cs)} [ih] ctx
         -> Outcome (Lookup (InsertRow {r = rosterOf (envOf cs)} ih th))
insertRow cs rg ih th asg through = case computedTerms cs rg th of
  (sh ** terms) =>
    let gs = givenOf (attributes th) asg
        starts = ownerStarts cs rg in
    case projNamed (attributes sh) (\n => case lookupAssoc n gs of { Found (Written e) => Found e; Found TransactionNow => Found now; Found (StampFilled f) => stampAt gs n f; Found NotGiven => authoredAssoc n starts; _ => Missing }) of
      Missing => Done Missing
      Found written =>
        let sigma : Subst [sh] [ih]
            sigma = SubstRow written (SubstThin (Drop ThinId))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
            computedNamed : AttrName -> Lookup (IdentName, AnyExpr {r = rosterOf (envOf cs)} [ih])
=======
            computedNamed : AttrName -> Lookup (UserName, AnyExpr {r = rosterOf (envOf cs)} [ih])
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
            computedNamed : AttrName -> Lookup (UserName, AnyExpr {r = rosterOf (envOf cs)} [ih])
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
            computedNamed n = mapLookup (\(a, MkAnyExpr t e, _) => (a, MkAnyExpr t (substExpr sigma e))) (findFirst (\(a, _, _) => isAuthored a n) terms)
            computedAt : AttrName -> Lookup (AnyExpr {r = rosterOf (envOf cs)} [ih])
            computedAt n = mapLookup snd (computedNamed n)
            -- an owner's accumulator, its identity, else a computed attribute's term
            startOr : AttrName -> Lookup (AnyExpr {r = rosterOf (envOf cs)} [ih])
            startOr n = case authoredAssoc n starts of { Found e => Found e; Missing => computedAt n }
            fullAt : AttrName -> Lookup (AnyExpr {r = rosterOf (envOf cs)} [ih])
            fullAt n = case lookupAssoc n gs of { Found (Written e) => Found e; Found TransactionNow => Found now; Found (StampFilled f) => stampAt gs n f; Found NotGiven => startOr n; _ => computedAt n }
            givenAt : AttrName -> Lookup (AnyExpr {r = rosterOf (envOf cs)} [ih])
            givenAt n = case lookupAssoc n gs of
              Found (Written e) => Found e
              Found (CheckedGiven e) => Found e
              Found TransactionNow => Found now
              Found (StampFilled f) => stampAt gs n f
              Found NotGiven => startOr n
              _ => computedAt n
            checked = concatMap (\(n, g) => case g of { CheckedGiven e => the (List _) [(n, e)]; _ => [] }) gs in
        Done (case (projNamed (attributes th) fullAt, projNamed (attributes th) givenAt, everyFound (differ computedNamed) checked) of
          (Found full, Found given, Found ds) =>
            Found (MkInsertRow sh written (map (\(a, e, _) => (a, e)) terms) (map (\(a, _, sp) => (a, sp)) terms) full given ds
                     (concatMap (\(n, g) => case g of
                                   Written (MkAnyExpr _ e) => if transactionTerm (substExpr through e) then [] else [n]
                                   CheckedGiven _ => [n]
                                   _ => []) gs))
          _ => Missing)
  where

    now : AnyExpr {r = rosterOf (envOf cs)} [ih]
    now = MkAnyExpr TyTimestamp ETransactionTime

    argsOfAny : List (AnyExpr {r = rosterOf (envOf cs)} [ih]) -> (ts ** Args {r = rosterOf (envOf cs)} [ih] ts)
    argsOfAny [] = ([] ** ArgNil)
    argsOfAny (MkAnyExpr t e :: rest) = let (ts ** as) = argsOfAny rest in (t :: ts ** ArgCons e as)

    -- The stamp of attribute `n`: its clock's stamp at the clock key the row's caller-written key columns hold.
    stampAt : List (AttrName, Given {r = rosterOf (envOf cs)} [ih]) -> AttrName -> StampFill -> Lookup (AnyExpr {r = rosterOf (envOf cs)} [ih])
    stampAt gs n (MkStampFill clk key) =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
      case (clockKeyOf clk, everyFound (\c => case identName c of
                                   NotIdentName _ => Missing
                                   IsIdentName u => case lookupAssoc (Authored u) gs of
=======
      case (clockKeyOf clk, everyFound (\c => case userName c of
                                   NotUserName _ _ => Missing
                                   IsUserName u => case lookupAssoc (Authored u) gs of
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      case (clockKeyOf clk, everyFound (\c => case userName c of
                                   NotUserName _ _ => Missing
                                   IsUserName u => case lookupAssoc (Authored u) gs of
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
                                     Found (Written e) => Found e
                                     Found (CheckedGiven e) => Found e
                                     _ => Missing) (neToList key),
            find (\a => attributeName a == n) (attributes th)) of
        (Found k, Found es, Just a) => let (_ ** as) = argsOfAny es in Found (MkAnyExpr (attributeTy a) (EStamp k (attributeTy a) as))
        _ => Missing
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
    differ : (AttrName -> Lookup (IdentName, AnyExpr {r = rosterOf (envOf cs)} [ih])) -> (AttrName, AnyExpr {r = rosterOf (envOf cs)} [ih]) -> Lookup (IdentName, Expr {r = rosterOf (envOf cs)} [ih] TyBool)
=======
    differ : (AttrName -> Lookup (UserName, AnyExpr {r = rosterOf (envOf cs)} [ih])) -> (AttrName, AnyExpr {r = rosterOf (envOf cs)} [ih]) -> Lookup (UserName, Expr {r = rosterOf (envOf cs)} [ih] TyBool)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    differ : (AttrName -> Lookup (UserName, AnyExpr {r = rosterOf (envOf cs)} [ih])) -> (AttrName, AnyExpr {r = rosterOf (envOf cs)} [ih]) -> Lookup (UserName, Expr {r = rosterOf (envOf cs)} [ih] TyBool)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    differ computedNamed (n, MkAnyExpr t e) = case computedNamed n of
      Found (u, c) => case applyFn (FnCompare CmpNe t) [MkAnyExpr t e, c] of
        Found ne => case asTyped TyBool ne of
          IsTyped b => Found (u, b)
          NotTyped _ => Missing
        Missing => Missing
      Missing => Missing

-- Each pair's comparison of a row of `ph` (row 0, a probed relation's) and a row of `ch` (row 1, the arrivals').
pairedWith : CmpOp -> (ph : (Heading r)) -> (ch : (Heading r)) -> List (Nat, Nat) -> Lookup (List (Expr {r} [ph, ch] TyBool))
pairedWith {r} op ph ch = everyFound pair
  where
    pair : (Nat, Nat) -> Lookup (Expr {r} [ph, ch] TyBool)
    pair (cp, pp) = case (lookupColAt ph pp, lookupColAt ch cp) of
      (ColFound tp pc, ColFound tc cc) =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
        case applyFn (FnCompare op tp) [MkAnyExpr tp (ECol (MkRowIx 0 Refl) pc), MkAnyExpr tc (ECol (MkRowIx 1 Refl) cc)] of
          Found eq => case asTyped TyBool eq of
            IsTyped b => Found b
            NotTyped _ => Missing
          Missing => Missing
=======
        compareMet op (MkAnyExpr tp (ECol (MkRowIx 0 Refl) pc)) (MkAnyExpr tc (ECol (MkRowIx 1 Refl) cc))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
        compareMet op (MkAnyExpr tp (ECol (MkRowIx 0 Refl) pc)) (MkAnyExpr tc (ECol (MkRowIx 1 Refl) cc))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
        compareMet op (MkAnyExpr tp (ECol (MkRowIx 0 Refl) pc)) (MkAnyExpr tc (ECol (MkRowIx 1 Refl) cc))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      _ => Missing

-- Columns of a row of `ch` (by position) as a heading of their own, each projected from that row (row 0): the
-- submitted projection a probe names.
keyHeadOf : (ch : (Heading r)) -> List Nat -> Lookup (kh ** Proj {r} [ch] (attributes kh))
keyHeadOf {r} ch key =
  case everyFound (\p => indexList p ch.attributes) key of
    Missing => Missing
    Found attrs => case mkHeading attrs of
      AttributeTwice _ => Missing
      HeadingOk kh _ => mapLookup (\p => (kh ** p)) (go kh.attributes)
  where
    go : (fs : List (Attribute r)) -> Lookup (Proj {r} [ch] fs)
    go [] = Found ProjNil
    go (f :: fs) = case lookupColNamed ch (attributeName f) of
      ColFound t c => case asTyped (attributeTy f) (MkAnyExpr t (ECol (MkRowIx 0 Refl) c)) of
        IsTyped e => mapLookup (ProjCons e) (go fs)
        NotTyped _ => Missing
      ColMissing => Missing

-- A natural `1`: the step between a value and its predecessor.
naturalOne : Expr {r} ctx TyNatural
naturalOne = ELit TyNatural (LitInteger 1)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
-- A natural column `x` read under a side's reading against the other side's: the parent's column (row 0) at the
-- value the child's (row 1) gives it. Both values read: parent = child. The child's predecessor read: parent =
-- (child - 1), the child above zero (`readGuards`). The parent's predecessor read: parent = child + 1. Both
-- predecessors: parent = child, the child above zero. Each is an equality on the parent's column itself, so its seek
-- binds that column (Analysis.Closure: an immutable function of bound values is bound). A predecessor read is over a
-- natural column only (Check.Schema.Predecessor); a column of another type there is a Missing the caller raises.
readPaired : (ph : (Heading r)) -> (ch : (Heading r)) -> List ProbePair -> Lookup (List (Expr {r} [ph, ch] TyBool))
readPaired {r} ph ch = everyFound pair
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A refinement's base type, by its slot (the checked schema's, Check.Catalogue.refinementBaseTy).
public export
BaseOf : Roster -> Type
BaseOf r = Slot r KRefinement -> ScalarTy r

||| A checked schema's refinements' bases.
refinementBase : (s : CheckedSchema) -> BaseOf (rosterOf (envOf s))
refinementBase s q = refinementBaseTy s (MkDecl q)

||| A column a predecessor reads, as a natural: a natural as itself, a refinement over natural at its base (FnAtBase, a
||| refinement only narrowing its base, so its value is the same number and its predecessor the base's), Missing for any
||| other type (Check.Schema admits a predecessor over these alone). The base is read as the base's every value
||| (ValuesOfBase): the probe compares numbers, and no interval of the refinement is asked of it.
atNatural : BaseOf r -> AnyExpr {r} ctx -> Lookup (Expr {r} ctx TyNatural)
atNatural baseOf e@(MkAnyExpr TyNatural x) = Found x
atNatural baseOf e@(MkAnyExpr (TyRefinement q) _) = case baseOf q of
  TyNatural => case applyFn (FnAtBase q TyNatural ValuesOfBase) [e] of
    Found b => case asTyped TyNatural b of
      IsTyped x => Found x
      NotTyped _ => Missing
    Missing => Missing
  _ => Missing
atNatural _ _ = Missing

-- A column `x` read under a side's reading against the other side's: the parent's column (row 0) at the value the
-- child's (row 1) gives it. Both values read: parent = child. The child's predecessor read: parent = (child - 1), the
-- child above zero (`readGuards`). The parent's predecessor read: parent = child + 1. Both predecessors: parent = child,
-- the child above zero. A predecessor read is over a natural column or a refinement over natural
-- (Check.Schema.Predecessor, a caller-written dense sequence), both compared at the natural (`atNatural`): a refinement's
-- column at its base is that column to the closure (Analysis.Closure), so each is an equality on the parent's column
-- itself and its seek binds that column (an immutable function of bound values is bound). A column of another type
-- there is a Missing the caller raises.
readPaired : BaseOf r -> (ph : (Heading r)) -> (ch : (Heading r)) -> List ProbePair -> Lookup (List (Expr {r} [ph, ch] TyBool))
readPaired {r} baseOf ph ch = everyFound pair
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  where
    andThenLookup : Lookup a -> (a -> Lookup b) -> Lookup b
    andThenLookup (Found x) f = f x
    andThenLookup Missing _ = Missing
    equalAs : (t : ScalarTy r) -> AnyExpr {r} [ph, ch] -> AnyExpr [ph, ch] -> Lookup (Expr {r} [ph, ch] TyBool)
    equalAs t x y = case applyFn (FnCompare CmpEq t) [x, y] of
      Found eq => case asTyped TyBool eq of
        IsTyped b => Found b
        NotTyped _ => Missing
      Missing => Missing
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    natural : AnyExpr {r} [ph, ch] -> Lookup (Expr {r} [ph, ch] TyNatural)
    natural e = case asTyped TyNatural e of
      IsTyped x => Found x
      NotTyped _ => Missing
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    -- the child's value less one, as a natural (the child is above zero where it is read)
    lessOne : Expr {r} [ph, ch] TyNatural -> Lookup (AnyExpr {r} [ph, ch])
    lessOne c = case applyFn (FnArith Sub TyNatural) [MkAnyExpr TyNatural c, MkAnyExpr TyNatural naturalOne] of
      Found d => applyFn (FnCast TyInt8 TyNatural) [d]
      Missing => Missing
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
    -- the parent at the natural `v` gives
    parentAt : AnyExpr {r} [ph, ch] -> Lookup (AnyExpr {r} [ph, ch]) -> Lookup (Expr {r} [ph, ch] TyBool)
    parentAt parent v = andThenLookup (atNatural baseOf parent) (\p => andThenLookup v (equalAs TyNatural (MkAnyExpr TyNatural p)))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    -- the parent at the natural `v` gives
    parentAt : AnyExpr {r} [ph, ch] -> Lookup (AnyExpr {r} [ph, ch]) -> Lookup (Expr {r} [ph, ch] TyBool)
    parentAt parent v = andThenLookup (atNatural baseOf parent) (\p => andThenLookup v (equalAs TyNatural (MkAnyExpr TyNatural p)))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    -- the parent at the natural `v` gives
    parentAt : AnyExpr {r} [ph, ch] -> Lookup (AnyExpr {r} [ph, ch]) -> Lookup (Expr {r} [ph, ch] TyBool)
    parentAt parent v = andThenLookup (atNatural baseOf parent) (\p => andThenLookup v (equalAs TyNatural (MkAnyExpr TyNatural p)))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    pair : ProbePair -> Lookup (Expr {r} [ph, ch] TyBool)
    pair pp = case (lookupColAt ph pp.parentAt, lookupColAt ch pp.childAt) of
      (ColFound tp pc, ColFound tc cc) =>
        let parent = MkAnyExpr tp (ECol (MkRowIx 0 Refl) pc)
            child = MkAnyExpr tc (ECol (MkRowIx 1 Refl) cc)
        in case (pp.childRead, pp.parentRead) of
             (AsValue, AsValue) => equalAs tp parent child
             (AsPredecessor, AsPredecessor) => equalAs tp parent child
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
             (AsPredecessor, AsValue) => case natural child of
               Found c => andThenLookup (lessOne c) (equalAs TyNatural parent)
               Missing => Missing
             (AsValue, AsPredecessor) => case natural child of
               Found c => andThenLookup (applyFn (FnArith Add TyNatural) [MkAnyExpr TyNatural c, MkAnyExpr TyNatural naturalOne])
                                        (equalAs TyNatural parent)
               Missing => Missing
      _ => Missing
-- The arrivals a predecessor read of the child admits: each child column read as its predecessor above zero (a row
-- whose value is 0 is no tuple of the side). Missing where such a column is not natural.
readGuards : (ch : (Heading r)) -> List ProbePair -> Lookup (List (Expr {r} [ch] TyBool))
readGuards {r} ch pps = everyFound guard (filter childPredecessor pps)
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
             (AsPredecessor, AsValue) => andThenLookup (atNatural baseOf child) (\c => parentAt parent (lessOne c))
             (AsValue, AsPredecessor) => andThenLookup (atNatural baseOf child) (\c =>
               parentAt parent (applyFn (FnArith Add TyNatural) [MkAnyExpr TyNatural c, MkAnyExpr TyNatural naturalOne]))
      _ => Missing
-- The arrivals a predecessor read of the child admits: each child column read as its predecessor above zero (a row
-- whose value is 0 is no tuple of the side), compared at the natural (`atNatural`). Missing where such a column is
-- neither natural nor a refinement over natural.
readGuards : BaseOf r -> (ch : (Heading r)) -> List ProbePair -> Lookup (List (Expr {r} [ch] TyBool))
readGuards {r} baseOf ch pps = everyFound guard (filter childPredecessor pps)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  where
    childPredecessor : ProbePair -> Bool
    childPredecessor pp = case pp.childRead of { AsPredecessor => True; AsValue => False }
    guard : ProbePair -> Lookup (Expr {r} [ch] TyBool)
    guard pp = case lookupColAt ch pp.childAt of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
      ColFound TyNatural cc => case applyFn (FnCompare CmpGt TyNatural) [MkAnyExpr TyNatural (ECol (MkRowIx 0 Refl) cc), MkAnyExpr TyNatural (ELit TyNatural (LitInteger 0))] of
        Found gt => case asTyped TyBool gt of
          IsTyped b => Found b
          NotTyped _ => Missing
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      ColFound t cc => case atNatural baseOf (MkAnyExpr t (ECol (MkRowIx 0 Refl) cc)) of
        Found c => case applyFn (FnCompare CmpGt TyNatural) [MkAnyExpr TyNatural c, MkAnyExpr TyNatural (ELit TyNatural (LitInteger 0))] of
          Found gt => case asTyped TyBool gt of
            IsTyped b => Found b
            NotTyped _ => Missing
          Missing => Missing
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
        Missing => Missing
      _ => Missing

||| What a probe finds: the arrivals no parent row holds, or those a stored row matches and differs from.
public export
data ProbeKind = NoParentHolds | StoredRowDiffers

||| A probe over the parent rows each arrival is tested against (correlated by the arrival, row 0): `let a = (arrivals ▷
||| parent) in π_named a` (the arrivals none of them holds) or `let a = (arrivals ⋉ parent) in π_named a` (those one
||| of them matches), the counterexamples named by the given columns of an arrival.
probeOver : ProbeKind -> (ch : (Heading r)) -> Rel {r} renv [] ch -> Rel {r} renv [ch] ph -> (named : List Nat) -> Lookup (kh ** Rel {r} renv [] kh)
probeOver kind ch arrivals parent named = case keyHeadOf ch named of
  Found (kh ** proj) =>
    let body = mkJoin kh (AtomsSnoc AtomsNil (AtomLet ch (MkLetIx 0 Refl))) [] proj BagHead in
    Found (kh ** mkLet (case kind of
                          NoParentHolds => mkDJoin DAnti arrivals parent AntiOut
                          StoredRowDiffers => mkDJoin DSemi arrivals parent SemiOut) body)
  Missing => Missing

||| A probe of arrivals against parent rows given as several existence tests (each correlated by the arrival, row 0):
||| `let a = (arrivals ▷ t1 ▷ .. ▷ tn) in π_named a`, the arrivals none of them holds (a union's arms, each one test).
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
missingFromAll : (ch : (Heading r)) -> Rel {r} [] [] ch -> NonEmpty (Rel {r} [] [ch] ph) -> (named : List Nat) -> Lookup (kh ** Rel {r} [] [] kh)
=======
missingFromAll : (ch : (Heading r)) -> Rel {r} renv [] ch -> NonEmpty (Rel {r} renv [ch] ph) -> (named : List Nat) -> Lookup (kh ** Rel {r} renv [] kh)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
missingFromAll : (ch : (Heading r)) -> Rel {r} renv [] ch -> NonEmpty (Rel {r} renv [ch] ph) -> (named : List Nat) -> Lookup (kh ** Rel {r} renv [] kh)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
missingFromAll : (ch : (Heading r)) -> Rel {r} renv [] ch -> NonEmpty (Rel {r} renv [ch] ph) -> (named : List Nat) -> Lookup (kh ** Rel {r} renv [] kh)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
missingFromAll ch arrivals (MkNonEmpty t ts) named =
  probeOver NoParentHolds ch (foldl (\l, u => mkDJoin DAnti l u AntiOut) arrivals (allButLast (t :: ts))) (lastOf t ts) named
  where
    allButLast : List a -> List a
    allButLast [] = []
    allButLast [_] = []
    allButLast (x :: xs@(_ :: _)) = x :: allButLast xs
    lastOf : a -> List a -> a
    lastOf x [] = x
    lastOf _ (y :: ys) = lastOf y ys

||| A probe's term over the parent rows the given conditions correlate with an arrival (row 1): `let a = (arrivals ▷
||| σ_conditions parent) in π_named a`, or the semijoin for StoredRowDiffers.
probeTermOn : ProbeKind -> (ch : (Heading r)) -> Rel {r} [] [] ch -> (ph : (Heading r)) -> RelRef {r} ph
           -> (conditions : List (Expr {r} [ph, ch] TyBool)) -> (named : List Nat) -> Lookup (kh ** Rel {r} [] [] kh)
probeTermOn kind ch arrivals ph parentRef conditions named =
  probeOver kind ch arrivals (mkJoin ph (AtomsSnoc AtomsNil (AtomRel parentRef)) conditions (identityProj {ctx = [ch]} ph) BagHead) named

||| A probe's term: `let a = (arrivals ▷ σ_pairs parent) in π_named a` (an antijoin: the arrivals no parent row holds) or
||| `let a = (arrivals ⋉ σ_(pairs ∧ differs) parent) in π_named a` (a semijoin: the arrivals some row of it matches and
||| differs from), the arrivals the insert reads, the counterexamples named by the given columns of an arrival.
probeTerm : ProbeKind -> (ch : (Heading r)) -> Rel {r} [] [] ch -> (ph : (Heading r)) -> RelRef {r} ph -> List (Nat, Nat)
         -> (differs : List (Expr {r} [ph, ch] TyBool)) -> (named : List Nat) -> Lookup (kh ** Rel {r} [] [] kh)
probeTerm kind ch arrivals ph parentRef pairs differs named = case pairedWith CmpEq ph ch pairs of
  Found eqs => probeTermOn kind ch arrivals ph parentRef (eqs ++ differs) named
  Missing => Missing

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
||| One probe made ready: its term (the submitted projection that violates) and the demands its plan reads.
record ProbeTerm {0 r : Roster} (0 s : CheckedSchema) where
  constructor MkProbeTerm
  head : (Heading r)
  term : Rel {r} [] [] head
  demands : List (SeekDemand s)
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A term a write plans, with the demands its plan reads off it: what Opt.Passes.optimizeRel made of the term the
||| write states, at the write's statement facts (`writeFacts`), so no write plans a term the optimizer has not seen,
||| as no read does (qti-pie's bnd2: a split read's pin ⋈ stampOne ⋈ target reached the planner unoptimized, two reads
||| of one LamAccount row, and PostgreSQL's self-join elimination dropped an alias its advice named).
public export
record WriteTerm {0 r : Roster} (0 s : CheckedSchema) (0 h : Heading r) where
  constructor MkWriteTerm
  {0 facts : OptFacts r}
  {0 stated : Rel {r} [] [] h}
  optimized : Optimizing facts stated
  demands : List (SeekDemand s)

||| The term a write term's plan runs.
export
planTerm : WriteTerm {r} s h -> Rel {r} [] [] h
planTerm t = optimizedTerm t.optimized

||| A term a write states, optimized and its demands read off the optimized term.
writeTerm : (cs : CheckedSchema) -> {0 h : Heading (rosterOf (envOf cs))} -> OptFacts (rosterOf (envOf cs)) -> Dependencies -> DeclaredScans -> DeclPath -> JsonPath
         -> Rel {r = rosterOf (envOf cs)} [] [] h -> Outcome (WriteTerm {r = rosterOf (envOf cs)} cs h)
writeTerm cs facts deps sc path at t =
  andThen (optimizeRel facts t) $ \o => mapOutcome (MkWriteTerm o) (demandsOfRel cs deps sc path at (optimizedTerm o))

||| The facts every statement of a write is optimized under: those holding after the call's writes, each of its changes'
||| targets (a statement inside the call follows a subset of them, so what holds after all of them holds there).
writeFacts : InstallationFacts r -> WriteIR r -> OptFacts r
writeFacts inst w = atStatement inst (AfterCall (writtenBy w))

||| One probe made ready: its term (the submitted projection that violates), optimized, with the demands its plan reads.
record ProbeTerm {0 r : Roster} (0 s : CheckedSchema) where
  constructor MkProbeTerm
  head : (Heading r)
  query : WriteTerm {r} s head
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| A native foreign key out of an insert's relation made ready: the inclusion and its probe, the submitted foreign-key
||| columns no parent row holds.
record ForeignKeyReady {0 r : Roster} (0 s : CheckedSchema) where
  constructor MkForeignKeyReady
  inclusion : (NativeFk r)
  probe : (ProbeTerm {r} s)

||| How an insert meets a stored row of its key: the relation stores nothing beyond its key (a row of the key is the
||| submitted row), or the probe of the submitted keys whose stored row differs on some column.
data ConflictReady : {0 r : Roster} -> (0 s : CheckedSchema) -> Type where
  KeyAlone : ConflictReady {r} s
  ReplayProbe : ProbeTerm {r} s -> ConflictReady {r} s
  ReplaceProbe : List1 AttrName -> ProbeTerm {r} s -> ConflictReady {r} s

||| A fold's step, as the advance aggregates it: one per new member (count), or a member column.
public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
data StepSpell = StepCounted | StepValued IdentName
=======
data StepSpell = StepCounted | StepValued UserName
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
data StepSpell = StepCounted | StepValued UserName
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| An end of a family's owner, as the append advances it: its monoid, its identity (the value over no member, what an
||| owner's insert writes), its step, and its column on the owner. A sequence's count is one: the count fold of its
||| members.
public export
record EndSpell where
  constructor MkEndSpell
  monoid : MonoidDesc
  identity : Integer
  step : StepSpell
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
  end : IdentName
=======
  end : UserName
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  end : UserName
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| What an append checks of its new members' positions: that they continue their owner's count (a sequence), or nothing
||| (a counted family's members have none).
public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
data PositionCheck = CheckPositions IdentName | UnpositionedMembers

-- The member column a check reads.
checkedNames : PositionCheck -> List IdentName
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
data PositionCheck = CheckPositions UserName | UnpositionedMembers

-- The member column a check reads.
checkedNames : PositionCheck -> List UserName
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
checkedNames (CheckPositions p) = [p]
checkedNames UnpositionedMembers = []

||| A member relation's family, as an insert appending to it advances it: its owner, its group paired in order with the
||| owner's key (member column, owner column), its position, its ends (the count first), and the sequence whose rule
||| its positions' check refuses under, named on the member relation.
public export
record FamilyAppend where
  constructor MkFamilyAppend
  sequence : QualName
  member : QualName
  owner : QualName
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
  group : List1 (IdentName, IdentName)
=======
  group : List1 (UserName, UserName)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  group : List1 (UserName, UserName)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  positions : PositionCheck
  ends : List1 EndSpell

-- A fold's step as the advance aggregates it, and the member column it reads (none for count).
stepSpellOf : (s : CheckedSchema) -> {0 rg : Decl (envOf s) KRelation} -> FoldStep s rg m -> StepSpell
stepSpellOf _ StepOneEach = StepCounted
stepSpellOf s (StepOf _ v) = StepValued (columnName s v)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
stepNamesOf : (s : CheckedSchema) -> {0 rg : Decl (envOf s) KRelation} -> FoldStep s rg m -> List IdentName
=======
stepNamesOf : (s : CheckedSchema) -> {0 rg : Decl (envOf s) KRelation} -> FoldStep s rg m -> List UserName
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
stepNamesOf : (s : CheckedSchema) -> {0 rg : Decl (envOf s) KRelation} -> FoldStep s rg m -> List UserName
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
stepNamesOf _ StepOneEach = []
stepNamesOf s (StepOf _ v) = [columnName s v]

||| What an insert appends to: no family, or its member relation's family, with its owners' locks' term (the arrivals'
||| groups), and the new members' term (the arrivals its member relation does not already hold, by its key: a replay
||| advances nothing), each made ready.
data AppendReady : {0 r : Roster} -> (0 s : CheckedSchema) -> Type where
  NoAppend : AppendReady {r} s
  Appends : FamilyAppend -> ProbeTerm {r} s -> ProbeTerm {r} s -> AppendReady {r} s

appendDemands : (AppendReady {r} cs) -> List (SeekDemand cs) -> List (SeekDemand cs)
appendDemands NoAppend ws = ws
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
appendDemands (Appends _ groups fresh) ws = groups.demands ++ fresh.demands ++ ws
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
appendDemands (Appends _ groups fresh) ws = groups.query.demands ++ fresh.query.demands ++ ws

||| A hierarchy's relation, as an insert of it grows the hierarchy: its group, each member column paired with the owner
||| column it names (the root's columns themselves, the parent the start); its position and its count.
public export
record HierarchyGrowth where
  constructor MkHierarchyGrowth
  relation : QualName
  group : List1 (UserName, UserName)
  position : UserName
  count : UserName

||| What an insert grows after it writes: no hierarchy, or its relation's, with its members' term (the rows it inserts
||| that the hierarchy's selection picks, start above 0), made ready. Each parent they name is advanced past its
||| greatest new member's position after the insert, so a parent the insert itself writes stands, and a replayed member
||| advances nothing.
data GrowthReady : {0 r : Roster} -> (0 s : CheckedSchema) -> Type where
  NoGrowth : GrowthReady {r} s
  Grows : HierarchyGrowth -> ProbeTerm {r} s -> GrowthReady {r} s

growthDemands : (GrowthReady {r} cs) -> List (SeekDemand cs) -> List (SeekDemand cs)
growthDemands NoGrowth ws = ws
growthDemands (Grows _ members) ws = members.query.demands ++ ws
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| One key column of a spelled order: a written column (by its position among the written columns, its select item's), or
||| a computed one (its term over the written columns' items).
data KeySpelling : (0 r : Roster) -> Type where
  WrittenKey : Nat -> KeySpelling r
  ComputedKey : SpellOver r -> KeySpelling r


||| How a batch insert puts its rows in its key's order (the order its row locks are taken in, Analysis.Catalogue's
||| KeyOrder): by its planned query's own ORDER BY (every key column one it writes), or by an ORDER BY its SELECT states
||| over its select list, a key column the database computes spelled by its term over the written columns (the key's
||| btree order is its value's, so the rows lock in the key index's order).
data BatchOrder : (0 r : Roster) -> Type where
  QueryOrdered : BatchOrder r
  SpelledOrder : List1 (KeySpelling r) -> BatchOrder r

||| How many rows an insert writes: one (which needs no order), or a batch, put in its key's order.
data InsertArity : (0 r : Roster) -> Type where
  OneRowInsert : InsertArity r
  BatchInsert : BatchOrder r -> InsertArity r

||| What an insert's input check holds: a computed attribute's given value is its computed one, or a tuple constraint.
public export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
data InputRule = SuppliedComputed IdentName | TupleRule ConstraintRef
=======
data InputRule = SuppliedComputed UserName | TupleRule ConstraintRef
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
data InputRule = SuppliedComputed UserName | TupleRule ConstraintRef
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

record InputCheckReady {0 r : Roster} (0 s : CheckedSchema) where
  constructor MkInputCheckReady
  rule : InputRule
  probe : (ProbeTerm {r} s)

-- A declared CHECK is on the row PostgreSQL will store, including its computed fields.
-- Substitute the full row into that same checked predicate before projecting the failing input keys.
tupleFailures : (cs : CheckedSchema) -> Decl (envOf cs) KRelation -> {ih, th : (Heading (rosterOf (envOf cs)))} -> InsertRow {r = rosterOf (envOf cs)} ih th
             -> Outcome (List (InputRule, Expr {r = rosterOf (envOf cs)} [ih] TyBool))
tupleFailures cs rg row = case decEq (heading (envOf cs) rg) th of
    No _ => Internal (MkIce InPlanCatalogue (Mistyping (TwoHeadings (SubjectRelation (declName (envOf cs) rg)))))
    Yes eq =>
      let sigma : Subst [th] [ih]
          sigma = SubstRow row.full (SubstThin (Drop ThinId))
          failure : (Decl (envOf cs) KConstraint, TupleCheck {r = rosterOf (envOf cs)} (heading (envOf cs) rg)) -> (InputRule, Expr {r = rosterOf (envOf cs)} [ih] TyBool)
          failure (d, tc) = (TupleRule (declaredRef cs d),
                        exprNot (substExpr sigma (rewrite sym eq in tupleCheckPred tc))) in
      Done (map failure (tupleConstraints cs rg))

-- An insert's term: its input region with its head the columns the insert writes (the stored row: every attribute
-- but a computed one, in the target's order), each read through the input region's head
-- (Opt.Rules.Region.throughHead), so the planned query yields exactly the INSERT's columns and the database computes
-- the rest.
record InsertReady {0 r : Roster} (0 s : CheckedSchema) where
  constructor MkInsertReady
  change : Nat
  target : QualName
  ||| The relation's heading (the arrivals' and the key's).
  head : (Heading r)
  ||| The columns the INSERT names.
  written : (Heading r)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  term : Rel {r} [] [] written
=======
  query : WriteTerm {r} s written
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  query : WriteTerm {r} s written
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  query : WriteTerm {r} s written
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ||| The rows it inserts, unordered: the arrivals a commit-time probe of a set-wise check out of its relation reads.
  arrivals : Rel {r} [] [] head
  ||| The target key's columns, the order a batch's rows are inserted (and locked) in.
  keyColumns : List Nat
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  demands : List (SeekDemand s)
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  fact : ChangeFact
  ||| Each native foreign key out of the relation, with its probe.
  foreignKeys : List (ForeignKeyReady {r} s)
  ||| What its insert does with a stored row of a submitted key.
  conflict : (ConflictReady {r} s)
  ||| Check computed values before applying the tuple rules to the full row.
  inputChecks : List (InputCheckReady {r} s)
  ||| How many rows it writes, and how a batch's are put in its key's order.
  arity : (InsertArity r)
  ||| The family its member relation appends to, if any: its owners locked, checked and advanced before the insert.
  append : (AppendReady {r} s)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
  ||| The hierarchy its relation grows, if any: its parents advanced after the insert.
  growth : (GrowthReady {r} s)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  ||| The hierarchy its relation grows, if any: its parents advanced after the insert.
  growth : (GrowthReady {r} s)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  ||| The hierarchy its relation grows, if any: its parents advanced after the insert.
  growth : (GrowthReady {r} s)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| What a keyed change does to the stored rows of its submitted keys: sets some of their caller-written columns, or
||| deletes them.
data KeyedKind = SetColumns (List1 AttrName) | DeleteRows | DeleteUnderRows

||| An update or delete of a mutable relation by its key, made ready: its input rows ordered by the key (the order the
||| stored rows are reached and row-locked in), the key's columns (named alike in the input and the relation), and what
||| it does to them.
-- Which keyed operation a change is.
data KeyedKindOf = UpdateOf | DeleteOf | DeleteUnderOf

record KeyedReady {0 r : Roster} (0 s : CheckedSchema) where
  constructor MkKeyedReady
  change : Nat
  target : QualName
  input : (Heading r)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  term : Rel {r} [] [] input
  key : List1 AttrName
  kind : KeyedKind
  demands : List (SeekDemand s)
=======
  query : WriteTerm {r} s input
  key : List1 AttrName
  kind : KeyedKind
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  query : WriteTerm {r} s input
  key : List1 AttrName
  kind : KeyedKind
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  query : WriteTerm {r} s input
  key : List1 AttrName
  kind : KeyedKind
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  fact : ChangeFact
  ||| The family its member relation removes from, if any: its owners locked and their counts undone before the delete.
  remove : (AppendReady {r} s)

||| A change made ready: an insert, or an update or delete by key.
data ChangeReady : {0 r : Roster} -> (0 s : CheckedSchema) -> Type where
  InsertChange : InsertReady {r} s -> ChangeReady {r} s
  KeyedChange : KeyedReady {r} s -> ChangeReady {r} s

||| The columns a replay of an insert compares with the row its key already holds: each caller-given column beyond the
||| key, by its position in the relation's heading (a computed column follows them; the transaction time is the
||| replay's own). None: the key is the row, and a replay is identical by its key alone.
replayedColumns : {0 r : Roster} -> (th : Heading r) -> (given : List AttrName) -> (key : List Nat) -> List Nat
replayedColumns th given key = map fst (filter (\(p, a) => not (elem p key) && elem (attributeName a) given) (zip (positions 0 th.attributes) th.attributes))
  where
    positions : Nat -> List a -> List Nat
    positions _ [] = []
    positions n (_ :: xs) = n :: positions (S n) xs

-- A change made ready to plan as an insert of its input's rows, or its refusal: this slice plans an insert that
-- refuses a key conflict, of one match region (a relation parameter's rows, its parameters, or a join), unguarded.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
insertReady : Dependencies -> DeclaredScans -> (cs : CheckedSchema) -> JsonPath -> DeclPath -> Nat -> ChangeFact -> (Change (rosterOf (envOf cs)) [])
           -> Outcome (InsertReady {r = rosterOf (envOf cs)} cs)
insertReady deps sc cs at path i fact c = case (c.op, c.guards, c.input) of
=======
insertReady : Dependencies -> DeclaredScans -> (cs : CheckedSchema) -> OptFacts (rosterOf (envOf cs)) -> JsonPath -> DeclPath -> Nat -> ChangeFact -> (Change (rosterOf (envOf cs)) [])
           -> Outcome (InsertReady {r = rosterOf (envOf cs)} cs)
insertReady deps sc cs facts at path i fact c = case (c.op, c.guards, c.input) of
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
insertReady : Dependencies -> DeclaredScans -> (cs : CheckedSchema) -> OptFacts (rosterOf (envOf cs)) -> JsonPath -> DeclPath -> Nat -> ChangeFact -> (Change (rosterOf (envOf cs)) [])
           -> Outcome (InsertReady {r = rosterOf (envOf cs)} cs)
insertReady deps sc cs facts at path i fact c = case (c.op, c.guards, c.input) of
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
insertReady : Dependencies -> DeclaredScans -> (cs : CheckedSchema) -> OptFacts (rosterOf (envOf cs)) -> JsonPath -> DeclPath -> Nat -> ChangeFact -> (Change (rosterOf (envOf cs)) [])
           -> Outcome (InsertReady {r = rosterOf (envOf cs)} cs)
insertReady deps sc cs facts at path i fact c = case (c.op, c.guards, c.input) of
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  (InsertOp FirstWriterWins, _, _) => refuseAt at (NotImplemented PlanFirstWriterWins)
  (UpdateOp, _, _) => Internal (MkIce InPlanCatalogue (Unproduced (ShapeWriteOp Update) (SubjectDecl path)))
  (DeleteOp, _, _) => Internal (MkIce InPlanCatalogue (Unproduced (ShapeWriteOp Delete) (SubjectDecl path)))
  (DeleteUnderOp, _, _) => Internal (MkIce InPlanCatalogue (Unproduced (ShapeWriteOp Delete) (SubjectDecl path)))
  -- an insert, or a put (INSERT ... ON CONFLICT (key) DO UPDATE, its guarded write's decision taken before it)
  (_, [], Join _ atoms sel proj sob _) =>
    let q = relRefName c.target
        through = throughHead atoms proj in
    andThen (relationAt cs q) $ \rg =>
    andThen (insertRow cs rg c.inputHeading c.targetHeading c.assignment through) $ \found => case found of
      Missing => refuseAt at (NotImplemented PlanInsertOtherFill)
      Found row =>
        let region = mkJoin row.stored atoms sel (substProj through row.written) sob
            MkNonEmpty key _ = relRefKeys c.target
            arrivals = mkJoin c.targetHeading atoms sel (substProj through row.full) BagHead in
        -- a batch inserts its rows in its key's order, the order its row locks are taken in (Analysis.Catalogue's
        -- KeyOrder), a computed key column by its term over the written row; one row needs none
        andThen (insertOrder row (neToList key) region) $ \(term, arity) =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
        andThen (demandsOfRel cs deps sc path at term) $ \ds =>
=======
        andThen (writeTerm cs facts deps sc path at term) $ \query =>
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
        andThen (writeTerm cs facts deps sc path at term) $ \query =>
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
        andThen (writeTerm cs facts deps sc path at term) $ \query =>
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
        andThen (gatherAll (foreignKey key arrivals) (nativeFksOf cs rg)) $ \fks =>
        andThen (tupleFailures cs rg row) $ \rules =>
        let given = map (\(a, e) => (SuppliedComputed a, e)) row.differs in
        andThen (gatherAll (inputCheck atoms sel through row (neToList key)) (given ++ rules)) $ \ccs =>
        andThen (appendOf rg atoms sel through row arrivals) $ \ap =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
        mapOutcome (\cf => MkInsertReady i q c.targetHeading row.stored term arrivals (neToList key) ds fact (filter (not . checkedBy ap) fks) cf ccs arity ap)
=======
        andThen (growthOf rg arrivals) $ \gr =>
        mapOutcome (\cf => MkInsertReady i q c.targetHeading row.stored query arrivals (neToList key) fact (filter (not . checkedBy ap) fks) cf ccs arity ap gr)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
        andThen (growthOf rg arrivals) $ \gr =>
        mapOutcome (\cf => MkInsertReady i q c.targetHeading row.stored query arrivals (neToList key) fact (filter (not . checkedBy ap) fks) cf ccs arity ap gr)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
        andThen (growthOf rg arrivals) $ \gr =>
        mapOutcome (\cf => MkInsertReady i q c.targetHeading row.stored query arrivals (neToList key) fact (filter (not . checkedBy ap) fks) cf ccs arity ap gr)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
          (conflictOf row.callerGiven arrivals (neToList key))
  (_, _ :: _, _) => refuseAt at (NotImplemented WriteUnplannedGuards)
  (_, [], _) => refuseAt at (NotImplemented WriteBeyondOneRegion)
  where
    -- a sequence's own inclusion, when its new members' positions are checked: the check refuses a member of no owner
    -- (23514 under the sequence) before the insert, so its native foreign key never fires and no probe is planned
    checkedBy : (AppendReady {r = rosterOf (envOf cs)} cs) -> (ForeignKeyReady {r = rosterOf (envOf cs)} cs) -> Bool
    checkedBy (Appends fa _ _) fk = case (fa.positions, fk.inclusion.fkConstraint) of
      (CheckPositions _, ConstraintDecl q) => q == fa.sequence
      _ => False
    checkedBy NoAppend _ = False
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    -- the hierarchy its relation grows: none, or its parents advanced past their new members' positions after the insert
    -- (Plan.Dml's DmlGrow), its members the arrivals the hierarchy's selection picks (start above 0); its laws are its
    -- CHECK, its slots' key and its commit-time probes. A put into its relation grows nothing yet, refused.
    growthOf : Decl (envOf cs) KRelation -> Rel {r = rosterOf (envOf cs)} [] [] c.targetHeading -> Outcome (GrowthReady {r = rosterOf (envOf cs)} cs)
    growthOf rg arrivals = case hierarchyOf cs rg of
      Missing => Done NoGrowth
      Found (q ** Refl) => case c.op of
        InsertOp RefuseConflict => case decEq c.targetHeading (heading (envOf cs) q.relation) of
          No _ => Internal (MkIce InPlanCatalogue (Mistyping (TwoHeadings (SubjectRelation (relRefName c.target)))))
          Yes same =>
            let pairName : ColumnPair cs q.relation q.relation -> (UserName, UserName)
                pairName pr = (columnName cs (childColumn pr), columnName cs (parentColumn pr))
                growth = MkHierarchyGrowth (relRefName c.target) (pairName q.group.neHead ::: map pairName q.group.neTail) (columnName cs q.position) (columnName cs q.count)
            in case restrict (replace {p = \h => Rel {r = rosterOf (envOf cs)} [] [] h} same arrivals) (tupleCheckPred q.members) of
                 Restricted members _ _ _ => mapOutcome (\query => Grows growth (MkProbeTerm (heading (envOf cs) q.relation) query)) (writeTerm cs facts deps sc path at members)
                 RestrictedEmpty _ => Done NoGrowth
                 TestStands => Internal (MkIce InPlanCatalogue (Unproduced ShapeNotOneBlock (SubjectDecl path)))
        _ => refuseAt at (NotImplemented PutIntoSequenceMembers)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    -- the family its member relation appends to: none, or its sequence's owner, group, position and ends (the count
    -- first, then each fold's), with the arrivals' groups (whose owners it locks) and its new members (the arrivals the
    -- relation does not hold by its key), each made ready. A drawn position, a fold's running pair and a put into the
    -- members are not yet appended to, refused at the change.
    appendOf : Decl (envOf cs) KRelation -> Atoms {r = rosterOf (envOf cs)} [] [] out -> List (Expr {r = rosterOf (envOf cs)} out TyBool) -> Subst {r = rosterOf (envOf cs)} [c.inputHeading] out
            -> InsertRow {r = rosterOf (envOf cs)} c.inputHeading c.targetHeading -> Rel {r = rosterOf (envOf cs)} [] [] c.targetHeading -> Outcome (AppendReady {r = rosterOf (envOf cs)} cs)
    appendOf rg atoms sel through row arrivals = case sequenceOf cs rg of
      Missing => Done NoAppend
      Found sq => case (c.op, sq.ordering) of
        (InsertOp RefuseConflict, PositionedAt pos) => case (columnRole cs pos, any running (foldsOver cs sq)) of
          (ByCaller, False) => familyOf sq (CheckPositions (columnName cs pos))
          (ByCaller, True) => refuseAt at (NotImplemented FoldRunningPairAppended)
          _ => refuseAt at (NotImplemented SequenceDrawingPositions)
        -- a counted family's members: inserted, or put where its group lies in the key, so a replaced row keeps its
        -- owner and only a new key appends
        (InsertOp RefuseConflict, Unpositioned) => familyOf sq UnpositionedMembers
        (PutOp, Unpositioned) =>
          if groupInKey sq then familyOf sq UnpositionedMembers else refuseAt at (NotImplemented PutIntoSequenceMembers)
        _ => refuseAt at (NotImplemented PutIntoSequenceMembers)
      where
        running : CheckedFold cs -> Bool
        running f = case f.pair of
          Running _ _ => True
          NoRunning => False
        endOf : CheckedFold cs -> EndSpell
        endOf f = MkEndSpell f.monoid (identity f.admits)
                    (stepSpellOf cs f.step) (columnName cs f.end)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
        stepNames : CheckedFold cs -> List IdentName
        stepNames f = stepNamesOf cs f.step
        positionOf : IdentName -> Lookup Nat
        positionOf n = indexWhere (\a => isAuthored n a.attributeName) (attributes c.targetHeading)
        made : Lookup (kh ** Rel {r = rosterOf (envOf cs)} [] [] kh) -> Outcome (ProbeTerm {r = rosterOf (envOf cs)} cs)
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
        made (Found (kh ** t)) = mapOutcome (MkProbeTerm kh t) (demandsOfRel cs deps sc path at t)
=======
        made (Found (kh ** t)) = mapOutcome (MkProbeTerm kh) (writeTerm cs facts deps sc path at t)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
        stepNames : CheckedFold cs -> List UserName
        stepNames f = stepNamesOf cs f.step
        positionOf : UserName -> Lookup Nat
        positionOf n = indexWhere (\a => isAuthored n a.attributeName) (attributes c.targetHeading)
        made : Lookup (kh ** Rel {r = rosterOf (envOf cs)} [] [] kh) -> Outcome (ProbeTerm {r = rosterOf (envOf cs)} cs)
        made (Found (kh ** t)) = mapOutcome (MkProbeTerm kh) (writeTerm cs facts deps sc path at t)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
        made Missing = Internal (MkIce InPlanCatalogue (PastItsEnd MColumn (SubjectRelation (relRefName c.target))))
        -- every group column of a counted family's member lies in its primary key
        groupInKey : CheckedSequence cs -> Bool
        groupInKey sq = all (\pr => any (\k => columnName cs k == columnName cs (childColumn pr)) (neToList (primaryKey cs sq.member)))
                            (neToList (nativePairs sq.inclusion))
        familyOf : CheckedSequence cs -> PositionCheck -> Outcome (AppendReady {r = rosterOf (envOf cs)} cs)
        familyOf sq check =
          let MkNonEmpty p0 ps = nativePairs sq.inclusion
              pairName = \pr => (columnName cs (childColumn pr), columnName cs (parentColumn pr))
              group = pairName p0 ::: map pairName ps
              folds = foldsOver cs sq
              ends = MkEndSpell MonoidCount 0 StepCounted (columnName cs sq.count) ::: map endOf folds
              named = nub (map fst (forget group) ++ concatMap stepNames folds ++ checkedNames check)
              MkNonEmpty primaryKey _ = relRefKeys c.target
              keyPairs = map (\k => (k, k)) (neToList primaryKey) in
          case (everyFound positionOf (map fst (forget group)), everyFound positionOf named) of
            (Found gpos, Found npos) =>
              -- the arrivals' groups, read from the change's own region (as an input check reads its keys)
              andThen (made (mapLookup (\(kh ** keyProj) => (kh ** mkJoin kh atoms sel (substProj through (substProj (SubstRow row.full (SubstThin (Drop ThinId))) keyProj)) BagHead)) (keyHeadOf c.targetHeading gpos))) $ \groups =>
              mapOutcome (\fresh => Appends (MkFamilyAppend (declName (envOf cs) (nativePath sq.inclusion)) (relRefName c.target) (declName (envOf cs) sq.owner)
                                              group check ends) groups fresh)
                (made (probeTerm NoParentHolds c.targetHeading arrivals c.targetHeading c.target keyPairs [] npos))
            _ => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn (SubjectRelation (relRefName c.target))))

    -- a batch's key order: the planned query's ORDER BY where every key column is written, else its SELECT's ORDER BY
    -- over the select list, a computed key column by its term (the planner orders by output columns alone)
    insertOrder : (row : InsertRow {r = rosterOf (envOf cs)} c.inputHeading c.targetHeading) -> List Nat -> Rel {r = rosterOf (envOf cs)} [] [] row.stored
               -> Outcome (Rel {r = rosterOf (envOf cs)} [] [] row.stored, (InsertArity (rosterOf (envOf cs))))
    insertOrder row cols rg =
      if fact.oneRow then Done (rg, OneRowInsert)
      else case everyFound (\p => indexList p (attributes c.targetHeading)) cols of
        Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn (SubjectRelation (relRefName c.target))))
        -- a stamp is no order key: its clock's key leads the key before it, and one call stamps a clock key alike, so
        -- the columns before it order the rows (and their locks) already
        Found as' => let as = filter (not . stamped) as' in case everyFound written as of
          Found (k :: ks) => Done (mkOrderLimit rg (ExactOrder (MkOrderBy k ks) Unlimited), BatchInsert QueryOrdered)
          _ => case everyFound spelled as of
            Found (k :: ks) => Done (rg, BatchInsert (SpelledOrder (k ::: ks)))
            _ => Internal (MkIce InPlanCatalogue (Missed (LookupMember MColumn (SubjectRelation (relRefName c.target)))))
      where
        stamped : (Attribute (rosterOf (envOf cs))) -> Bool
        stamped a = case lookupAssoc (attributeName a) (givenOf (attributes c.targetHeading) c.assignment) of
          Found (StampFilled _) => True
          _ => False
        written : (Attribute (rosterOf (envOf cs))) -> Lookup (OrderKey {r = rosterOf (envOf cs)} [row.stored])
        written a = case lookupColNamed row.stored (attributeName a) of
          ColFound t ix => Found (MkOrderKey (ECol (MkRowIx 0 Refl) ix) Asc)
          ColMissing => Missing
        spelled : (Attribute (rosterOf (envOf cs))) -> Lookup (KeySpelling (rosterOf (envOf cs)))
        spelled a = case lookupColNamed row.stored (attributeName a) of
          ColFound _ ix => Found (WrittenKey (colPos ix))
          ColMissing => mapLookup ComputedKey (authoredAssoc (attributeName a) row.computedSql)

    -- the submitted keys (as given) whose rows fail the rule
    inputCheck : Atoms {r = rosterOf (envOf cs)} [] [] out -> List (Expr {r = rosterOf (envOf cs)} out TyBool) -> Subst {r = rosterOf (envOf cs)} [c.inputHeading] out
              -> InsertRow {r = rosterOf (envOf cs)} c.inputHeading c.targetHeading -> List Nat -> (InputRule, Expr {r = rosterOf (envOf cs)} [c.inputHeading] TyBool)
              -> Outcome (InputCheckReady {r = rosterOf (envOf cs)} cs)
    inputCheck atoms sel through row key (rule, fails) = case keyHeadOf c.targetHeading key of
      Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MKey (SubjectRelation (relRefName c.target))))
      Found (kh ** keyProj) =>
        let named = substProj (SubstRow row.given (SubstThin (Drop ThinId))) keyProj
            term = mkJoin kh atoms (sel ++ [substExpr through fails]) (substProj through named) BagHead in
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
        mapOutcome (\ds => MkInputCheckReady rule (MkProbeTerm kh term ds)) (demandsOfRel cs deps sc path at term)

    readyProbe : Subject -> Lookup (kh ** Rel {r = rosterOf (envOf cs)} [] [] kh) -> Outcome (ProbeTerm {r = rosterOf (envOf cs)} cs)
    readyProbe _ (Found (kh ** t)) = mapOutcome (MkProbeTerm kh t) (demandsOfRel cs deps sc path at t)
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
        mapOutcome (\query => MkInputCheckReady rule (MkProbeTerm kh query)) (writeTerm cs facts deps sc path at term)

    readyProbe : Subject -> Lookup (kh ** Rel {r = rosterOf (envOf cs)} [] [] kh) -> Outcome (ProbeTerm {r = rosterOf (envOf cs)} cs)
    readyProbe _ (Found (kh ** t)) = mapOutcome (MkProbeTerm kh) (writeTerm cs facts deps sc path at t)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    readyProbe what Missing = Internal (MkIce InPlanCatalogue (PastItsEnd MColumn what))

    -- the submitted foreign-key columns no parent row holds
    -- The pairs find a parent. The child's primary key identifies each violating row.
    foreignKey : NonEmpty Nat -> Rel {r = rosterOf (envOf cs)} [] [] c.targetHeading -> (NativeFk (rosterOf (envOf cs))) -> Outcome (ForeignKeyReady {r = rosterOf (envOf cs)} cs)
    foreignKey key arrivals inc =
      mapOutcome (MkForeignKeyReady inc)
        (readyProbe (SubjectDecl (constraintPath inc.fkConstraint))
           (probeTerm NoParentHolds c.targetHeading arrivals inc.fkParentHeading inc.fkParentRef inc.fkPairs [] (neToList key)))

    -- the submitted keys whose stored row differs on some column beyond the key
    -- a replay is identical where every column the caller gives is: a computed column follows them, and the
    -- transaction time is the replay's own
    replayOf : List AttrName -> Rel {r = rosterOf (envOf cs)} [] [] c.targetHeading -> List Nat -> Outcome (ConflictReady {r = rosterOf (envOf cs)} cs)
    replayOf given arrivals key =
      let ref = c.target in
      case pairedWith CmpNe c.targetHeading c.targetHeading (map (\p => (p, p)) (replayedColumns c.targetHeading given key)) of
        Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn (SubjectRelation (relRefName ref))))
        Found [] => Done KeyAlone
        Found (d :: ds) => mapOutcome ReplayProbe
          (readyProbe (SubjectRelation (relRefName ref))
             (probeTerm StoredRowDiffers c.targetHeading arrivals c.targetHeading ref (map (\p => (p, p)) key) [disjoin (MkNonEmpty d ds)] key))

    -- A put writes each key once. Its duplicate probe projects the submitted keys as a bag.
    conflictOf : List AttrName -> Rel {r = rosterOf (envOf cs)} [] [] c.targetHeading -> List Nat -> Outcome (ConflictReady {r = rosterOf (envOf cs)} cs)
    conflictOf given arrivals key = case siteOf c of
      InsertSite _ => replayOf given arrivals key
      InsertOrSelectSite _ _ => refuseAt at (NotImplemented PlanFirstWriterWins)
      PutSite _ _ [] => refuseAt at (NotImplemented PutOfNoValues)
      PutSite _ _ (f :: fs) => case (arrivals, keyHeadOf c.targetHeading key) of
        (Join _ atoms sel proj BagHead _, Found (kh ** keys)) =>
          let term = mkJoin kh atoms sel (substProj (throughHead atoms proj) keys) BagHead in
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
          mapOutcome (\ds => ReplaceProbe (f ::: fs) (MkProbeTerm kh term ds)) (demandsOfRel cs deps sc path at term)
=======
          mapOutcome (\query => ReplaceProbe (f ::: fs) (MkProbeTerm kh query)) (writeTerm cs facts deps sc path at term)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
          mapOutcome (\query => ReplaceProbe (f ::: fs) (MkProbeTerm kh query)) (writeTerm cs facts deps sc path at term)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
          mapOutcome (\query => ReplaceProbe (f ::: fs) (MkProbeTerm kh query)) (writeTerm cs facts deps sc path at term)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
        _ => Internal (MkIce InPlanCatalogue (Unproduced ShapeBag (SubjectRelation (relRefName c.target))))
      UpdateSite _ _ _ => refuseAt at (NotImplemented PlanUpdate)
      DeleteSite _ _ => refuseAt at (NotImplemented PlanDelete)

-- ---------------------------------------------------------------------------------------------------------------
-- A load's inserts, as Lower.LoadLaws judges them over the stage

||| A native inclusion out of a load's relation that PostgreSQL checks at its insert (a FOREIGN KEY, 23503): its
||| constraint, its parent and each (child, parent) position pair, in the constraint's order. An inclusion checked at
||| commit, set-wise or native, is the load's commit-time probe (loadProbesOf), as it is the per-call write's.
public export
record LoadFk (0 r : Roster) where
  constructor MkLoadFk
  constraint : ConstraintRef
  parent : QualName
  pairs : NonEmpty (Nat, Nat)

||| A load's insert, read one row of its relation input `h` at a time (row 0 of `[h]`, a row of that input's stage), with
||| the facts the per-call insert derives (insertReady, through the same InsertRow, tupleFailures and inclusions): the
||| row its relation stores (`full`, a computed column by its term) and the row as the caller gave it (`given`, the
||| keys an input check names), the selection its region keeps rows by, its relation's primary key and the columns a
||| replay compares (replayedColumns; none, a replay is identical by its key), each input check in the order the
||| per-call write runs them (each given computed value, then each tuple rule) and each foreign key out of its relation
||| PostgreSQL checks at the insert, in declaration order.
public export
record LoadInsert {0 r : Roster} (h : Heading r) where
  constructor MkLoadInsert
  change : Nat
  ||| The relation input it reads (its parameter's name, which names the input's stage).
  rows : String
  target : QualName
  targetHeading : Heading r
  full : Proj {r} [h] (attributes targetHeading)
  given : Proj {r} [h] (attributes targetHeading)
  selection : List (Expr {r} [h] TyBool)
  key : NonEmpty Nat
  replayed : List Nat
  inputChecks : List (InputRule, Expr {r} [h] TyBool)
  inclusions : List (LoadFk r)

||| A load's change as Lower.LoadLaws judges it: an insert refusing a key conflict, unguarded, of one match region over
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
||| its relation input's rows alone, into a relation no family appends to, holding no key WITHOUT OVERLAPS. Any other
=======
||| its relation input's rows alone, into a relation no family appends to and no hierarchy grows, holding no key WITHOUT
||| OVERLAPS. Any other
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
||| its relation input's rows alone, into a relation no family appends to and no hierarchy grows, holding no key WITHOUT
||| OVERLAPS. Any other
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
||| its relation input's rows alone, into a relation no family appends to and no hierarchy grows, holding no key WITHOUT
||| OVERLAPS. Any other
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| change of a load is refused NotImplemented (LoadWrite) at the program's node, never judged otherwise.
export
loadInsertOf : (cs : CheckedSchema) -> {0 ls : List (Heading (rosterOf (envOf cs)))} -> JsonPath -> Nat -> Change (rosterOf (envOf cs)) ls -> Outcome (h ** LoadInsert {r = rosterOf (envOf cs)} h)
loadInsertOf cs at i c = case (c.op, c.guards, c.input) of
  (InsertOp RefuseConflict, [], Join _ atoms@(AtomsSnoc AtomsNil (AtomRows (RowsOfParam p) h)) sel proj _ _) =>
    let through = throughHead atoms proj in
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    andThen (relationAt cs (relRefName c.target)) $ \rg => case (sequenceOf cs rg, overlapKeys cs rg) of
      (Missing, []) =>
=======
    andThen (relationAt cs (relRefName c.target)) $ \rg => case (sequenceOf cs rg, hierarchyOf cs rg, overlapKeys cs rg) of
      (Missing, Missing, []) =>
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    andThen (relationAt cs (relRefName c.target)) $ \rg => case (sequenceOf cs rg, hierarchyOf cs rg, overlapKeys cs rg) of
      (Missing, Missing, []) =>
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    andThen (relationAt cs (relRefName c.target)) $ \rg => case (sequenceOf cs rg, hierarchyOf cs rg, overlapKeys cs rg) of
      (Missing, Missing, []) =>
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
        andThen (insertRow cs rg c.inputHeading c.targetHeading c.assignment through) $ \found => case found of
          Missing => refuseAt at (NotImplemented LoadWrite)
          Found row =>
            andThen (tupleFailures cs rg row) $ \rules =>
            andThen (mapOutcome concat (gatherAll inclusion (inclusionsOut cs rg))) $ \fks =>
            let key = (relRefKeys c.target).neHead
                checks = map (\(rule, e) => (rule, substExpr through e)) (map (\(a, e) => (SuppliedComputed a, e)) row.differs ++ rules) in
            Done (h ** MkLoadInsert i p (relRefName c.target) c.targetHeading (substProj through row.full) (substProj through row.given)
                          sel key (replayedColumns c.targetHeading row.callerGiven (neToList key)) checks fks)
      _ => refuseAt at (NotImplemented LoadWrite)
  _ => refuseAt at (NotImplemented LoadWrite)
  where
    inclusion : CheckedInclusion cs -> Outcome (List (LoadFk (rosterOf (envOf cs))))
    inclusion (NativeInclusion i) = case nativeEnforcement i of
      Immediate _ => Done [MkLoadFk (declaredRef cs (nativePath i)) (declName (envOf cs) (nativeParent i))
                                    (neMap (\p => (childPos p, parentPos p)) (nativePairs i))]
      AtCommit => Done []
    inclusion (SetWise _) = Done []

-- An update or delete by key made ready: its input region over its relation parameter, unguarded, ordered by the key
-- columns (named alike in the input, Check.Program), the columns an update sets (from its input, by name).
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
keyedReady : Dependencies -> DeclaredScans -> (cs : CheckedSchema) -> JsonPath -> DeclPath -> Nat -> ChangeFact -> (Change (rosterOf (envOf cs)) []) -> KeyedKindOf -> Outcome (KeyedReady {r = rosterOf (envOf cs)} cs)
keyedReady deps sc cs at path i fact c op = case (c.guards, c.input) of
=======
keyedReady : Dependencies -> DeclaredScans -> (cs : CheckedSchema) -> OptFacts (rosterOf (envOf cs)) -> JsonPath -> DeclPath -> Nat -> ChangeFact -> (Change (rosterOf (envOf cs)) []) -> KeyedKindOf -> Outcome (KeyedReady {r = rosterOf (envOf cs)} cs)
keyedReady deps sc cs facts at path i fact c op = case (c.guards, c.input) of
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
keyedReady : Dependencies -> DeclaredScans -> (cs : CheckedSchema) -> OptFacts (rosterOf (envOf cs)) -> JsonPath -> DeclPath -> Nat -> ChangeFact -> (Change (rosterOf (envOf cs)) []) -> KeyedKindOf -> Outcome (KeyedReady {r = rosterOf (envOf cs)} cs)
keyedReady deps sc cs facts at path i fact c op = case (c.guards, c.input) of
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
keyedReady : Dependencies -> DeclaredScans -> (cs : CheckedSchema) -> OptFacts (rosterOf (envOf cs)) -> JsonPath -> DeclPath -> Nat -> ChangeFact -> (Change (rosterOf (envOf cs)) []) -> KeyedKindOf -> Outcome (KeyedReady {r = rosterOf (envOf cs)} cs)
keyedReady deps sc cs facts at path i fact c op = case (c.guards, c.input) of
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ([], input@(Join _ _ _ _ _ _)) =>
    let MkNonEmpty key _ = relRefKeys c.target in
    -- a delete under a key reaches its rows by the key's lead, the input's columns
    let reach = case op of { DeleteUnderOf => take (length (attributes c.inputHeading)) (neToList key); _ => neToList key } in
    case everyFound (\p => indexList p (attributes c.targetHeading)) reach of
      Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn (SubjectRelation (relRefName c.target))))
      Found [] => Internal (MkIce InPlanCatalogue (WasEmpty (EmptyOf MColumn) (SubjectRelation (relRefName c.target))))
      Found (k :: ks) =>
        let names = attributeName k ::: map attributeName ks in
        case everyFound (\n => case lookupColNamed c.inputHeading n of
                                  ColFound t ix => Found (MkOrderKey (ECol (MkRowIx 0 Refl) ix) Asc)
                                  ColMissing => Missing) (forget names) of
          Found (o :: os) =>
            let term = mkOrderLimit input (ExactOrder (MkOrderBy o os) Unlimited) in
            andThen (kindOf names) $ \kind =>
            andThen (removeOf input) $ \remove =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
            mapOutcome (\ds => MkKeyedReady i (relRefName c.target) c.inputHeading term names kind ds fact remove)
              (demandsOfRel cs deps sc path at term)
=======
            mapOutcome (\query => MkKeyedReady i (relRefName c.target) c.inputHeading query names kind fact remove)
              (writeTerm cs facts deps sc path at term)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
            mapOutcome (\query => MkKeyedReady i (relRefName c.target) c.inputHeading query names kind fact remove)
              (writeTerm cs facts deps sc path at term)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
            mapOutcome (\query => MkKeyedReady i (relRefName c.target) c.inputHeading query names kind fact remove)
              (writeTerm cs facts deps sc path at term)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
          _ => Internal (MkIce InPlanCatalogue (Missed (LookupMember MColumn (SubjectDecl path))))
  (_ :: _, _) => refuseAt at (NotImplemented PlanGuardedUpdateOrDelete)
  _ => refuseAt at (NotImplemented PlanUpdateOrDeleteBeyondOneRegion)
  where
    -- the family its member relation removes from: none; a counted family whose every fold counts, its stored members
    -- of the submitted keys (the input semijoin the relation, by its key) the owners it locks and undoes, each count
    -- less their number (a group, Check.Schema.Fold.Maintains MonoidCount RemoveMember). A sequence's member, a member
    -- a fold reads a value of, and a delete under a key are refused at the change, never guessed. The submitted keys are
    -- read unordered: the probe's members are counted per owner, never ordered; the delete alone locks rows in key order.
    removeOf : Rel {r = rosterOf (envOf cs)} [] [] c.inputHeading -> Outcome (AppendReady {r = rosterOf (envOf cs)} cs)
    removeOf term = case relationNamed cs (relRefName c.target) of
      Missing => Internal (MkIce InPlanCatalogue (Missed (LookupDecl (MkDeclPath DeclRelation (relRefName c.target)))))
      Found rg => case sequenceOf cs rg of
        Missing => Done NoAppend
        Found sq => case (op, sq.ordering, all counting (foldsOver cs sq)) of
          (DeleteOf, Unpositioned, True) => removal sq
          (UpdateOf, _, True) => Done NoAppend
          (_, PositionedAt _, _) => refuseAt at (NotImplemented RemovingSequenceMember)
          _ => refuseAt at (NotImplemented ChangingValuedFoldMember)
      where
        counting : CheckedFold cs -> Bool
        counting f = case f.monoid of
          MonoidCount => True
          _ => False
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
        inputAt : IdentName -> Lookup Nat
=======
        inputAt : UserName -> Lookup Nat
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
        inputAt : UserName -> Lookup Nat
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
        inputAt n = indexWhere (\a => isAuthored n a.attributeName) (attributes c.inputHeading)
        removal : CheckedSequence cs -> Outcome (AppendReady {r = rosterOf (envOf cs)} cs)
        removal sq =
          let MkNonEmpty p0 ps = nativePairs sq.inclusion
              pairName = \pr => (columnName cs (childColumn pr), columnName cs (parentColumn pr))
              group = pairName p0 ::: map pairName ps
              ends = MkEndSpell MonoidCount 0 StepCounted (columnName cs sq.count)
                       ::: map (\f => MkEndSpell f.monoid (identity f.admits) (stepSpellOf cs f.step) (columnName cs f.end)) (foldsOver cs sq)
              MkNonEmpty primaryKey _ = relRefKeys c.target in
          case (everyFound inputAt (map fst (forget group)),
                everyFound (\k => case indexList k (attributes c.targetHeading) of
                                     Found a => mapLookup (\i => (i, k)) (indexWhere (\b => b.attributeName == a.attributeName) (attributes c.inputHeading))
                                     Missing => Missing)
                  (neToList primaryKey)) of
            (Found gpos, Found keyPairs) =>
              case probeTerm StoredRowDiffers c.inputHeading term c.targetHeading c.target keyPairs [] gpos of
                Found (kh ** t) =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
                  mapOutcome (\ds => let gone = MkProbeTerm kh t ds in
                                     Appends (MkFamilyAppend (declName (envOf cs) (nativePath sq.inclusion)) (relRefName c.target) (declName (envOf cs) sq.owner)
                                                group UnpositionedMembers ends) gone gone)
                    (demandsOfRel cs deps sc path at t)
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
                  mapOutcome (\query => let gone = MkProbeTerm kh query in
                                     Appends (MkFamilyAppend (declName (envOf cs) (nativePath sq.inclusion)) (relRefName c.target) (declName (envOf cs) sq.owner)
                                                group UnpositionedMembers ends) gone gone)
                    (writeTerm cs facts deps sc path at t)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
                Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn (SubjectRelation (relRefName c.target))))
            _ => refuseAt at (NotImplemented ChangingValuedFoldMember)
    kindOf : List1 AttrName -> Outcome KeyedKind
    kindOf names = case op of
      DeleteOf => Done DeleteRows
      DeleteUnderOf => Done DeleteUnderRows
      UpdateOf => case filter (\n => not (elem n (forget names))) (assignedNames (attributes c.targetHeading) c.assignment) of
        (s :: ss) => Done (SetColumns (s ::: ss))
        [] => refuseAt at (NotImplemented PlanUpdateSettingNothing)

-- A change made ready by its operation.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
changeReady : Dependencies -> DeclaredScans -> (cs : CheckedSchema) -> JsonPath -> DeclPath -> Nat -> ChangeFact -> (Change (rosterOf (envOf cs)) []) -> Outcome (ChangeReady {r = rosterOf (envOf cs)} cs)
changeReady deps sc cs at path i fact c = case c.op of
  UpdateOp => mapOutcome KeyedChange (keyedReady deps sc cs at path i fact c UpdateOf)
  DeleteOp => mapOutcome KeyedChange (keyedReady deps sc cs at path i fact c DeleteOf)
  DeleteUnderOp => mapOutcome KeyedChange (keyedReady deps sc cs at path i fact c DeleteUnderOf)
  _ => mapOutcome InsertChange (insertReady deps sc cs at path i fact c)
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
changeReady : Dependencies -> DeclaredScans -> (cs : CheckedSchema) -> OptFacts (rosterOf (envOf cs)) -> JsonPath -> DeclPath -> Nat -> ChangeFact -> (Change (rosterOf (envOf cs)) []) -> Outcome (ChangeReady {r = rosterOf (envOf cs)} cs)
changeReady deps sc cs facts at path i fact c = case c.op of
  UpdateOp => mapOutcome KeyedChange (keyedReady deps sc cs facts at path i fact c UpdateOf)
  DeleteOp => mapOutcome KeyedChange (keyedReady deps sc cs facts at path i fact c DeleteOf)
  DeleteUnderOp => mapOutcome KeyedChange (keyedReady deps sc cs facts at path i fact c DeleteUnderOf)
  _ => mapOutcome InsertChange (insertReady deps sc cs facts at path i fact c)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

insertsOf : List (ChangeReady {r} cs) -> List (InsertReady {r} cs)
insertsOf = concatMap (\cr => case cr of { InsertChange ir => [ir]; KeyedChange _ => [] })

||| What a locking probe answers (LocksParents): the planned rows themselves, by their key positions (arriving child rows
||| no locked parent holds); or the rows of `child` at a planned value no locked parent holds, sought by `childSeek` (its
||| paired columns' seek), `pairs` each planned row's position with the child position it lands on.
public export
data LockedAnswers : (0 s : CheckedSchema) -> Type where
  ArrivalsAnswer : (key : NonEmpty Nat) -> LockedAnswers s
  ChildrenAnswer : (child : Decl (envOf s) KRelation) -> (childSeek : SeekDemand s) -> (pairs : NonEmpty (Nat, Nat)) -> LockedAnswers s

||| How a commit-time probe reads the parent its answer rests on: plainly (its rows only arrive, or are a definition's),
||| its term the violation query; or, where the parent may lose rows, locking the parent rows at the planned rows' values
||| (`pairs`: each planned row's position with the parent position it lands on) in the parent's key order under `share`,
||| sought by `parentSeek` (its paired columns' seek), its answers read against the locked rows alone (Plan.Dml's
||| DmlLockingProbe, one statement): the parent row an answer rests on is one it holds a lock on, so no concurrent write
||| moves it away before the prober ends (Check.Schema.SetWise, ParentLock).
public export
data ProbeRead : (0 s : CheckedSchema) -> Type where
  ReadsPlainly : ProbeRead s
  LocksParents : (parent : Decl (envOf s) KRelation) -> (parentSeek : SeekDemand s) -> (pairs : NonEmpty (Nat, Nat)) -> (share : ParentLock)
              -> (answers : LockedAnswers s) -> ProbeRead s

||| A locking probe's own demands: its parent's seek, then its children's.
readDemands : ProbeRead s -> List (SeekDemand s)
readDemands ReadsPlainly = []
readDemands (LocksParents _ parentSeek _ _ (ArrivalsAnswer _)) = [parentSeek]
readDemands (LocksParents _ parentSeek _ _ (ChildrenAnswer _ childSeek _)) = [parentSeek, childSeek]

-- A commit-time probe made ready: the inclusion dependency it checks (its constraint and child relation), its term and
-- the demands its plan reads off that term, and how it reads the parent its answer rests on (`reads`). A plain probe's
-- term is the arrivals no parent row holds: `let a = (arrivals ▷ σ_pairs parent) in π_key a`, the arrivals the insert of
-- the child's rows reads (Plan.Rel plans the antijoin's inner side by its own planned seek of the parent), each
-- counterexample named by the child's primary key (the rows a refusal names). A locking probe's term is the rows its lock
-- and its answers read (LocksParents).
record ProbeReady {0 r : Roster} (0 s : CheckedSchema) where
  constructor MkProbeReady
  inclusion : ConstraintRef
  child : QualName
  head : (Heading r)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  term : Rel {r} [] [] head
  demands : List (SeekDemand s)
=======
  query : WriteTerm {r} s head
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  query : WriteTerm {r} s head
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  query : WriteTerm {r} s head
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  reads : ProbeRead s

||| A probe's demands, in the order its plan splits them: its term's, then its lock's.
probeReadyDemands : ProbeReady {r} s -> List (SeekDemand s)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
probeReadyDemands p = p.demands ++ readDemands p.reads
=======
probeReadyDemands p = p.query.demands ++ readDemands p.reads
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
probeReadyDemands p = p.query.demands ++ readDemands p.reads
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
probeReadyDemands p = p.query.demands ++ readDemands p.reads
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- A write's commit-time probe made ready, or its refusal: this slice plans the probe a set-wise check's arriving child
-- rows need (SeekParentOfArrivals), the parent read plainly, neither side selected, its arrivals one insert's rows.
-- A side's typed selection as a predicate over a row of `h`: none (every row), or its TupleCheck's, the side's own
-- heading the given one (Logical.Build typed it over the same relation's heading; another is the pipeline's error).
sideCondition : (h : (Heading r)) -> (sh : (Heading r)) -> SideRowsIR {r} sh -> Lookup (List (Expr {r} [h] TyBool))
sideCondition _ _ EveryRowIR = Found []
sideCondition h sh (SelectedIR tc) = case decEq sh h of
  Yes prf => Found [rewrite sym prf in tupleCheckPred tc]
  No _ => Missing

-- A parent row's condition read under the antijoin's correlation: the parent row is row 0, the arrival row 1.
underArrival : Expr {r} [ph] TyBool -> Expr {r} [ph, ch] TyBool
underArrival e = substExpr (SubstKeep (SubstThin (Drop ThinId))) e

-- An inclusion's sides' selections over its child's and parent's rows: none where both sides name every row, else the
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
-- ones the logical set typed for its path.
selectionsOf : (ls : LogicalSet) -> (ch : Heading (SetRoster ls)) -> (ph : Heading (SetRoster ls)) -> DeclPath -> (childReads : List Nat)
            -> (parentReads : List Nat) -> Outcome (List (Expr {r = SetRoster ls} [ch] TyBool), List (Expr {r = SetRoster ls} [ph] TyBool))
selectionsOf _ _ _ _ [] [] = Done ([], [])
selectionsOf ls ch ph path _ _ = case inclusionSides ls path of
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- ones the logical set typed for its path and its law (a hierarchy states two laws under its one path).
selectionsOf : (ls : LogicalSet) -> (ch : Heading (SetRoster ls)) -> (ph : Heading (SetRoster ls)) -> DeclPath -> SetWiseLaw -> (childReads : List Nat)
            -> (parentReads : List Nat) -> Outcome (List (Expr {r = SetRoster ls} [ch] TyBool), List (Expr {r = SetRoster ls} [ph] TyBool))
selectionsOf _ _ _ _ _ [] [] = Done ([], [])
selectionsOf ls ch ph path law _ _ = case inclusionSides ls path law of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  Missing => Internal (MkIce InPlanCatalogue (Missed (LookupDecl path)))
  Found sides => case (sideCondition ch sides.childHeading sides.childRows, sideCondition ph sides.parentHeading sides.parentRows) of
    (Found c, Found p) => Done (c, p)
    _ => Internal (MkIce InPlanCatalogue (Mistyping (TwoHeadings (SubjectDecl path))))

-- A derived side's definition at the side's own heading (Logical.Build built it over that heading).
definitionAt : Definitions r -> QualName -> (h : (Heading r)) -> Outcome (Rel {r} [] [] h)
definitionAt d q h = case lookupMap q d of
  Found def => case decEq def.defHeading h of
    Yes Refl => Done def.defBody
    No _ => Internal (MkIce InPlanCatalogue (Mistyping (TwoHeadings (SubjectRelation q))))
  Missing => Internal (MkIce InPlanCatalogue (Missed (LookupDecl (MkDeclPath DeclRelation q))))

-- Each arm of a term bound by a correlation row that reads one relation, as the existence test of it; Missing where an
-- arm reads several, or the term is no union of such arms.
singleArms : Rel {r} renv cenv h -> Lookup (List (Rel {r} renv cenv h))
singleArms rg@(Join _ (AtomsSnoc AtomsNil (AtomRel _)) _ _ _ _) = Found [rg]
singleArms {r} (FacetUnion a b rest _) = case (singleArms a, singleArms b, allArms rest) of
    (Found as, Found bs, Found rs) => Found (as ++ bs ++ rs)
    _ => Missing
  where
    allArms : List (Rel {r} renv cenv h) -> Lookup (List (Rel {r} renv cenv h))
    allArms [] = Found []
    allArms (x :: xs) = case (singleArms x, allArms xs) of
      (Found y, Found ys) => Found (y ++ ys)
      _ => Missing
singleArms _ = Missing

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
-- A let's bound match region set into the term that reads it once: into a region (Opt.Rules.Region.regionFusion), or
-- into the left side of an existence test (its right side never reads it). Missing where neither holds.
fuseInto : Rel {r} [] [] l -> Rel {r} [l] [] h -> Lookup (Rel {r} [] [] h)
fuseInto bound body@(Join _ _ _ _ _ _) = case regionFusion (mkLet bound body) of
  Contractum rg _ _ _ _ => Found rg
  _ => Missing
fuseInto bound (DJoin DSemi left right SemiOut _) = case (fuseInto bound left, dropLet right) of
  (Found l, Dropped rg) => Found (mkDJoin DSemi l rg SemiOut)
  _ => Missing
fuseInto bound (DJoin DAnti left right AntiOut _) = case (fuseInto bound left, dropLet right) of
  (Found l, Dropped rg) => Found (mkDJoin DAnti l rg AntiOut)
  _ => Missing
fuseInto _ _ = Missing

-- A probe's rows: its body (one region over the let's row) read through the rows it tests, fused into one region
-- where those are a region (the planner plans a let only over a region under existence tests), else that let.
probeOn : Rel {r} [] [] l -> Rel {r} [l] [] h -> Rel {r} [] [] h
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- The column of `h` a projection of the let's row `l` gives plainly from column `c` of `l`, at `c`'s type.
plainFrom : (h : Heading r) -> Proj {r} (l :: c) (attributes h) -> {0 tp : ScalarTy r} -> ColIx l tp -> Lookup (ColIx h tp)
plainFrom {tp} h p (MkColIx c _ _) = firstFound one (map fst (indexed (attributes h)))
  where
    one : Nat -> Lookup (ColIx h tp)
    one j = case lookupColAt h j of
      ColFound tj cj@(MkColIx pos _ prf) => case projAt p pos prf of
        ECol (MkRowIx Z _) (MkColIx c' _ _) => if c' == c then (case decEq tj tp of { Yes Refl => Found cj; No _ => Missing }) else Missing
        _ => Missing
      ColMissing => Missing

-- An existence test's two sides with a let fused into the one that reads it.
fuseSides : Rel {r} renv c l -> Rel {r} (l :: renv) c lh -> Rel {r} (l :: renv) (lh :: c) rh -> Lookup (Rel {r} renv c lh, Rel {r} renv (lh :: c) rh)

-- A let's bound match region set into the term that reads it once: into a region (Opt.Rules.Region.regionFusion), or
-- into the one side of an existence test that reads it: its left side, or its right side (the bound moved under the
-- tested row, which it does not read: a derived relation an arm reads under its antijoin, `Document ▷ ScoredItem`); a
-- bound under existence tests read by one region projecting the let's row (Check.Program's binding row under a rule's
-- head) has the projection set under the tests, each test reading the head's columns its binding-row columns are
-- projected plainly to. Missing where none holds (both sides read it, or a side that reads it has no region to fuse into).
fuseInto : Rel {r} renv c l -> Rel {r} (l :: renv) c h -> Lookup (Rel {r} renv c h)
fuseInto (DJoin DSemi left right SemiOut _) body@(Join h (AtomsSnoc AtomsNil (AtomLet _ (MkLetIx Z Refl))) [] p _ _) =
  case (fuseInto left body, strengthenRel (Narrow (plainFrom h p) (Thinned ThinId)) right) of
    (Found l', StrongRel right') => Found (mkDJoin DSemi l' right' SemiOut)
    _ => Missing
fuseInto (DJoin DAnti left right AntiOut _) body@(Join h (AtomsSnoc AtomsNil (AtomLet _ (MkLetIx Z Refl))) [] p _ _) =
  case (fuseInto left body, strengthenRel (Narrow (plainFrom h p) (Thinned ThinId)) right) of
    (Found l', StrongRel right') => Found (mkDJoin DAnti l' right' AntiOut)
    _ => Missing
fuseInto bound body@(Join _ _ _ _ _ _) = case regionFusion (mkLet bound body) of
  Contractum rg _ _ _ _ => Found rg
  _ => Missing
fuseInto bound (DJoin DSemi left right SemiOut _) = mapLookup (\(l, rg) => mkDJoin DSemi l rg SemiOut) (fuseSides bound left right)
fuseInto bound (DJoin DAnti left right AntiOut _) = mapLookup (\(l, rg) => mkDJoin DAnti l rg AntiOut) (fuseSides bound left right)
-- a let whose body never reads the outer bound: the bound set into the inner let's bound (`let a = A in let b = B in
-- y` is `let b = (A in B) in y`), the floated let for fuseLets to fuse
fuseInto bound (Let inner body _) = case (fuseInto bound inner, dropOuterLet body) of
  (Found i, Dropped b) => Found (mkLet i b)
  _ => Missing
fuseInto _ _ = Missing

fuseSides bound left right = case (fuseInto bound left, dropLet right) of
  (Found l, Dropped rg) => Found (l, rg)
  _ => case (dropLet left, fuseInto (thinRel (Drop ThinId) bound) right) of
    (Dropped l, Found rg) => Found (l, rg)
    _ => Missing

-- A probe's rows: its body (one region over the let's row) read through the rows it tests, fused into one region
-- where those are a region (the planner plans a let only over a region under existence tests), else that let.
probeOn : Rel {r} renv [] l -> Rel {r} (l :: renv) [] h -> Rel {r} renv [] h
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
probeOn rows body = case fuseInto rows body of
  Found t => t
  Missing => mkLet rows body

-- A term of arrivals read as a bag: a probe names each counterexample once whatever its multiplicity, so a set head's
-- deduplication is dropped from the region under the existence tests.
asBag : Rel {r} renv cenv h -> Rel {r} renv cenv h
asBag (Join hd atoms sel p _ _) = mkJoin hd atoms sel p BagHead
asBag (DJoin DSemi left right SemiOut _) = mkDJoin DSemi (asBag left) right SemiOut
asBag (DJoin DAnti left right AntiOut _) = mkDJoin DAnti (asBag left) right AntiOut
asBag rg = rg

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
-- A term of arrivals (Logical.Definitions.arrivalsThrough: each read of the inserted rows, or of a derived relation's
-- arrivals, a let) as one match region under its existence tests, each let fused where it is read.
fused : Rel {r} [] [] h -> Lookup (Rel {r} [] [] h)
fused (Let bound body _) = case fused bound of
  Found b => fuseInto b body
  Missing => Missing
fused rg = Found rg

||| The rows an insert makes arrive in a derived relation `q` (heading `h`): each term of its definition's arrivals
||| (Logical.Definitions.arrivalsThrough, one per positive read of the inserted relation, a union's arm by arm), fused
||| into one match region under its existence tests (Opt.Rules.Region.regionFusion) and read as a bag. A term no one
||| region holds (a grouping, an order, a lateral join) is refused, never read whole.
definedArrivalsOf : JsonPath -> Definitions r -> (q : QualName) -> (h : Heading r) -> InsertReady {r} s -> Outcome (List (Rel {r} [] [] h))
definedArrivalsOf at d q h ir =
  andThen (definitionAt d q h) $ \body =>
  gatherAll (\t => case fused t of
                     Found rel => Done (asBag rel)
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- A term's lets fused where they are read, in one pass, innermost first: a let's bound and body fused, then the bound
-- set into the body (fuseInto), a let fuseInto floats into the body's own let set into that let's body in turn; a let
-- fusion cannot set there is kept.
fuseLets : Rel {r} renv [] h -> Rel {r} renv [] h
fuseLets (Let bound body _) = case fuseInto (fuseLets bound) (fuseLets body) of
  Found (Let i b _) => fuseAt i b
  Found t => t
  Missing => mkLet (fuseLets bound) (fuseLets body)
  where
    fuseAt : Rel {r} renv [] l -> Rel {r} (l :: renv) [] h -> Rel {r} renv [] h
    fuseAt i b = case fuseInto i b of
      Found t => t
      Missing => mkLet i b
fuseLets t = t

-- A term of arrivals (Logical.Definitions.arrivalsThrough: each read of the inserted rows, or of a derived relation's
-- arrivals, a let) as one match region under its existence tests: its lets fused (fuseLets), none left standing.
fused : Rel {r} renv [] h -> Lookup (Rel {r} renv [] h)
fused t = case fuseLets t of
  Let _ _ _ => Missing
  t' => Found t'

||| A probe's term as the planner reads it: every derived relation it reads by name (a test of a derived arm, a derived
||| relation an arrival region reads under its antijoin) bound by a let of its definition (Logical.Definitions
||| bindDerivedReads), each such let fused into the region that reads it, so the derived relation is sought by that
||| region's correlation (a test's row), never read whole: a let fusion cannot set there stays a statement fence, and a
||| relation it reads no keyed probe reaches is refused UndeclaredScan (Analysis.Index.wholeReads).
readyTerm : Definitions r -> Rel {r} [] [] h -> Rel {r} [] [] h
readyTerm d t = fuseLets (bindDerivedReads d t)

||| A term of arrivals as a probe reads it: one match region under its existence tests (`core`), under the lets it
||| reads (`renv`, the innermost first; `wrap` binds them around a term over them). A let fusion cannot set into its
||| reader (a derived relation's own arrivals, a region under a test that its body projects, read by a region joining
||| another relation: `let x = (Document ▷ ScoredItem ...) in TestMember ⋈ x`) stays a let, its rows one statement
||| fence the core region reads, bounded by the write's own rows.
public export
record ArrivalLets {0 r : Roster} (h : Heading r) where
  constructor MkArrivalLets
  renv : List (Heading r)
  core : Rel {r} renv [] h
  wrap : forall g . Rel {r} renv [] g -> Rel {r} [] [] g

||| A write's own rows as arrivals: one region, no let.
export
ownArrivals : Rel {r} [] [] h -> ArrivalLets {r} h
ownArrivals t = MkArrivalLets [] t id

-- An arrivals term as ArrivalLets: its lets fused (fuseLets), one let fusion cannot set kept around the core region.
-- The kept let's bound, like the core, is read as a bag (asBag): its rows are read only under the probe's existence
-- tests, which name each counterexample once whatever its multiplicity, so its set head would be a deduplication no
-- reader needs, and the region the planner fences it as would be an existence test over a set-headed binding.
arrivalLetsOf : Rel {r} [] [] h -> Lookup (ArrivalLets {r} h)
arrivalLetsOf t = case fuseLets t of
  Let bound body _ => case (headingOfRel bound, body) of
    (_, Let _ _ _) => Missing
    (MkHeadingOf l, core) => Found (MkArrivalLets [l] (asBag core) (\x => mkLet (asBag bound) x))
  core => Found (MkArrivalLets [] (asBag core) id)

||| The rows an insert makes arrive in a derived relation `q` (heading `h`): each term of its definition's arrivals
||| (Logical.Definitions.arrivalsThrough, one per positive read of the inserted relation, a union's arm by arm), fused
||| into one match region under its existence tests (Opt.Rules.Region.regionFusion) and read as a bag, a let no fusion
||| sets into its reader kept around it (arrivalLetsOf). A term none of that holds (a grouping, an order, a lateral
||| join) is refused, never read whole.
definedArrivalsOf : JsonPath -> Definitions r -> (q : QualName) -> (h : Heading r) -> InsertReady {r} s -> Outcome (List (ArrivalLets {r} h))
definedArrivalsOf at d q h ir =
  andThen (definitionAt d q h) $ \body =>
  gatherAll (\t => case arrivalLetsOf t of
                     Found al => Done al
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
                     Missing => refuseAt at (NotImplemented ProbeUnfusedDerivedArrivals))
            (arrivalsThrough d ir.target ir.head ir.arrivals body)

||| The probe of a tuple constraint over a derived relation (Logical.DerivedCheck) for a write's inserts: for each insert
||| into a relation the definition reads positively, each term of the relation's arrivals (definedArrivalsOf), the rows
||| of it the predicate rejects, `let a = arrivals in π_key σ_¬predicate a`, named by the relation's primary key. The
||| arrivals are the inserted rows joined, by the planner's seeks, to the other relations the definition reads, so the
||| probe reads no relation whole.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
tupleArrivals : Dependencies -> (ls : LogicalSet) -> WriteIR (SetRoster ls) -> List (InsertReady {r = SetRoster ls} (schemaOf ls)) -> DerivedTupleCheck (schemaOf ls)
             -> Outcome (List (ProbeReady {r = SetRoster ls} (schemaOf ls)))
tupleArrivals deps ls w irs c =
=======
tupleArrivals : Dependencies -> (ls : LogicalSet) -> OptFacts (SetRoster ls) -> WriteIR (SetRoster ls) -> List (InsertReady {r = SetRoster ls} (schemaOf ls)) -> DerivedTupleCheck (schemaOf ls)
             -> Outcome (List (ProbeReady {r = SetRoster ls} (schemaOf ls)))
tupleArrivals deps ls facts w irs c =
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
tupleArrivals : Dependencies -> (ls : LogicalSet) -> OptFacts (SetRoster ls) -> WriteIR (SetRoster ls) -> List (InsertReady {r = SetRoster ls} (schemaOf ls)) -> DerivedTupleCheck (schemaOf ls)
             -> Outcome (List (ProbeReady {r = SetRoster ls} (schemaOf ls)))
tupleArrivals deps ls facts w irs c =
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
tupleArrivals : Dependencies -> (ls : LogicalSet) -> OptFacts (SetRoster ls) -> WriteIR (SetRoster ls) -> List (InsertReady {r = SetRoster ls} (schemaOf ls)) -> DerivedTupleCheck (schemaOf ls)
             -> Outcome (List (ProbeReady {r = SetRoster ls} (schemaOf ls)))
tupleArrivals deps ls facts w irs c =
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  let d = definitionsOf ls
      q = declName (envOf (schemaOf ls)) (tupleCheckRelation c)
      MkNonEmpty key _ = keyPositions (schemaOf ls) (tupleCheckRelation c)
      ref = ConstraintDecl (declName (envOf (schemaOf ls)) (tupleCheckPath c))
      rejects = exprNot (tupleCheckPred (tupleCheckOf c))
      positive = \t => any (\(x, how) => andB (x == t) (how == ReadsPositively)) (sideReadsOf d q)
  in andThen (gatherAll (definedArrivalsOf w.at d q (heading (envOf (schemaOf ls)) (tupleCheckRelation c))) (filter (\ir => positive ir.target) irs)) $ \arrivals =>
     case keyHeadOf (heading (envOf (schemaOf ls)) (tupleCheckRelation c)) (neToList key) of
       Found (kh ** proj) =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
         gatherAll (\a => let term = probeOn a (mkJoin kh (AtomsSnoc AtomsNil (AtomLet (heading (envOf (schemaOf ls)) (tupleCheckRelation c)) (MkLetIx 0 Refl))) [rejects] proj BagHead) in
                          mapOutcome (\ds => MkProbeReady ref q kh term ds ReadsPlainly) (demandsOfRel (schemaOf ls) deps w.scans w.path w.at term))
=======
         gatherAll (\a => let term = readyTerm d $ a.wrap (probeOn a.core (mkJoin kh (AtomsSnoc AtomsNil (AtomLet (heading (envOf (schemaOf ls)) (tupleCheckRelation c)) (MkLetIx 0 Refl))) [rejects] proj BagHead)) in
                          mapOutcome (\query => MkProbeReady ref q kh query ReadsPlainly) (writeTerm (schemaOf ls) facts deps noScans w.path w.at term))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
         gatherAll (\a => let term = readyTerm d $ a.wrap (probeOn a.core (mkJoin kh (AtomsSnoc AtomsNil (AtomLet (heading (envOf (schemaOf ls)) (tupleCheckRelation c)) (MkLetIx 0 Refl))) [rejects] proj BagHead)) in
                          mapOutcome (\query => MkProbeReady ref q kh query ReadsPlainly) (writeTerm (schemaOf ls) facts deps noScans w.path w.at term))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
         gatherAll (\a => let term = readyTerm d $ a.wrap (probeOn a.core (mkJoin kh (AtomsSnoc AtomsNil (AtomLet (heading (envOf (schemaOf ls)) (tupleCheckRelation c)) (MkLetIx 0 Refl))) [rejects] proj BagHead)) in
                          mapOutcome (\query => MkProbeReady ref q kh query ReadsPlainly) (writeTerm (schemaOf ls) facts deps noScans w.path w.at term))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
                   (concat arrivals)
       Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn (SubjectRelation q)))

||| One existence test over one table's rows (never a derived relation's: its atom is a RelRef), correlated by the tested
||| row (row 1 of its conjuncts' context).
record SideTest {0 r : Roster} (h : Heading r) where
  constructor MkSideTest
  anti : Bool
  th : Heading r
  rel : RelRef {r} th
  conj : List (Expr {r} [th, h] TyBool)
  rows : SetOrBag

||| A term as the planner plans it (Plan.Rel.tested): one match region over no correlation row, under existence tests
||| of one table each, innermost first.
record Tested {0 r : Roster} (h : Heading r) where
  constructor MkTested
  0 out : List (Heading r)
  atoms : Atoms {r} [] [] out
  sel : List (Expr {r} out TyBool)
  proj : Proj {r} out (attributes h)
  tests : List (SideTest {r} h)

-- A term in the planner's tested form, or Missing (a union, a grouping, an order, a test over several relations).
testedOf : Rel {r} [] [] h -> Lookup (Tested {r} h)
testedOf (Join _ atoms sel proj _ _) = Found (MkTested _ atoms sel proj [])
testedOf (DJoin DSemi l (Join _ (AtomsSnoc AtomsNil (AtomRel ref@(MkRelRef _ th _ _))) conj _ sb _) SemiOut _) =
  mapLookup (\t => { tests := t.tests ++ [MkSideTest False th ref conj sb] } t) (testedOf l)
testedOf (DJoin DAnti l (Join _ (AtomsSnoc AtomsNil (AtomRel ref@(MkRelRef _ th _ _))) conj _ sb _) AntiOut _) =
  mapLookup (\t => { tests := t.tests ++ [MkSideTest True th ref conj sb] } t) (testedOf l)
testedOf _ = Missing

-- An existence test of one table on a term's rows, correlated by the term's row: NOT EXISTS (anti) or EXISTS.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
testOn : (h : Heading r) -> Rel {r} [] [] h -> SideTest {r} h -> Rel [] [] h
=======
testOn : (h : Heading r) -> Rel {r} renv [] h -> SideTest {r} h -> Rel renv [] h
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
testOn : (h : Heading r) -> Rel {r} renv [] h -> SideTest {r} h -> Rel renv [] h
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
testOn : (h : Heading r) -> Rel {r} renv [] h -> SideTest {r} h -> Rel renv [] h
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
testOn h l t =
  let inner = mkJoin t.th (AtomsSnoc AtomsNil (AtomRel t.rel)) t.conj (identityProj {ctx = [h]} t.th) t.rows in
  if t.anti then mkDJoin DAnti l inner AntiOut else mkDJoin DSemi l inner SemiOut

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- A term read as the rows of a statement: an existence test at its top laid under a let its one region reads, as every
-- probe's is, so the planner plans its region and its tests as one.
asRows : (h : Heading r) -> Rel {r} renv [] h -> Rel {r} renv [] h
asRows h t@(DJoin _ _ _ _ _) = mkLet t (mkJoin h (AtomsSnoc AtomsNil (AtomLet h (MkLetIx 0 Refl))) [] (identityProj {ctx = []} h) BagHead)
asRows _ t = t

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- A heading's column positions, in order.
positionsOf : Heading r -> List Nat
positionsOf h = map fst (indexed (attributes h))

-- A term's union arms, or the term itself.
armsOf : Rel renv cenv h -> List (Rel renv cenv h)
armsOf (FacetUnion a b rest _) = a :: b :: rest
armsOf rel = [rel]

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| One arm of a stored relation's definition as its maintenance reads it: in the planner's tested form at the arm's
||| own heading, or that form at the rule's binding row `b` (its tests correlated with that row, Check.Program's
||| finishRegion), read once by the arm's head, a projection of `b` with no selection of its own.
data StoredArm : {0 r : Roster} -> Heading r -> Type where
  ArmAsIs : Tested {r} h -> StoredArm h
  ArmThrough : (b : Heading r) -> Tested {r} b -> Proj {r} [b] (attributes h) -> SetOrBag -> StoredArm h

-- An arm in a stored relation's maintenance form, or Missing (Plan.Catalogue's tested form refuses it).
storedArmOf : Rel {r} [] [] h -> Lookup (StoredArm {r} h)
storedArmOf (Let {l} bound (Join _ (AtomsSnoc AtomsNil (AtomLet _ (MkLetIx Z Refl))) [] p sb _) _) =
  mapLookup (\t => ArmThrough l t p sb) (testedOf bound)
storedArmOf t = mapLookup ArmAsIs (testedOf t)

-- The column of the head's row a projection of `b` gives at position `k` of `h`, where it gives one plainly.
plainOf : (h : Heading r) -> Proj {r} [b] (attributes h) -> Nat -> Lookup Nat
plainOf h p k = case lookupColAt h k of
  ColFound _ (MkColIx pos _ prf) => case projAt p pos prf of
    ECol (MkRowIx Z _) (MkColIx c _ _) => Found c
    _ => Missing
  ColMissing => Missing

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- `x = y` at type `t`, or Missing where `t` has no equality.
equalAt : (t : ScalarTy r) -> Expr {r} ctx t -> Expr ctx t -> Lookup (Expr ctx TyBool)
equalAt t x y = case applyFn (FnCompare CmpEq t) [MkAnyExpr t x, MkAnyExpr t y] of
  Found e => case asTyped TyBool e of
    IsTyped b => Found b
    NotTyped _ => Missing
  Missing => Missing

-- Column `j` of two rows of heading `h`, each read through its projection, equal.
columnsEqual : (h : Heading r) -> Proj {r} ctx (attributes h) -> Proj ctx (attributes h) -> Nat -> Lookup (Expr ctx TyBool)
columnsEqual h pa pb j = case lookupColAt h j of
  ColFound t (MkColIx pos _ prf) => equalAt t (projAt pa pos prf) (projAt pb pos prf)
  ColMissing => Missing

-- Which row of a pair a column is: the arrival's (`l<j>`) or the arm's (`r<j>`).
data PairRow = ArrivalRow | ArmRow

-- The pair row's column `j` of a row, by name: positional, so the two rows never collide.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
pairName : PairRow -> Nat -> IdentNameCheck
pairName ArrivalRow j = identName ("l" ++ show j)
pairName ArmRow j = identName ("rel" ++ show j)
=======
pairName : PairRow -> Nat -> UserNameCheck
pairName ArrivalRow j = userName ("l" ++ show j)
pairName ArmRow j = userName ("rel" ++ show j)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
pairName : PairRow -> Nat -> UserNameCheck
pairName ArrivalRow j = userName ("l" ++ show j)
pairName ArmRow j = userName ("rel" ++ show j)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- The heading of a pair of rows, one of `ha` and one of `hb`: column j of the first as `l<j>`, of the second as `r<j>`
-- (positional names, so the two never collide).
pairHeading : Heading r -> Heading r -> Lookup (Heading r)
pairHeading ha hb =
  case (everyFound (named ArrivalRow) (indexed (attributes ha)), everyFound (named ArmRow) (indexed (attributes hb))) of
    (Found ls, Found rs) => case mkHeading (ls ++ rs) of
      HeadingOk hc _ => Found hc
      _ => Missing
    _ => Missing
  where
    named : PairRow -> (Nat, Attribute r) -> Lookup (Attribute r)
    named side (j, a) = case pairName side j of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
      IsIdentName u => Found (MkAttribute (Authored u) (attributeTy a))
      NotIdentName _ => Missing
=======
      IsUserName u => Found (MkAttribute (Authored u) (attributeTy a))
      NotUserName _ _ => Missing
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      IsUserName u => Found (MkAttribute (Authored u) (attributeTy a))
      NotUserName _ _ => Missing
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- One side of a pair row (`l` or `r`) read as a row of `h`: each of its columns by position.
sideOf : PairRow -> (h : Heading r) -> (hc : Heading r) -> Lookup (Proj {r} [hc] (attributes h))
sideOf side h hc = projNamed (attributes h) (\u => case findIndex (\a => attributeName a == u) (attributes h) of
  Nothing => Missing
  Just j => case pairName side (finToNat j) of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
    IsIdentName v => case lookupColNamed hc (Authored v) of
      ColFound t c => Found (MkAnyExpr t (ECol (MkRowIx 0 Refl) c))
      ColMissing => Missing
    NotIdentName _ => Missing)
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    IsUserName v => case lookupColNamed hc (Authored v) of
      ColFound t c => Found (MkAnyExpr t (ECol (MkRowIx 0 Refl) c))
      ColMissing => Missing
    NotUserName _ _ => Missing)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| One side of a key's pair probe, a term standing for rows of the derived relation's heading `h`: a term in the
||| planner's tested form over its own heading `wide`, and the row of `h` each of its rows stands for (`post`), among
||| those meeting `postSel`. A term in the tested form is its own side (`wide` is `h`, each row itself); a region under
||| existence tests that a definition binds by a let whose body, one region over the let alone, projects it (an arm
||| under an antijoin: its tests read columns its head drops, so they stay on the wide row) is that region, read
||| through the body's projection and selection.
record PairSide {0 r : Roster} (h : Heading r) where
  constructor MkPairSide
  wide : Heading r
  tested : Tested {r} wide
  post : Proj {r} [wide] (attributes h)
  postSel : List (Expr {r} [wide] TyBool)

-- A term as a side of a pair probe, or Missing (a union, a grouping, an order, a test over several relations).
pairSideOf : (h : Heading r) -> Rel {r} [] [] h -> Lookup (PairSide {r} h)
pairSideOf h (Let b (Join _ (AtomsSnoc AtomsNil (AtomLet lb _)) sel p _ _) _) = case headingOfRel b of
  MkHeadingOf hb => case decEq lb hb of
    Yes Refl => mapLookup (\t => MkPairSide hb t p sel) (testedOf b)
    No _ => Missing
pairSideOf h t = mapLookup (\tt => MkPairSide h tt (identityProj h) []) (testedOf t)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
-- An arrivals term (Logical.Definitions.arrivalsThrough) as a side of a pair probe: its lets fused where they are read,
-- the arrivals into a definition's own let first where its body reads that let alone (pairSideOf).
arrivalSideOf : (h : Heading r) -> Rel {r} [] [] h -> Lookup (PairSide {r} h)
arrivalSideOf h (Let bound (Let inner body _) _) = case (fused bound, dropOuterLet body) of
  (Found b, Dropped y) => case fuseInto b inner of
    Found fb => pairSideOf h (mkLet fb y)
    Missing => Missing
  _ => Missing
arrivalSideOf h t = case fused t of
  Found rel => pairSideOf h (asBag rel)
  Missing => Missing
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- An arrivals term (Logical.Definitions.arrivalsThrough) as a side of a pair probe: its lets fused where they are read
-- (fuseLets), a definition's own let its body reads alone kept for pairSideOf.
arrivalSideOf : (h : Heading r) -> Rel {r} [] [] h -> Lookup (PairSide {r} h)
arrivalSideOf h t = pairSideOf h (asBag (fuseLets t))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| The probe of a derived relation's key (Logical.DerivedCheck) for one arrival term and one arm of its definition, each
||| a pair side: `let p = (arrivals × arm, the key equal, some other column not) in π_key p.l`, one region over both
||| sides' atoms under both sides' tests, each test read through the side of the pair row it tested, so the arm's
||| relations are sought by the arrival's key. Missing where a column has no equality.
pairProbe : (h : Heading r) -> (key : List Nat) -> (others : List Nat) -> PairSide {r} h -> PairSide {r} h -> Lookup (kh ** Rel {r} [] [] kh)
pairProbe h key others sa sb = case graft sb.tested.atoms sa.tested.atoms of
  MkGraft _ atoms fromB fromA =>
    let paw = substProj (SubstThin fromA) sa.tested.proj
        pbw = substProj (SubstThin fromB) sb.tested.proj
        overA = throughHead atoms paw
        overB = throughHead atoms pbw
        pa = substProj overA sa.post
        pb = substProj overB sb.post
        sel = map (substExpr (SubstThin fromA)) sa.tested.sel ++ map (substExpr (SubstThin fromB)) sb.tested.sel
              ++ map (substExpr overA) sa.postSel ++ map (substExpr overB) sb.postSel
    in case (everyFound (columnsEqual h pa pb) key, everyFound (columnsEqual h pa pb) others, pairHeading sa.wide sb.wide) of
         (Found eqs, Found same, Found hc) =>
           case (sideOf ArrivalRow sa.wide hc, sideOf ArmRow sb.wide hc, keyHeadOf h key) of
             (Found la, Found rb, Found (kh ** pk)) =>
               case projNamed (attributes hc) (pairColumn sa.wide sb.wide paw pbw) of
                 Found pc =>
                   let base = mkJoin hc atoms (sel ++ eqs ++ [exprNot (conjoin same)]) pc BagHead
                       tested = foldl (testOn hc) base (map (moved hc sa.wide la) sa.tested.tests ++ map (moved hc sb.wide rb) sb.tested.tests)
                       keyRow = substProj (SubstRow la (SubstThin (Drop ThinId))) sa.post
                       body = mkJoin kh (AtomsSnoc AtomsNil (AtomLet hc (MkLetIx 0 Refl)))
                                [] (substProj (SubstRow keyRow (SubstThin (Drop ThinId))) pk) BagHead
                   in Found (kh ** probeOn tested body)
                 Missing => Missing
             _ => Missing
         _ => Missing
  where
    -- the pair row's column named `l<j>` or `r<j>`: column j of the arrival's or the arm's wide row
    pairColumn : (ha : Heading r) -> (hb : Heading r) -> Proj {r} ctx (attributes ha) -> Proj ctx (attributes hb) -> AttrName -> Lookup (AnyExpr ctx)
    pairColumn ha hb pa pb u = case column ArrivalRow ha pa of
        Found e => Found e
        Missing => column ArmRow hb pb
      where
        column : PairRow -> (hx : Heading r) -> Proj {r} ctx (attributes hx) -> Lookup (AnyExpr ctx)
        column side hx px = firstFound (\j => case pairName side j of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
            IsIdentName v => if Authored v == u then (case lookupColAt hx j of
                                              ColFound t (MkColIx pos _ prf) => Found (MkAnyExpr t (projAt px pos prf))
                                              ColMissing => Missing)
                            else Missing
            NotIdentName _ => Missing) (positionsOf hx)
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
            IsUserName v => if Authored v == u then (case lookupColAt hx j of
                                              ColFound t (MkColIx pos _ prf) => Found (MkAnyExpr t (projAt px pos prf))
                                              ColMissing => Missing)
                            else Missing
            NotUserName _ _ => Missing) (positionsOf hx)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    -- a test over a row of `w`, read over the pair row through the side it tested
    moved : (hc : Heading r) -> (w : Heading r) -> Proj {r} [hc] (attributes w) -> SideTest {r} w -> SideTest {r} hc
    moved hc w side t = MkSideTest t.anti t.th t.rel (map (substExpr (SubstKeep (SubstRow side (SubstThin (Drop ThinId))))) t.conj) t.rows
||| The probe of a derived relation's key its body does not prove (Logical.DerivedCheck) for a write's inserts: for each
||| insert into a relation the definition reads positively, each term of the relation's arrivals (arrivalSideOf) and
||| each arm of its definition (pairSideOf), the arriving rows some row of the arm agrees with on the key and differs
||| from elsewhere (pairProbe), named by the key. The arm's relations are sought by the arrival's key: no relation is
||| read whole.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
keyArrivals : Dependencies -> (ls : LogicalSet) -> WriteIR (SetRoster ls) -> List (InsertReady {r = SetRoster ls} (schemaOf ls)) -> DerivedKeyCheck (schemaOf ls)
           -> Outcome (List (ProbeReady {r = SetRoster ls} (schemaOf ls)))
keyArrivals deps ls w irs c =
=======
keyArrivals : Dependencies -> (ls : LogicalSet) -> OptFacts (SetRoster ls) -> WriteIR (SetRoster ls) -> List (InsertReady {r = SetRoster ls} (schemaOf ls)) -> DerivedKeyCheck (schemaOf ls)
           -> Outcome (List (ProbeReady {r = SetRoster ls} (schemaOf ls)))
keyArrivals deps ls facts w irs c =
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
keyArrivals : Dependencies -> (ls : LogicalSet) -> OptFacts (SetRoster ls) -> WriteIR (SetRoster ls) -> List (InsertReady {r = SetRoster ls} (schemaOf ls)) -> DerivedKeyCheck (schemaOf ls)
           -> Outcome (List (ProbeReady {r = SetRoster ls} (schemaOf ls)))
keyArrivals deps ls facts w irs c =
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
keyArrivals : Dependencies -> (ls : LogicalSet) -> OptFacts (SetRoster ls) -> WriteIR (SetRoster ls) -> List (InsertReady {r = SetRoster ls} (schemaOf ls)) -> DerivedKeyCheck (schemaOf ls)
           -> Outcome (List (ProbeReady {r = SetRoster ls} (schemaOf ls)))
keyArrivals deps ls facts w irs c =
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  let d = definitionsOf ls
      h = heading (envOf (schemaOf ls)) (keyCheckRelation c)
      q = declName (envOf (schemaOf ls)) (keyCheckRelation c)
      keyCols = neToList (keyCheckPositions c)
      others = filter (\j => not (elem j keyCols)) (positionsOf h)
      positive = \t => any (\(x, how) => andB (x == t) (how == ReadsPositively)) (sideReadsOf d q)
  in andThen (definitionAt d q h) $ \body =>
     andThen (gatherAll (\t => case arrivalSideOf h t of
                                 Found s => Done s
                                 Missing => refuseAt w.at (NotImplemented ProbeUnfusedDerivedArrivals))
                        (concatMap (\ir => arrivalsThrough d ir.target ir.head ir.arrivals body) (filter (\ir => positive ir.target) irs))) $ \arrivals =>
     gatherAll (\(a, b) => case pairSideOf h b of
                  Found sb => case pairProbe h keyCols others a sb of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
                    Found (kh ** term) =>
                      mapOutcome (\ds => MkProbeReady (keyCheckRef c) q kh term ds ReadsPlainly) (demandsOfRel (schemaOf ls) deps w.scans w.path w.at term)
                    Missing => refuseAt w.at (NotImplemented ProbeDerivedKeyArm)
                  Missing => refuseAt w.at (NotImplemented ProbeDerivedKeyArm))
               [(a, b) | a <- arrivals, b <- armsOf body]
||| The probes of a set-wise check over a derived side that the write's inserts make child rows arrive in: for each
||| insert into a relation the child reads positively, the child rows it adds (the child's own inserted rows, or each
||| term of its definition's arrivals, Logical.Definitions.arrivalsThrough, fused into one match region), each sought
||| in the parent at the paired columns: a table parent by its paired columns, a derived one through its definition
||| restricted to the arrival's values (Logical.Definitions.restrictTo), one existence test per arm, each a seek of its
||| one relation bound by the arrival (the planner's seek demand, covered by the index plan). A derived relation has no
||| table of its own, so it is never read by name. Each counterexample is named by the child's key.
definedArrivals : Dependencies -> (ls : LogicalSet) ->  (WriteIR (rosterOf (envOf (schemaOf ls)))) -> List (InsertReady {r = rosterOf (envOf (schemaOf ls))} (schemaOf ls)) -> SetWiseCheck (schemaOf ls)
               -> Outcome (List (ProbeReady {r = rosterOf (envOf (schemaOf ls))} (schemaOf ls)))
definedArrivals deps ls w irs k =
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
                    Found (kh ** term0) =>
                      let term = readyTerm d term0 in
                      mapOutcome (\query => MkProbeReady (keyCheckRef c) q kh query ReadsPlainly) (writeTerm (schemaOf ls) facts deps noScans w.path w.at term)
                    Missing => refuseAt w.at (NotImplemented ProbeDerivedKeyArm)
                  Missing => refuseAt w.at (NotImplemented ProbeDerivedKeyArm))
               [(a, b) | a <- arrivals, b <- armsOf body]

-- A column at a position of a heading, by its name.
attrAt : Heading r -> Nat -> Lookup AttrName
attrAt hd c = mapLookup (.attributeName) (indexList c (attributes hd))

-- The thinning of no relation into an environment.
thinFromNil : (xs : List (Heading r)) -> Thin [] xs
thinFromNil [] = ThinId
thinFromNil (_ :: xs) = Drop (thinFromNil xs)

-- A term's union arms, each nested union's arms among them, in order; a term of no union is its one arm.
mutual
  unionArms : Rel renv cenv h -> List (Rel renv cenv h)
  unionArms (FacetUnion a b rest _) = unionArms a ++ unionArms b ++ armsOfAll rest
  unionArms rel = [rel]

  armsOfAll : List (Rel renv cenv h) -> List (Rel renv cenv h)
  armsOfAll [] = []
  armsOfAll (x :: xs) = unionArms x ++ armsOfAll xs

-- Each element folded in order, stopping at the first refusal.
foldOutcome : (b -> a -> Outcome b) -> b -> List a -> Outcome b
foldOutcome _ acc [] = Done acc
foldOutcome f acc (x :: xs) = andThen (f acc x) (\acc' => foldOutcome f acc' xs)

||| The existence tests a probe's arrivals (correlation row 0 of each test) are tested against, under the lets the
||| arrivals and the tests read: `renv` the lets' headings (the innermost first), the arrivals and each test over them,
||| and `wrap`, the term under those lets bound.
public export
record ParentTests {0 r : Roster} (ch : Heading r) (ph : Heading r) where
  constructor MkParentTests
  renv : List (Heading r)
  arrivals : Rel {r} renv [] ch
  tests : List (Rel {r} renv [ch] ph)
  wrap : forall h . Rel {r} renv [] h -> Rel {r} [] [] h

-- No test yet, over the arrivals' own lets.
testsOver : ArrivalLets {r} ch -> ParentTests {r} ch ph
testsOver (MkArrivalLets renv core wrap) = MkParentTests renv core [] wrap

-- A test correlated by the arrival alone, read under the lets bound so far.
correlatedTest : ParentTests {r} ch ph -> Rel {r} [] [ch] ph -> ParentTests {r} ch ph
correlatedTest acc t = { tests $= (++ [thinLets (thinFromNil acc.renv) t]) } acc

-- A test of the rows a closed term holds: the term let-bound around the probe, and the test its rows at the arrival's
-- paired columns (`eqs`, the parent's row 0, the arrival's row 1).
groupTest : (ph : Heading r) -> ParentTests {r} ch ph -> Rel {r} [] [] ph -> List (Expr {r} [ph, ch] TyBool) -> ParentTests {r} ch ph
groupTest ph (MkParentTests renv arrivals tests wrap) g eqs =
  MkParentTests (ph :: renv) (thinLets (Drop ThinId) arrivals)
    (map (thinLets (Drop ThinId)) tests ++ [mkJoin ph (AtomsSnoc AtomsNil (AtomLet ph (MkLetIx 0 Refl))) eqs (identityProj {ctx = [ch]} ph) BagHead])
    (\body => wrap (mkLet (thinLets (thinFromNil renv) g) body))

-- What an aggregation's output column is: a grouping term (its term over the aggregated row), or an aggregate.
data GroupColumn : {0 r : Roster} -> List (Heading r) -> Type where
  ByKey : AnyExpr {r} ctx -> GroupColumn {r} ctx
  Aggregated : GroupColumn {r} ctx

groupColumns : (fs : List (Attribute r)) -> Grouping {r} ctx fs -> List (GroupColumn {r} ctx)
groupColumns [] GroupNil = []
groupColumns (f :: fs) (GroupKey e rest) = ByKey (MkAnyExpr (attributeTy f) e) :: groupColumns fs rest
groupColumns (_ :: fs) (GroupAgg _ _ _ rest) = Aggregated :: groupColumns fs rest

||| An aggregating arm of a derived parent read at a probe's arrivals: its groups at the arrivals' keys, a closed term of
||| the arm's heading; or a group key column no pair binds (the probe would read every group of the part it binds), each
||| named; or an aggregation over no one match region.
public export
data KeyedGroups : {0 r : Roster} -> Heading r -> Type where
  GroupsAtKeys : Rel {r} [] [] ph -> KeyedGroups {r} ph
  GroupKeyUnbound : NonEmpty AttrName -> KeyedGroups {r} ph
  GroupsUnplanned : KeyedGroups {r} ph

||| An aggregation `γ_g(R)` (an arm of a derived parent, heading `ph`) at the keys of a probe's arrivals `a` (heading
||| `ch`), its group key bound by the pairs (child column, parent column): `let k = π_keys(a) in γ_g(R ⋈ k)`, `k` the
||| arrivals' values at the child columns paired with group key columns, as a set, each joined to its group key's term
||| over R's row. A grouping's rows are its keys' groups, and a group's rows are R's at its key: restricting R to the
||| arrivals' keys keeps exactly their groups, each whole, and `k` a set joins each row of R once, so every aggregate is
||| the arm's own. R's relations are sought by `k`'s rows (an index on the group key's columns), so the probe reads the
||| arrivals' groups alone: O(k · (log n + group size)), never the aggregation's whole input. Every group key column
||| must be paired (else GroupKeyUnbound, naming those no pair binds); R must be one match region (else GroupsUnplanned).
export
keyedGroups : (ch : Heading r) -> (ph : Heading r) -> (pairs : List (Nat, Nat)) -> Rel {r} [] [] ch -> Rel {r} [] [] ph -> KeyedGroups {r} ph
keyedGroups {r} ch ph pairs a (GroupBy _ (Join inner atoms sel p sb _) g _) =
  let cols = indexed (groupColumns (attributes ph) g)
      keyCols = filterMapLookup (\(o, c) => case c of { ByKey e => Found (o, e); Aggregated => Missing }) cols
      bound = filterMapLookup (\(o, e) => mapLookup (\(c, _) => (c, e)) (findFirst (\(_, p') => p' == o) pairs)) keyCols
  in case filterMapLookup (\(o, _) => if any (\(_, p') => p' == o) pairs then Missing else attrAt ph o) keyCols of
       (u :: us) => GroupKeyUnbound (MkNonEmpty u us)
       [] => case keyHeadOf ch (nub (map fst bound)) of
         Missing => GroupsUnplanned
         Found (kh ** kp) =>
           let keys = probeOn a (mkJoin kh (AtomsSnoc AtomsNil (AtomLet ch (MkLetIx 0 Refl))) [] kp SetHead)
               atoms' = AtomsSnoc (letsAtoms (Drop ThinId) atoms) (AtomLet kh (MkLetIx 0 Refl))
               p' = substProj (SubstThin (Drop ThinId)) p
               sel' = map (substExpr (SubstThin (Drop ThinId))) sel
           in case everyFound (keyEquality kh p' (Drop (atomsThin atoms))) bound of
                Found eqs => GroupsAtKeys (mkLet keys (mkGroupBy ph (mkJoin inner atoms' (sel' ++ eqs) p' sb) g))
                Missing => GroupsUnplanned
  where
    -- the group key's term over R's row, read through R's head, equal to k's column of the paired child column
    keyEquality : {0 o : List (Heading r)} -> {0 inn : Heading r} -> (kh : Heading r) -> Proj {r} (kh :: o) (attributes inn) -> Thin [] (kh :: o)
               -> (Nat, AnyExpr {r} [inn]) -> Lookup (Expr {r} (kh :: o) TyBool)
    keyEquality kh p' t (c, MkAnyExpr tp e) = case mapLookup (.attributeName) (indexList c (attributes ch)) of
      Found u => case lookupColNamed kh u of
        ColFound tk ck => compareMet CmpEq (MkAnyExpr tp (substExpr (SubstRow p' (SubstThin t)) e)) (MkAnyExpr tk (ECol (MkRowIx 0 Refl) ck))
        ColMissing => Missing
      Missing => Missing
keyedGroups _ _ _ _ _ = GroupsUnplanned

||| The probes of a set-wise check over a derived side that the write's inserts make child rows arrive in: for each
||| insert into a relation the child reads positively, the child rows it adds (the child's own inserted rows, or each
||| term of its definition's arrivals, Logical.Definitions.arrivalsThrough, fused into one match region), each sought
||| in the parent at the paired columns: a table parent by its paired columns, a derived one through its definition,
||| one existence test per arm: an arm restricted to the arrival's values (Logical.Definitions.restrictTo), every region
||| projecting a paired column bound by the arrival; an aggregating arm its groups at the arrivals' keys (keyedGroups),
||| let-bound around the probe and tested by the paired columns. Every region's relations are sought by the arrival (the
||| planner's seek demands, covered by the index plan; a relation no seek reaches is refused UndeclaredScan). A derived
||| relation has no table of its own, so it is never read by name. Each counterexample is named by the child's key.
definedArrivals : Dependencies -> (ls : LogicalSet) -> OptFacts (SetRoster ls) ->  (WriteIR (rosterOf (envOf (schemaOf ls)))) -> List (InsertReady {r = rosterOf (envOf (schemaOf ls))} (schemaOf ls)) -> SetWiseCheck (schemaOf ls)
               -> Outcome (List (ProbeReady {r = rosterOf (envOf (schemaOf ls))} (schemaOf ls)))
definedArrivals deps ls facts w irs k =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  let d = definitionsOf ls
      child = declName (envOf (schemaOf ls)) (checkChild k)
      ch = heading (envOf (schemaOf ls)) (checkChild k)
      path = declPath (envOf (schemaOf ls)) (checkPath k)
      pairs = neToList (pairedPositions k)
      MkNonEmpty key _ = keyPositions (schemaOf ls) (checkChild k)
      readPositively = \q => any (\(rg, how) => andB (rg == q) (how == ReadsPositively)) (sideReadsOf d child)
  in case (sideReads (checkChildRows k), sideReads (checkParentRows k)) of
       ([], []) =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
         andThen (parentTests d ch pairs) $ \tests =>
         andThen (gatherAll (arrivalsOf d child ch) (filter (\ir => readPositively ir.target) irs)) $ \arrivals =>
         gatherAll (\a => case missingFromAll ch a tests (neToList key) of
                            Found (kh ** term) =>
                              mapOutcome (\ds => MkProbeReady (declaredRef (schemaOf ls) (checkPath k)) child kh term ds ReadsPlainly) (demandsOfRel (schemaOf ls) deps w.scans w.path w.at term)
                            Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn (SubjectDecl path))))
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
         andThen (gatherAll (arrivalsOf d child ch) (filter (\ir => readPositively ir.target) irs)) $ \arrivals =>
         gatherAll (\a => andThen (parentTests d ch pairs a) $ \tests => case tests.tests of
                            [] => Internal (MkIce InPlanCatalogue (WasEmpty (EmptyOf MArm) (SubjectDecl path)))
                            (t :: ts) => case missingFromAll ch tests.arrivals (MkNonEmpty t ts) (neToList key) of
                              Found (kh ** term) =>
                                let probe = readyTerm d (tests.wrap term) in
                                mapOutcome (\query => MkProbeReady (declaredRef (schemaOf ls) (checkPath k)) child kh query ReadsPlainly) (writeTerm (schemaOf ls) facts deps noScans w.path w.at probe)
                              Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn (SubjectDecl path))))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
                   (concat arrivals)
       -- a selection the probe would test on a definition's rows
       _ => refuseAt w.at (NotImplemented ProbeSelectedDerivedSide)
  where
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    -- the parent rows an arrival (correlation row 0) is tested against, as existence tests of one relation each: a
    -- table's by its paired columns; a derived one's definition restricted to the arrival's values, each arm of it
    parentTests : Definitions (rosterOf (envOf (schemaOf ls))) -> (ch : (Heading (rosterOf (envOf (schemaOf ls))))) -> List (Nat, Nat) -> Outcome (NonEmpty (Rel {r = rosterOf (envOf (schemaOf ls))} [] [ch] (heading (envOf (schemaOf ls)) (checkParent k))))
    parentTests d ch pairs = case lookupMap (declName (envOf (schemaOf ls)) (checkParent k)) d of
      Missing => case pairedWith CmpEq (heading (envOf (schemaOf ls)) (checkParent k)) ch pairs of
        Found eqs => Done (MkNonEmpty (mkJoin (heading (envOf (schemaOf ls)) (checkParent k)) (AtomsSnoc AtomsNil (AtomRel (relRef (schemaOf ls) (checkParent k)))) eqs
                                              (identityProj {ctx = [ch]} (heading (envOf (schemaOf ls)) (checkParent k))) BagHead) [])
        Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn (SubjectDecl (declPath (envOf (schemaOf ls)) (checkPath k)))))
      Found _ =>
        andThen (definitionAt d (declName (envOf (schemaOf ls)) (checkParent k)) (heading (envOf (schemaOf ls)) (checkParent k))) $ \body =>
        case (case restrictTo ch (MkRowIx 0 Refl) (map (\(c, p) => (p, c)) pairs) (thinRel (Drop ThinId) body) of
                Found restricted => singleArms restricted
                Missing => Missing) of
          Found (t :: ts) => Done (MkNonEmpty t ts)
          -- an arm joining several relations, or under an existence test, a grouping, an order, a recursion, a VALUES list
          _ => refuseAt w.at (NotImplemented ProbeJoinedDerivedParent)
    -- the child rows an insert makes arrive: its rows where the child is the relation inserted into, else each term of
    -- the child definition's arrivals, fused into one match region
    arrivalsOf : Definitions (rosterOf (envOf (schemaOf ls))) -> QualName -> (ch : (Heading (rosterOf (envOf (schemaOf ls))))) -> (InsertReady {r = rosterOf (envOf (schemaOf ls))} (schemaOf ls)) -> Outcome (List (Rel {r = rosterOf (envOf (schemaOf ls))} [] [] ch))
    arrivalsOf d child ch ir = case lookupMap child d of
      Missing => case decEq ir.head ch of
        Yes Refl => Done [ir.arrivals]
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    0 R : Roster
    R = rosterOf (envOf (schemaOf ls))

    PH : Heading R
    PH = heading (envOf (schemaOf ls)) (checkParent k)

    -- the parent rows an arrival `a` (correlation row 0 of each test) is tested against, one existence test each: a
    -- table's rows by its paired columns; a derived one's each arm of its definition, restricted to the arrival's
    -- values (Logical.Definitions.restrictTo), or an aggregation's groups at the arrivals' keys (keyedGroups)
    parentTests : Definitions R -> (ch : Heading R) -> List (Nat, Nat) -> ArrivalLets {r = R} ch -> Outcome (ParentTests {r = R} ch PH)
    parentTests d ch pairs a = case lookupMap (declName (envOf (schemaOf ls)) (checkParent k)) d of
      Missing => case pairedWith CmpEq PH ch pairs of
        Found eqs => Done (correlatedTest (testsOver a) (mkJoin PH (AtomsSnoc AtomsNil (AtomRel (relRef (schemaOf ls) (checkParent k)))) eqs
                                                                 (identityProj {ctx = [ch]} PH) BagHead))
        Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn (SubjectDecl (declPath (envOf (schemaOf ls)) (checkPath k)))))
      Found _ =>
        -- read plainly only where no relation the definition reads ever loses a row (each insert-only): a parent row
        -- the probe sees then stays; a definition reading a relation whose rows leave takes the parents' lock
        case filter (not . arrivesOnly) (nub (map fst (sideReadsOf d (declName (envOf (schemaOf ls)) (checkParent k))))) of
          (_ :: _) => refuseAt w.at (NotImplemented PlanLockingProbe)
          [] =>
            andThen (definitionAt d (declName (envOf (schemaOf ls)) (checkParent k)) PH) $ \body =>
            foldOutcome (\acc, arm => armTest acc arm) (testsOver a) (unionArms body)
      where
        arrivesOnly : QualName -> Bool
        arrivesOnly q = case relationNamed (schemaOf ls) q of
          Found rg => case definition (schemaOf ls) rg of
            BaseInsertOnly _ => True
            _ => False
          Missing => False
        armTest : ParentTests {r = R} ch PH -> Rel {r = R} [] [] PH -> Outcome (ParentTests {r = R} ch PH)
        armTest acc arm@(GroupBy _ _ _ _) = case keyedGroups ch PH pairs (a.wrap a.core) arm of
          GroupsAtKeys g => case pairedWith CmpEq PH ch pairs of
            Found eqs => Done (groupTest PH acc g eqs)
            Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn (SubjectDecl (declPath (envOf (schemaOf ls)) (checkPath k)))))
          GroupKeyUnbound unbound => refuseAt w.at (NotImplemented (ProbeGroupKeyUnbound (declName (envOf (schemaOf ls)) (checkParent k)) unbound))
          GroupsUnplanned => refuseAt w.at (NotImplemented ProbeJoinedDerivedParent)
        armTest acc arm = case restrictTo ch (MkRowIx 0 Refl) (map (\(c, p) => (p, c)) pairs) (thinRel (Drop ThinId) arm) of
          Found t => Done (correlatedTest acc t)
          -- an order and limit, a recursion, a lateral join on the path to a paired column
          Missing => refuseAt w.at (NotImplemented ProbeJoinedDerivedParent)
    -- the child rows an insert makes arrive: its rows where the child is the relation inserted into, else each term of
    -- the child definition's arrivals, fused into one match region
    arrivalsOf : Definitions (rosterOf (envOf (schemaOf ls))) -> QualName -> (ch : (Heading (rosterOf (envOf (schemaOf ls))))) -> (InsertReady {r = rosterOf (envOf (schemaOf ls))} (schemaOf ls)) -> Outcome (List (ArrivalLets {r = rosterOf (envOf (schemaOf ls))} ch))
    arrivalsOf d child ch ir = case lookupMap child d of
      Missing => case decEq ir.head ch of
        Yes Refl => Done [ownArrivals ir.arrivals]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
        No _ => Internal (MkIce InPlanCatalogue (Mistyping (TwoHeadings (SubjectRelation child))))
      Found _ => definedArrivalsOf w.at d child ch ir

||| The probe of a set-wise check's arriving child rows into a table parent: the child's one insert's rows its selection
||| picks (and, for a child column read as its predecessor, above zero), none of which the parent rows its selection
||| picks hold by the pairs' readings (`let a = (arrivals ▷ σ parent) in π_key a`), each counterexample named by the
||| child's key.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
plainArrivals : Dependencies -> (ls : LogicalSet) -> (WriteIR (rosterOf (envOf (schemaOf ls)))) -> List (InsertReady {r = rosterOf (envOf (schemaOf ls))} (schemaOf ls)) -> SetWiseCheck (schemaOf ls)
             -> Outcome (List (ProbeReady {r = rosterOf (envOf (schemaOf ls))} (schemaOf ls)))
plainArrivals deps ls w irs k = mapOutcome (\p => [p]) $
=======
plainArrivals : Dependencies -> (ls : LogicalSet) -> OptFacts (SetRoster ls) -> (WriteIR (rosterOf (envOf (schemaOf ls)))) -> List (InsertReady {r = rosterOf (envOf (schemaOf ls))} (schemaOf ls)) -> SetWiseCheck (schemaOf ls)
             -> Outcome (List (ProbeReady {r = rosterOf (envOf (schemaOf ls))} (schemaOf ls)))
plainArrivals deps ls facts w irs k = mapOutcome (\p => [p]) $
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
plainArrivals : Dependencies -> (ls : LogicalSet) -> OptFacts (SetRoster ls) -> (WriteIR (rosterOf (envOf (schemaOf ls)))) -> List (InsertReady {r = rosterOf (envOf (schemaOf ls))} (schemaOf ls)) -> SetWiseCheck (schemaOf ls)
             -> Outcome (List (ProbeReady {r = rosterOf (envOf (schemaOf ls))} (schemaOf ls)))
plainArrivals deps ls facts w irs k = mapOutcome (\p => [p]) $
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
plainArrivals : Dependencies -> (ls : LogicalSet) -> OptFacts (SetRoster ls) -> (WriteIR (rosterOf (envOf (schemaOf ls)))) -> List (InsertReady {r = rosterOf (envOf (schemaOf ls))} (schemaOf ls)) -> SetWiseCheck (schemaOf ls)
             -> Outcome (List (ProbeReady {r = rosterOf (envOf (schemaOf ls))} (schemaOf ls)))
plainArrivals deps ls facts w irs k = mapOutcome (\p => [p]) $
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  case filter (\ir => ir.target == declName (envOf (schemaOf ls)) (checkChild k)) irs of
    [ir] =>
      let MkNonEmpty key _ = keyPositions (schemaOf ls) (checkChild k)
          path = declPath (envOf (schemaOf ls)) (checkPath k) in
      -- each side's rows as the IR typed them once (Logical.Build.inclusionSides): the arrivals the child's selection
      -- picks, probed against the parent rows its selection picks
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
      andThen (selectionsOf ls ir.head (heading (envOf (schemaOf ls)) (checkParent k)) path (sideReads (checkChildRows k)) (sideReads (checkParentRows k))) $ \(childSel, parentSel) =>
      -- a child column read as its predecessor admits only arrivals above zero there
      andThen (case readGuards ir.head (neToList (probePairs k)) of
=======
      andThen (selectionsOf ls ir.head (heading (envOf (schemaOf ls)) (checkParent k)) path (checkLaw k) (sideReads (checkChildRows k)) (sideReads (checkParentRows k))) $ \(childSel, parentSel) =>
      -- a child column read as its predecessor admits only arrivals above zero there
      andThen (case readGuards (refinementBase (schemaOf ls)) ir.head (neToList (probePairs k)) of
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
      andThen (selectionsOf ls ir.head (heading (envOf (schemaOf ls)) (checkParent k)) path (checkLaw k) (sideReads (checkChildRows k)) (sideReads (checkParentRows k))) $ \(childSel, parentSel) =>
      -- a child column read as its predecessor admits only arrivals above zero there
      andThen (case readGuards (refinementBase (schemaOf ls)) ir.head (neToList (probePairs k)) of
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      andThen (selectionsOf ls ir.head (heading (envOf (schemaOf ls)) (checkParent k)) path (checkLaw k) (sideReads (checkChildRows k)) (sideReads (checkParentRows k))) $ \(childSel, parentSel) =>
      -- a child column read as its predecessor admits only arrivals above zero there
      andThen (case readGuards (refinementBase (schemaOf ls)) ir.head (neToList (probePairs k)) of
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
                 Found gs => Done (childSel ++ gs)
                 Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn (SubjectDecl path)))) $ \childSel =>
      andThen (case childSel of
                 [] => Done ir.arrivals
                 (c :: more) => case restrict ir.arrivals (conjoin (c :: more)) of
                   Restricted rg _ _ _ => Done rg
                   RestrictedEmpty _ => Done (emptyOf ir.head)
                   TestStands => Internal (MkIce InPlanCatalogue (Unproduced ShapeNotOneBlock (SubjectDecl path)))) $ \arrivals =>
      -- each pair by its readings, then the parent's selection under the arrival
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
      case readPaired (heading (envOf (schemaOf ls)) (checkParent k)) ir.head (neToList (probePairs k)) of
=======
      case readPaired (refinementBase (schemaOf ls)) (heading (envOf (schemaOf ls)) (checkParent k)) ir.head (neToList (probePairs k)) of
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
      case readPaired (refinementBase (schemaOf ls)) (heading (envOf (schemaOf ls)) (checkParent k)) ir.head (neToList (probePairs k)) of
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      case readPaired (refinementBase (schemaOf ls)) (heading (envOf (schemaOf ls)) (checkParent k)) ir.head (neToList (probePairs k)) of
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
        Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn (SubjectDecl path)))
        Found eqs =>
          case probeTermOn NoParentHolds ir.head arrivals (heading (envOf (schemaOf ls)) (checkParent k)) (relRef (schemaOf ls) (checkParent k))
                           (eqs ++ map underArrival parentSel) (neToList key) of
            Found (kh ** term) =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
              mapOutcome (\ds => MkProbeReady (declaredRef (schemaOf ls) (checkPath k)) (declName (envOf (schemaOf ls)) (checkChild k)) kh term ds ReadsPlainly) (demandsOfRel (schemaOf ls) deps w.scans w.path w.at term)
=======
              mapOutcome (\query => MkProbeReady (declaredRef (schemaOf ls) (checkPath k)) (declName (envOf (schemaOf ls)) (checkChild k)) kh query ReadsPlainly) (writeTerm (schemaOf ls) facts deps noScans w.path w.at term)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
              mapOutcome (\query => MkProbeReady (declaredRef (schemaOf ls) (checkPath k)) (declName (envOf (schemaOf ls)) (checkChild k)) kh query ReadsPlainly) (writeTerm (schemaOf ls) facts deps noScans w.path w.at term)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
              mapOutcome (\query => MkProbeReady (declaredRef (schemaOf ls) (checkPath k)) (declName (envOf (schemaOf ls)) (checkChild k)) kh query ReadsPlainly) (writeTerm (schemaOf ls) facts deps noScans w.path w.at term)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
            Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn (SubjectDecl path)))
    [] => Internal (MkIce InPlanCatalogue (Missed (LookupMember MWrite (SubjectRelation (declName (envOf (schemaOf ls)) (checkChild k))))))
    _ => refuseAt w.at (NotImplemented PlanProbeOverSeveralInserts)

||| The families a relation owns, each its member relation and its group's (member, owner) heading positions.
familiesOwnedBy : (s : CheckedSchema) -> Decl (envOf s) KRelation -> List (QualName, List (Nat, Nat))
familiesOwnedBy s owner = concatMap one (declarations (envOf s) KConstraint)
  where
    one : Decl (envOf s) KConstraint -> List (QualName, List (Nat, Nat))
    one k = case constraintRole s k of
      SequenceOf q => if declName (envOf s) q.owner == declName (envOf s) owner
                        then [(declName (envOf s) q.member, map (\pr => (childPos pr, parentPos pr)) (neToList (nativePairs q.inclusion)))]
                        else []
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      -- a hierarchy's relation owns its own members, grouped by its root's columns and its parent
      HierarchyOf q => if declName (envOf s) q.relation == declName (envOf s) owner
                         then [(declName (envOf s) q.relation, map (\pr => (childPos pr, parentPos pr)) (neToList q.group))]
                         else []
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      _ => []

||| The probes of a set-wise check whose parent's paired accumulator the write's appends move (ProbeAdvances), for the
||| owners those appends advanced: for each insert into a member relation of a family the parent owns, the child rows
||| at the advanced owners' keys (each child column paired by value with a column of the parent's primary key, equal to
||| the member column the family pairs with that column), none of which a parent row holds by the pairs' readings:
||| `let a = members in π_key ((a ⋈ child) ▷ σ parent)`, each counterexample named by the child's key. Per advanced
||| owner: one seek of the child by the owner's key and one seek of the parent by the pairs.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
advancedChildren : Dependencies -> (ls : LogicalSet) -> (WriteIR (rosterOf (envOf (schemaOf ls)))) -> List (InsertReady {r = rosterOf (envOf (schemaOf ls))} (schemaOf ls)) -> SetWiseCheck (schemaOf ls)
                -> Outcome (List (ProbeReady {r = rosterOf (envOf (schemaOf ls))} (schemaOf ls)))
advancedChildren deps ls w irs k =
=======
advancedChildren : Dependencies -> (ls : LogicalSet) -> OptFacts (SetRoster ls) -> (WriteIR (rosterOf (envOf (schemaOf ls)))) -> List (InsertReady {r = rosterOf (envOf (schemaOf ls))} (schemaOf ls)) -> SetWiseCheck (schemaOf ls)
                -> Outcome (List (ProbeReady {r = rosterOf (envOf (schemaOf ls))} (schemaOf ls)))
advancedChildren deps ls facts w irs k =
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
advancedChildren : Dependencies -> (ls : LogicalSet) -> OptFacts (SetRoster ls) -> (WriteIR (rosterOf (envOf (schemaOf ls)))) -> List (InsertReady {r = rosterOf (envOf (schemaOf ls))} (schemaOf ls)) -> SetWiseCheck (schemaOf ls)
                -> Outcome (List (ProbeReady {r = rosterOf (envOf (schemaOf ls))} (schemaOf ls)))
advancedChildren deps ls facts w irs k =
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
advancedChildren : Dependencies -> (ls : LogicalSet) -> OptFacts (SetRoster ls) -> (WriteIR (rosterOf (envOf (schemaOf ls)))) -> List (InsertReady {r = rosterOf (envOf (schemaOf ls))} (schemaOf ls)) -> SetWiseCheck (schemaOf ls)
                -> Outcome (List (ProbeReady {r = rosterOf (envOf (schemaOf ls))} (schemaOf ls)))
advancedChildren deps ls facts w irs k =
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  probesAt (heading (envOf (schemaOf ls)) (checkChild k)) (relRef (schemaOf ls) (checkChild k))
           (heading (envOf (schemaOf ls)) (checkParent k)) (relRef (schemaOf ls) (checkParent k))
  where
    byValue : ProbePair -> Bool
    byValue pp = case (pp.childRead, pp.parentRead) of
      (AsValue, AsValue) => True
      _ => False
    path : DeclPath
    path = declPath (envOf (schemaOf ls)) (checkPath k)
    pps : List ProbePair
    pps = neToList (probePairs k)
    ownerKey : List Nat
    ownerKey = map columnPos (neToList (primaryKey (schemaOf ls) (checkParent k)))
    childKey : List Nat
    childKey = case keyPositions (schemaOf ls) (checkChild k) of
      MkNonEmpty key _ => neToList key
    -- each column of the parent's key: the member column the family pairs with it (`gp`, member then owner), and the
    -- child column paired by value with it
    joinsOf : List (Nat, Nat) -> Lookup (List (Nat, Nat))
    joinsOf gp = everyFound (\o => case (lookupAssoc o (map (\(m, p) => (p, m)) gp), findFirst (\pp => andB (pp.parentAt == o) (byValue pp)) pps) of
                                     (Found m, Found pp) => Found (m, pp.childAt)
                                     _ => Missing) ownerKey
    probesAt : (ch : Heading (rosterOf (envOf (schemaOf ls)))) -> RelRef {r = rosterOf (envOf (schemaOf ls))} ch
            -> (ph : Heading (rosterOf (envOf (schemaOf ls)))) -> RelRef {r = rosterOf (envOf (schemaOf ls))} ph
            -> Outcome (List (ProbeReady {r = rosterOf (envOf (schemaOf ls))} (schemaOf ls)))
    probesAt ch childRef ph parentRef =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
      andThen (selectionsOf ls ch ph path (sideReads (checkChildRows k)) (sideReads (checkParentRows k))) $ \(childSel, parentSel) =>
      andThen (case readGuards ch pps of
=======
      andThen (selectionsOf ls ch ph path (checkLaw k) (sideReads (checkChildRows k)) (sideReads (checkParentRows k))) $ \(childSel, parentSel) =>
      andThen (case readGuards (refinementBase (schemaOf ls)) ch pps of
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
      andThen (selectionsOf ls ch ph path (checkLaw k) (sideReads (checkChildRows k)) (sideReads (checkParentRows k))) $ \(childSel, parentSel) =>
      andThen (case readGuards (refinementBase (schemaOf ls)) ch pps of
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      andThen (selectionsOf ls ch ph path (checkLaw k) (sideReads (checkChildRows k)) (sideReads (checkParentRows k))) $ \(childSel, parentSel) =>
      andThen (case readGuards (refinementBase (schemaOf ls)) ch pps of
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
                 Found gs => Done (childSel ++ gs)
                 Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn (SubjectDecl path)))) $ \childRows =>
      gatherAll (\(ir, gp) => case joinsOf gp of
          Missing => refuseAt w.at (NotImplemented PlanChildrenProbe)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
          Found joins => case (pairedWith CmpEq ch ir.head joins, readPaired ph ch pps) of
=======
          Found joins => case (pairedWith CmpEq ch ir.head joins, readPaired (refinementBase (schemaOf ls)) ph ch pps) of
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
          Found joins => case (pairedWith CmpEq ch ir.head joins, readPaired (refinementBase (schemaOf ls)) ph ch pps) of
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
          Found joins => case (pairedWith CmpEq ch ir.head joins, readPaired (refinementBase (schemaOf ls)) ph ch pps) of
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
            (Found conds, Found eqs) =>
              let body = mkJoin ch (AtomsSnoc (AtomsSnoc AtomsNil (AtomLet ir.head (MkLetIx 0 Refl))) (AtomRel childRef))
                           (conds ++ map underArrival childRows) (identityProj {ctx = [ir.head]} ch) BagHead in
              case probeTermOn NoParentHolds ch (probeOn ir.arrivals body) ph parentRef (eqs ++ map underArrival parentSel) childKey of
                Found (kh ** term) =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
                  mapOutcome (\ds => MkProbeReady (declaredRef (schemaOf ls) (checkPath k)) (declName (envOf (schemaOf ls)) (checkChild k)) kh term ds ReadsPlainly)
                    (demandsOfRel (schemaOf ls) deps w.scans w.path w.at term)
=======
                  mapOutcome (\query => MkProbeReady (declaredRef (schemaOf ls) (checkPath k)) (declName (envOf (schemaOf ls)) (checkChild k)) kh query ReadsPlainly)
                    (writeTerm (schemaOf ls) facts deps noScans w.path w.at term)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
                  mapOutcome (\query => MkProbeReady (declaredRef (schemaOf ls) (checkPath k)) (declName (envOf (schemaOf ls)) (checkChild k)) kh query ReadsPlainly)
                    (writeTerm (schemaOf ls) facts deps noScans w.path w.at term)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
                  mapOutcome (\query => MkProbeReady (declaredRef (schemaOf ls) (checkPath k)) (declName (envOf (schemaOf ls)) (checkChild k)) kh query ReadsPlainly)
                    (writeTerm (schemaOf ls) facts deps noScans w.path w.at term)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
                Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn (SubjectDecl path)))
            _ => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn (SubjectDecl path))))
        -- each insert into a member relation of a family the parent owns, with the family's group positions
        (concatMap (\ir => map (\(_, gp) => (ir, gp)) (filter (\(m, _) => m == ir.target) (familiesOwnedBy (schemaOf ls) (checkParent k)))) irs)

-- A relation's primary key's heading positions (its first key).
primaryKeyOf : (s : CheckedSchema) -> Decl (envOf s) KRelation -> NonEmpty Nat
primaryKeyOf s r = let MkNonEmpty pk _ = keyPositions s r in pk

-- Positions ascending: a heading's columns in its own order, the order a refusal names a key's columns in.
ascending : NonEmpty Nat -> NonEmpty Nat
ascending (MkNonEmpty x xs) = case sort (x :: xs) of
  (y :: ys) => MkNonEmpty y ys
  [] => MkNonEmpty x xs

-- A locking probe's parts its two kinds share (Check.Schema.SetWise's ProbeBothWays: the parent may lose rows): the
-- check's pairs, each side read as its value, and the parent's seek by its paired columns. A selected side or a pair
-- read as a predecessor has no locking probe yet, refused (PlanLockingProbe), never guessed; nor has a pair list naming
-- a column twice on either side (each paired column is one label of the lock's rows).
lockingPairs : (s : CheckedSchema) -> JsonPath -> DeclPath -> SetWiseCheck s -> Outcome (NonEmpty ProbePair, SeekDemand s)
lockingPairs s at path k =
  let pairs = probePairs k
      parentAts = map (.parentAt) (neToList pairs)
      childAts = map (.childAt) (neToList pairs) in
  if not (andB (all plain (neToList pairs)) (andB (isNil (sideReads (checkChildRows k))) (andB (isNil (sideReads (checkParentRows k)))
            (andB (length (nub parentAts) == length parentAts) (length (nub childAts) == length childAts)))))
    then refuseAt at (NotImplemented PlanLockingProbe)
    else mapOutcome (\eqs => (pairs, MkSeekDemand (checkParent k) eqs NoRange [] TargetRow path at))
           (columnsAt s (checkParent k) (map cast parentAts))
  where
    plain : ProbePair -> Bool
    plain (MkProbePair _ AsValue _ AsValue) = True
    plain _ = False

-- The arrivals' probe of a check whose parent may lose rows, made ready: the rows one insert makes arrive in its child
-- (its relation's heading), the parent rows at their paired values locked, each arrival no locked parent row holds
-- answered by the child's key (Plan.Dml's DmlLockingProbe). An insert into the child by several changes is refused.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
lockedArrivals : Dependencies -> (ls : LogicalSet) -> WriteIR (rosterOf (envOf (schemaOf ls))) -> List (InsertReady {r = rosterOf (envOf (schemaOf ls))} (schemaOf ls))
              -> SetWiseCheck (schemaOf ls) -> ParentLock -> Outcome (ProbeReady {r = rosterOf (envOf (schemaOf ls))} (schemaOf ls))
lockedArrivals deps ls w irs k lock =
=======
lockedArrivals : Dependencies -> (ls : LogicalSet) -> OptFacts (SetRoster ls) -> WriteIR (rosterOf (envOf (schemaOf ls))) -> List (InsertReady {r = rosterOf (envOf (schemaOf ls))} (schemaOf ls))
              -> SetWiseCheck (schemaOf ls) -> ParentLock -> Outcome (ProbeReady {r = rosterOf (envOf (schemaOf ls))} (schemaOf ls))
lockedArrivals deps ls facts w irs k lock =
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
lockedArrivals : Dependencies -> (ls : LogicalSet) -> OptFacts (SetRoster ls) -> WriteIR (rosterOf (envOf (schemaOf ls))) -> List (InsertReady {r = rosterOf (envOf (schemaOf ls))} (schemaOf ls))
              -> SetWiseCheck (schemaOf ls) -> ParentLock -> Outcome (ProbeReady {r = rosterOf (envOf (schemaOf ls))} (schemaOf ls))
lockedArrivals deps ls facts w irs k lock =
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
lockedArrivals : Dependencies -> (ls : LogicalSet) -> OptFacts (SetRoster ls) -> WriteIR (rosterOf (envOf (schemaOf ls))) -> List (InsertReady {r = rosterOf (envOf (schemaOf ls))} (schemaOf ls))
              -> SetWiseCheck (schemaOf ls) -> ParentLock -> Outcome (ProbeReady {r = rosterOf (envOf (schemaOf ls))} (schemaOf ls))
lockedArrivals deps ls facts w irs k lock =
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  let child = declName (envOf (schemaOf ls)) (checkChild k) in
  andThen (lockingPairs (schemaOf ls) w.at w.path k) $ \(pairs, parentSeek) =>
  case filter (\ir => ir.target == child) irs of
    [ir] =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
      mapOutcome (\ds => MkProbeReady (declaredRef (schemaOf ls) (checkPath k)) child ir.head ir.arrivals ds
                           (LocksParents (checkParent k) parentSeek (neMap (\p => (p.childAt, p.parentAt)) pairs) lock
                              (ArrivalsAnswer (ascending (primaryKeyOf (schemaOf ls) (checkChild k))))))
        (demandsOfRel (schemaOf ls) deps w.scans w.path w.at ir.arrivals)
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      mapOutcome (\query => MkProbeReady (declaredRef (schemaOf ls) (checkPath k)) child ir.head query
                           (LocksParents (checkParent k) parentSeek (neMap (\p => (p.childAt, p.parentAt)) pairs) lock
                              (ArrivalsAnswer (ascending (primaryKeyOf (schemaOf ls) (checkChild k))))))
        (writeTerm (schemaOf ls) facts deps noScans w.path w.at ir.arrivals)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    [] => Internal (MkIce InPlanCatalogue (Missed (LookupMember MWrite (SubjectRelation child))))
    _ => refuseAt w.at (NotImplemented PlanLockingProbe)

-- The leavers' probe of a check whose parent may lose rows, made ready: the parent values one delete of the write removes
-- (its input's columns, each paired parent column one of them by name), the parent rows still at those values locked,
-- and each child row at a value no locked parent row holds answered by the child's key, the child sought by its paired
-- columns. A write moving parent rows otherwise (an update or a put of the parent, a delete under guards, a paired
-- column its input does not hold, several deletes of the parent) is refused (PlanChildrenProbe).
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
lockedLeavers : Dependencies -> (ls : LogicalSet) -> WriteIR (rosterOf (envOf (schemaOf ls))) -> List (Change (rosterOf (envOf (schemaOf ls))) []) -> SetWiseCheck (schemaOf ls) -> ParentLock
             -> Outcome (ProbeReady {r = rosterOf (envOf (schemaOf ls))} (schemaOf ls))
lockedLeavers deps ls w closed k lock =
=======
lockedLeavers : Dependencies -> (ls : LogicalSet) -> OptFacts (SetRoster ls) -> WriteIR (rosterOf (envOf (schemaOf ls))) -> List (Change (rosterOf (envOf (schemaOf ls))) []) -> SetWiseCheck (schemaOf ls) -> ParentLock
             -> Outcome (ProbeReady {r = rosterOf (envOf (schemaOf ls))} (schemaOf ls))
lockedLeavers deps ls facts w closed k lock =
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
lockedLeavers : Dependencies -> (ls : LogicalSet) -> OptFacts (SetRoster ls) -> WriteIR (rosterOf (envOf (schemaOf ls))) -> List (Change (rosterOf (envOf (schemaOf ls))) []) -> SetWiseCheck (schemaOf ls) -> ParentLock
             -> Outcome (ProbeReady {r = rosterOf (envOf (schemaOf ls))} (schemaOf ls))
lockedLeavers deps ls facts w closed k lock =
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
lockedLeavers : Dependencies -> (ls : LogicalSet) -> OptFacts (SetRoster ls) -> WriteIR (rosterOf (envOf (schemaOf ls))) -> List (Change (rosterOf (envOf (schemaOf ls))) []) -> SetWiseCheck (schemaOf ls) -> ParentLock
             -> Outcome (ProbeReady {r = rosterOf (envOf (schemaOf ls))} (schemaOf ls))
lockedLeavers deps ls facts w closed k lock =
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  let parent = declName (envOf (schemaOf ls)) (checkParent k)
      parentHeading = heading (envOf (schemaOf ls)) (checkParent k)
      touching = filter (\c => relRefName c.target == parent) closed in
  andThen (lockingPairs (schemaOf ls) w.at w.path k) $ \(pairs, parentSeek) =>
  case filter (\c => not (inserting c.op)) touching of
    [c] => case (removing c.op, c.guards) of
      (True, []) =>
        case (everyFound (\p => mapLookup (\i => (i, p.parentAt)) (inputAt c.inputHeading parentHeading p.parentAt)) (neToList pairs),
              everyFound (\p => mapLookup (\i => (i, p.childAt)) (inputAt c.inputHeading parentHeading p.parentAt)) (neToList pairs)) of
          (Found (v :: vs), Found (cp :: cps)) =>
            andThen (columnsAt (schemaOf ls) (checkChild k) (map (cast . (.childAt)) (neToList pairs))) $ \childEqs =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
            mapOutcome (\ds => MkProbeReady (declaredRef (schemaOf ls) (checkPath k)) (declName (envOf (schemaOf ls)) (checkChild k)) c.inputHeading c.input ds
                                 (LocksParents (checkParent k) parentSeek (MkNonEmpty v vs) lock
                                    (ChildrenAnswer (checkChild k) (MkSeekDemand (checkChild k) childEqs NoRange [] TargetRow w.path w.at)
                                       (MkNonEmpty cp cps))))
              (demandsOfRel (schemaOf ls) deps w.scans w.path w.at c.input)
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
            mapOutcome (\query => MkProbeReady (declaredRef (schemaOf ls) (checkPath k)) (declName (envOf (schemaOf ls)) (checkChild k)) c.inputHeading query
                                 (LocksParents (checkParent k) parentSeek (MkNonEmpty v vs) lock
                                    (ChildrenAnswer (checkChild k) (MkSeekDemand (checkChild k) childEqs NoRange [] TargetRow w.path w.at)
                                       (MkNonEmpty cp cps))))
              (writeTerm (schemaOf ls) facts deps noScans w.path w.at c.input)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
          _ => refuseAt w.at (NotImplemented PlanChildrenProbe)
      _ => refuseAt w.at (NotImplemented PlanChildrenProbe)
    _ => refuseAt w.at (NotImplemented PlanChildrenProbe)
  where
    inserting : Grizzle.Logical.Write.ChangeOp -> Bool
    inserting (InsertOp _) = True
    inserting _ = False
    removing : Grizzle.Logical.Write.ChangeOp -> Bool
    removing DeleteOp = True
    removing DeleteUnderOp = True
    removing _ = False
    -- the position in the input of the parent's column at `pos`, by its name
    inputAt : Heading r -> Heading r -> Nat -> Lookup Nat
    inputAt ih ph pos = case indexList pos (attributes ph) of
      Found a => findIndexOf (\b => b.attributeName == a.attributeName) (attributes ih)
      Missing => Missing
      where
        findIndexOf : (Attribute r -> Bool) -> List (Attribute r) -> Lookup Nat
        findIndexOf _ [] = Missing
        findIndexOf f (x :: xs) = if f x then Found 0 else mapLookup S (findIndexOf f xs)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
probeReady : Dependencies -> (ls : LogicalSet) ->  (WriteIR (rosterOf (envOf (schemaOf ls)))) -> List (InsertReady {r = rosterOf (envOf (schemaOf ls))} (schemaOf ls))
          -> (closed : List (Change (rosterOf (envOf (schemaOf ls))) [])) -> CommitProbe (schemaOf ls)
          -> Outcome (List (ProbeReady {r = rosterOf (envOf (schemaOf ls))} (schemaOf ls)))
probeReady deps ls w irs _ (MkCommitProbe k SeekParentOfArrivals) = case checkObligation k of
  ProbeThroughDefinitions => definedArrivals deps ls w irs k
  ProbeArrivals => plainArrivals deps ls w irs k
  -- the parent row an arrival rests on locked FOR SHARE, which blocks the update of every append advancing its
  -- accumulator (FOR NO KEY UPDATE, or FOR UPDATE), so a racing append and the arrival see each other's rows
  ProbeAdvances => mapOutcome (\p => [p]) (lockedArrivals deps ls w irs k ShareLock)
  ProbeBothWays lock => mapOutcome (\p => [p]) (lockedArrivals deps ls w irs k lock)
probeReady deps ls w irs closed (MkCommitProbe k SeekChildrenOfLeavers) = case checkObligation k of
  ProbeThroughDefinitions =>
    refuseAt w.at (NotImplemented ProbeDerivedRowsOtherwise)
  ProbeAdvances => advancedChildren deps ls w irs k
  ProbeBothWays lock => mapOutcome (\p => [p]) (lockedLeavers deps ls w closed k lock)
  ProbeArrivals => refuseAt w.at (NotImplemented PlanChildrenProbe)
probeReady deps ls w irs _ (DerivedTupleProbe c RowsArrive _) = tupleArrivals deps ls w irs c
probeReady _ _ w _ _ (DerivedTupleProbe _ RowsGainedOtherwise _) = refuseAt w.at (NotImplemented ProbeDerivedGainsOtherwise)
probeReady deps ls w irs _ (DerivedKeyProbe c RowsArrive _) = keyArrivals deps ls w irs c
probeReady _ _ w _ _ (DerivedKeyProbe _ RowsGainedOtherwise _) = refuseAt w.at (NotImplemented ProbeDerivedGainsOtherwise)
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
probeReady : Dependencies -> (ls : LogicalSet) -> OptFacts (SetRoster ls) ->  (WriteIR (rosterOf (envOf (schemaOf ls)))) -> List (InsertReady {r = rosterOf (envOf (schemaOf ls))} (schemaOf ls))
          -> (closed : List (Change (rosterOf (envOf (schemaOf ls))) [])) -> CommitProbe (schemaOf ls)
          -> Outcome (List (ProbeReady {r = rosterOf (envOf (schemaOf ls))} (schemaOf ls)))
probeReady deps ls facts w irs _ (MkCommitProbe k SeekParentOfArrivals) = case checkObligation k of
  ProbeThroughDefinitions => definedArrivals deps ls facts w irs k
  ProbeArrivals => plainArrivals deps ls facts w irs k
  -- the parent row an arrival rests on locked FOR SHARE, which blocks the update of every append advancing its
  -- accumulator (FOR NO KEY UPDATE, or FOR UPDATE), so a racing append and the arrival see each other's rows
  ProbeAdvances => mapOutcome (\p => [p]) (lockedArrivals deps ls facts w irs k ShareLock)
  ProbeBothWays lock => mapOutcome (\p => [p]) (lockedArrivals deps ls facts w irs k lock)
probeReady deps ls facts w irs closed (MkCommitProbe k SeekChildrenOfLeavers) = case checkObligation k of
  ProbeThroughDefinitions =>
    refuseAt w.at (NotImplemented ProbeDerivedRowsOtherwise)
  ProbeAdvances => advancedChildren deps ls facts w irs k
  ProbeBothWays lock => mapOutcome (\p => [p]) (lockedLeavers deps ls facts w closed k lock)
  ProbeArrivals => refuseAt w.at (NotImplemented PlanChildrenProbe)
probeReady deps ls facts w irs _ (DerivedTupleProbe c RowsArrive _) = tupleArrivals deps ls facts w irs c
probeReady _ _ _ w _ _ (DerivedTupleProbe _ RowsGainedOtherwise _) = refuseAt w.at (NotImplemented ProbeDerivedGainsOtherwise)
probeReady deps ls facts w irs _ (DerivedKeyProbe c RowsArrive _) = keyArrivals deps ls facts w irs c
probeReady _ _ _ w _ _ (DerivedKeyProbe _ RowsGainedOtherwise _) = refuseAt w.at (NotImplemented ProbeDerivedGainsOtherwise)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

------------------------------------------------------------------------------------------------------------------------
-- Stored derived relations: each write's maintenance (Analysis.Storage's StoragePlan)
--
-- A keyed stored relation D (Analysis.Storage.Decide's `Keyed`) holds, after every write, exactly its definition's
-- rows. A write's changes reach D's rows only at the keys their own rows name (each change's rows read through the
-- definition's column equalities to D's key: KeyRead), so D is kept by setting its rows at those keys equal to the
-- definition's rows there, the three statements of kernelOf Keyed: DeleteRemoved (each reached key the definition no
-- longer holds, by D's primary key), UpdateChanged (each definition row at a reached key that differs from D's row of
-- that key, set over it by D's primary key) and InsertAdded (each definition row at a reached key D does not hold).
-- That is the consolidated delta applied by key: a reached key whose rows did not change cancels (no statement writes
-- it). Every read is bound by the reached keys, so a write of k rows costs O(k log n), never a scan of D or of a
-- relation its definition reads.

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
-- A column at a position of a heading, by its name.
attrAt : Heading r -> Nat -> Lookup AttrName
attrAt hd c = mapLookup (.attributeName) (indexList c (attributes hd))

-- The found ones.
foundOnly : (a -> Lookup b) -> List a -> List b
foundOnly _ [] = []
foundOnly f (x :: xs) = case f x of
  Found y => y :: foundOnly f xs
  Missing => foundOnly f xs

=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- The plain columns a selection's column equalities make equal to a cell (row, column), the cell among them: closed by
-- as many rounds as there are equalities, each round adding every cell one equality joins to the class.
equalClass : List ((Nat, Nat), (Nat, Nat)) -> (Nat, Nat) -> List (Nat, Nat)
equalClass eqs start = go (S (length eqs)) [start]
  where
    step : List (Nat, Nat) -> List (Nat, Nat)
    step cls = nub (cls ++ concatMap (\(a, b) => if elem a cls then [b] else if elem b cls then [a] else []) eqs)
    go : Nat -> List (Nat, Nat) -> List (Nat, Nat)
    go Z cls = cls
    go (S f) cls = let next = step cls in if length next == length cls then cls else go f next

||| How one key column of a stored relation's arm is read off a changed relation's row: an attribute of that row, or a
||| literal the arm projects (every row of the arm holds it, as each rule of a union states its own constant).
data KeyCell : (0 r : Roster) -> Type where
  FromColumn : AttrName -> KeyCell r
  FromLiteral : ScalarTy r -> Literal -> KeyCell r

Eq (KeyCell r) where
  FromColumn a == FromColumn b = a == b
  FromLiteral t a == FromLiteral u b = andB (t == u) (a == b)
  _ == _ = False

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
||| Where an arm of a stored relation's definition reads a relation, whether that read names the stored relation's key:
||| each key column of the arm's output read off the read relation's row (in key order), or not.
data KeyRead : (0 r : Roster) -> Type where
  KeyedBy : List (KeyCell r) -> KeyRead r
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| How an arm reads a relation: its rows add rows to the arm (an atom, a semijoin's inner side) or take rows from it
||| (an antijoin's inner side).
data ReadSign = Positively | Negatively

Eq ReadSign where
  Positively == Positively = True
  Negatively == Negatively = True
  _ == _ = False

||| Where an arm of a stored relation's definition reads a relation, whether that read names the stored relation's key:
||| each key column of the arm's output read off the read relation's row (in key order); some of them (each with its
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| position in the key), the read's sign kept; or none.
data KeyRead : (0 r : Roster) -> Type where
  KeyedBy : List (KeyCell r) -> KeyRead r
  PartlyKeyed : ReadSign -> List (Nat, KeyCell r) -> KeyRead r
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
||| position in the key), the read's sign kept; none, the read an existence test binding each of its columns it names
||| to a constant (den's pause target), so the rows it reaches are the arm's own (`arm`, its place among the definition's
||| arms) wherever a changed row holds those constants (`held`, each a column of the read relation and its literal); or
||| none.
data KeyRead : (0 r : Roster) -> Type where
  KeyedBy : List (KeyCell r) -> KeyRead r
  PartlyKeyed : ReadSign -> List (Nat, KeyCell r) -> KeyRead r
  ArmHeld : ReadSign -> (arm : Nat) -> (held : List1 (AttrName, ScalarTy r, Literal)) -> KeyRead r
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  NotKeyed : KeyRead r

Eq (KeyRead r) where
  KeyedBy a == KeyedBy b = a == b
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  NotKeyed == NotKeyed = True
  _ == _ = False

=======
  PartlyKeyed s a == PartlyKeyed t b = andB (s == t) (a == b)
  NotKeyed == NotKeyed = True
  _ == _ = False
=======
  PartlyKeyed s a == PartlyKeyed t b = andB (s == t) (a == b)
  ArmHeld s i a == ArmHeld t j b = andB (s == t) (andB (i == j) (forget a == forget b))
  NotKeyed == NotKeyed = True
  _ == _ = False

||| An equality of a plain column (row, column) and a literal, either side.
columnLiteral : Expr {r} ctx TyBool -> Lookup ((Nat, Nat), ScalarTy r, Literal)
columnLiteral (EApply (FnCompare CmpEq _) as) = case leaves as of
    [Left c, Right (t, l)] => Found (c, t, l)
    [Right (t, l), Left c] => Found (c, t, l)
    _ => Missing
  where
    leaf : Expr {r} ctx tp -> List (Either (Nat, Nat) (ScalarTy r, Literal))
    leaf (ECol rg c) = [Left (rowPos rg, colPos c)]
    leaf (ELit t l) = [Right (t, l)]
    leaf _ = []
    leaves : Args {r} ctx ts -> List (Either (Nat, Nat) (ScalarTy r, Literal))
    leaves ArgNil = []
    leaves (ArgCons x xs) = leaf x ++ leaves xs
columnLiteral _ = Missing

||| The columns of a stored relation's heading `h` an arm holds constant: each position whose projection is a literal, or
||| a plain column the arm's selection equates to one, with that literal.
armConstants : (h : Heading r) -> Tested {r} h -> List (Nat, ScalarTy r, Literal)
armConstants h t = concatMap constant (positionsOf h)
  where
    lits : List ((Nat, Nat), ScalarTy r, Literal)
    lits = filterMapLookup columnLiteral t.sel
    constant : Nat -> List (Nat, ScalarTy r, Literal)
    constant k = case lookupColAt h k of
      ColFound _ (MkColIx pos _ prf) => case projAt t.proj pos prf of
        ELit lt l => [(k, lt, l)]
        ECol rg c => case findFirst (\(cell, _) => cell == (rowPos rg, colPos c)) lits of
          Found (_, lt, l) => [(k, lt, l)]
          Missing => []
        _ => []
      ColMissing => []

||| The stored heading's columns an arm read through its binding row `b` holds constant: each the head projects plainly
||| from a column of `b` the binding row's own selection holds constant.
throughConstants : (h : Heading r) -> (b : Heading r) -> Tested {r} b -> Proj {r} [b] (attributes h) -> List (Nat, ScalarTy r, Literal)
throughConstants h b t p =
  let bound = armConstants b t in
  concatMap (\k => case plainOf h p k of
                     Found c => case findFirst (\(c', _, _) => c' == c) bound of
                       Found (_, lt, l) => [(k, lt, l)]
                       Missing => []
                     Missing => []) (positionsOf h)

||| An arm's group: the stored heading's columns it holds constant, each with its constant; an arm holding none is in
||| no group.
armGroup : (h : Heading r) -> StoredArm {r} h -> List (Nat, ScalarTy r, Literal)
armGroup h (ArmAsIs t) = armConstants h t
armGroup h (ArmThrough b t p _) = throughConstants h b t p
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  PartlyKeyed s a == PartlyKeyed t b = andB (s == t) (a == b)
  NotKeyed == NotKeyed = True
  _ == _ = False
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- A read's key cells, each key column's or none: every one named, some, or none.
keyedOf : ReadSign -> List (Lookup (KeyCell r)) -> KeyRead r
keyedOf sign cells = case (everyFound id cells, concatMap named (indexed cells)) of
  (Found all, _) => KeyedBy all
  (Missing, []) => NotKeyed
  (Missing, some) => PartlyKeyed sign some
  where
    named : (Nat, Lookup (KeyCell r)) -> List (Nat, KeyCell r)
    named (j, Found c) = [(j, c)]
    named (_, Missing) = []

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- Each place a tested arm (output heading `h`, key columns `keys`) reads the relation `q`: an atom of its region, each
-- key column's projection equal under the region's selection to a column of that atom's row; or an existence test of
-- it, each key column of the tested output row equated with a column of the tested row by the test's conjuncts. A key
-- column the arm projects as a literal is that literal at either.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
armKeyReads : (h : Heading r) -> QualName -> List Nat -> Tested {r} h -> List (KeyRead r)
armKeyReads h q keys t =
  let reads = atomReads t.atoms
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
      eqs = foundOnly columnEquality t.sel in
=======
      eqs = filterMapLookup columnEquality t.sel in
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
armKeyReads : (h : Heading r) -> QualName -> List Nat -> Nat -> Tested {r} h -> List (KeyRead r)
armKeyReads h q keys arm t =
  let reads = atomReads t.atoms
      eqs = filterMapLookup columnEquality t.sel in
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
armKeyReads : (h : Heading r) -> QualName -> List Nat -> Tested {r} h -> List (KeyRead r)
armKeyReads h q keys t =
  let reads = atomReads t.atoms
      eqs = filterMapLookup columnEquality t.sel in
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  concatMap (atomKey (length reads) eqs) (indexed reads) ++ concatMap testKey t.tests
  where
    keyExpr : Nat -> Lookup (AnyExpr {r} t.out)
    keyExpr k = case lookupColAt h k of
      ColFound tp (MkColIx pos _ prf) => Found (MkAnyExpr tp (projAt t.proj pos prf))
      ColMissing => Missing
    keyCell : Nat -> Lookup (Nat, Nat)
    keyCell k = case keyExpr k of
      Found (MkAnyExpr _ e) => case plainCols e of
        [cell] => Found cell
        _ => Missing
      Missing => Missing
    keyLiteral : Nat -> Lookup (KeyCell r)
    keyLiteral k = case keyExpr k of
      Found (MkAnyExpr _ (ELit tp l)) => Found (FromLiteral tp l)
      _ => Missing
    orLiteral : Nat -> Lookup (KeyCell r) -> Lookup (KeyCell r)
    orLiteral _ (Found c) = Found c
    orLiteral k Missing = keyLiteral k
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    keyed : Lookup (List (KeyCell r)) -> KeyRead r
    keyed (Found cells) = KeyedBy cells
    keyed Missing = NotKeyed
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    -- atom i (rule order) is row n - 1 - i of the region's row context
    atomKey : Nat -> List ((Nat, Nat), (Nat, Nat)) -> (Nat, AtomRead r) -> List (KeyRead r)
    atomKey n eqs (i, TableRead (MkRelRef q' hd _ _)) =
      if q' == q
        then let row = minus n (S i) in
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
             [keyed (everyFound (\k => orLiteral k (case keyCell k of
=======
             [keyedOf Positively (map (\k => orLiteral k (case keyCell k of
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
             [keyedOf Positively (map (\k => orLiteral k (case keyCell k of
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
             [keyedOf Positively (map (\k => orLiteral k (case keyCell k of
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
                      Found cell => case findFirst (\(rw, _) => rw == row) (equalClass eqs cell) of
                        Found (_, c) => mapLookup FromColumn (attrAt hd c)
                        Missing => Missing
                      Missing => Missing)) keys)]
        else []
    atomKey _ _ _ = []
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
=======
    -- a test naming no key column whose every conjunct binds a tested column (row 0) to a literal reaches the arm's
    -- rows wherever a changed row holds those literals
    heldOr : ReadSign -> SideTest {r} h -> KeyRead r -> KeyRead r
    heldOr sign st NotKeyed =
      case everyFound (\c => case columnLiteral c of
                               Found ((0, col), lt, l) => mapLookup (\n => (n, lt, l)) (attrAt st.th col)
                               _ => Missing) st.conj of
        Found (x :: xs) => ArmHeld sign arm (x ::: xs)
        _ => NotKeyed
    heldOr _ _ read = read
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    -- a test's conjuncts are over [tested row, output row]
    testKey : SideTest {r} h -> List (KeyRead r)
    testKey st =
      if relRefName st.rel == q
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
        then let eqs = foundOnly columnEquality st.conj in
             [keyed (everyFound (\k => orLiteral k (firstFound (\((r1, c1), (r2, c2)) =>
=======
        then let eqs = filterMapLookup columnEquality st.conj in
             [keyedOf (if st.anti then Negatively else Positively) (map (\k => orLiteral k (firstFound (\((r1, c1), (r2, c2)) =>
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
        then let eqs = filterMapLookup columnEquality st.conj in
             [keyedOf (if st.anti then Negatively else Positively) (map (\k => orLiteral k (firstFound (\((r1, c1), (r2, c2)) =>
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
                      if andB (r1 == 0) (andB (r2 == 1) (c2 == k)) then mapLookup FromColumn (attrAt st.th c1)
                      else if andB (r2 == 0) (andB (r1 == 1) (c1 == k)) then mapLookup FromColumn (attrAt st.th c2)
                      else Missing) eqs)) keys)]
        else []

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
||| A change's rows as the maintenance reads them: the relation it changes, its rows (an insert's arrivals, an update's
||| or delete's submitted keyed rows, their locking order dropped: the keys are a set), and the attributes it sets,
||| whose rows hold only new values (so a key read through one is not its rows').
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- Each place a stored arm reads `q`, as armKeyReads: an ArmThrough's key columns are the binding row's its head
-- projects them from (each plainly, or the read is keyed by none).
storedArmKeyReads : (h : Heading r) -> QualName -> List Nat -> StoredArm {r} h -> List (KeyRead r)
storedArmKeyReads h q keys (ArmAsIs t) = armKeyReads h q keys t
storedArmKeyReads h q keys (ArmThrough b t p _) = case everyFound (plainOf h p) keys of
  Found bks => armKeyReads b q bks t
  Missing => map (\_ => NotKeyed) (armKeyReads b q [] t)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
=======
        then let eqs = filterMapLookup columnEquality st.conj
                 sign = if st.anti then Negatively else Positively in
             [heldOr sign st (keyedOf sign (map (\k => orLiteral k (firstFound (\((r1, c1), (r2, c2)) =>
                      if andB (r1 == 0) (andB (r2 == 1) (c2 == k)) then mapLookup FromColumn (attrAt st.th c1)
                      else if andB (r2 == 0) (andB (r1 == 1) (c1 == k)) then mapLookup FromColumn (attrAt st.th c2)
                      else Missing) eqs)) keys))]
        else []

-- Each place a stored arm reads `q`, as armKeyReads: an ArmThrough's key columns are the binding row's its head
-- projects them from (each plainly, or the read is keyed by none).
storedArmKeyReads : (h : Heading r) -> QualName -> List Nat -> (Nat, StoredArm {r} h) -> List (KeyRead r)
storedArmKeyReads h q keys (i, ArmAsIs t) = armKeyReads h q keys i t
storedArmKeyReads h q keys (i, ArmThrough b t p _) = case everyFound (plainOf h p) keys of
  Found bks => armKeyReads b q bks i t
  Missing => map (\_ => NotKeyed) (armKeyReads b q [] i t)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| What a change does to its relation's rows: they arrive (an insert), leave (a delete), or have some attributes set
||| (an update; its rows hold only their new values, so a key read through one is not its rows').
data RowsGo = Arrive | Leave | SetTo (List1 AttrName)

||| A change's rows as the maintenance reads them: the relation it changes, its rows (an insert's arrivals, an update's
||| or delete's submitted keyed rows, their locking order dropped: the keys are a set), and what they do.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
record ChangedRows (0 r : Roster) where
  constructor MkChangedRows
  target : QualName
  head : Heading r
  rows : Rel {r} [] [] head
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  sets : List AttrName

changedRows : ChangeReady {r} cs -> ChangedRows r
changedRows (InsertChange ir) = MkChangedRows ir.target ir.head ir.arrivals []
changedRows (KeyedChange kr) =
  MkChangedRows kr.target kr.input (unordered kr.term) (case kr.kind of { SetColumns ss => forget ss; _ => [] })
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  go : RowsGo

-- The attributes a change sets.
setsOf : RowsGo -> List AttrName
setsOf (SetTo ss) = forget ss
setsOf _ = []

-- Whether a change's rows read with this sign only take rows from the arm: arrivals in an antijoin's inner side, or
-- rows leaving a positive read.
onlyTakes : ReadSign -> RowsGo -> Bool
onlyTakes Negatively Arrive = True
onlyTakes Positively Leave = True
onlyTakes _ _ = False

changedRows : ChangeReady {r} cs -> ChangedRows r
changedRows (InsertChange ir) = MkChangedRows ir.target ir.head ir.arrivals Arrive
changedRows (KeyedChange kr) =
  MkChangedRows kr.target kr.input (unordered (planTerm kr.query)) (case kr.kind of { SetColumns ss => SetTo ss; _ => Leave })
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  where
    unordered : Rel {r} [] [] h -> Rel {r} [] [] h
    unordered (OrderLimit input _ _) = input
    unordered t = t

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
=======
-- Two terms equal, typed at the first's type.
equalTo : AnyExpr {r} ctx -> AnyExpr {r} ctx -> Lookup (Expr {r} ctx TyBool)
equalTo x@(MkAnyExpr t _) y = case applyFn (FnCompare CmpEq t) [x, y] of
  Found e => case asTyped TyBool e of
    IsTyped b => Found b
    NotTyped _ => Missing
  Missing => Missing

||| One arm's rows (heading `hd`) wherever a changed row holds each of `held` (a column of the changed relation, of heading
||| `ch`, and its literal): one match region of the changed rows' atoms (`a`, their tested form) and the arm's, under the
||| arm's existence tests, so the arm is read again only where the change could have moved it.
armUnder : (hd : Heading r) -> (ch : Heading r) -> Tested {r} ch -> List (AttrName, ScalarTy r, Literal) -> Tested {r} hd -> Lookup (Rel {r} [] [] hd)
armUnder hd ch a held b = case a.tests of
  (_ :: _) => Missing
  [] => case graft b.atoms a.atoms of
    MkGraft _ atoms fromB fromA =>
      let pa = substProj (SubstThin fromA) a.proj
          pb = substProj (SubstThin fromB) b.proj
          sel = map (substExpr (SubstThin fromA)) a.sel ++ map (substExpr (SubstThin fromB)) b.sel in
      mapLookup (\gs => foldl (testOn hd) (mkJoin hd atoms (sel ++ gs) pb BagHead) b.tests)
        (everyFound (heldBy pa) held)
  where
    heldBy : Proj {r} ctx (attributes ch) -> (AttrName, ScalarTy r, Literal) -> Lookup (Expr {r} ctx TyBool)
    heldBy pa (n, lt, l) = case lookupColNamed ch n of
      ColFound t (MkColIx p _ prf) => equalTo (MkAnyExpr t (projAt pa p prf)) (MkAnyExpr lt (ELit lt l))
      ColMissing => Missing

>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| The rows of one arm of a stored relation's definition (heading `hd`) at the reached keys (heading `kh`, D's key
||| attributes): one match region of the reached keys' atoms and the arm's, each key attribute of the arm's output
||| equal to the reached key's, under the arm's existence tests. The arm's relations are sought by the reached keys.
atKeys : (hd : Heading r) -> (kh : Heading r) -> Tested {r} kh -> Tested {r} hd -> Lookup (Rel {r} [] [] hd)
atKeys hd kh a b = case a.tests of
  (_ :: _) => Missing
  [] => case graft b.atoms a.atoms of
    MkGraft _ atoms fromB fromA =>
      let pa = substProj (SubstThin fromA) a.proj
          pb = substProj (SubstThin fromB) b.proj
          sel = map (substExpr (SubstThin fromA)) a.sel ++ map (substExpr (SubstThin fromB)) b.sel in
      mapLookup (\eqs => foldl (testOn hd) (mkJoin hd atoms (sel ++ eqs) pb BagHead) b.tests)
        (everyFound (sameColumn pa pb) (map attributeName (attributes kh)))
  where
    sameColumn : Proj {r} ctx (attributes kh) -> Proj {r} ctx (attributes hd) -> AttrName -> Lookup (Expr {r} ctx TyBool)
    sameColumn pa pb u = case (lookupColNamed kh u, lookupColNamed hd u) of
      (ColFound t (MkColIx p _ prf), ColFound t' (MkColIx p' _ prf')) =>
        case applyFn (FnCompare CmpEq t) [MkAnyExpr t (projAt pa p prf), MkAnyExpr t' (projAt pb p' prf')] of
          Found e => case asTyped TyBool e of
            IsTyped x => Found x
            NotTyped _ => Missing
          Missing => Missing
      _ => Missing

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A stored arm's rows at the reached keys: the rows of one region under its tests, or the rows of the binding row `b`
||| bound once and the arm's head, one region over them, with each key column of the head's (binding row column,
||| head column).
data ArmRows : {0 r : Roster} -> Heading r -> Type where
  RowsOf : Rel {r} [] [] h -> ArmRows h
  RowsThrough : (b : Heading r) -> Rel {r} [] [] b -> Rel {r} [b] [] h -> List (Nat, Nat) -> ArmRows h

-- An arm's rows at the reached keys as one term.
rowsOf : ArmRows {r} h -> Rel {r} [] [] h
rowsOf (RowsOf t) = t
rowsOf (RowsThrough _ bound hd _) = mkLet bound hd

-- An arm's rows at the reached keys whose key the table `table` (of heading `h`) does not hold: an ArmThrough's tested
-- at its binding row, among its bound's tests, at the binding row's key columns.
unheldRows : (h : Heading r) -> RelRef {r} h -> List Nat -> ArmRows {r} h -> Lookup (Rel {r} [] [] h)
unheldRows h table keys (RowsOf t) =
  mapLookup (\held => asRows h (testOn h t (MkSideTest True h table held BagHead))) (pairedWith CmpEq h h (map (\c => (c, c)) keys))
unheldRows h table _ (RowsThrough b bound hd bk) =
  mapLookup (\held => mkLet (testOn b bound (MkSideTest True h table held BagHead)) hd) (pairedWith CmpEq h b bk)

||| A stored arm's rows at the reached keys (atKeys): an ArmThrough's at the binding row, the reached keys read at the
||| binding row's columns its head projects the key from (each plainly), its head over them.
storedAtKeys : (hd : Heading r) -> (kh : Heading r) -> Tested {r} kh -> StoredArm {r} hd -> Lookup (ArmRows {r} hd)
storedAtKeys hd kh a (ArmAsIs t) = mapLookup RowsOf (atKeys hd kh a t)
storedAtKeys hd kh a (ArmThrough b t p sb) =
  case everyFound (\k => case indexWhere (\x => attributeName x == attributeName k) (attributes hd) of
                           Found pos => mapLookup (\bc => (bc, pos)) (plainOf hd p pos)
                           Missing => Missing) (attributes kh) of
    Missing => Missing
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
    Found headKeys => let bcols = map fst headKeys in case keyHeadOf b bcols of
      Missing => Missing
      Found (kb ** _) =>
        case projNamed (attributes kb) (\u => case findFirst (\(bc, _) => case indexList bc (attributes b) of { Found x => attributeName x == u; Missing => False }) (zip bcols (indexed (attributes kh))) of
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    Found headKeys => let bcols = map fst headKeys in case (everyFound (\bc => indexList bc (attributes b)) bcols, keyHeadOf b bcols) of
      (Missing, _) => Missing
      (_, Missing) => Missing
      -- each key column's binding attribute, read once: the key's columns are the binding row's by `plainOf`
      (Found battrs, Found (kb ** _)) =>
        case projNamed (attributes kb) (\u => case findFirst (\(x, _) => attributeName x == u) (zip battrs (indexed (attributes kh))) of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
               Found (_, (j, _)) => case lookupColAt kh j of
                 ColFound tp (MkColIx pos _ prf) => Found (MkAnyExpr tp (projAt a.proj pos prf))
                 ColMissing => Missing
               Missing => Missing) of
          Missing => Missing
          Found pk => case a.tests of
            [] => mapLookup (\core => RowsThrough b core (mkJoin hd (AtomsSnoc AtomsNil (AtomLet b (MkLetIx 0 Refl))) [] p sb) headKeys)
                            (atKeys b kb (MkTested _ a.atoms a.sel pk []) t)
            _ => Missing

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| The stored relation's row a maintenance UPDATE or DELETE reaches, by its whole primary key: the seek its plan
||| demands of the index plan, so the statement's target seek is a planned seek of the primary key (its SeekProof).
public export
record KeyTarget (0 s : CheckedSchema) where
  constructor MkKeyTarget
  rel : Decl (envOf s) KRelation
  k : Column s rel
  ks : List (Column s rel)
  origin : DeclPath
  at : JsonPath

keyDemand : KeyTarget s -> SeekDemand s
keyDemand t = MkSeekDemand t.rel (t.k :: t.ks) NoRange [] TargetRow t.origin t.at

||| One statement of a stored relation's keyed kernel made ready: its rows' term and the demands its plan reads (a
||| keyed one's target seek first).
public export
data KernelReady : {0 r : Roster} -> (0 s : CheckedSchema) -> Type where
  ||| DeleteRemoved: the reached keys the definition no longer holds (`kh`, D's key attributes `key`).
  RemovedReady : QualName -> KeyTarget s -> (kh : Heading r) -> (key : List1 AttrName) -> Rel {r} [] [] kh
              -> List (SeekDemand s) -> KernelReady {r} s
  ||| UpdateChanged: the definition's rows at the reached keys, each setting D's other attributes `others` over its
  ||| key's stored row where they differ.
  ChangedReady : QualName -> KeyTarget s -> (hd : Heading r) -> (key : List1 AttrName) -> (others : List1 AttrName)
              -> Rel {r} [] [] hd -> List (SeekDemand s) -> KernelReady {r} s
  ||| InsertAdded: the definition's rows at the reached keys whose key D does not hold.
  AddedReady : QualName -> (hd : Heading r) -> Rel {r} [] [] hd -> List (SeekDemand s) -> KernelReady {r} s

kernelDemands : KernelReady {r} s -> List (SeekDemand s)
kernelDemands (RemovedReady _ t _ _ _ ds) = keyDemand t :: ds
kernelDemands (ChangedReady _ t _ _ _ _ ds) = keyDemand t :: ds
kernelDemands (AddedReady _ _ _ ds) = ds

maintainDemands : List (KernelReady {r} cs) -> List (SeekDemand cs) -> List (SeekDemand cs)
maintainDemands [] ws = ws
maintainDemands (k :: ks) ws = kernelDemands k ++ maintainDemands ks ws

-- The lists, one after another.
flatten : List (List a) -> List a
flatten [] = []
flatten (xs :: xss) = xs ++ flatten xss

-- A list's head and tail as a List1, or Missing.
list1 : List a -> Lookup (List1 a)
list1 [] = Missing
list1 (x :: xs) = Found (x ::: xs)

||| A keyed stored relation as its maintenance reads it: its declaration and table (Half A's: the relation's own name, its
||| heading in heading order, its primary key its declared key), the reached keys' heading `kh` (its key's attributes),
||| its key's and its other attributes, its definition and the definition's arms, each one match region under
||| existence tests of one table each.
record StoredRel (ls : LogicalSet) where
  constructor MkStoredRel
  rel : QualName
  at : JsonPath
  decl : Decl (envOf (schemaOf ls)) KRelation
  hd : Heading (SetRoster ls)
  table : RelRef {r = SetRoster ls} hd
  keys : List Nat
  keyAttrs : List (Attribute (SetRoster ls))
  kh : Heading (SetRoster ls)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  key : List1 AttrName
  others : Lookup (List1 AttrName)
  body : Rel {r = SetRoster ls} [] [] hd
  arms : List (Tested {r = SetRoster ls} hd)
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  keyProj : Proj {r = SetRoster ls} [hd] (attributes kh)
  key : List1 AttrName
  others : Lookup (List1 AttrName)
  body : Rel {r = SetRoster ls} [] [] hd
  arms : List (StoredArm {r = SetRoster ls} hd)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
  hooks : List RowHook
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  ||| Its arms' groups, each once (armGroup): what a change reaching an arm's rows whole locks.
  groups : List (List1 (Nat, ScalarTy (SetRoster ls), Literal))
  hooks : List RowHook

||| What a change reaches of a stored relation: some keys (its maintenance locks each), or the rows of one of its arm
||| groups (`group`, its place among the relation's groups: its maintenance locks the group whole, no key).
data Reach : {0 r : Roster} -> Heading r -> Type where
  KeysReach : Rel {r} [] [] kh -> Reach kh
  GroupReach : (group : Nat) -> Rel {r} [] [] kh -> Reach kh

-- The arms' groups, each once.
groupsOf : (hd : Heading r) -> List (StoredArm {r} hd) -> List (List1 (Nat, ScalarTy r, Literal))
groupsOf hd arms = nub (concatMap (\a => case armGroup hd a of { (x :: xs) => [x ::: xs]; [] => [] }) arms)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  hooks : List RowHook
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- A keyed stored relation read off the logical set, at its node.
storedRel : (ls : LogicalSet) -> QualName -> JsonPath -> Outcome (StoredRel ls)
storedRel ls rel at = case relationNamed (schemaOf ls) rel of
    Missing => Internal (MkIce InPlanCatalogue (Missed (LookupDecl (MkDeclPath DeclRelation rel))))
    Found dr => withHeading dr (heading (envOf (schemaOf ls)) dr) (relRef (schemaOf ls) dr)
  where
    withHeading : (dr : Decl (envOf (schemaOf ls)) KRelation) -> (hd : Heading (SetRoster ls)) -> RelRef {r = SetRoster ls} hd
               -> Outcome (StoredRel ls)
    withHeading dr hd table =
      let MkNonEmpty k ks = primaryKey (schemaOf ls) dr
          keys = map columnPos (k :: ks) in
      andThen (definitionAt (definitionsOf ls) rel hd) $ \body =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
      andThen (gatherAll (\arm => case testedOf arm of
                            Found t => Done t
                            Missing => refuseAt at (NotImplemented MaintainArmShape)) (armsOf body)) $ \arms =>
      case (keyHeadOf hd keys, everyFound (\p => indexList p (attributes hd)) keys) of
        (Found (kh ** _), Found keyAttrs) => case list1 (map attributeName keyAttrs) of
          Found key =>
            let others = list1 (filter (\n => not (elem n (map attributeName keyAttrs))) (map attributeName (attributes hd))) in
            Done (MkStoredRel rel at dr hd table keys keyAttrs kh key others body arms)
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      andThen (gatherAll (\arm => case storedArmOf arm of
                            Found t => Done t
                            Missing => refuseAt at (NotImplemented MaintainArmShape)) (armsOf body)) $ \arms =>
      case (keyHeadOf hd keys, everyFound (\p => indexList p (attributes hd)) keys) of
        (Found (kh ** kp), Found keyAttrs) => case list1 (map attributeName keyAttrs) of
          Found key =>
            let others = list1 (filter (\n => not (elem n (map attributeName keyAttrs))) (map attributeName (attributes hd))) in
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
            Done (MkStoredRel rel at dr hd table keys keyAttrs kh kp key others body arms [])
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
            Done (MkStoredRel rel at dr hd table keys keyAttrs kh kp key others body arms (groupsOf hd arms) [])
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
            Done (MkStoredRel rel at dr hd table keys keyAttrs kh kp key others body arms [])
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
          Missing => Internal (MkIce InPlanCatalogue (WasEmpty (EmptyOf MKey) (SubjectRelation rel)))
        _ => Internal (MkIce InPlanCatalogue (PastItsEnd MKey (SubjectRelation rel)))

||| The keys of a stored relation a change reaches, as terms of its reached keys' heading: one per distinct way the
||| definition reads the changed relation at the key (KeyRead), each the change's own rows projected to the key (a
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
||| column of its row, or an arm's literal); none where the definition does not read the changed relation. A read
||| through another derived relation, one by a column the definition does not equate to the key, and one by a column
||| the change itself sets (its rows hold only its new value) are refused at the relation's node.
reachedKeys : (ls : LogicalSet) -> (st : StoredRel ls) -> ChangeReady {r = SetRoster ls} (schemaOf ls) -> Outcome (List (Rel {r = SetRoster ls} [] [] st.kh))
reachedKeys ls st c =
    let ch = changedRows c in
    if not (any (\(q, _) => q == ch.target) (sideReadsOf (definitionsOf ls) st.rel)) then Done []
    else case nub (concatMap (armKeyReads st.hd ch.target st.keys) st.arms) of
      [] => refuseAt st.at (NotImplemented MaintainKeyUnread)
      reads => gatherAll (byKey ch) reads
  where
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| column of its row, or an arm's literal), or, where the read names only some key columns and the change can only
||| take rows from the arm (an insert into an antijoin's inner side, a delete from a positive read), the stored rows
||| equal to the change's at those columns; none where the definition does not read the changed relation. A read
||| through another derived relation, one by a column the definition does not equate to the key, one naming some key
||| columns by a change that can add rows, and one by a column the change itself sets (its rows hold only its new
||| value) are refused at the relation's node.
reachedKeys : (ls : LogicalSet) -> (st : StoredRel ls) -> ChangedRows (SetRoster ls) -> Outcome (List (Rel {r = SetRoster ls} [] [] st.kh))
reachedKeys ls st ch =
    if not (any (\(q, _) => q == ch.target) (sideReadsOf (definitionsOf ls) st.rel)) then Done []
    else case nub (concatMap (storedArmKeyReads st.hd ch.target st.keys) st.arms) of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
=======
||| column of its row, or an arm's literal), or, where the read names only some key columns and the change can only
||| take rows from the arm (an insert into an antijoin's inner side, a delete from a positive read), the stored rows
||| equal to the change's at those columns; where an existence test binds the changed relation's columns to constants
||| (ArmHeld), the arm's rows wherever the changed rows hold them (its stored rows by its constant columns when the
||| change only takes rows, else the arm read again); none where the definition does not read the changed relation. A read
||| through another derived relation, one by a column the definition does not equate to the key, one naming some key
||| columns by a change that can add rows, and one by a column the change itself sets (its rows hold only its new
||| value) are refused at the relation's node.
reachedKeys : (ls : LogicalSet) -> (st : StoredRel ls) -> ChangedRows (SetRoster ls) -> Outcome (List (Reach {r = SetRoster ls} st.kh))
reachedKeys ls st ch =
    if not (any (\(q, _) => q == ch.target) (sideReadsOf (definitionsOf ls) st.rel)) then Done []
    else case nub (concatMap (storedArmKeyReads st.hd ch.target st.keys) (indexed st.arms)) of
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      [] => refuseAt st.at (NotImplemented MaintainKeyUnread)
      reads => gatherAll (byKey ch) reads
  where
    -- the table's key column `j` (row 0) equal to the change row's cell (row 1)
    heldAt : (ch : ChangedRows (SetRoster ls)) -> (Nat, KeyCell (SetRoster ls)) -> Lookup (Expr {r = SetRoster ls} [st.hd, ch.head] TyBool)
    heldAt ch (j, cell) = case indexList j st.keys of
      Missing => Missing
      Found pos => case lookupColAt st.hd pos of
        ColMissing => Missing
        ColFound t c =>
          let other = case cell of
                FromColumn rn => case lookupColNamed ch.head rn of
                  ColFound tc ix => Found (MkAnyExpr tc (ECol (MkRowIx 1 Refl) ix))
                  ColMissing => Missing
                FromLiteral tl l => Found (MkAnyExpr tl (ELit tl l)) in
          case other of
            Missing => Missing
            Found o => case applyFn (FnCompare CmpEq t) [MkAnyExpr t (ECol (MkRowIx 0 Refl) c), o] of
              Found e => case asTyped TyBool e of
                IsTyped b => Found b
                NotTyped _ => Missing
              Missing => Missing
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    byKey : ChangedRows (SetRoster ls) -> KeyRead (SetRoster ls) -> Outcome (Rel {r = SetRoster ls} [] [] st.kh)
    byKey _ NotKeyed = refuseAt st.at (NotImplemented MaintainKeyUnread)
    byKey ch (KeyedBy cells) =
      let assoc = zip (map attributeName st.keyAttrs) cells in
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
      if any (\c => case c of { FromColumn n => elem n ch.sets; FromLiteral _ _ => False }) cells
=======
      if any (\c => case c of { FromColumn n => elem n (setsOf ch.go); FromLiteral _ _ => False }) cells
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    -- the change row's (row 1) column `n` equal to its literal
    changeHeld : (ch : ChangedRows (SetRoster ls)) -> (AttrName, ScalarTy (SetRoster ls), Literal) -> Lookup (Expr {r = SetRoster ls} [st.hd, ch.head] TyBool)
    changeHeld ch (n, lt, l) = case lookupColNamed ch.head n of
      ColFound t ix => equalTo (MkAnyExpr t (ECol (MkRowIx 1 Refl) ix)) (MkAnyExpr lt (ELit lt l))
      ColMissing => Missing
    -- the table's (row 0) column at heading position `k` equal to its literal
    tableHeld : (ch : ChangedRows (SetRoster ls)) -> (Nat, ScalarTy (SetRoster ls), Literal) -> Lookup (Expr {r = SetRoster ls} [st.hd, ch.head] TyBool)
    tableHeld ch (k, lt, l) = case lookupColAt st.hd k of
      ColFound t c => equalTo (MkAnyExpr t (ECol (MkRowIx 0 Refl) c)) (MkAnyExpr lt (ELit lt l))
      ColMissing => Missing
    -- the stored relation's key read off the binding row `b`: each key attribute the column of `b` the head projects it
    -- from, plainly
    keysOfBinding : (b : Heading (SetRoster ls)) -> Proj {r = SetRoster ls} [b] (attributes st.hd) -> Lookup (Proj {r = SetRoster ls} [b] (attributes st.kh))
    keysOfBinding b p = projNamed (attributes st.kh) (\u => case indexWhere (\x => attributeName x == u) (attributes st.hd) of
        Found k => case plainOf st.hd p k of
          Found c => case lookupColAt b c of
            ColFound t ix => Found (MkAnyExpr t (ECol (MkRowIx 0 Refl) ix))
            ColMissing => Missing
          Missing => Missing
        Missing => Missing)
    byKey : ChangedRows (SetRoster ls) -> KeyRead (SetRoster ls) -> Outcome (Reach {r = SetRoster ls} st.kh)
    byKey _ NotKeyed = refuseAt st.at (NotImplemented MaintainKeyUnread)
    byKey ch (KeyedBy cells) =
      let assoc = zip (map attributeName st.keyAttrs) cells in
      if any (\c => case c of { FromColumn n => elem n (setsOf ch.go); FromLiteral _ _ => False }) cells
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      if any (\c => case c of { FromColumn n => elem n (setsOf ch.go); FromLiteral _ _ => False }) cells
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
        then refuseAt st.at (NotImplemented MaintainKeyUnread)
      else case projNamed (attributes st.kh) (\u => case lookupAssoc u assoc of
               Found (FromColumn rn) => case lookupColNamed ch.head rn of
                 ColFound t ix => Found (MkAnyExpr t (ECol (MkRowIx 0 Refl) ix))
                 ColMissing => Missing
               Found (FromLiteral t l) => Found (MkAnyExpr t (ELit t l))
               Missing => Missing) of
        Missing => refuseAt st.at (NotImplemented MaintainKeyUnread)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
        Found proj => Done (probeOn ch.rows (mkJoin st.kh (AtomsSnoc AtomsNil (AtomLet ch.head (MkLetIx 0 Refl))) [] proj SetHead))
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
        Found proj => Done (KeysReach (probeOn ch.rows (mkJoin st.kh (AtomsSnoc AtomsNil (AtomLet ch.head (MkLetIx 0 Refl))) [] proj SetHead)))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
        Found proj => Done (probeOn ch.rows (mkJoin st.kh (AtomsSnoc AtomsNil (AtomLet ch.head (MkLetIx 0 Refl))) [] proj SetHead))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    -- a read naming some key columns, by a change that only takes rows from the arm: the stored rows it can take, the
    -- table's rows equal to the change's rows at those columns (a seek of the table by them), at their keys
    byKey ch (PartlyKeyed sign named) =
      if not (onlyTakes sign ch.go) then refuseAt st.at (NotImplemented MaintainKeyUnread)
      else case everyFound (heldAt ch) named of
        Missing => refuseAt st.at (NotImplemented MaintainKeyUnread)
        Found eqs =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
          Done (probeOn ch.rows (mkJoin st.kh (AtomsSnoc (AtomsSnoc AtomsNil (AtomLet ch.head (MkLetIx 0 Refl))) (AtomRel st.table))
                                  eqs (substProj (SubstThin (Keep (Drop ThinId))) st.keyProj) SetHead))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
          Done (KeysReach (probeOn ch.rows (mkJoin st.kh (AtomsSnoc (AtomsSnoc AtomsNil (AtomLet ch.head (MkLetIx 0 Refl))) (AtomRel st.table))
                                  eqs (substProj (SubstThin (Keep (Drop ThinId))) st.keyProj) SetHead)))
    -- a test binding its tested columns to constants (den's pause target): it reaches its arm's rows wherever a changed
    -- row holds those constants, the rows of the arm's group (armGroup), which its call locks whole. A change that only
    -- takes rows from the arm (an insert into an antijoin's inner side) reaches the stored rows of the group (a seek of
    -- the table by its constant columns: Ready's (kind, …)); any other (a delete from the inner side) reaches the arm
    -- read again under the changed rows' constants, exactly the rows the definition may now hold. A change setting one
    -- of those columns (its rows hold only its new value) and an arm in no group (its rows no seek bounds) are refused.
    byKey ch (ArmHeld sign arm held) =
      if any (\(n, _, _) => elem n (setsOf ch.go)) (forget held) then refuseAt st.at (NotImplemented MaintainKeyUnread)
      else case indexList arm st.arms of
        Missing => refuseAt st.at (NotImplemented MaintainKeyUnread)
        Found a => case armGroup st.hd a of
          [] => refuseAt st.at (NotImplemented MaintainKeyUnread)
          g@(x :: xs) => case indexWhere (\h => h == (x ::: xs)) st.groups of
            Missing => Internal (MkIce InPlanCatalogue (Missed (LookupMember MKey (SubjectRelation st.rel))))
            Found group => mapOutcome (GroupReach group) (if onlyTakes sign ch.go then takes g else refills a)
      where
        takes : List (Nat, ScalarTy (SetRoster ls), Literal) -> Outcome (Rel {r = SetRoster ls} [] [] st.kh)
        takes g = case (everyFound (changeHeld ch) (forget held), everyFound (tableHeld ch) g) of
          (Found gates, Found discs) =>
            Done (probeOn ch.rows (mkJoin st.kh (AtomsSnoc (AtomsSnoc AtomsNil (AtomLet ch.head (MkLetIx 0 Refl))) (AtomRel st.table))
                                    (gates ++ discs) (substProj (SubstThin (Keep (Drop ThinId))) st.keyProj) SetHead))
          _ => refuseAt st.at (NotImplemented MaintainKeyUnread)
        refills : StoredArm {r = SetRoster ls} st.hd -> Outcome (Rel {r = SetRoster ls} [] [] st.kh)
        refills (ArmAsIs t) = case testedOf ch.rows of
          Found c => case armUnder st.hd ch.head c (forget held) t of
            Found rows => Done (mkLet rows (mkJoin st.kh (AtomsSnoc AtomsNil (AtomLet st.hd (MkLetIx 0 Refl))) [] st.keyProj SetHead))
            Missing => refuseAt st.at (NotImplemented MaintainKeyUnread)
          Missing => refuseAt st.at (NotImplemented MaintainKeyUnread)
        -- an arm read through its binding row: its keys the binding row's columns the head projects them from
        refills (ArmThrough b t p _) = case (testedOf ch.rows, keysOfBinding b p) of
          (Found c, Found kp) => case armUnder b ch.head c (forget held) t of
            Found rows => Done (mkLet rows (mkJoin st.kh (AtomsSnoc AtomsNil (AtomLet b (MkLetIx 0 Refl))) [] kp SetHead))
            Missing => refuseAt st.at (NotImplemented MaintainKeyUnread)
          _ => refuseAt st.at (NotImplemented MaintainKeyUnread)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395

||| The name of a stored relation's maintenance function's keys parameter: the reached keys, one array per key attribute.
export
reachedParam : String
reachedParam = "reached"

<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
-- A term read as the rows of a statement: an existence test at its top laid under a let its one region reads, as every
-- probe's is, so the planner plans its region and its tests as one.
asRows : (h : Heading r) -> Rel {r} [] [] h -> Rel {r} [] [] h
asRows h t@(DJoin _ _ _ _ _) = mkLet t (mkJoin h (AtomsSnoc AtomsNil (AtomLet h (MkLetIx 0 Refl))) [] (identityProj {ctx = []} h) BagHead)
asRows _ t = t

||| A stored relation's maintenance made ready, its function's: the relation, its reached keys' heading (its parameter
||| `reached`, one array a key attribute), and its kernel's statements over the reached keys, in kernelOf's order.
=======

||| A write's call of a stored relation's maintenance made ready: the keys one of its changes reaches, and its demands.
=======

||| How a call of a stored relation's maintenance locks what it reaches: each key, under a shared lock of each of the
||| relation's groups; or whole groups (their places among the relation's groups), each exclusive, no key locked.
public export
data CallScope = ByKeys | ByGroups (List1 Nat)

||| A write's call of a stored relation's maintenance made ready: the keys one of its changes reaches, how its call locks
||| them, and their term's demands.
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
          Done (probeOn ch.rows (mkJoin st.kh (AtomsSnoc (AtomsSnoc AtomsNil (AtomLet ch.head (MkLetIx 0 Refl))) (AtomRel st.table))
                                  eqs (substProj (SubstThin (Keep (Drop ThinId))) st.keyProj) SetHead))



||| A write's call of a stored relation's maintenance made ready: the keys one of its changes reaches, and its demands.
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
public export
record CallReady {0 r : Roster} (0 s : CheckedSchema) where
  constructor MkCallReady
  relation : QualName
  keys : Heading r
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
=======
  scope : CallScope
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  reached : WriteTerm {r} s keys

callDemands : List (CallReady {r} cs) -> List (SeekDemand cs) -> List (SeekDemand cs)
callDemands [] ws = ws
callDemands (c :: cs') ws = c.reached.demands ++ callDemands cs' ws

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
||| The rows a stored relation's maintenance captured, as a dependent's maintenance reads them: the rows its kernels
||| removed (an update's rows before it), and those they added (after it), each one array a captured column, each a rows
||| parameter of a name no author's parameter can spell (`#` is no name character).
public export
data CapturedRows = RemovedRows | AddedRows

export
Show CapturedRows where
  show RemovedRows = "#removed"
  show AddedRows = "#added"

<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
||| A maintenance function's statement parameters: the reached keys' arrays, then the captured rows' (each captured
||| column's removed array, then its added one, in `hooked`'s order: the function's locals).
maintenanceParams : (kh : Heading r) -> (hd : Heading r) -> (hooked : List Nat) -> List (StmtParam r)
maintenanceParams kh hd hooked =
  map (RowsField reachedParam) (attributes kh)
    ++ concatMap (\pos => case indexList pos (attributes hd) of
                            Found a => [RowsField (show RemovedRows) a, RowsField (show AddedRows) a]
                            Missing => []) hooked
=======
||| The rows parameter naming the groups a maintenance call reaches whole: their places among the relation's groups, one
||| int4 array (`#whole`, a name no author's parameter can spell), empty where the call reaches keys.
public export
data WholeGroups = MkWholeGroups

export
Show WholeGroups where
  show MkWholeGroups = "#whole"

||| The heading of a call's whole groups: one int4, its place among the relation's groups.
export
wholeHeading : Heading r
wholeHeading = MkHeading [MkAttribute (Positional 0 0) TyInt4] Refl

||| A maintenance function's statement parameters: the reached keys' arrays, the groups it reaches whole, then the
||| captured rows' (each captured attribute's removed array, then its added one, in `captured`'s order: the function's
||| locals).
maintenanceParams : (kh : Heading r) -> (captured : List (Attribute r)) -> List (StmtParam r)
maintenanceParams kh captured =
  map (RowsField reachedParam) (attributes kh) ++ map (RowsField (show MkWholeGroups)) (attributes wholeHeading)
    ++ concatMap (\a => [RowsField (show RemovedRows) a, RowsField (show AddedRows) a]) captured
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
||| A maintenance function's statement parameters: the reached keys' arrays, then the captured rows' (each captured
||| attribute's removed array, then its added one, in `captured`'s order: the function's locals).
maintenanceParams : (kh : Heading r) -> (captured : List (Attribute r)) -> List (StmtParam r)
maintenanceParams kh captured =
  map (ColumnOf ReachedKeys) (attributes kh)
    ++ concatMap (\a => [ColumnOf RemovedCaptured a, ColumnOf AddedCaptured a]) captured
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- The reached keys of one relation, each once: none, one term, or the union of several read once.
unionReached : (kh : Heading r) -> List (Rel {r} [] [] kh) -> List (Rel {r} [] [] kh)
unionReached _ [] = []
unionReached _ [t] = [t]
unionReached kh (a :: b :: rest) =
  [mkLet (mkFacetUnion a b rest) (mkJoin kh (AtomsSnoc AtomsNil (AtomLet kh (MkLetIx 0 Refl))) [] (identityProj {ctx = []} kh) SetHead)]

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
||| A stored relation's maintenance made ready, its function's: the relation, its reached keys' heading (its parameter
||| `reached`, one array a key attribute), its kernel's statements over the reached keys, in kernelOf's order, and its
||| calls of each dependent's maintenance over the keys the rows its kernels captured reach (cascadesOf).
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
-- A relation's calls over what its changes reach: one over the groups they reach whole (first, so a group's exclusive
-- lock is taken before any key's), then one over the keys they reach, each over the union of its reaches' terms.
callsOf : {ls : LogicalSet} -> (st : StoredRel ls) -> List (Reach {r = SetRoster ls} st.kh)
       -> (Rel {r = SetRoster ls} [] [] st.kh -> Outcome (WriteTerm {r = SetRoster ls} (schemaOf ls) st.kh))
       -> Outcome (List (CallReady {r = SetRoster ls} (schemaOf ls)))
callsOf st reaches term =
  let keyed : List (Rel {r = SetRoster ls} [] [] st.kh)
      keyed = concatMap (\x => case x of { KeysReach t => [t]; GroupReach _ _ => [] }) reaches
      whole : List (Nat, Rel {r = SetRoster ls} [] [] st.kh)
      whole = concatMap (\x => case x of { GroupReach g t => [(g, t)]; KeysReach _ => [] }) reaches in
  andThen (case whole of
             [] => Done []
             ((g, t) :: rest) =>
               let groups = g ::: filter (/= g) (nub (map fst rest)) in
               gatherAll (\u => mapOutcome (MkCallReady st.rel st.kh (ByGroups groups)) (term u)) (unionReached st.kh (t :: map snd rest))) $ \gs =>
  mapOutcome (gs ++) (gatherAll (\u => mapOutcome (MkCallReady st.rel st.kh ByKeys) (term u)) (unionReached st.kh keyed))

||| A stored relation's maintenance made ready, its function's: the relation, its reached keys' heading (its parameter
||| `reached`, one array a key attribute), its kernel's statements over the reached keys, in kernelOf's order, and its
||| calls of each dependent's maintenance over the keys the rows its kernels captured reach (cascadesOf).
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
||| A stored relation's maintenance made ready, its function's: the relation, its reached keys' heading (its parameter
||| `reached`, one array a key attribute), its kernel's statements over the reached keys, in kernelOf's order, and its
||| calls of each dependent's maintenance over the keys the rows its kernels captured reach (cascadesOf).
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
public export
record MaintenanceReady {0 r : Roster} (0 s : CheckedSchema) where
  constructor MkMaintenanceReady
  relation : QualName
  at : JsonPath
  keys : Heading r
  kernels : List (KernelReady {r} s)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
  cascades : List (CallReady {r} s)
  stored : Heading r
  hooks : List RowHook
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  cascades : List (CallReady {r} s)
  groups : List (List1 (Nat, ScalarTy r, Literal))
  stored : Heading r
  hooks : List RowHook
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  cascades : List (CallReady {r} s)
  stored : Heading r
  hooks : List RowHook
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| A stored relation's maintenance (Analysis.Storage.Decide's keyed kernel) over any reached keys, the rows of its
||| parameter `reached`: DeleteRemoved (the reached keys whose definition rows are none: the reached keys antijoined
||| with the definition bound by each, Logical.Definitions.restrictTo pushing the key's equality into every region
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
||| projecting it), UpdateChanged (each arm's rows at the reached keys over the stored row of their key, where they
||| differ; none where the key is the whole heading) and InsertAdded (each arm's rows at the reached keys whose key the
||| table does not hold). Whatever keys it is given it sets the table's rows at them to the definition's there, so it is
||| idempotent: a direct caller can make it write nothing the definition does not say.
maintenanceReady : Dependencies -> (ls : LogicalSet) -> StoredRel ls -> Outcome (MaintenanceReady {r = SetRoster ls} (schemaOf ls))
maintenanceReady deps ls st =
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| projecting it), and each arm's rows at the reached keys (storedAtKeys, its relations sought by them) for
||| UpdateChanged (each arm's rows over the stored row of their key, where they differ; none where the key is the whole
||| heading) and InsertAdded (each arm's rows whose key the table does not hold). Whatever keys it is given it sets the
||| table's rows at them to the definition's there, so it is idempotent: a direct caller can make it write nothing the
||| definition does not say.
maintenanceReady : Dependencies -> (ls : LogicalSet) -> List (CallReady {r = SetRoster ls} (schemaOf ls)) -> StoredRel ls
                -> Outcome (MaintenanceReady {r = SetRoster ls} (schemaOf ls))
maintenanceReady deps ls cascades st =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  let path = MkDeclPath DeclRelation st.rel
      MkNonEmpty k ks = primaryKey (schemaOf ls) st.decl
      target = MkKeyTarget st.decl k ks path st.at
      reached = mkJoin st.kh (AtomsSnoc AtomsNil (AtomRows (RowsOfParam reachedParam) st.kh)) [] (identityProj {ctx = []} st.kh) BagHead in
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  case (testedOf reached, pairs, pairedWith CmpEq st.hd st.hd (map (\c => (c, c)) st.keys)) of
    (Found a, Found ps, Found held) =>
      andThen (case restrictTo st.kh (MkRowIx 0 Refl) ps (thinRel (Drop ThinId) st.body) of
                 Found bound => let t = asRows st.kh (mkDJoin DAnti reached bound AntiOut) in
                                mapOutcome (\ds => [RemovedReady st.rel target st.kh st.key t ds]) (demands path t)
                 Missing => refuseAt st.at (NotImplemented MaintainArmShape)) $ \removes =>
      andThen (gatherAll (\arm => case atKeys st.hd st.kh a arm of
                                    Found n => Done n
                                    Missing => refuseAt st.at (NotImplemented MaintainArmShape)) st.arms) $ \rows =>
      andThen (case st.others of
                 Found os => gatherAll (\n => let t = asRows st.hd n in mapOutcome (ChangedReady st.rel target st.hd st.key os t) (demands path t)) rows
                 Missing => Done []) $ \changes =>
      andThen (gatherAll (\n => let t = asRows st.hd (testOn st.hd n (MkSideTest True st.hd st.table held BagHead)) in
                                mapOutcome (AddedReady st.rel st.hd t) (demands path t)) rows) $ \adds =>
      Done (MkMaintenanceReady st.rel st.at st.kh (removes ++ changes ++ adds))
    _ => Internal (MkIce InPlanCatalogue (PastItsEnd MKey (SubjectRelation st.rel)))
  where
    -- each key attribute's (heading position, reached position)
    pairs : Lookup (List (Nat, Nat))
    pairs = everyFound (\u => case (indexWhere (\x => attributeName x == u) (attributes st.hd), indexWhere (\x => attributeName x == u) (attributes st.kh)) of
                                (Found i, Found j) => Found (i, j)
                                _ => Missing) (forget st.key)
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  case testedOf reached of
    Found a =>
      andThen (gatherAll (\arm => case storedAtKeys st.hd st.kh a arm of
                                    Found n => Done n
                                    Missing => refuseAt st.at (NotImplemented MaintainArmShape)) st.arms) $ \rows =>
      andThen (case restrictTo st.kh (MkRowIx 0 Refl) pairs (thinRel (Drop ThinId) st.body) of
                 Found bound => let t = asRows st.kh (mkDJoin DAnti reached bound AntiOut) in
                                mapOutcome (\ds => [RemovedReady st.rel target st.kh st.key t ds]) (demands path t)
                 Missing => refuseAt st.at (NotImplemented MaintainArmShape)) $ \removes =>
      andThen (case st.others of
                 Found os => gatherAll (\n => let t = asRows st.hd (rowsOf n) in mapOutcome (ChangedReady st.rel target st.hd st.key os t) (demands path t)) rows
                 Missing => Done []) $ \changes =>
      andThen (gatherAll (\n => case unheldRows st.hd st.table st.keys n of
                                Found t => mapOutcome (AddedReady st.rel st.hd t) (demands path t)
                                Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MKey (SubjectRelation st.rel)))) rows) $ \adds =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
      Done (MkMaintenanceReady st.rel st.at st.kh (removes ++ changes ++ adds) cascades st.hd st.hooks)
=======
      Done (MkMaintenanceReady st.rel st.at st.kh (removes ++ changes ++ adds) cascades st.groups st.hd st.hooks)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      Done (MkMaintenanceReady st.rel st.at st.kh (removes ++ changes ++ adds) cascades st.hd st.hooks)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    _ => Internal (MkIce InPlanCatalogue (PastItsEnd MKey (SubjectRelation st.rel)))
  where
    -- each key attribute's (heading position, reached position)
    pairs : List (Nat, Nat)
    pairs = zip st.keys (positionsOf st.kh)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    demands : DeclPath -> Rel {r = SetRoster ls} [] [] h -> Outcome (List (SeekDemand (schemaOf ls)))
    demands path t = demandsOfRel (schemaOf ls) deps noScans path st.at t

||| The keyed stored relations some write maintains (Analysis.Storage.StoragePlan's maintenance), each once, at its node.
maintainedRelations : StoragePlan -> List (QualName, JsonPath)
maintainedRelations sp = nubBy (\a, b => fst a == fst b) (concatMap (\(_, plan) => concatMap keyed plan) sp.maintenance)
  where
    keyed : MaintenanceAction -> List (QualName, JsonPath)
    keyed (Maintain rel at Keyed _) = [(rel, at)]
    keyed _ = []

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
||| A write's call of a stored relation's maintenance made ready: the keys one of its changes reaches, and its demands.
public export
record CallReady {0 r : Roster} (0 s : CheckedSchema) where
  constructor MkCallReady
  relation : QualName
  keys : Heading r
  reached : Rel {r} [] [] keys
  demands : List (SeekDemand s)

callDemands : List (CallReady {r} cs) -> List (SeekDemand cs) -> List (SeekDemand cs)
callDemands [] ws = ws
callDemands (c :: cs') ws = c.demands ++ callDemands cs' ws
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| A write's maintenance made ready (Analysis.Storage.maintenanceOf, in its order, dependencies first): for each keyed
||| stored relation it changes, a call of the relation's maintenance with the keys each of its changes reaches. A counted
||| relation's kernel and a denial constraint's delta check are refused at their node.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
callsReady : Dependencies -> (ls : LogicalSet) -> StoragePlan -> (WriteIR (SetRoster ls))
          -> List (ChangeReady {r = SetRoster ls} (schemaOf ls)) -> Outcome (List (CallReady {r = SetRoster ls} (schemaOf ls)))
callsReady deps ls sp w changes = mapOutcome flatten (gatherAll action (maintenanceOf sp w.path))
=======
callsReady : Dependencies -> (ls : LogicalSet) -> OptFacts (SetRoster ls) -> StoragePlan -> (WriteIR (SetRoster ls))
          -> List (ChangeReady {r = SetRoster ls} (schemaOf ls)) -> Outcome (List (CallReady {r = SetRoster ls} (schemaOf ls)))
callsReady deps ls facts sp w changes = mapOutcome flatten (gatherAll action (maintenanceOf sp w.path))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
callsReady : Dependencies -> (ls : LogicalSet) -> OptFacts (SetRoster ls) -> StoragePlan -> (WriteIR (SetRoster ls))
          -> List (ChangeReady {r = SetRoster ls} (schemaOf ls)) -> Outcome (List (CallReady {r = SetRoster ls} (schemaOf ls)))
callsReady deps ls facts sp w changes = mapOutcome flatten (gatherAll action (maintenanceOf sp w.path))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
callsReady : Dependencies -> (ls : LogicalSet) -> OptFacts (SetRoster ls) -> StoragePlan -> (WriteIR (SetRoster ls))
          -> List (ChangeReady {r = SetRoster ls} (schemaOf ls)) -> Outcome (List (CallReady {r = SetRoster ls} (schemaOf ls)))
callsReady deps ls facts sp w changes = mapOutcome flatten (gatherAll action (maintenanceOf sp w.path))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  where
    calls : StoredRel ls -> Outcome (List (CallReady {r = SetRoster ls} (schemaOf ls)))
    -- one call a relation, over every key its changes reach, each once (its locks then taken in one order)
    calls st =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
      andThen (mapOutcome flatten (gatherAll (reachedKeys ls st) changes)) $ \reached =>
      case reached of
        [] => Done []
        [t] => one t
        (a :: b :: rest) => one (mkLet (mkFacetUnion a b rest) (mkJoin st.kh (AtomsSnoc AtomsNil (AtomLet st.kh (MkLetIx 0 Refl))) [] (identityProj {ctx = []} st.kh) SetHead))
      where
        one : Rel {r = SetRoster ls} [] [] st.kh -> Outcome (List (CallReady {r = SetRoster ls} (schemaOf ls)))
        one t = mapOutcome (\ds => [MkCallReady st.rel st.kh t ds]) (demandsOfRel (schemaOf ls) deps w.scans w.path w.at t)
=======
      andThen (mapOutcome flatten (gatherAll (\c => reachedKeys ls st (changedRows c)) changes)) $ \reached =>
      gatherAll (\t => mapOutcome (MkCallReady st.rel st.kh) (writeTerm (schemaOf ls) facts deps noScans w.path w.at t))
                (unionReached st.kh reached)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
      andThen (mapOutcome flatten (gatherAll (\c => reachedKeys ls st (changedRows c)) changes)) $ \reached =>
      callsOf st reached (writeTerm (schemaOf ls) facts deps noScans w.path w.at)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      andThen (mapOutcome flatten (gatherAll (\c => reachedKeys ls st (changedRows c)) changes)) $ \reached =>
      gatherAll (\t => mapOutcome (MkCallReady st.rel st.kh) (writeTerm (schemaOf ls) facts deps noScans w.path w.at t))
                (unionReached st.kh reached)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    action : MaintenanceAction -> Outcome (List (CallReady {r = SetRoster ls} (schemaOf ls)))
    action (Maintain rel at Keyed _) = andThen (storedRel ls rel at) calls
    action (Maintain _ at GroupCount _) = refuseAt at (NotImplemented MaintainCountedRelation)
    action (Maintain _ at Multiplicity _) = refuseAt at (NotImplemented MaintainCountedRelation)
    action (CheckDenial _ at _ _) = refuseAt at (NotImplemented MaintainDenialCheck)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A stored relation's calls of its dependents' maintenance (each maintained stored relation whose definition reads its
||| table): over the keys of the dependent the rows its kernels captured reach (reachedKeys), a removed row leaving
||| and an added one arriving (an update's row before it and after it, both), each dependent once, its call the last
||| statements of the relation's own maintenance. A write so maintains a dependent only through the relation it
||| changes: its own changes reach no key of a relation reading another stored relation's table there.
cascadesOf : Dependencies -> (ls : LogicalSet) -> OptFacts (SetRoster ls) -> List (StoredRel ls) -> StoredRel ls -> Outcome (List (CallReady {r = SetRoster ls} (schemaOf ls)))
cascadesOf deps ls facts sts st = mapOutcome flatten (gatherAll cascade (filter readsIt sts))
  where
    readsIt : StoredRel ls -> Bool
    readsIt d = any (\(q, _) => q == st.rel) (sideReadsOf (definitionsOf ls) d.rel)
    captured : CapturedRows -> Rel {r = SetRoster ls} [] [] st.hd
    captured c = mkJoin st.hd (AtomsSnoc AtomsNil (AtomRows (RowsOfParam (show c)) st.hd)) [] (identityProj {ctx = []} st.hd) BagHead
    changes : List (ChangedRows (SetRoster ls))
    changes = [MkChangedRows st.rel st.hd (captured RemovedRows) Leave, MkChangedRows st.rel st.hd (captured AddedRows) Arrive]
    cascade : StoredRel ls -> Outcome (List (CallReady {r = SetRoster ls} (schemaOf ls)))
    cascade d =
      andThen (mapOutcome flatten (gatherAll (reachedKeys ls d) changes)) $ \reached =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
      gatherAll (\t => mapOutcome (MkCallReady d.rel d.kh) (writeTerm (schemaOf ls) facts deps noScans (MkDeclPath DeclRelation st.rel) st.at t))
                (unionReached d.kh reached)
=======
      callsOf d reached (writeTerm (schemaOf ls) facts deps noScans (MkDeclPath DeclRelation st.rel) st.at)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      gatherAll (\t => mapOutcome (MkCallReady d.rel d.kh) (writeTerm (schemaOf ls) facts deps noScans (MkDeclPath DeclRelation st.rel) st.at t))
                (unionReached d.kh reached)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| The maintenances ordered so each comes after every one it calls (a cascade calls its callee by the callee's planned
||| name, the digest of its body). Definitions are stratified, so a round always takes one; none is the engine's bug.
calleesFirst : List (MaintenanceReady {r} s) -> Outcome (List (MaintenanceReady {r} s))
calleesFirst ms = rounds (length ms) [] ms
  where
    rounds : Nat -> List QualName -> List (MaintenanceReady {r} s) -> Outcome (List (MaintenanceReady {r} s))
    rounds _ _ [] = Done []
    rounds Z _ (m :: _) = Internal (MkIce InPlanCatalogue (FuelRanOut FuelDerivedDepth))
    rounds (S k) taken rest = case partition (\m => all (\c => elem c.relation taken) m.cascades) rest of
      ([], _) => Internal (MkIce InPlanCatalogue (FuelRanOut FuelDerivedDepth))
      (now, later) => mapOutcome (now ++) (rounds k (taken ++ map (.relation) now) later)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- ---------------------------------------------------------------------------------------------------------------
-- A load's commit-time probes, as Lower.LoadLaws judges them over its stages

||| One base relation's rows as a relation's (h) rows: the stored rows of `base` that `keep` holds of, each read as h's
||| row through `cols`. A table's own rows are one arm of itself (no keep, its identity); a derived relation's are its
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
||| definition's arms, each one selection and projection of one table (the arms the per-call probe tests,
||| singleArms); a selected side's arm keeps its selection.
=======
||| definition's arms, each one selection and projection of one table (singleArms: a load judges no joined or
||| aggregating arm, which the per-call probe plans); a selected side's arm keeps its selection.
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
||| definition's arms, each one selection and projection of one table (singleArms: a load judges no joined or
||| aggregating arm, which the per-call probe plans); a selected side's arm keeps its selection.
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
||| definition's arms, each one selection and projection of one table (singleArms: a load judges no joined or
||| aggregating arm, which the per-call probe plans); a selected side's arm keeps its selection.
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
public export
record LoadArm {0 r : Roster} (h : Heading r) where
  constructor MkLoadArm
  base : QualName
  baseHeading : Heading r
  keep : List (Expr {r} [baseHeading] TyBool)
  cols : Proj {r} [baseHeading] (attributes h)

||| One commit-time probe of a load, read off the per-call write's own (commitProbesOf, in its order), over arms:
||| - an inclusion `child ⊆ parent` at its pairs: each arriving child row (an arm of the child over a relation the load
|||   inserts into) no parent row holds (an arm of the parent: a table's rows, or a staged row), named by the child's
|||   key;
||| - a probed tuple constraint over a derived relation: each arriving row it rejects, named by the relation's key;
||| - a derived relation's probed key: each arriving row another row of the relation agrees with on the key and differs
|||   from at `others`, named by the key.
public export
data LoadProbe : (0 r : Roster) -> Type where
  ProbeIncludes : (ref : ConstraintRef) -> (ch : Heading r) -> (child : List1 (LoadArm {r} ch)) -> (childKey : NonEmpty Nat)
               -> (ph : Heading r) -> (parent : List1 (LoadArm {r} ph)) -> (pairs : NonEmpty (Nat, Nat)) -> LoadProbe r
  ProbeRejects : (ref : ConstraintRef) -> (dh : Heading r) -> (arms : List1 (LoadArm {r} dh)) -> (key : NonEmpty Nat)
              -> (rejects : Expr {r} [dh] TyBool) -> LoadProbe r
  ProbeKeyHeld : (ref : ConstraintRef) -> (dh : Heading r) -> (arms : List1 (LoadArm {r} dh)) -> (key : NonEmpty Nat)
              -> (others : List Nat) -> LoadProbe r

||| A load's commit-time probes, in the order the per-call write runs them (commitProbesOf over the same checks; a load
||| founds no write-once key, so none is proved empty by a founding), each
||| over the arms the per-call probe tests: a table side its own rows (its selection kept), a derived side its
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
||| definition's arms (singleArms). What the per-call planner refuses here, a load refuses alike: a selected derived
||| side, a derived parent arm reading several relations, a probe of leavers or of rows gained otherwise (no insert
=======
||| definition's arms of one table each (singleArms). What the per-call planner refuses here, a load refuses alike: a selected derived
||| side, a derived parent arm reading several relations or aggregating, a probe of leavers or of rows gained otherwise (no insert
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
||| definition's arms of one table each (singleArms). What the per-call planner refuses here, a load refuses alike: a selected derived
||| side, a derived parent arm reading several relations or aggregating, a probe of leavers or of rows gained otherwise (no insert
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
||| definition's arms of one table each (singleArms). What the per-call planner refuses here, a load refuses alike: a selected derived
||| side, a derived parent arm reading several relations or aggregating, a probe of leavers or of rows gained otherwise (no insert
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| makes them, but the probe stands), each NotImplemented (LoadWrite) at the program's node.
export
loadProbesOf : (ls : LogicalSet) -> List (SetWiseCheck (schemaOf ls)) -> WriteIR (SetRoster ls) -> Outcome (List (LoadProbe (SetRoster ls)))
loadProbesOf ls checks w = gatherAll one (commitProbesOf (definitionsOf ls) checks [] w)
  where
    0 R : Roster
    R = SetRoster ls

    refused : Outcome a
    refused = refuseAt w.at (NotImplemented LoadWrite)

    arm : (h : Heading R) -> Rel {r = R} [] [] h -> Outcome (LoadArm {r = R} h)
    arm h (Join _ (AtomsSnoc AtomsNil (AtomRel ref@(MkRelRef q th _ _))) sel proj _ _) = Done (MkLoadArm q th sel proj)
    arm _ _ = refused

    -- a side's arms: a table's own rows under its selection, or a derived relation's definition's arms (a selection on
    -- a derived side is refused, as the per-call probe refuses it)
    sideArms : QualName -> (h : Heading R) -> List (Expr {r = R} [h] TyBool) -> Outcome (List1 (LoadArm {r = R} h))
    sideArms q h sel = case lookupMap q (definitionsOf ls) of
      Missing => Done (MkLoadArm q h sel (identityProj {ctx = []} h) ::: [])
      Found _ => case sel of
        (_ :: _) => refused
        [] => andThen (definitionAt (definitionsOf ls) q h) $ \body => case singleArms body of
          Found (a :: as) => andThen (arm h a) (\x => mapOutcome (x :::) (gatherAll (arm h) as))
          _ => refused

    -- an inclusion of child into parent: the arriving child rows sought in the parent's arms
    includes : SetWiseCheck (schemaOf ls) -> (ch : Heading R) -> (ph : Heading R) -> Outcome (LoadProbe R)
    includes k ch ph =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
      andThen (selectionsOf ls ch ph (declPath (envOf (schemaOf ls)) (checkPath k)) (sideReads (checkChildRows k)) (sideReads (checkParentRows k))) $ \(cs, ps) =>
=======
      andThen (selectionsOf ls ch ph (declPath (envOf (schemaOf ls)) (checkPath k)) (checkLaw k) (sideReads (checkChildRows k)) (sideReads (checkParentRows k))) $ \(cs, ps) =>
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
      andThen (selectionsOf ls ch ph (declPath (envOf (schemaOf ls)) (checkPath k)) (checkLaw k) (sideReads (checkChildRows k)) (sideReads (checkParentRows k))) $ \(cs, ps) =>
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      andThen (selectionsOf ls ch ph (declPath (envOf (schemaOf ls)) (checkPath k)) (checkLaw k) (sideReads (checkChildRows k)) (sideReads (checkParentRows k))) $ \(cs, ps) =>
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      andThen (sideArms (declName (envOf (schemaOf ls)) (checkChild k)) ch cs) $ \carms =>
      mapOutcome (\parms => ProbeIncludes (declaredRef (schemaOf ls) (checkPath k)) ch carms (keyPositions (schemaOf ls) (checkChild k)).neHead ph parms (pairedPositions k))
        (sideArms (declName (envOf (schemaOf ls)) (checkParent k)) ph ps)

    -- a probed tuple constraint over a derived relation: its arriving rows it rejects
    rejecting : (rg : Decl (envOf (schemaOf ls)) KRelation) -> ConstraintRef -> TupleCheck (heading (envOf (schemaOf ls)) rg) -> Outcome (LoadProbe R)
    rejecting rg ref t =
      mapOutcome (\arms => ProbeRejects ref (heading (envOf (schemaOf ls)) rg) arms (keyPositions (schemaOf ls) rg).neHead (exprNot (tupleCheckPred t)))
        (sideArms (declName (envOf (schemaOf ls)) rg) (heading (envOf (schemaOf ls)) rg) [])

    -- a derived relation's probed key (its own, or one declared over it): its arriving rows another row agrees with on
    -- the key and differs from elsewhere
    keyHeld : DerivedKeyCheck (schemaOf ls) -> Outcome (LoadProbe R)
    keyHeld c =
      let rg = keyCheckRelation c
          key = keyCheckPositions c in
      mapOutcome (\arms => ProbeKeyHeld (keyCheckRef c) (heading (envOf (schemaOf ls)) rg) arms key
                                        (filter (\j => not (elem j (neToList key))) (positionsOf (heading (envOf (schemaOf ls)) rg))))
        (sideArms (declName (envOf (schemaOf ls)) rg) (heading (envOf (schemaOf ls)) rg) [])

    one : CommitProbe (schemaOf ls) -> Outcome (LoadProbe R)
    one (MkCommitProbe k SeekParentOfArrivals) = includes k (heading (envOf (schemaOf ls)) (checkChild k)) (heading (envOf (schemaOf ls)) (checkParent k))
    one (MkCommitProbe _ SeekChildrenOfLeavers) = refused
    one (DerivedTupleProbe c RowsArrive _) = rejecting (tupleCheckRelation c) (ConstraintDecl (declName (envOf (schemaOf ls)) (tupleCheckPath c))) (tupleCheckOf c)
    one (DerivedTupleProbe _ RowsGainedOtherwise _) = refused
    one (DerivedKeyProbe c RowsArrive _) = keyHeld c
    one (DerivedKeyProbe _ RowsGainedOtherwise _) = refused

-- A semijoin required of every submitted row holds exactly when its antijoin is empty.
-- Substitute away the predicate's one-row term, retaining every typed equality.
data GuardReady : {0 r : Roster} -> (0 s : CheckedSchema) -> Type where
  Unguarded : GuardReady {r} s
  MatchRequired : AC.RelRef -> Violation -> ProbeTerm {r} s -> GuardReady {r} s

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
decisionOf : Dependencies -> (cs : CheckedSchema) -> (WriteIR (rosterOf (envOf cs))) -> Nat -> List (Change (rosterOf (envOf cs)) []) -> Outcome ((GuardReady {r = rosterOf (envOf cs)} cs), List (Change (rosterOf (envOf cs)) []))
decisionOf _ _ _ Z changes = Done (Unguarded, changes)
decisionOf deps cs w 1 [MkChange op th target ih
=======
decisionOf : Dependencies -> (cs : CheckedSchema) -> OptFacts (rosterOf (envOf cs)) -> (WriteIR (rosterOf (envOf cs))) -> Nat -> List (Change (rosterOf (envOf cs)) []) -> Outcome ((GuardReady {r = rosterOf (envOf cs)} cs), List (Change (rosterOf (envOf cs)) []))
decisionOf _ _ _ _ Z changes = Done (Unguarded, changes)
decisionOf deps cs facts w 1 [MkChange op th target ih
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
decisionOf : Dependencies -> (cs : CheckedSchema) -> OptFacts (rosterOf (envOf cs)) -> (WriteIR (rosterOf (envOf cs))) -> Nat -> List (Change (rosterOf (envOf cs)) []) -> Outcome ((GuardReady {r = rosterOf (envOf cs)} cs), List (Change (rosterOf (envOf cs)) []))
decisionOf _ _ _ _ Z changes = Done (Unguarded, changes)
decisionOf deps cs facts w 1 [MkChange op th target ih
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
decisionOf : Dependencies -> (cs : CheckedSchema) -> OptFacts (rosterOf (envOf cs)) -> (WriteIR (rosterOf (envOf cs))) -> Nat -> List (Change (rosterOf (envOf cs)) []) -> Outcome ((GuardReady {r = rosterOf (envOf cs)} cs), List (Change (rosterOf (envOf cs)) []))
decisionOf _ _ _ _ Z changes = Done (Unguarded, changes)
decisionOf deps cs facts w 1 [MkChange op th target ih
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
                         input@(Join _ (AtomsSnoc AtomsNil (AtomRows _ _)) [] _ BagHead _)
                         [MkRowPred _
                           (DJoin DSemi (Join {r = rosterOf (envOf cs)} one AtomsNil [] un SetHead _)
                             (Join {r = rosterOf (envOf cs)} _ (AtomsSnoc AtomsNil (AtomRel ref@(MkRelRef _ ph _ _))) terms _ SetHead _) SemiOut _)] asg] =
  andThen (relationAt cs (relRefName target)) $ \owner =>
      let under : Subst [ph, one, ih] [ph, ih]
          under = SubstKeep (SubstRow un (SubstThin ThinId))
          parent = mkJoin ph (AtomsSnoc AtomsNil (AtomRel ref)) (map (substExpr under) terms)
                     (identityProj {ctx = [ih]} ph) BagHead
          inputKey : Column cs owner -> Lookup Nat
          inputKey c = indexWhere (\a => isAuthored (columnName cs c) a.attributeName) ih.attributes in
      case everyFound inputKey (neToList (primaryKey cs owner)) of
        Missing => refuseAt w.at (NotImplemented GuardOnUnsubmittedKey)
        Found ks => case keyHeadOf ih ks of
          Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MKey (SubjectDecl w.path)))
          Found (kh ** proj) =>
            let body = mkJoin kh (AtomsSnoc AtomsNil (AtomLet ih (MkLetIx 0 Refl))) [] proj BagHead
                term = mkLet (mkDJoin DAnti input parent AntiOut) body
                v = MkViolation (ViolatesGuard w.path.declName)
                          (spell (Fixed GuardConstraint)) (declName (envOf cs) owner) in
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
            mapOutcome (\ds => (MatchRequired (AC.MkRelRef (relRefName ref)) v (MkProbeTerm kh term ds),
                                 [MkChange op th target ih input [] asg]))
                       (demandsOfRel cs deps w.scans w.path w.at term)
decisionOf _ _ w _ _ = refuseAt w.at (NotImplemented SplitReadBeyondSemijoin)
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
            mapOutcome (\query => (MatchRequired (AC.MkRelRef (relRefName ref)) v (MkProbeTerm kh query),
                                 [MkChange op th target ih input [] asg]))
                       (writeTerm cs facts deps noScans w.path w.at term)
decisionOf _ _ _ w _ _ = refuseAt w.at (NotImplemented SplitReadBeyondSemijoin)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- A split change made ready: its index, its input's heading and the read of its stored rows.
record SplitReady {0 r : Roster} (0 s : CheckedSchema) where
  constructor MkSplitReady
  feeds : SplitFeeds
  read : (ProbeTerm {r} s)

-- A change written from stored rows (Analysis.Catalogue's split read, `split` each such change's split read's number):
-- its input read by its own statement, and the change itself fed by that read's rows, as a parameter-fed change is by its parameter's. Only an unguarded change is
-- split this way; a guarded parameter-fed one is the guard decision's (decisionOf).
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
splitChanges : Dependencies -> (cs : CheckedSchema) -> (WriteIR (rosterOf (envOf cs))) -> (split : List (Nat, Nat)) -> List (Change (rosterOf (envOf cs)) [])
            -> Outcome (List (SplitReady {r = rosterOf (envOf cs)} cs), List (Change (rosterOf (envOf cs)) []))
splitChanges deps cs w split changes = go 0 changes
=======
splitChanges : Dependencies -> (cs : CheckedSchema) -> OptFacts (rosterOf (envOf cs)) -> (WriteIR (rosterOf (envOf cs))) -> (split : List (Nat, Nat)) -> List (Change (rosterOf (envOf cs)) [])
            -> Outcome (List (SplitReady {r = rosterOf (envOf cs)} cs), List (Change (rosterOf (envOf cs)) []))
splitChanges deps cs facts w split changes = go 0 changes
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
splitChanges : Dependencies -> (cs : CheckedSchema) -> OptFacts (rosterOf (envOf cs)) -> (WriteIR (rosterOf (envOf cs))) -> (split : List (Nat, Nat)) -> List (Change (rosterOf (envOf cs)) [])
            -> Outcome (List (SplitReady {r = rosterOf (envOf cs)} cs), List (Change (rosterOf (envOf cs)) []))
splitChanges deps cs facts w split changes = go 0 changes
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
splitChanges : Dependencies -> (cs : CheckedSchema) -> OptFacts (rosterOf (envOf cs)) -> (WriteIR (rosterOf (envOf cs))) -> (split : List (Nat, Nat)) -> List (Change (rosterOf (envOf cs)) [])
            -> Outcome (List (SplitReady {r = rosterOf (envOf cs)} cs), List (Change (rosterOf (envOf cs)) []))
splitChanges deps cs facts w split changes = go 0 changes
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  where
    go : Nat -> List (Change (rosterOf (envOf cs)) []) -> Outcome (List (SplitReady {r = rosterOf (envOf cs)} cs), List (Change (rosterOf (envOf cs)) []))
    go _ [] = Done ([], [])
    go i (c@(MkChange op th target ih input guards asg) :: rest) = case lookupAssoc i split of
      Missing => mapOutcome (\(ss, cs') => (ss, c :: cs')) (go (S i) rest)
      Found n => case guards of
        (_ :: _) => refuseAt w.at (NotImplemented GuardedChangeFromStoredRows)
        [] =>
          let fed = mkJoin ih (AtomsSnoc AtomsNil (AtomRows (RowsOfParam (show (MkSplitRows n))) ih)) [] (identityProj {ctx = []} ih) BagHead in
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
          andThen (demandsOfRel cs deps w.scans w.path w.at input) $ \ds =>
          mapOutcome (\(ss, cs') => (MkSplitReady (FeedsChange i) (MkProbeTerm ih input ds) :: ss, MkChange op th target ih fed [] asg :: cs'))
=======
          andThen (writeTerm cs facts deps noScans w.path w.at input) $ \query =>
          mapOutcome (\(ss, cs') => (MkSplitReady (FeedsChange i) (MkProbeTerm ih query) :: ss, MkChange op th target ih fed [] asg :: cs'))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
          andThen (writeTerm cs facts deps noScans w.path w.at input) $ \query =>
          mapOutcome (\(ss, cs') => (MkSplitReady (FeedsChange i) (MkProbeTerm ih query) :: ss, MkChange op th target ih fed [] asg :: cs'))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
          andThen (writeTerm cs facts deps noScans w.path w.at input) $ \query =>
          mapOutcome (\(ss, cs') => (MkSplitReady (FeedsChange i) (MkProbeTerm ih query) :: ss, MkChange op th target ih fed [] asg :: cs'))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
            (go (S i) rest)

||| A write's read-back made ready: optimized as a read is (Opt.Passes.optimizeRead), a flat root, its demands read off
||| the term that runs.
record ReadBackReady {0 r : Roster} (0 s : CheckedSchema) where
  constructor MkReadBackReady
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
  name : IdentName
=======
  name : UserName
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  name : UserName
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  sizes : SizeEnv
  head : (Heading r)
  term : Rel {r} [] [] head
  demands : List (SeekDemand s)

readBackReady : Dependencies -> (cs : CheckedSchema) -> OptFacts (rosterOf (envOf cs)) -> (w : WriteIR (rosterOf (envOf cs))) -> Vect (length w.letEnv) Nat -> (ReadBack (rosterOf (envOf cs)) w.letEnv) -> Outcome (ReadBackReady {r = rosterOf (envOf cs)} cs)
readBackReady deps cs facts w ns (MkReadBack n ty plan) =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  andThen (optimizeRead (declaredCallBounds cs) facts (MkReadIR w.path w.at Many w.params ty (closePlan w.letEnv ns plan) Unpaged [] w.scans NoPremise)) $ \o =>
  case optimizedRead o of
    MkReadIR path at _ _ _ (MkNestedPlan {h} root _ NoChildren) _ _ _ _ =>
      mapOutcome (MkReadBackReady n (optimizedSizes o) h root) (demandsOfRel cs deps w.scans path at root)
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  andThen (optimizeRead (declaredCallBounds cs) facts (MkReadIR w.path w.at Many w.params ty (closePlan w.letEnv ns plan) Unpaged [] noScans NoPremise)) $ \o =>
  case optimizedRead o of
    MkReadIR path at _ _ _ (MkNestedPlan {h} root _ NoChildren) _ _ _ _ =>
      mapOutcome (MkReadBackReady n (optimizedSizes o) h root) (demandsOfRel cs deps noScans path at root)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    _ => refuseAt w.at (NotImplemented PlanNestedReadBack)

||| An update program's outcome arm (its `j`-th) made ready as a read-back is, its optimized term proved to yield at most
||| one row (Analysis.Cardinality.atMostOneRow), else refused at the arm.
armReady : Dependencies -> (cs : CheckedSchema) -> OptFacts (rosterOf (envOf cs)) -> (WriteIR (rosterOf (envOf cs))) -> (Nat, OutcomeArm (rosterOf (envOf cs)) wr)
        -> Outcome (ReadBackReady {r = rosterOf (envOf cs)} cs)
armReady deps cs facts w (j, MkOutcomeArm n h t) =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  andThen (optimizeRead (declaredCallBounds cs) facts (MkReadIR w.path w.at Many w.params (OutNode h []) (MkNestedPlan t ByResultKey NoChildren) Unpaged [] w.scans NoPremise)) $ \o =>
=======
  andThen (optimizeRead (declaredCallBounds cs) facts (MkReadIR w.path w.at Many w.params (OutNode h []) (MkNestedPlan t ByResultKey NoChildren) Unpaged [] noScans NoPremise)) $ \o =>
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  andThen (optimizeRead (declaredCallBounds cs) facts (MkReadIR w.path w.at Many w.params (OutNode h []) (MkNestedPlan t ByResultKey NoChildren) Unpaged [] noScans NoPremise)) $ \o =>
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  andThen (optimizeRead (declaredCallBounds cs) facts (MkReadIR w.path w.at Many w.params (OutNode h []) (MkNestedPlan t ByResultKey NoChildren) Unpaged [] noScans NoPremise)) $ \o =>
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  case optimizedRead o of
    MkReadIR path at _ _ _ (MkNestedPlan {h = h'} root _ NoChildren) _ _ _ _ =>
      andThen (atMostOneRow root) $ \one => case one of
        Left f => refuseAt (w.at ++ [AtKey "outcome", AtIndex j]) (OutcomeArmRefused (armTagName n) f)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
        Right () => mapOutcome (MkReadBackReady (armTagName n) (optimizedSizes o) h' root) (demandsOfRel cs deps w.scans path at root)
=======
        Right () => mapOutcome (MkReadBackReady (armTagName n) (optimizedSizes o) h' root) (demandsOfRel cs deps noScans path at root)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
        Right () => mapOutcome (MkReadBackReady (armTagName n) (optimizedSizes o) h' root) (demandsOfRel cs deps noScans path at root)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
        Right () => mapOutcome (MkReadBackReady (armTagName n) (optimizedSizes o) h' root) (demandsOfRel cs deps noScans path at root)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    _ => Internal (MkIce InPlanCatalogue (Rejected PlanFailed (SubjectNode w.at)))

readBackDemands : List (ReadBackReady {r} cs) -> List (SeekDemand cs) -> List (SeekDemand cs)
readBackDemands [] ws = ws
readBackDemands (rb :: rbs) ws = rb.demands ++ readBackDemands rbs ws

-- A proved write made ready: the post-lock decision, its changes, then the commit-time probes.
record WriteReady {0 r : Roster} (0 s : CheckedSchema) (0 views : (PolicyViews r)) where
  constructor MkWriteReady
  proved : ProvedWrite views
  admission : (GuardReady {r} s)
  splits : List (SplitReady {r} s)
  changes : List (ChangeReady {r} s)
  ||| Its calls of its stored relations' maintenance, run after its changes and before its probes.
  maintenance : List (CallReady {r} s)
  probes : List (ProbeReady {r} s)
  readBacks : List (ReadBackReady {r} s)
  arms : List (ReadBackReady {r} s)

writeReady : Dependencies -> (ls : LogicalSet) -> {0 v : PolicyViews (rosterOf (envOf (schemaOf ls)))} ->  InstallationFacts (SetRoster ls) -> AC.Catalogue -> List (SetWiseCheck (schemaOf ls))
          -> ProvedWrite {r = rosterOf (envOf (schemaOf ls))} v
          -> Outcome ((WriteReady {r = rosterOf (envOf (schemaOf ls))} (schemaOf ls)) v)
writeReady deps ls inst cat checks pw =
  let w = provedWriteIR pw
      lets = letsInOrder w.lets in
  case writePartsOf cat w.path of
    Missing => Internal (MkIce InPlanCatalogue (Missed (LookupDecl w.path)))
    Found st =>
      if length st.changes /= length (writeChanges w)
        then Internal (MkIce InPlanCatalogue (LengthsDiffer PairChanges (SubjectDecl w.path)))
        else
          andThen (letNumbers w.letEnv (letSplitsOf st)) $ \ns =>
          andThen (gatherAll (letReady (letSplitsOf st)) (zip [0 .. length lets] lets)) $ \fills =>
          andThen (decided (changeSplitsOf st) (map (closeChange w.letEnv ns) (writeChanges w))) $ \(admission, splits, changes) =>
          andThen (inOrder st.splitFeeds fills splits) $ \ordered =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
          andThen (gatherAll (\(i, (f, c)) => changeReady deps w.scans (schemaOf ls) w.at w.path i f c)
                             (zip [0 .. length st.changes] (zip st.changes changes))) $ \irs =>
          andThen (callsReady deps ls (storagePlanOf ls) w irs) $ \calls =>
          andThen (mapOutcome concat (gatherAll (probeReady deps ls w (insertsOf irs) (map (closeChange w.letEnv ns) (writeChanges w))) (commitProbesOf (definitionsOf ls) checks (foundedBy (schemaOf ls) w) w))) $ \prs =>
          andThen (gatherAll (readBackReady deps (schemaOf ls) (atStatement inst (AfterCall (writtenBy w))) w ns) w.readBacks) $ \rbs =>
          mapOutcome (MkWriteReady pw admission ordered irs calls prs rbs)
            (gatherAll (armReady deps (schemaOf ls) (atStatement inst (AfterCall (writtenBy w))) w) (indexed (answerArms w.outcome)))
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
          andThen (gatherAll (\(i, (f, c)) => changeReady deps noScans (schemaOf ls) (writeFacts inst w) w.at w.path i f c)
                             (zip [0 .. length st.changes] (zip st.changes changes))) $ \irs =>
          andThen (callsReady deps ls (writeFacts inst w) (storagePlanOf ls) w irs) $ \calls =>
          andThen (mapOutcome concat (gatherAll (probeReady deps ls (writeFacts inst w) w (insertsOf irs) (map (closeChange w.letEnv ns) (writeChanges w))) (commitProbesOf (definitionsOf ls) checks (foundedBy (schemaOf ls) w) w))) $ \prs =>
          andThen (gatherAll (readBackReady deps (schemaOf ls) (writeFacts inst w) w ns) w.readBacks) $ \rbs =>
          mapOutcome (MkWriteReady pw admission ordered irs calls prs rbs)
            (gatherAll (armReady deps (schemaOf ls) (writeFacts inst w) w) (indexed (answerArms w.outcome)))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  where
    -- each let read once, by its own split read (Lower fills its columns' locals before any statement reading it), its
    -- body reading the lets before it as their split reads' rows
    letReady : List Nat -> (Nat, SomeLet (rosterOf (envOf (schemaOf ls)))) -> Outcome (SplitReady {r = rosterOf (envOf (schemaOf ls))} (schemaOf ls))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    letReady nums (i, l) = andThen (letNumbers l.before (take i nums)) $ \ns => let body = closeLets l.before ns l.letBody in
      mapOutcome (\ds => MkSplitReady (FillsLet i) (MkProbeTerm l.letHeading body ds)) (demandsOfRel (schemaOf ls) deps (provedWriteIR pw).scans (provedWriteIR pw).path l.letAt body)
=======
    letReady nums (i, l) = andThen (letNumbers l.before (take i nums)) $ \ns =>
      mapOutcome (\query => MkSplitReady (FillsLet i) (MkProbeTerm l.letHeading query))
        (writeTerm (schemaOf ls) (writeFacts inst (provedWriteIR pw)) deps noScans (provedWriteIR pw).path l.letAt (closeLets l.before ns l.letBody))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    letReady nums (i, l) = andThen (letNumbers l.before (take i nums)) $ \ns =>
      mapOutcome (\query => MkSplitReady (FillsLet i) (MkProbeTerm l.letHeading query))
        (writeTerm (schemaOf ls) (writeFacts inst (provedWriteIR pw)) deps noScans (provedWriteIR pw).path l.letAt (closeLets l.before ns l.letBody))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    letReady nums (i, l) = andThen (letNumbers l.before (take i nums)) $ \ns =>
      mapOutcome (\query => MkSplitReady (FillsLet i) (MkProbeTerm l.letHeading query))
        (writeTerm (schemaOf ls) (writeFacts inst (provedWriteIR pw)) deps noScans (provedWriteIR pw).path l.letAt (closeLets l.before ns l.letBody))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    -- the write's split reads in the catalogue's order (split read n its entry n): each let's fill and each split
    -- change's read; a change's split read the catalogue states and no change answers is the guard decision's
    inOrder : List SplitFeeds -> List (SplitReady {r = rosterOf (envOf (schemaOf ls))} (schemaOf ls)) -> List (SplitReady {r = rosterOf (envOf (schemaOf ls))} (schemaOf ls))
           -> Outcome (List (SplitReady {r = rosterOf (envOf (schemaOf ls))} (schemaOf ls)))
    inOrder feeds fills splits = mapOutcome concat (gatherAll one feeds)
      where
        one : SplitFeeds -> Outcome (List (SplitReady {r = rosterOf (envOf (schemaOf ls))} (schemaOf ls)))
        one (FillsLet k) = case indexList k fills of
          Found f => Done [f]
          Missing => Internal (MkIce InPlanCatalogue (LengthsDiffer PairSplitReads (SubjectDecl (provedWriteIR pw).path)))
        one (FeedsChange i) = Done (filter (\s => case s.feeds of { FeedsChange j => j == i; FillsLet _ => False }) splits)
    -- the changes the catalogue reads stored rows for: a lone guarded change's read is the guard decision's, every
    -- other such change is written from its split read
    decided : List (Nat, Nat) -> List (Change (rosterOf (envOf (schemaOf ls))) []) -> Outcome ((GuardReady {r = rosterOf (envOf (schemaOf ls))} (schemaOf ls)), List (SplitReady {r = rosterOf (envOf (schemaOf ls))} (schemaOf ls)), List (Change (rosterOf (envOf (schemaOf ls))) []))
    decided split changes = case changes of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
      [MkChange _ _ _ _ _ (_ :: _) _] => mapOutcome (\(g, cs') => (g, [], cs')) (decisionOf deps (schemaOf ls) (provedWriteIR pw) (length split) changes)
      _ => mapOutcome (\(ss, cs') => (Unguarded, ss, cs')) (splitChanges deps (schemaOf ls) (provedWriteIR pw) split changes)

foreignKeyDemands : List (ForeignKeyReady {r} cs) -> List (SeekDemand cs) -> List (SeekDemand cs)
foreignKeyDemands [] ws = ws
foreignKeyDemands (fk :: fks) ws = fk.probe.demands ++ foreignKeyDemands fks ws

inputDemands : List (InputCheckReady {r} cs) -> List (SeekDemand cs) -> List (SeekDemand cs)
inputDemands [] ws = ws
inputDemands (cc :: ccs) ws = cc.probe.demands ++ inputDemands ccs ws

conflictDemands : (ConflictReady {r} cs) -> List (SeekDemand cs) -> List (SeekDemand cs)
conflictDemands KeyAlone ws = ws
conflictDemands (ReplayProbe p) ws = p.demands ++ ws
conflictDemands (ReplaceProbe _ p) ws = p.demands ++ ws
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      [MkChange _ _ _ _ _ (_ :: _) _] => mapOutcome (\(g, cs') => (g, [], cs')) (decisionOf deps (schemaOf ls) (writeFacts inst (provedWriteIR pw)) (provedWriteIR pw) (length split) changes)
      _ => mapOutcome (\(ss, cs') => (Unguarded, ss, cs')) (splitChanges deps (schemaOf ls) (writeFacts inst (provedWriteIR pw)) (provedWriteIR pw) split changes)

foreignKeyDemands : List (ForeignKeyReady {r} cs) -> List (SeekDemand cs) -> List (SeekDemand cs)
foreignKeyDemands [] ws = ws
foreignKeyDemands (fk :: fks) ws = fk.probe.query.demands ++ foreignKeyDemands fks ws

inputDemands : List (InputCheckReady {r} cs) -> List (SeekDemand cs) -> List (SeekDemand cs)
inputDemands [] ws = ws
inputDemands (cc :: ccs) ws = cc.probe.query.demands ++ inputDemands ccs ws

conflictDemands : (ConflictReady {r} cs) -> List (SeekDemand cs) -> List (SeekDemand cs)
conflictDemands KeyAlone ws = ws
conflictDemands (ReplayProbe p) ws = p.query.demands ++ ws
conflictDemands (ReplaceProbe _ p) ws = p.query.demands ++ ws
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- An insert's demands, in the order its plan splits them: its query's, each foreign key probe's, its conflict probe's, its
-- input checks', its append's.
oneInsertDemands : (InsertReady {r} cs) -> List (SeekDemand cs) -> List (SeekDemand cs)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
oneInsertDemands ir ws = ir.demands ++ foreignKeyDemands ir.foreignKeys (conflictDemands ir.conflict (inputDemands ir.inputChecks (appendDemands ir.append ws)))

oneChangeDemands : (ChangeReady {r} cs) -> List (SeekDemand cs) -> List (SeekDemand cs)
oneChangeDemands (InsertChange ir) ws = oneInsertDemands ir ws
oneChangeDemands (KeyedChange kr) ws = kr.demands ++ appendDemands kr.remove ws
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
oneInsertDemands ir ws = ir.query.demands ++ foreignKeyDemands ir.foreignKeys (conflictDemands ir.conflict (inputDemands ir.inputChecks (appendDemands ir.append (growthDemands ir.growth ws))))

oneChangeDemands : (ChangeReady {r} cs) -> List (SeekDemand cs) -> List (SeekDemand cs)
oneChangeDemands (InsertChange ir) ws = oneInsertDemands ir ws
oneChangeDemands (KeyedChange kr) ws = kr.query.demands ++ appendDemands kr.remove ws
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

insertDemands : List (ChangeReady {r} cs) -> List (SeekDemand cs) -> List (SeekDemand cs)
insertDemands [] ws = ws
insertDemands (ir :: irs) ws = oneChangeDemands ir (insertDemands irs ws)

probeDemands : List (ProbeReady {r} cs) -> List (SeekDemand cs) -> List (SeekDemand cs)
probeDemands [] ws = ws
probeDemands (p :: ps) ws = probeReadyDemands p ++ probeDemands ps ws

splitDemands : List (SplitReady {r} cs) -> List (SeekDemand cs) -> List (SeekDemand cs)
splitDemands [] ws = ws
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
splitDemands (s :: ss) ws = s.read.demands ++ splitDemands ss ws

guardDemands : (GuardReady {r} cs) -> List (SeekDemand cs) -> List (SeekDemand cs)
guardDemands Unguarded ws = ws
guardDemands (MatchRequired _ _ p) ws = p.demands ++ ws
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
splitDemands (s :: ss) ws = s.read.query.demands ++ splitDemands ss ws

guardDemands : (GuardReady {r} cs) -> List (SeekDemand cs) -> List (SeekDemand cs)
guardDemands Unguarded ws = ws
guardDemands (MatchRequired _ _ p) ws = p.query.demands ++ ws
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

guardSources : (GuardReady {r} cs) -> List AC.RelRef
guardSources Unguarded = []
guardSources (MatchRequired src _ _) = [src]

writesDemands : List ((WriteReady {r} cs) v) -> List (SeekDemand cs) -> List (SeekDemand cs)
writesDemands [] ws = ws
writesDemands (wr :: wrs) ws =
  guardDemands wr.admission (splitDemands wr.splits (insertDemands wr.changes (callDemands wr.maintenance (probeDemands wr.probes
    (readBackDemands wr.readBacks (readBackDemands wr.arms (writesDemands wrs ws)))))))

-- The plan's own key index of a relation, with its position: a native foreign key's parent seek.
keyIndexIn : (cs : CheckedSchema) -> QualName -> (xs : List (Index cs)) -> Lookup (y ** Elem y xs)
keyIndexIn _ _ [] = Missing
keyIndexIn cs q (y :: ys) = if declName (envOf cs) y.indexRel == q && isKeyIndex y then Found (y ** Here)
                            else mapLookup (\(z ** e) => (z ** There e)) (keyIndexIn cs q ys)

-- A probe planned against the installation's index plan with its own seeks: one SELECT of the shape its caller states,
-- binding the write's parameters as its insert does, its facts the plan's occurrences.
planProbeStmt : {cs : CheckedSchema} -> {ixp : IndexPlan cs} -> IndexNames ixp.indexes -> (Spelling (rosterOf (envOf cs))) -> SizeEnv -> (WriteIR (rosterOf (envOf cs))) -> (params : List (StmtParam (rosterOf (envOf cs))))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
             -> SelectShape (length params) -> (p : (ProbeTerm {r = rosterOf (envOf cs)} cs)) -> Seeks ixp p.demands -> Outcome (Stmt {r = rosterOf (envOf cs)} ixp (length params))
planProbeStmt names sp sz w params shape p seeks =
  let statement = paramSpelling sp WriterClaims params
      inputs = MkPlanInputs (Val cs) w.path w.scans p.demands seeks (topSizes sz)
                 sp.catalogue (nameAt names) 0 WholeResult emptyMap [] 0 [] in
  andThen (planned w.at (planRel inputs p.term)) $ \pr =>
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
             -> SelectShape (length params) -> (p : (ProbeTerm {r = rosterOf (envOf cs)} cs)) -> Seeks ixp p.query.demands -> Outcome (Stmt {r = rosterOf (envOf cs)} ixp (length params))
planProbeStmt names sp sz w params shape p seeks =
  let statement = paramSpelling sp WriterClaims params
      inputs = MkPlanInputs (Val cs) w.path noScans p.query.demands seeks (topSizes sz)
                 sp.catalogue (nameAt names) 0 WholeResult emptyMap [] 0 [] in
  andThen (planned w.at (planRel inputs (planTerm p.query))) $ \pr =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  andThen (occurrencesOf ixp pr.entry) $ \occs =>
  mapOutcome (\p => MkStmt (BodySelect p.statement) p.advice p.advised occs []) (projected w.at statement shape pr.entry)

-- A native foreign key's facts: its violation (its DDL name, its relation, its disclosure), the parent's key seek
-- PostgreSQL's ri_FastPathCheck makes, FOR KEY SHARE, and its probe.
nativeCheck : {cs : CheckedSchema} -> {ixp : IndexPlan cs} -> {0 ar : Nat} -> IndexNames ixp.indexes -> (Spelling (rosterOf (envOf cs))) -> (NativeFk (rosterOf (envOf cs))) -> Stmt {r = rosterOf (envOf cs)} ixp ar
           -> Outcome (NativeCheck {r = rosterOf (envOf cs)} ixp ar)
nativeCheck names sp inc probe =
  andThen (sp.constraintIdent inc.fkConstraint) $ \name =>
  case keyIndexIn cs inc.fkParent ixp.indexes of
    Missing => Internal (MkIce InPlanCatalogue (Missed (LookupMember MIndex (SubjectRelation inc.fkParent))))
    Found (ix ** member) =>
      let violation = MkViolation (ViolatesConstraint inc.fkConstraint) name inc.fkChild in
      Done (MkNativeCheck violation
              (MkOccurrence (MkOccId 0) (OwnRelation inc.fkParent (catTable sp.catalogue inc.fkParent))
                 (IndexSeek ix member (nameAt names ix member) KeySeek) KeyShare [])
              (MkNativeProbe violation probe))

-- Each foreign key's probe planned, in order, then its native check.
planForeignKeys : {cs : CheckedSchema} -> {ixp : IndexPlan cs} -> IndexNames ixp.indexes -> (Spelling (rosterOf (envOf cs))) -> SizeEnv -> (WriteIR (rosterOf (envOf cs)))
               -> (params : List (StmtParam (rosterOf (envOf cs)))) -> (fks : List (ForeignKeyReady {r = rosterOf (envOf cs)} cs)) -> {ws : List (SeekDemand cs)}
               -> Seeks ixp (foreignKeyDemands fks ws) -> Outcome (List (NativeCheck {r = rosterOf (envOf cs)} ixp (length params)), Seeks ixp ws)
planForeignKeys _ _ _ _ _ [] ss = Done ([], ss)
planForeignKeys names sp sz w params (fk :: fks) ss =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  let (mine, rest) = splitSeeks {xs = fk.probe.demands} ss in
=======
  let (mine, rest) = splitSeeks {xs = fk.probe.query.demands} ss in
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  let (mine, rest) = splitSeeks {xs = fk.probe.query.demands} ss in
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  let (mine, rest) = splitSeeks {xs = fk.probe.query.demands} ss in
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  andThen (planProbeStmt names sp sz w params AsPlanned fk.probe mine) $ \st =>
  andThen (nativeCheck names sp fk.inclusion st) $ \nc =>
  mapOutcome (\(ncs, left) => (nc :: ncs, left)) (planForeignKeys names sp sz w params fks rest)

-- The insert's replay probe runs after it. A put's duplicate probe runs before it.
planConflict : {cs : CheckedSchema} -> {ixp : IndexPlan cs} -> IndexNames ixp.indexes -> (Spelling (rosterOf (envOf cs))) -> SizeEnv -> (WriteIR (rosterOf (envOf cs)))
            -> (params : List (StmtParam (rosterOf (envOf cs)))) -> QualName -> (c : (ConflictReady {r = rosterOf (envOf cs)} cs)) -> {ws : List (SeekDemand cs)}
            -> Seeks ixp (conflictDemands c ws) -> Outcome (ConflictRead {r = rosterOf (envOf cs)} ixp (length params), Seeks ixp ws)
planConflict _ _ _ _ _ _ KeyAlone ss = Done (IdenticalByKey, ss)
planConflict names sp sz w params target (ReplayProbe p) ss =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  let (mine, rest) = splitSeeks {xs = p.demands} ss
=======
  let (mine, rest) = splitSeeks {xs = p.query.demands} ss
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  let (mine, rest) = splitSeeks {xs = p.query.demands} ss
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  let (mine, rest) = splitSeeks {xs = p.query.demands} ss
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      key = PrimaryKeyOf target in
  andThen (sp.constraintIdent key) $ \name =>
  andThen (planProbeStmt names sp sz w params AsPlanned p mine) $ \st =>
  Done (ReplayIdentical (MkNativeProbe (MkViolation (ViolatesConstraint key) name target) st), rest)
planConflict names sp sz w params target (ReplaceProbe attrs p) ss =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  let (mine, rest) = splitSeeks {xs = p.demands} ss
=======
  let (mine, rest) = splitSeeks {xs = p.query.demands} ss
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  let (mine, rest) = splitSeeks {xs = p.query.demands} ss
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  let (mine, rest) = splitSeeks {xs = p.query.demands} ss
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      key = PrimaryKeyOf target in
  andThen (sp.constraintIdent key) $ \name =>
  -- a duplicate key in the caller's own rows would let one statement replace its row twice: its probe answers each key
  -- more than one submitted row holds
  andThen (planProbeStmt names sp sz w params DuplicateItems p mine) $ \dup =>
  Done (ReplaceByKey (map (catAttribute sp.catalogue) attrs)
          (MkNativeProbe (MkViolation (ViolatesConstraint key) name target) dup), rest)

inputViolation : (Spelling r) -> QualName -> InputRule -> Outcome Violation
inputViolation sp q (SuppliedComputed a) = mapOutcome (\n => MkViolation (ViolatesComputed q a) n q) (sp.computedCheckIdent q a)
inputViolation sp q (TupleRule c) =
  mapOutcome (\n => MkViolation (ViolatesConstraint c) n q) (sp.constraintIdent c)

planInputChecks : {cs : CheckedSchema} -> {ixp : IndexPlan cs} -> IndexNames ixp.indexes -> (Spelling (rosterOf (envOf cs))) -> SizeEnv -> (WriteIR (rosterOf (envOf cs))) -> (params : List (StmtParam (rosterOf (envOf cs)))) -> QualName
              -> (ccs : List (InputCheckReady {r = rosterOf (envOf cs)} cs)) -> {ws : List (SeekDemand cs)} -> Seeks ixp (inputDemands ccs ws)
              -> Outcome (List (InputCheck {r = rosterOf (envOf cs)} ixp (length params)), Seeks ixp ws)
planInputChecks _ _ _ _ _ _ [] ss = Done ([], ss)
planInputChecks names sp sz w params target (cc :: ccs) ss =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  let (mine, rest) = splitSeeks {xs = cc.probe.demands} ss in
=======
  let (mine, rest) = splitSeeks {xs = cc.probe.query.demands} ss in
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  let (mine, rest) = splitSeeks {xs = cc.probe.query.demands} ss in
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  let (mine, rest) = splitSeeks {xs = cc.probe.query.demands} ss in
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  andThen (inputViolation sp target cc.rule) $ \violation =>
  andThen (planProbeStmt names sp sz w params AsPlanned cc.probe mine) $ \st =>
  mapOutcome (\(cs, left) => (MkInputCheck violation st :: cs, left))
    (planInputChecks names sp sz w params target ccs rest)

-- One insert planned: its query planned against the installation's index plan with its own seeks, projected as
-- INSERT INTO <target> (<columns>) <query> ON CONFLICT (<key>) (Plan.Dml); its facts the query's
-- occurrences, the native foreign keys PostgreSQL checks as it writes (each with its probe), and how it meets a stored
-- row of a submitted key.
-- An insert appending to a family planned, before the insert: its owners locked in key order, its new members'
-- positions checked against their owners' counts, then its owners advanced (Plan.Dml's DmlLockOwners, DmlAppendCheck
-- and DmlAdvance), each over its own planned rows: the arrivals' groups, or the new members (the arrivals the member
-- relation does not hold by its key, read after the locks, so a replay advances nothing). One keyed update an owner,
-- each member read once: O(1) work per appended member, whatever its family holds.
planAppend : {cs : CheckedSchema} -> {ixp : IndexPlan cs} -> IndexNames ixp.indexes -> (Spelling (rosterOf (envOf cs))) -> SizeEnv -> (WriteIR (rosterOf (envOf cs))) -> (params : List (StmtParam (rosterOf (envOf cs))))
          -> (change : Nat) -> AdvanceDirection -> (a : (AppendReady {r = rosterOf (envOf cs)} cs)) -> {ws : List (SeekDemand cs)} -> Seeks ixp (appendDemands a ws)
          -> Outcome (List (PlannedStmt {r = rosterOf (envOf cs)} ixp (length params)), Seeks ixp ws)
planAppend _ _ _ _ _ _ _ NoAppend ss = Done ([], ss)
planAppend names sp sz w params change direction (Appends fa groups fresh) ss =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  let (gSeeks, rest1) = splitSeeks {xs = groups.demands} ss
      (fSeeks, rest) = splitSeeks {xs = fresh.demands} rest1
=======
  let (gSeeks, rest1) = splitSeeks {xs = groups.query.demands} ss
      (fSeeks, rest) = splitSeeks {xs = fresh.query.demands} rest1
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  let (gSeeks, rest1) = splitSeeks {xs = groups.query.demands} ss
      (fSeeks, rest) = splitSeeks {xs = fresh.query.demands} rest1
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  let (gSeeks, rest1) = splitSeeks {xs = groups.query.demands} ss
      (fSeeks, rest) = splitSeeks {xs = fresh.query.demands} rest1
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      statement = paramSpelling sp WriterClaims params
      col = catAttribute sp.catalogue . Authored
      owner = catTable sp.catalogue fa.owner
      group = map (\(m, o) => (col m, col o)) fa.group
      count = col (head fa.ends).end in
  case keyIndexIn cs fa.owner ixp.indexes of
    Missing => Internal (MkIce InPlanCatalogue (Missed (LookupMember MIndex (SubjectRelation fa.owner))))
    Found (ix ** member) =>
      let ixName = nameAt names ix member in
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
      andThen (planned w.at (planRel (MkPlanInputs (Val cs) w.path w.scans groups.demands gSeeks (topSizes sz) sp.catalogue (nameAt names) 0 WholeResult emptyMap [] 0 []) groups.term)) $ \gp =>
      andThen (planned w.at (planRel (MkPlanInputs (Val cs) w.path w.scans fresh.demands fSeeks (topSizes sz) sp.catalogue (nameAt names) 0 WholeResult emptyMap [] 0 []) fresh.term)) $ \fp =>
=======
      andThen (planned w.at (planRel (MkPlanInputs (Val cs) w.path noScans groups.query.demands gSeeks (topSizes sz) sp.catalogue (nameAt names) 0 WholeResult emptyMap [] 0 []) (planTerm groups.query))) $ \gp =>
      andThen (planned w.at (planRel (MkPlanInputs (Val cs) w.path noScans fresh.query.demands fSeeks (topSizes sz) sp.catalogue (nameAt names) 0 WholeResult emptyMap [] 0 []) (planTerm fresh.query))) $ \fp =>
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
      andThen (planned w.at (planRel (MkPlanInputs (Val cs) w.path noScans groups.query.demands gSeeks (topSizes sz) sp.catalogue (nameAt names) 0 WholeResult emptyMap [] 0 []) (planTerm groups.query))) $ \gp =>
      andThen (planned w.at (planRel (MkPlanInputs (Val cs) w.path noScans fresh.query.demands fSeeks (topSizes sz) sp.catalogue (nameAt names) 0 WholeResult emptyMap [] 0 []) (planTerm fresh.query))) $ \fp =>
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      andThen (planned w.at (planRel (MkPlanInputs (Val cs) w.path noScans groups.query.demands gSeeks (topSizes sz) sp.catalogue (nameAt names) 0 WholeResult emptyMap [] 0 []) (planTerm groups.query))) $ \gp =>
      andThen (planned w.at (planRel (MkPlanInputs (Val cs) w.path noScans fresh.query.demands fSeeks (topSizes sz) sp.catalogue (nameAt names) 0 WholeResult emptyMap [] 0 []) (planTerm fresh.query))) $ \fp =>
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      andThen (occurrencesOf ixp gp.entry) $ \gOccs =>
      andThen (occurrencesOf ixp fp.entry) $ \fOccs =>
      andThen (sp.constraintIdent (ConstraintDecl fa.sequence)) $ \seqName =>
      let violation = MkViolation (ViolatesConstraint (ConstraintDecl fa.sequence)) seqName fa.member in
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
      andThen (projected (projectDml statement (DmlLockOwners owner (MkOccId gp.nextFree) ix ixName member group count) gp.entry) gOccs) $ \lock =>
      andThen (case fa.positions of
                 CheckPositions p =>
                   mapOutcome (\st => [AppendCheck change violation st])
                     (projected (projectDml statement (DmlAppendCheck owner (MkOccId fp.nextFree) ix ixName member group (col p) count) fp.entry) fOccs)
                 UnpositionedMembers => Done []) $ \checks =>
      mapOutcome (\advance => (AppendRun change lock :: checks ++ [AppendRun change advance], rest))
        (projected (projectDml statement (DmlAdvance owner (MkOccId fp.nextFree) ix ixName member group (map endOf fa.ends) direction) fp.entry) fOccs)
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      andThen (projected (projectDml sp.watched statement (DmlLockOwners owner ix ixName member group count) gp) gOccs) $ \lock =>
      andThen (case fa.positions of
                 CheckPositions p =>
                   mapOutcome (\st => [AppendCheck change violation st])
                     (projected (projectDml sp.watched statement (DmlAppendCheck owner (MkOccId fp.nextFree) ix ixName member group (col p) count) fp) fOccs)
                 UnpositionedMembers => Done []) $ \checks =>
      mapOutcome (\advance => (AppendRun change lock :: checks ++ [AppendRun change advance], rest))
        (projected (projectDml sp.watched statement (DmlAdvance owner ix ixName member group (map endOf fa.ends) direction) fp) fOccs)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  where
    projected : DmlProjection (length params) -> List ((Occurrence {r = rosterOf (envOf cs)}) ixp) -> Outcome (Stmt {r = rosterOf (envOf cs)} ixp (length params))
    projected (DmlProjected s a adv) occs = Done (MkStmt s a adv occs [])
    projected (DmlFailed (TermRefused rs)) _ = Refused rs
    projected (DmlFailed (TermInternal ice)) _ = Internal ice
    projected (DmlFailed _) _ = Internal (MkIce InPlanCatalogue (Rejected PlanNotProjecting (SubjectDecl w.path)))
    endOf : EndSpell -> OwnerEnd
    endOf e = MkOwnerEnd (catAttribute sp.catalogue (Authored e.end)) (case (e.monoid, e.step) of
      (_, StepCounted) => AdvanceCount
      (MonoidMax, StepValued v) => AdvanceMax (catAttribute sp.catalogue (Authored v)) e.identity
      (_, StepValued v) => AdvanceSum (catAttribute sp.catalogue (Authored v)))

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- A hierarchy's growth planned, after its insert: its new members' parents, each advanced past its greatest new member's
-- position (Plan.Dml's DmlGrow), one keyed update a parent over the members' planned rows, in the parents' key order:
-- O(1) work per member, whatever its parent already holds.
planGrowth : {cs : CheckedSchema} -> {ixp : IndexPlan cs} -> IndexNames ixp.indexes -> (Spelling (rosterOf (envOf cs))) -> SizeEnv -> (WriteIR (rosterOf (envOf cs))) -> (params : List (StmtParam (rosterOf (envOf cs))))
          -> (change : Nat) -> (g : (GrowthReady {r = rosterOf (envOf cs)} cs)) -> {ws : List (SeekDemand cs)} -> Seeks ixp (growthDemands g ws)
          -> Outcome (List (PlannedStmt {r = rosterOf (envOf cs)} ixp (length params)), Seeks ixp ws)
planGrowth _ _ _ _ _ _ NoGrowth ss = Done ([], ss)
planGrowth names sp sz w params change (Grows hg members) ss =
  let (mSeeks, rest) = splitSeeks {xs = members.query.demands} ss
      statement = paramSpelling sp WriterClaims params
      col = catAttribute sp.catalogue . Authored
      owner = catTable sp.catalogue hg.relation
      group = map (\(m, o) => (col m, col o)) hg.group in
  case keyIndexIn cs hg.relation ixp.indexes of
    Missing => Internal (MkIce InPlanCatalogue (Missed (LookupMember MIndex (SubjectRelation hg.relation))))
    Found (ix ** member) =>
      andThen (planned w.at (planRel (MkPlanInputs (Val cs) w.path noScans members.query.demands mSeeks (topSizes sz) sp.catalogue (nameAt names) 0 WholeResult emptyMap [] 0 []) (planTerm members.query))) $ \mp =>
      andThen (occurrencesOf ixp mp.entry) $ \occs =>
      case projectDml sp.watched statement (DmlGrow owner ix (nameAt names ix member) member group (col hg.position) (col hg.count)) mp of
        DmlProjected s a adv => Done ([AppendRun change (MkStmt s a adv occs [])], rest)
        DmlFailed (TermRefused rs) => Refused rs
        DmlFailed (TermInternal ice) => Internal ice
        DmlFailed _ => Internal (MkIce InPlanCatalogue (Rejected PlanNotProjecting (SubjectDecl w.path)))

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
planInsert : {cs : CheckedSchema} -> {ixp : IndexPlan cs} -> IndexNames ixp.indexes -> (Spelling (rosterOf (envOf cs))) -> SizeEnv -> (WriteIR (rosterOf (envOf cs)))
          -> (params : List (StmtParam (rosterOf (envOf cs)))) -> (ir : (InsertReady {r = rosterOf (envOf cs)} cs)) -> {ws : List (SeekDemand cs)} -> Seeks ixp (oneInsertDemands ir ws)
          -> Outcome (List (PlannedStmt {r = rosterOf (envOf cs)} ixp (length params)), Seeks ixp ws)
planInsert names sp sz w params ir ss =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  let (seeks, afterQuery) = splitSeeks {xs = ir.demands} ss
      statement = paramSpelling sp WriterClaims params
      inputs = MkPlanInputs (Val cs) w.path w.scans ir.demands seeks (topSizes sz)
                 sp.catalogue (nameAt names) 0 WholeResult emptyMap [] 0 [] in
  andThen (planned w.at (planRel inputs ir.term)) $ \pr =>
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  let (seeks, afterQuery) = splitSeeks {xs = ir.query.demands} ss
      statement = paramSpelling sp WriterClaims params
      inputs = MkPlanInputs (Val cs) w.path noScans ir.query.demands seeks (topSizes sz)
                 sp.catalogue (nameAt names) 0 WholeResult emptyMap [] 0 [] in
  andThen (planned w.at (planRel inputs (planTerm ir.query))) $ \pr =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  andThen (columnsOf ir.written.attributes) $ \cols =>
  andThen (occurrencesOf ixp pr.entry) $ \occs =>
  andThen (planForeignKeys names sp sz w params ir.foreignKeys afterQuery) $ \(checks, afterKeys) =>
  andThen (planConflict names sp sz w params ir.target ir.conflict afterKeys) $ \(conflict, afterConflict) =>
  andThen (planInputChecks names sp sz w params ir.target ir.inputChecks afterConflict) $ \(inputChecks, afterChecks) =>
  andThen (planAppend names sp sz w params ir.change Appending ir.append afterChecks) $ \(appends, rest) =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
  andThen (planGrowth names sp sz w params ir.change ir.growth rest) $ \(grows, afterGrowth) =>
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  andThen (planGrowth names sp sz w params ir.change ir.growth rest) $ \(grows, afterGrowth) =>
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  andThen (planGrowth names sp sz w params ir.change ir.growth rest) $ \(grows, afterGrowth) =>
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  andThen (keyIdents ir.head ir.keyColumns) $ \keys =>
  let onKey = case conflict of
        ReplaceByKey attrs _ => ReplaceConflict keys attrs
        _ => SkipConflict keys in
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  case projectDml statement (DmlInsert (catTable sp.catalogue ir.target) (MkOccId pr.nextFree) cols onKey (returned (MkOccId pr.nextFree)) (shapeOf cols ir.arity)) pr.entry of
=======
  case projectDml sp.watched statement (DmlInsert (catTable sp.catalogue ir.target) cols onKey (map (\c => (c, c)) returned) (shapeOf cols ir.arity)) pr of
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  case projectDml sp.watched statement (DmlInsert (catTable sp.catalogue ir.target) cols onKey (map (\c => (c, c)) returned) (shapeOf cols ir.arity)) pr of
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  case projectDml sp.watched statement (DmlInsert (catTable sp.catalogue ir.target) cols onKey (map (\c => (c, c)) returned) (shapeOf cols ir.arity)) pr of
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    DmlFailed (TermRefused rs) => Refused rs
    DmlFailed (TermInternal ice) => Internal ice
    DmlFailed _ => Internal (MkIce InPlanCatalogue (Rejected PlanNotProjecting (SubjectDecl w.path)))
    DmlProjected stmt advice adv =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
      Done (appends ++ [ChangeStmt ir.change (InsertRows (arityOf keys ir.arity) OnPrimaryKey conflict inputChecks)
                         (MkStmt stmt advice adv occs ir.fact.binds) checks], rest)
=======
      Done (appends ++ [ChangeStmt ir.change (InsertRows (arityOf keys ir.arity) OnPrimaryKey conflict inputChecks returned)
                         (MkStmt stmt advice adv occs ir.fact.binds) checks] ++ grows, afterGrowth)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
  where
    -- the rows it adds, returned where a read-back reads them (`added R`: the write binds AddedColumn parameters of
    -- its relation): every column of the relation's heading, in its order, as the function captures them (a skipped
    -- conflict's row, and a put's identical replay, are no row it adds, and no row RETURNING answers)
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
    returned : OccId -> RowsReturning (length params)
    returned occ =
      if any (\p => case p of { AddedColumn q _ => q == ir.target; _ => False }) params
        then case map (\a => let c = catAttribute sp.catalogue a.attributeName in SelectExpr (ECol (aliasIdent occ) c) (Labelled c)) ir.head.attributes of
               (i :: is) => ReturningRows (i ::: is)
               [] => NoRowsReturned
        else NoRowsReturned
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      Done (appends ++ [ChangeStmt ir.change (InsertRows (arityOf keys ir.arity) OnPrimaryKey conflict inputChecks returned)
                         (MkStmt stmt advice adv occs ir.fact.binds) checks] ++ grows, afterGrowth)
  where
    -- the columns of the target the write binds AddedColumn parameters of, in their order
    addedOf : List (StmtParam (rosterOf (envOf cs))) -> List (Attribute (rosterOf (envOf cs)))
    addedOf [] = []
    addedOf (AddedColumn q a :: rest) = if q == ir.target then a :: addedOf rest else addedOf rest
    addedOf (_ :: rest) = addedOf rest
    -- the rows it adds, returned where the write binds AddedColumn parameters of its relation (`added R`, every column
    -- of the relation's heading, which a read-back reads; a founding member's lead, which Lower.Founding founds the keys
    -- of): those columns, in the parameters' order, as the function captures them (a skipped conflict's row, and a
    -- put's identical replay, are no row it adds, and no row RETURNING answers)
    returned : List SqlIdent
    returned = map (\a => catAttribute sp.catalogue a.attributeName) (addedOf params)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    returned : List SqlIdent
    returned =
      if any (\p => case p of { AddedColumn q _ => q == ir.target; _ => False }) params
        then map (\a => catAttribute sp.catalogue a.attributeName) ir.head.attributes
        else []
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    keyIdents : (Heading (rosterOf (envOf cs))) -> List Nat -> Outcome (List1 SqlIdent)
    keyIdents h ks = case everyFound (\k => mapLookup (\a => catAttribute sp.catalogue a.attributeName) (indexList k h.attributes)) ks of
      Found (k :: more) => Done (k ::: more)
      _ => Internal (MkIce InPlanCatalogue (PastItsEnd MKey (SubjectRelation ir.target)))
    -- the statement's arity: one row, or a batch in its key's order
    arityOf : List1 SqlIdent -> (InsertArity (rosterOf (envOf cs))) -> WriteArity
    arityOf _ OneRowInsert = OneRowWritten
    arityOf keys (BatchInsert _) = InKeyOrder keys
    -- a spelled order's terms over the SELECT's items, given in the written columns' order: a written key column its
    -- item, a computed one its term over the items (each written column by its item)
    spelledOrder : List1 SqlIdent -> List1 (KeySpelling (rosterOf (envOf cs))) -> List1 (SqlExpr (length params) NotNull) -> Either ProjectionFault (List1 (SqlExpr (length params) NotNull))
    spelledOrder cols (k ::: ks) items = case (keyTerm k, traverseKeys ks) of
        (Right e, Right es) => Right (e ::: es)
        (Left why, _) => Left why
        (_, Left why) => Left why
      where
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
        itemOf : SqlIdent -> SqlExpr (length params) NotNull
        itemOf n = case lookupAssoc n (zip (forget cols) (forget items)) of
          Found e => e
          Missing => EUnqualCol n
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
        -- a stored column the term reads: one of the written columns (a computed key reads only what the insert
        -- writes), so one written by none is the engine's own error, never a guessed spelling
        itemOf : SqlIdent -> Outcome (SqlExpr (length params) NotNull)
        itemOf n = case lookupAssoc n (zip (forget cols) (forget items)) of
          Found e => Done e
          Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn (SubjectRelation ir.target)))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
        keyTerm : (KeySpelling (rosterOf (envOf cs))) -> Either ProjectionFault (SqlExpr (length params) NotNull)
        keyTerm (WrittenKey p) = case indexList p (forget items) of
          Found e => Right e
          Missing => Left (WrittenKeyPast p)
        keyTerm (ComputedKey spell') = case spell'.spellOver sp.catalogue itemOf of
          Done e => Right e
          Refused rs => Left (TermRefused rs)
          Internal ice => Left (TermInternal ice)
        traverseKeys : List (KeySpelling (rosterOf (envOf cs))) -> Either ProjectionFault (List (SqlExpr (length params) NotNull))
        traverseKeys [] = Right []
        traverseKeys (x :: xs) = case (keyTerm x, traverseKeys xs) of
          (Right e, Right es) => Right (e :: es)
          (Left why, _) => Left why
          (_, Left why) => Left why
    -- the SELECT's shape: as planned for one row or a query that orders itself, else ordered by its spelled key terms
    shapeOf : List1 SqlIdent -> (InsertArity (rosterOf (envOf cs))) -> SelectShape (length params)
    shapeOf _ OneRowInsert = AsPlanned
    shapeOf _ (BatchInsert QueryOrdered) = AsPlanned
    shapeOf cols (BatchInsert (SpelledOrder ks)) = OrderedByItems (spelledOrder cols ks)

    columnsOf : List (Attribute (rosterOf (envOf cs))) -> Outcome (List1 SqlIdent)
    columnsOf [] = Internal (MkIce InPlanCatalogue (WasEmpty (EmptyOf MColumn) (SubjectRelation ir.target)))
    columnsOf (a :: as) = Done (catAttribute sp.catalogue a.attributeName ::: map (\b => catAttribute sp.catalogue b.attributeName) as)

-- An update or delete by key planned as ONE statement, one snapshot (Plan.Dml's DmlKeyed prints it and its advice):
-- its input rows in their key's order, the change reaching each stored row by the relation's key index, and the
-- submitted keys no stored row held or submitted twice, its rows (the lowering refuses the call on any). The target's
-- alias is the statement's next free number.
planKeyed : {cs : CheckedSchema} -> {ixp : IndexPlan cs} -> IndexNames ixp.indexes -> (Spelling (rosterOf (envOf cs))) -> SizeEnv -> (WriteIR (rosterOf (envOf cs))) -> (params : List (StmtParam (rosterOf (envOf cs))))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
         -> (kr : (KeyedReady {r = rosterOf (envOf cs)} cs)) -> {ws : List (SeekDemand cs)} -> Seeks ixp (kr.demands ++ appendDemands kr.remove ws)
         -> Outcome (List (PlannedStmt {r = rosterOf (envOf cs)} ixp (length params)), Seeks ixp ws)
planKeyed names sp sz w params kr ss =
  let (seeks, afterKeyed) = splitSeeks {xs = kr.demands} ss
      statement = paramSpelling sp WriterClaims params
      inputs = MkPlanInputs (Val cs) w.path w.scans kr.demands seeks (topSizes sz)
                 sp.catalogue (nameAt names) 0 WholeResult emptyMap [] 0 [] in
  andThen (planned w.at (planRel inputs kr.term)) $ \pr =>
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
         -> (kr : (KeyedReady {r = rosterOf (envOf cs)} cs)) -> {ws : List (SeekDemand cs)} -> Seeks ixp (kr.query.demands ++ appendDemands kr.remove ws)
         -> Outcome (List (PlannedStmt {r = rosterOf (envOf cs)} ixp (length params)), Seeks ixp ws)
planKeyed names sp sz w params kr ss =
  let (seeks, afterKeyed) = splitSeeks {xs = kr.query.demands} ss
      statement = paramSpelling sp WriterClaims params
      inputs = MkPlanInputs (Val cs) w.path noScans kr.query.demands seeks (topSizes sz)
                 sp.catalogue (nameAt names) 0 WholeResult emptyMap [] 0 [] in
  andThen (planned w.at (planRel inputs (planTerm kr.query))) $ \pr =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  andThen (occurrencesOf ixp pr.entry) $ \occs =>
  andThen (planAppend names sp sz w params kr.change Removing kr.remove afterKeyed) $ \(removes, rest) =>
  case keyIndexIn cs kr.target ixp.indexes of
    Missing => Internal (MkIce InPlanCatalogue (Missed (LookupMember MIndex (SubjectRelation kr.target))))
    Found (ix ** member) =>
      let col = \n => catAttribute sp.catalogue n
          change = case kr.kind of
            SetColumns sets => SetKeyed (map col sets)
            DeleteRows => DeleteKeyed
            DeleteUnderRows => DeleteUnderKeyed
          keyRef = PrimaryKeyOf kr.target in
      andThen (sp.constraintIdent keyRef) $ \keyName =>
      let violation = MkViolation (ViolatesConstraint keyRef) keyName kr.target
          refusals = MkKeyedRefusals violation violation
          arity = if kr.fact.oneRow then OneRowWritten else InKeyOrder (map col kr.key)
          access = case kr.kind of
            SetColumns _ => UpdateByKey arity NonKeyColumns refusals
            DeleteRows => DeleteByKey arity refusals
            DeleteUnderRows => DeleteByKey arity refusals in
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
      case projectDml statement (DmlKeyed (catTable sp.catalogue kr.target) (MkOccId pr.nextFree) ix (nameAt names ix member)
                                          member (map col kr.key) change) pr.entry of
=======
      case projectDml sp.watched statement (DmlKeyed (catTable sp.catalogue kr.target) ix (nameAt names ix member)
                                          member (map col kr.key) change) pr of
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
      case projectDml sp.watched statement (DmlKeyed (catTable sp.catalogue kr.target) ix (nameAt names ix member)
                                          member (map col kr.key) change) pr of
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      case projectDml sp.watched statement (DmlKeyed (catTable sp.catalogue kr.target) ix (nameAt names ix member)
                                          member (map col kr.key) change) pr of
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
        DmlProjected stmt advice adv => Done (removes ++ [ChangeStmt kr.change access (MkStmt stmt advice adv occs kr.fact.binds) []], rest)
        DmlFailed (TermRefused rs) => Refused rs
        DmlFailed (TermInternal ice) => Internal ice
        DmlFailed _ => Internal (MkIce InPlanCatalogue (Rejected PlanNotProjecting (SubjectDecl w.path)))

planInserts : {cs : CheckedSchema} -> {ixp : IndexPlan cs} -> IndexNames ixp.indexes -> (Spelling (rosterOf (envOf cs))) -> SizeEnv -> (WriteIR (rosterOf (envOf cs)))
           -> (params : List (StmtParam (rosterOf (envOf cs)))) -> (irs : List (ChangeReady {r = rosterOf (envOf cs)} cs)) -> {ws : List (SeekDemand cs)}
           -> Seeks ixp (insertDemands irs ws) -> Outcome (List (PlannedStmt {r = rosterOf (envOf cs)} ixp (length params)), Seeks ixp ws)
planInserts _ _ _ _ _ [] ss = Done ([], ss)
planInserts names sp sz w params (InsertChange ir :: irs) ss =
  andThen (planInsert names sp sz w params ir ss) $ \(st, rest) =>
  mapOutcome (\(sts, left) => (st ++ sts, left)) (planInserts names sp sz w params irs rest)
planInserts names sp sz w params (KeyedChange kr :: irs) ss =
  andThen (planKeyed names sp sz w params kr ss) $ \(st, rest) =>
  mapOutcome (\(sts, left) => (st ++ sts, left)) (planInserts names sp sz w params irs rest)

-- The spelled column at a position of a heading; a position past it is the planner's error at the write.
spelledAt : CatalogRender r -> DeclPath -> Heading r -> Nat -> Outcome SqlIdent
spelledAt cr path h i = case indexList i (attributes h) of
  Found a => Done (catAttribute cr a.attributeName)
  Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn (SubjectDecl path)))

-- Each element's answer, the first refusal or internal error of any: a nonempty list's are nonempty.
gather1 : (a -> Outcome b) -> NonEmpty a -> Outcome (List1 b)
gather1 f (MkNonEmpty x xs) = andThen (f x) (\y => mapOutcome (y :::) (gatherAll f xs))

-- A seek's shape as its occurrence states it: a key's index inside the equality, one row; else a prefix.
seekShapeOf : PlannedSeek {s} plan d -> SeekShape
seekShapeOf sk = case serving sk of
  KeyPrefix => KeySeek
  ExactPrefix => PrefixSeek

-- The share-mode row lock of a parent lock, and the occurrence lock it is.
rowShareOf : ParentLock -> SharedRowLock
rowShareOf KeyShareLock = KeyShareRows
rowShareOf ShareLock = ShareRows

lockModeOf : ParentLock -> LockMode
lockModeOf KeyShareLock = KeyShare
lockModeOf ShareLock = Share

-- The locking probe's statement: its rows planned (q_s), the parent sought by the planned pair seek `psk` and locked in
-- its key order, answering what `answers` states at the parent's occurrence.
lockingStmt : {cs : CheckedSchema} -> {ixp : IndexPlan cs} -> IndexNames ixp.indexes -> (Spelling (rosterOf (envOf cs))) -> SizeEnv -> (WriteIR (rosterOf (envOf cs)))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
           -> (params : List (StmtParam (rosterOf (envOf cs)))) -> (p : (ProbeReady {r = rosterOf (envOf cs)} cs)) -> Seeks ixp p.demands
=======
           -> (params : List (StmtParam (rosterOf (envOf cs)))) -> (p : (ProbeReady {r = rosterOf (envOf cs)} cs)) -> Seeks ixp p.query.demands
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
           -> (params : List (StmtParam (rosterOf (envOf cs)))) -> (p : (ProbeReady {r = rosterOf (envOf cs)} cs)) -> Seeks ixp p.query.demands
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
           -> (params : List (StmtParam (rosterOf (envOf cs)))) -> (p : (ProbeReady {r = rosterOf (envOf cs)} cs)) -> Seeks ixp p.query.demands
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
           -> (parent : Decl (envOf cs) KRelation) -> NonEmpty (Nat, Nat) -> ParentLock -> {d : SeekDemand cs} -> PlannedSeek ixp d
           -> (OccId -> Outcome (ProbeAnswers ixp, List ((Occurrence {r = rosterOf (envOf cs)}) ixp)))
           -> Outcome (Stmt {r = rosterOf (envOf cs)} ixp (length params))
lockingStmt names sp sz w params p mine parent pairs share psk answers =
  let statement = paramSpelling sp WriterClaims params
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
      inputs = MkPlanInputs (Val cs) w.path w.scans p.demands mine (topSizes sz) sp.catalogue (nameAt names) 0 WholeResult emptyMap [] 0 []
=======
      inputs = MkPlanInputs (Val cs) w.path noScans p.query.demands mine (topSizes sz) sp.catalogue (nameAt names) 0 WholeResult emptyMap [] 0 []
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
      inputs = MkPlanInputs (Val cs) w.path noScans p.query.demands mine (topSizes sz) sp.catalogue (nameAt names) 0 WholeResult emptyMap [] 0 []
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      inputs = MkPlanInputs (Val cs) w.path noScans p.query.demands mine (topSizes sz) sp.catalogue (nameAt names) 0 WholeResult emptyMap [] 0 []
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      ph = heading (envOf cs) parent
      parentName = declName (envOf cs) parent
      table = catTable sp.catalogue parentName
      pname = nameAt names (seekIndex psk) (seekMember psk) in
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  andThen (planned w.at (planRel inputs p.term)) $ \pr =>
=======
  andThen (planned w.at (planRel inputs (planTerm p.query))) $ \pr =>
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  andThen (planned w.at (planRel inputs (planTerm p.query))) $ \pr =>
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  andThen (planned w.at (planRel inputs (planTerm p.query))) $ \pr =>
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  andThen (occurrencesOf ixp pr.entry) $ \occs =>
  andThen (gather1 (\(v, q) => andThen (spelledAt sp.catalogue w.path p.head v) (\vi => mapOutcome (\qi => (vi, qi)) (spelledAt sp.catalogue w.path ph q))) pairs) $ \pairIdents =>
  andThen (gather1 (spelledAt sp.catalogue w.path ph) (primaryKeyOf cs parent)) $ \parentKey =>
  let occ = MkOccId pr.nextFree in
  andThen (answers occ) $ \(ans, answerOccs) =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  case projectDml statement (DmlLockingProbe table occ (seekIndex psk) pname (seekMember psk) pairIdents parentKey (rowShareOf share) ans) pr.entry of
=======
  case projectDml sp.watched statement (DmlLockingProbe table occ (seekIndex psk) pname (seekMember psk) pairIdents parentKey (rowShareOf share) ans) pr of
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  case projectDml sp.watched statement (DmlLockingProbe table occ (seekIndex psk) pname (seekMember psk) pairIdents parentKey (rowShareOf share) ans) pr of
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  case projectDml sp.watched statement (DmlLockingProbe table occ (seekIndex psk) pname (seekMember psk) pairIdents parentKey (rowShareOf share) ans) pr of
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    DmlProjected st advice adv =>
      Done (MkStmt st advice adv (occs ++ MkOccurrence occ (OwnRelation parentName table) (IndexSeek (seekIndex psk) (seekMember psk) pname (seekShapeOf psk)) (lockModeOf share) [] :: answerOccs) [])
    DmlFailed (TermRefused rs) => Refused rs
    DmlFailed (TermInternal ice) => Internal ice
    DmlFailed _ => Internal (MkIce InPlanCatalogue (Rejected PlanNotProjecting (SubjectDecl w.path)))

-- A probe's statement by how it reads its parent: plainly, its term's plan; locking, its rows' plan (q_s) under the lock
-- of the parent rows at their values (Plan.Dml's DmlLockingProbe), the parent sought by its pair seek and locked in its
-- key order, a child's rows by theirs. The statement's facts: its rows' plan's occurrences, the parent's (locked in the
-- check's mode) and the child's.
planLocked : {cs : CheckedSchema} -> {ixp : IndexPlan cs} -> IndexNames ixp.indexes -> (Spelling (rosterOf (envOf cs))) -> SizeEnv -> (WriteIR (rosterOf (envOf cs)))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
          -> (params : List (StmtParam (rosterOf (envOf cs)))) -> (p : (ProbeReady {r = rosterOf (envOf cs)} cs)) -> Seeks ixp p.demands
          -> (rd : ProbeRead cs) -> Seeks ixp (readDemands rd) -> Outcome (Stmt {r = rosterOf (envOf cs)} ixp (length params))
planLocked names sp sz w params p mine ReadsPlainly _ =
  planProbeStmt names sp sz w params AsPlanned (MkProbeTerm p.head p.term p.demands) mine
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
          -> (params : List (StmtParam (rosterOf (envOf cs)))) -> (p : (ProbeReady {r = rosterOf (envOf cs)} cs)) -> Seeks ixp p.query.demands
          -> (rd : ProbeRead cs) -> Seeks ixp (readDemands rd) -> Outcome (Stmt {r = rosterOf (envOf cs)} ixp (length params))
planLocked names sp sz w params p mine ReadsPlainly _ =
  planProbeStmt names sp sz w params AsPlanned (MkProbeTerm p.head p.query) mine
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
planLocked names sp sz w params p mine (LocksParents parent _ pairs share (ArrivalsAnswer key)) (psk :: _) =
  andThen (gather1 (spelledAt sp.catalogue w.path p.head) key) $ \keyIdents =>
  lockingStmt names sp sz w params p mine parent pairs share psk (\_ => Done (ArrivingRows keyIdents, []))
planLocked names sp sz w params p mine (LocksParents parent _ pairs share (ChildrenAnswer child _ cpairs)) (psk :: csk :: _) =
  let ch = heading (envOf cs) child
      childName = declName (envOf cs) child
      cname = nameAt names (seekIndex csk) (seekMember csk) in
  andThen (gather1 (\(v, c) => andThen (spelledAt sp.catalogue w.path p.head v) (\vi => mapOutcome (\ci => (vi, ci)) (spelledAt sp.catalogue w.path ch c))) cpairs) $ \cpairIdents =>
  andThen (gather1 (spelledAt sp.catalogue w.path ch) (ascending (primaryKeyOf cs child))) $ \keyIdents =>
  lockingStmt names sp sz w params p mine parent pairs share psk (\occ =>
    Done (ChildrenAt (catTable sp.catalogue childName) (seekIndex csk) cname (seekMember csk) cpairIdents keyIdents,
          [MkOccurrence (MkOccId (occ.occNumber + 7)) (OwnRelation childName (catTable sp.catalogue childName))
             (IndexSeek (seekIndex csk) (seekMember csk) cname (seekShapeOf csk)) Unlocked []]))

-- One commit-time probe planned against the installation's index plan with its own seeks: a plain probe's statement the
-- arrivals no parent holds (SELECT, the antijoin a NOT EXISTS over the parent's planned seek), its facts the plan's
-- occurrences (the parent's seek unlocked); a locking probe's its rows' plan under the lock of the parent rows they
-- rest on (planLocked); each binding the write's parameters as its insert does, with the violation a returned row is a
-- counterexample of.
planProbe : {cs : CheckedSchema} -> {ixp : IndexPlan cs} -> IndexNames ixp.indexes -> (Spelling (rosterOf (envOf cs))) -> SizeEnv -> (WriteIR (rosterOf (envOf cs)))
         -> (params : List (StmtParam (rosterOf (envOf cs)))) -> (p : (ProbeReady {r = rosterOf (envOf cs)} cs)) -> Seeks ixp (probeReadyDemands p) -> Outcome (PlannedProbe {r = rosterOf (envOf cs)} ixp (length params))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
planProbe names sp sz w params (MkProbeReady inc child hd tm ds rd) seeks =
  let (mine, locks) = splitSeeks {xs = ds} seeks in
  andThen (sp.constraintIdent inc) $ \name =>
  mapOutcome (MkPlannedProbe (MkViolation (ViolatesConstraint inc) name child))
    (planLocked names sp sz w params (MkProbeReady inc child hd tm ds rd) mine rd locks)
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
planProbe names sp sz w params (MkProbeReady inc child hd q rd) seeks =
  let (mine, locks) = splitSeeks {xs = q.demands} seeks in
  andThen (sp.constraintIdent inc) $ \name =>
  mapOutcome (MkPlannedProbe (MkViolation (ViolatesConstraint inc) name child))
    (planLocked names sp sz w params (MkProbeReady inc child hd q rd) mine rd locks)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

planProbes : {cs : CheckedSchema} -> {ixp : IndexPlan cs} -> IndexNames ixp.indexes -> (Spelling (rosterOf (envOf cs))) -> SizeEnv -> (WriteIR (rosterOf (envOf cs)))
          -> (params : List (StmtParam (rosterOf (envOf cs)))) -> (ps : List (ProbeReady {r = rosterOf (envOf cs)} cs)) -> {ws : List (SeekDemand cs)}
          -> Seeks ixp (probeDemands ps ws) -> Outcome (List (PlannedProbe {r = rosterOf (envOf cs)} ixp (length params)), Seeks ixp ws)
planProbes _ _ _ _ _ [] ss = Done ([], ss)
planProbes names sp sz w params (p :: ps) ss =
  let (mine, rest) = splitSeeks {xs = probeReadyDemands p} ss in
  andThen (planProbe names sp sz w params p mine) $ \st =>
  mapOutcome (\(sts, left) => (st :: sts, left)) (planProbes names sp sz w params ps rest)

-- Each split read planned, in change order: one SELECT of its stored rows, projecting its heading.
planSplits : {cs : CheckedSchema} -> {ixp : IndexPlan cs} -> IndexNames ixp.indexes -> (Spelling (rosterOf (envOf cs))) -> SizeEnv -> (WriteIR (rosterOf (envOf cs))) -> (params : List (StmtParam (rosterOf (envOf cs))))
          -> (ss : List (SplitReady {r = rosterOf (envOf cs)} cs)) -> {ws : List (SeekDemand cs)}
          -> Seeks ixp (splitDemands ss ws) -> Outcome (List (SplitRead {r = rosterOf (envOf cs)} ixp (length params)), Seeks ixp ws)
planSplits _ _ _ _ _ [] ss = Done ([], ss)
planSplits names sp sz w params (s :: rest) seeks =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  let (mine, others) = splitSeeks {xs = s.read.demands} seeks in
=======
  let (mine, others) = splitSeeks {xs = s.read.query.demands} seeks in
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  let (mine, others) = splitSeeks {xs = s.read.query.demands} seeks in
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  let (mine, others) = splitSeeks {xs = s.read.query.demands} seeks in
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  andThen (planProbeStmt names sp sz w params AsPlanned s.read mine) $ \st =>
  mapOutcome (\(rs, left) => (MkSplitRead s.feeds s.read.head st :: rs, left)) (planSplits names sp sz w params rest others)

-- One read-back planned against the installation's index plan with its own seeks: a SELECT the write function runs
-- after its last statement, under the writer side's claims (the caller's, which the function copied), binding the
-- write's statement parameters (its call's, its split reads' and its added tuples' arrays), its facts the plan's
-- occurrences.
planReadBack : {cs : CheckedSchema} -> {ixp : IndexPlan cs} -> IndexNames ixp.indexes -> (Spelling (rosterOf (envOf cs))) -> (WriteIR (rosterOf (envOf cs)))
            -> (params : List (StmtParam (rosterOf (envOf cs)))) -> (rb : (ReadBackReady {r = rosterOf (envOf cs)} cs))
            -> Seeks ixp rb.demands -> Outcome (PlannedReadBack {r = rosterOf (envOf cs)} ixp (length params))
planReadBack names sp w params rb seeks =
  let statement = paramSpelling sp WriterClaims params
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
      inputs = MkPlanInputs (Val cs) w.path w.scans rb.demands seeks (topSizes rb.sizes) sp.catalogue (nameAt names) 0 WholeResult emptyMap [] 0 [] in
=======
      inputs = MkPlanInputs (Val cs) w.path noScans rb.demands seeks (topSizes rb.sizes) sp.catalogue (nameAt names) 0 WholeResult emptyMap [] 0 [] in
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
      inputs = MkPlanInputs (Val cs) w.path noScans rb.demands seeks (topSizes rb.sizes) sp.catalogue (nameAt names) 0 WholeResult emptyMap [] 0 [] in
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      inputs = MkPlanInputs (Val cs) w.path noScans rb.demands seeks (topSizes rb.sizes) sp.catalogue (nameAt names) 0 WholeResult emptyMap [] 0 [] in
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  andThen (planned w.at (planRel inputs rb.term)) $ \pr =>
  andThen (occurrencesOf ixp pr.entry) $ \occs =>
  mapOutcome (\p => MkPlannedReadBack rb.name rb.head p.statement p.advice p.advised occs) (projected w.at statement AsPlanned pr.entry)

planReadBacks : {cs : CheckedSchema} -> {ixp : IndexPlan cs} -> IndexNames ixp.indexes -> (Spelling (rosterOf (envOf cs))) -> (WriteIR (rosterOf (envOf cs)))
             -> (params : List (StmtParam (rosterOf (envOf cs))))
             -> (rbs : List (ReadBackReady {r = rosterOf (envOf cs)} cs)) -> {ws : List (SeekDemand cs)}
             -> Seeks ixp (readBackDemands rbs ws) -> Outcome (List (PlannedReadBack {r = rosterOf (envOf cs)} ixp (length params)), Seeks ixp ws)
planReadBacks _ _ _ _ [] ss = Done ([], ss)
planReadBacks names sp w params (rb :: rbs) ss =
  let (mine, rest) = splitSeeks {xs = rb.demands} ss in
  andThen (planReadBack names sp w params rb mine) $ \b =>
  mapOutcome (\(bs, left) => (b :: bs, left)) (planReadBacks names sp w params rbs rest)

||| Where a statement is planned: the program or relation asking (its demands' origin), the relations it declares read
||| whole, and its node.
record PlanSite where
  constructor MkPlanSite
  path : DeclPath
  scans : DeclaredScans
  at : JsonPath

-- A statement's rows planned with its own seeks, and their occurrences.
rowsPlanned : {cs : CheckedSchema} -> {ixp : IndexPlan cs} -> {0 h : Heading (rosterOf (envOf cs))} -> IndexNames ixp.indexes -> Spelling (rosterOf (envOf cs)) -> SizeEnv -> PlanSite
           -> (ds : List (SeekDemand cs)) -> Seeks ixp ds -> Rel {r = rosterOf (envOf cs)} [] [] h
           -> Outcome (PlannedRel {r = rosterOf (envOf cs)} ixp h, List (Occurrence {r = rosterOf (envOf cs)} ixp))
rowsPlanned names sp sz site ds seeks rows =
  let inputs = MkPlanInputs (Val cs) site.path site.scans ds seeks (topSizes sz) sp.catalogue (nameAt names) 0 WholeResult emptyMap [] 0 [] in
  andThen (planned site.at (planRel inputs rows)) $ \pr =>
  mapOutcome (\occs => (pr, occs)) (occurrencesOf ixp pr.entry)

-- The data-changing statement a statement's rows' plan feeds, with that plan's advice.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
dmlStmt : {0 cs : CheckedSchema} -> {ixp : IndexPlan cs} -> {0 ar : Nat} -> {0 h : Heading (rosterOf (envOf cs))} -> DeclPath -> StatementSpelling (rosterOf (envOf cs)) ar
       -> List (Occurrence {r = rosterOf (envOf cs)} ixp) -> PlanEntry {r = rosterOf (envOf cs)} ixp h -> DmlShape ixp ar
       -> Outcome (Stmt {r = rosterOf (envOf cs)} ixp ar)
dmlStmt path statement occs entry shape = case projectDml statement shape entry of
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
dmlStmt : {0 cs : CheckedSchema} -> {ixp : IndexPlan cs} -> {0 ar : Nat} -> {0 h : Heading (rosterOf (envOf cs))} -> DeclPath -> Watched -> StatementSpelling (rosterOf (envOf cs)) ar
       -> List (Occurrence {r = rosterOf (envOf cs)} ixp) -> PlannedRel {r = rosterOf (envOf cs)} ixp h -> DmlShape ixp ar
       -> Outcome (Stmt {r = rosterOf (envOf cs)} ixp ar)
dmlStmt path watched statement occs planned shape = case projectDml watched statement shape planned of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  DmlProjected stmt advice adv => Done (MkStmt stmt advice adv occs [])
  DmlFailed (TermRefused rs) => Refused rs
  DmlFailed (TermInternal ice) => Internal ice
  DmlFailed _ => Internal (MkIce InPlanCatalogue (Rejected PlanNotProjecting (SubjectDecl path)))

-- One statement of a stored relation's kernel planned against the installation's index plan with its own seeks: its
-- rows' query planned as any probe's, fed to the DELETE, UPDATE or INSERT of the stored table (Plan.Dml), the UPDATE's
-- and DELETE's target reached by the planned seek of its primary key (their SeekProof), an UPDATE setting only a row
-- that differs (record_image_ne, as a put's).
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
planKernel : {cs : CheckedSchema} -> {ixp : IndexPlan cs} -> IndexNames ixp.indexes -> (Spelling (rosterOf (envOf cs))) -> SizeEnv -> PlanSite
          -> (params : List (StmtParam (rosterOf (envOf cs)))) -> (k : KernelReady {r = rosterOf (envOf cs)} cs) -> {ws : List (SeekDemand cs)}
          -> Seeks ixp (kernelDemands k ++ ws) -> Outcome ((KernelStatement, Stmt {r = rosterOf (envOf cs)} ixp (length params)), Seeks ixp ws)
planKernel names sp sz site params (RemovedReady rel t kh key rows ds) (sk :: ss) =
  let (mine, rest) = splitSeeks {xs = ds} ss in
  andThen (rowsPlanned names sp sz site ds mine rows) $ \(pr, occs) =>
  let occ = MkOccId pr.nextFree
      cols = map (catAttribute sp.catalogue) key in
  mapOutcome (\st => ((DeleteRemoved, st), rest))
    (dmlStmt site.path (paramSpelling sp WriterClaims params) occs pr.entry
       (DmlDelete (catTable sp.catalogue rel) occ (seekIndex sk) (nameAt names (seekIndex sk) (seekMember sk))
          (MkSeekProof _ sk Refl (BindsColumn Refl)) (map (\c => (c, c)) cols) [] (MkPlanName (occ.occNumber + 1)) NoRowsReturned))
planKernel names sp sz site params (ChangedReady rel t hd key others rows ds) (sk :: ss) =
  let (mine, rest) = splitSeeks {xs = ds} ss in
  andThen (rowsPlanned names sp sz site ds mine rows) $ \(pr, occs) =>
  let occ = MkOccId pr.nextFree
      src = MkPlanName (occ.occNumber + 1)
      g = aliasIdent occ
      q = fenceIdent src
      cols = map (catAttribute sp.catalogue) key
      sets = map (catAttribute sp.catalogue) others
      differs = EFnCall (Catalog FnRecordImageNe) [ERow (map (ECol g) sets), ERow (map (ECol q) sets)] in
  mapOutcome (\st => ((UpdateChanged, st), rest))
    (dmlStmt site.path (paramSpelling sp WriterClaims params) occs pr.entry
       (DmlUpdate (catTable sp.catalogue rel) occ (seekIndex sk) (nameAt names (seekIndex sk) (seekMember sk))
          (MkSeekProof _ sk Refl (BindsColumn Refl)) (map (\c => (c, c)) cols) (map (\c => MkSetAssign c (ECol q c)) sets)
          [differs] src NoReturning))
planKernel names sp sz site params (AddedReady rel hd rows ds) ss =
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| The label of a kernel's `j`-th returned hooked column, `c_<j>`: a removed or added row's, an update's added ones
||| numbered after its removed ones.
export
hookLabel : Nat -> SqlIdent
hookLabel j = spell (FenceColumn (cast j))

||| An UPDATE's names for its row before and after (RETURNING OLD AS … NEW AS …), of a class the planner never spells.
hookOld : SqlIdent
hookOld = spell (LowerAlias 0)

hookNew : SqlIdent
hookNew = spell (LowerAlias 1)

-- A DELETE's or INSERT's RETURNING of the hooked columns of its row, each with its label, numbered from `from`; none
-- without hooks (Plan.Dml returns each over the target's alias).
hookColumns : Nat -> List SqlIdent -> List (SqlIdent, SqlIdent)
hookColumns from cs = map (\(j, x) => (x, hookLabel (from + j))) (zip [0 .. length cs] cs)

-- An UPDATE's RETURNING of the hooked columns before (`c_<j>`) and after (`c_<n + j>`) its change; none without hooks.
hookOldNew : List SqlIdent -> UpdateItems ar
hookOldNew [] = NoItems
hookOldNew (c :: cs) =
  let n = length (c :: cs)
      ix = zip (0 ::: [1 .. length cs]) (c ::: cs) in
  OldNew (hookOld, hookNew) (\o, nw =>
    map (\(j, x) => (ECol o x, Labelled (hookLabel j))) ix
      ++ map (\(j, x) => (ECol nw x, Labelled (hookLabel (n + j)))) ix)

planKernel : {cs : CheckedSchema} -> {ixp : IndexPlan cs} -> IndexNames ixp.indexes -> (Spelling (rosterOf (envOf cs))) -> SizeEnv -> PlanSite
          -> (params : List (StmtParam (rosterOf (envOf cs)))) -> (hooked : List SqlIdent) -> (k : KernelReady {r = rosterOf (envOf cs)} cs) -> {ws : List (SeekDemand cs)}
          -> Seeks ixp (kernelDemands k ++ ws) -> Outcome ((KernelStatement, Stmt {r = rosterOf (envOf cs)} ixp (length params)), Seeks ixp ws)
planKernel names sp sz site params hooked (RemovedReady rel t kh key rows ds) (sk :: ss) =
  let (mine, rest) = splitSeeks {xs = ds} ss in
  andThen (rowsPlanned names sp sz site ds mine rows) $ \(pr, occs) =>
  let cols = map (catAttribute sp.catalogue) key in
  mapOutcome (\st => ((DeleteRemoved, st), rest))
    (dmlStmt site.path sp.watched (paramSpelling sp WriterClaims params) occs pr
       (DmlDelete (catTable sp.catalogue rel) (seekIndex sk) (nameAt names (seekIndex sk) (seekMember sk))
          (MkSeekProof _ sk Refl (BindsColumn Refl)) (map (\c => (c, c)) cols) (\_, _ => []) (hookColumns 0 hooked)))
planKernel names sp sz site params hooked (ChangedReady rel t hd key others rows ds) (sk :: ss) =
  let (mine, rest) = splitSeeks {xs = ds} ss in
  andThen (rowsPlanned names sp sz site ds mine rows) $ \(pr, occs) =>
  let cols = map (catAttribute sp.catalogue) key
      sets = map (catAttribute sp.catalogue) others
      differs = \g, q => EFnCall (Catalog FnRecordImageNe) [ERow (map (ECol g) sets), ERow (map (ECol q) sets)] in
  mapOutcome (\st => ((UpdateChanged, st), rest))
    (dmlStmt site.path sp.watched (paramSpelling sp WriterClaims params) occs pr
       (DmlUpdate (catTable sp.catalogue rel) (seekIndex sk) (nameAt names (seekIndex sk) (seekMember sk))
          (MkSeekProof _ sk Refl (BindsColumn Refl)) (map (\c => (c, c)) cols) (\q => map (\c => MkSetAssign c (ECol q c)) sets)
          (\g, q => [differs g q]) (hookOldNew hooked)))
planKernel names sp sz site params hooked (AddedReady rel hd rows ds) ss =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  let (mine, rest) = splitSeeks {xs = ds} ss in
  andThen (rowsPlanned names sp sz site ds mine rows) $ \(pr, occs) =>
  case map (\a => catAttribute sp.catalogue a.attributeName) (attributes hd) of
    [] => Internal (MkIce InPlanCatalogue (WasEmpty (EmptyOf MColumn) (SubjectRelation rel)))
    (c :: more) =>
      mapOutcome (\st => ((InsertAdded, st), rest))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
        (dmlStmt site.path (paramSpelling sp WriterClaims params) occs pr.entry
           (DmlInsert (catTable sp.catalogue rel) (MkOccId pr.nextFree) (c ::: more) RefuseConflict NoRowsReturned AsPlanned))

planKernels : {cs : CheckedSchema} -> {ixp : IndexPlan cs} -> IndexNames ixp.indexes -> (Spelling (rosterOf (envOf cs))) -> SizeEnv -> PlanSite
           -> (params : List (StmtParam (rosterOf (envOf cs)))) -> (ks : List (KernelReady {r = rosterOf (envOf cs)} cs)) -> {ws : List (SeekDemand cs)}
           -> Seeks ixp (maintainDemands ks ws) -> Outcome (List (KernelStatement, Stmt {r = rosterOf (envOf cs)} ixp (length params)), Seeks ixp ws)
planKernels _ _ _ _ _ [] ss = Done ([], ss)
planKernels names sp sz site params (k :: ks) ss =
  andThen (planKernel names sp sz site params k ss) $ \(st, rest) =>
  mapOutcome (\(sts, left) => (st :: sts, left)) (planKernels names sp sz site params ks rest)
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
        (dmlStmt site.path sp.watched (paramSpelling sp WriterClaims params) occs pr
           (DmlInsert (catTable sp.catalogue rel) (c ::: more) RefuseConflict (hookColumns 0 hooked) AsPlanned))

planKernels : {cs : CheckedSchema} -> {ixp : IndexPlan cs} -> IndexNames ixp.indexes -> (Spelling (rosterOf (envOf cs))) -> SizeEnv -> PlanSite
           -> (params : List (StmtParam (rosterOf (envOf cs)))) -> (hooked : List SqlIdent) -> (ks : List (KernelReady {r = rosterOf (envOf cs)} cs)) -> {ws : List (SeekDemand cs)}
           -> Seeks ixp (maintainDemands ks ws) -> Outcome (List (KernelStatement, Stmt {r = rosterOf (envOf cs)} ixp (length params)), Seeks ixp ws)
planKernels _ _ _ _ _ _ [] ss = Done ([], ss)
planKernels names sp sz site params hooked (k :: ks) ss =
  andThen (planKernel names sp sz site params hooked k ss) $ \(st, rest) =>
  mapOutcome (\(sts, left) => (st :: sts, left)) (planKernels names sp sz site params hooked ks rest)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162


kernelText : KernelStatement -> String
kernelText DeleteRemoved = "delete-removed"
kernelText UpdateChanged = "update-changed"
kernelText InsertAdded = "insert-added"
kernelText AddWeights = "add-weights"
kernelText DropZeros = "drop-zeros"
kernelText InsertNew = "insert-new"

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
maintenancesDemands : List (MaintenanceReady {r} cs) -> List (SeekDemand cs) -> List (SeekDemand cs)
maintenancesDemands [] ws = ws
maintenancesDemands (m :: ms) ws = maintainDemands m.kernels (maintenancesDemands ms ws)

planMaintenances : {cs : CheckedSchema} -> {ixp : IndexPlan cs} -> IndexNames ixp.indexes -> (Spelling (rosterOf (envOf cs))) -> SizeEnv
                -> (ms : List (MaintenanceReady {r = rosterOf (envOf cs)} cs)) -> {ws : List (SeekDemand cs)}
                -> Seeks ixp (maintenancesDemands ms ws) -> Outcome (List (PlannedMaintenance {r = rosterOf (envOf cs)} ixp), Seeks ixp ws)
planMaintenances _ _ _ [] ss = Done ([], ss)
planMaintenances names sp sz (m :: ms) ss =
  let site = MkPlanSite (MkDeclPath DeclRelation m.relation) noScans m.at in
  andThen (planKernels names sp sz site (map (RowsField reachedParam) (attributes m.keys)) m.kernels ss) $ \(sts, rest) =>
  case maintenanceLock m.relation (fromList (map (\a => catAttribute sp.catalogue a.attributeName) (attributes m.keys))) of
   Missing => Internal (MkIce InPlanCatalogue (WasEmpty (EmptyOf MKey) (SubjectRelation m.relation)))
   Found lockStmt =>
    let lock = replace {p = SelectStmt} (lengthMap {f = \a => catAttribute sp.catalogue a.attributeName} (attributes m.keys)) lockStmt
        text = "maintain " ++ m.relation.schema.schemaText ++ "." ++ m.relation.name ++ "\n" ++ printSql (StmtSelect lock) ++ "\n"
               ++ concatMap (\(k, st) => kernelText k ++ "\n" ++ printAdvice st.advice ++ "\n" ++ printBody st.sql ++ "\n") sts
        planned = MkPlannedMaintenance m.relation m.keys lock (replace {p = \n => List (KernelStatement, Stmt {r = rosterOf (envOf cs)} ixp n)} (lengthMap {f = RowsField reachedParam} (attributes m.keys)) sts) (Content WriteFn (contentOf WriteFn (bytesFromUtf8 text))) in
    mapOutcome (\(ps, left) => (planned :: ps, left)) (planMaintenances names sp sz ms rest)

-- A write's call of a stored relation's maintenance planned: its reached keys' query planned with its own seeks, the
-- function (the relation's planned maintenance) called once over them.
planCalls : {cs : CheckedSchema} -> {ixp : IndexPlan cs} -> IndexNames ixp.indexes -> (Spelling (rosterOf (envOf cs))) -> SizeEnv -> (WriteIR (rosterOf (envOf cs)))
         -> (params : List (StmtParam (rosterOf (envOf cs)))) -> List (QualName, Obj) -> (calls : List (CallReady {r = rosterOf (envOf cs)} cs)) -> {ws : List (SeekDemand cs)}
         -> Seeks ixp (callDemands calls ws) -> Outcome (List (PlannedStmt {r = rosterOf (envOf cs)} ixp (length params)), Seeks ixp ws)
planCalls _ _ _ _ _ _ [] ss = Done ([], ss)
planCalls names sp sz w params fns (c :: more) ss =
  let (mine, rest) = splitSeeks {xs = c.demands} ss in
  andThen (rowsPlanned names sp sz (MkPlanSite w.path w.scans w.at) c.demands mine c.reached) $ \(pr, occs) =>
  andThen (case (lookupAssoc c.relation fns, map typed (attributes c.keys)) of
             (Found fn, k :: ks) =>
               dmlStmt w.path (paramSpelling sp WriterClaims params) occs pr.entry
                 (DmlMaintainCall (Internals sp.catalogue.sqlNames.root fn) (MkOccId pr.nextFree) (k ::: ks))
             (Missing, _) => Internal (MkIce InPlanCatalogue (Missed (LookupDecl (MkDeclPath DeclRelation c.relation))))
             (_, []) => Internal (MkIce InPlanCatalogue (WasEmpty (EmptyOf MKey) (SubjectRelation c.relation)))) $ \st =>
  mapOutcome (\(sts, left) => (MaintainCall c.relation st :: sts, left)) (planCalls names sp sz w params fns more rest)
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- A call of a stored relation's maintenance planned (a write's, or a cascade of another relation's maintenance): its
-- reached keys' query planned with its own seeks, the function (the relation's planned maintenance) called once over
-- them.
planCallStmts : {cs : CheckedSchema} -> {ixp : IndexPlan cs} -> IndexNames ixp.indexes -> (Spelling (rosterOf (envOf cs))) -> SizeEnv -> PlanSite
             -> (params : List (StmtParam (rosterOf (envOf cs)))) -> List (QualName, Obj) -> (calls : List (CallReady {r = rosterOf (envOf cs)} cs)) -> {ws : List (SeekDemand cs)}
             -> Seeks ixp (callDemands calls ws) -> Outcome (List (QualName, Stmt {r = rosterOf (envOf cs)} ixp (length params)), Seeks ixp ws)
planCallStmts _ _ _ _ _ _ [] ss = Done ([], ss)
planCallStmts names sp sz site params fns (c :: more) ss =
  let (mine, rest) = splitSeeks {xs = c.reached.demands} ss in
  andThen (rowsPlanned names sp sz site c.reached.demands mine (planTerm c.reached)) $ \(pr, occs) =>
  andThen (case (lookupAssoc c.relation fns, map typed (attributes c.keys)) of
             (Found fn, k :: ks) =>
               dmlStmt site.path sp.watched (paramSpelling sp WriterClaims params) occs pr
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
                 (DmlMaintainCall (Internals sp.catalogue.sqlNames.root fn) (MkOccId pr.nextFree) (k ::: ks))
             (Missing, _) => Internal (MkIce InPlanCatalogue (Missed (LookupDecl (MkDeclPath DeclRelation c.relation))))
             (_, []) => Internal (MkIce InPlanCatalogue (WasEmpty (EmptyOf MKey) (SubjectRelation c.relation)))) $ \st =>
  mapOutcome (\(sts, left) => ((c.relation, st) :: sts, left)) (planCallStmts names sp sz site params fns more rest)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  where
    typed : Attribute (rosterOf (envOf cs)) -> (SqlIdent, SqlType)
    typed a = (catAttribute sp.catalogue a.attributeName, sqlTypeOf sp.catalogue.catSpell sp.catalogue.sqlNames a.attributeTy)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
                 (DmlMaintainCall (Internals sp.catalogue.sqlNames.root fn) (MkOccId pr.nextFree) (k ::: ks) (wholeOf c.scope))
             (Missing, _) => Internal (MkIce InPlanCatalogue (Missed (LookupDecl (MkDeclPath DeclRelation c.relation))))
             (_, []) => Internal (MkIce InPlanCatalogue (WasEmpty (EmptyOf MKey) (SubjectRelation c.relation)))) $ \st =>
  mapOutcome (\(sts, left) => ((c.relation, st) :: sts, left)) (planCallStmts names sp sz site params fns more rest)
  where
    typed : Attribute (rosterOf (envOf cs)) -> (SqlIdent, SqlType)
    typed a = (catAttribute sp.catalogue a.attributeName, sqlTypeOf sp.catalogue.catSpell sp.catalogue.sqlNames a.attributeTy)
    wholeOf : CallScope -> List Nat
    wholeOf ByKeys = []
    wholeOf (ByGroups gs) = forget gs

>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
maintenancesDemands : List (MaintenanceReady {r} cs) -> List (SeekDemand cs) -> List (SeekDemand cs)
maintenancesDemands [] ws = ws
maintenancesDemands (m :: ms) ws = maintainDemands m.kernels (callDemands m.cascades (maintenancesDemands ms ws))

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
=======
-- A relation's groups' lock (groupLock), where it has groups: each group its constants as SQL literals.
groupLocks : QualName -> List (List (SqlExpr n NotNull)) -> SqlExpr n NotNull -> Lookup (List (SelectStmt n))
groupLocks rel gs whole = case the (List (List1 (SqlExpr n NotNull))) (concatMap (\g => case g of { (x :: xs) => [x ::: xs]; [] => [] }) gs) of
  [] => Found []
  (g :: rest) => mapLookup (\l => [l]) (groupLock rel (g ::: rest) whole)

>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
planMaintenances : {cs : CheckedSchema} -> {ixp : IndexPlan cs} -> IndexNames ixp.indexes -> (Spelling (rosterOf (envOf cs))) -> SizeEnv
                -> List (QualName, Obj) -> (ms : List (MaintenanceReady {r = rosterOf (envOf cs)} cs)) -> {ws : List (SeekDemand cs)}
                -> Seeks ixp (maintenancesDemands ms ws) -> Outcome (List (PlannedMaintenance {r = rosterOf (envOf cs)} ixp), Seeks ixp ws)
planMaintenances _ _ _ _ [] ss = Done ([], ss)
planMaintenances names sp sz fns (m :: ms) ss =
  let site = MkPlanSite (MkDeclPath DeclRelation m.relation) noScans m.at
      -- a cascade reads every column of the captured rows (its dependent's key may be read off any), a hook its own
      hooked = hookedColumns m.hooks ++ concatMap (\_ => positionsOf m.stored) (take 1 m.cascades)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
      captured = sort (nub hooked)
      hookedIdents = concatMap (\j => case indexList j (attributes m.stored) of { Found a => [catAttribute sp.catalogue a.attributeName]; Missing => [] }) captured
      params = maintenanceParams m.keys m.stored captured in
  andThen (planKernels names sp sz site params hookedIdents m.kernels ss) $ \(sts, afterKernels) =>
  andThen (planCallStmts names sp sz site params fns m.cascades afterKernels) $ \(cascades, rest) =>
  andThen (paramAt params (ByName reachedParam) (ParamRows m.keys)) $ \arrays =>
  case map (\a => catAttribute sp.catalogue a.attributeName) (attributes m.keys) of
   [] => Internal (MkIce InPlanCatalogue (WasEmpty (EmptyOf MKey) (SubjectRelation m.relation)))
   (k :: ks) => case maintenanceLock m.relation (k ::: ks) arrays of
    Missing => Internal (MkIce InPlanCatalogue (WasEmpty (EmptyOf MKey) (SubjectRelation m.relation)))
    Found lock =>
     let text = "maintain " ++ m.relation.schema.schemaText ++ "." ++ m.relation.name.userNameText ++ "\n" ++ printSql (StmtSelect lock) ++ "\n"
                ++ concatMap (\(kn, st) => kernelText kn ++ "\n" ++ printAdvice st.advice ++ "\n" ++ printBody st.sql ++ "\n") sts
                ++ concatMap (\(q, st) => "cascade " ++ q.schema.schemaText ++ "." ++ q.name.userNameText ++ "\n" ++ printAdvice st.advice ++ "\n" ++ printBody st.sql ++ "\n") cascades
         name = Content WriteFn (contentOf WriteFn (bytesFromUtf8 text))
         planned = MkPlannedMaintenance m.relation m.keys params lock sts cascades name m.stored m.hooks captured in
     mapOutcome (\(ps, left) => (planned :: ps, left)) (planMaintenances names sp sz ((m.relation, name) :: fns) ms rest)

>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      captured = sort (nub hooked) in
  -- each captured position is a column of the stored heading (a hook's columns and a cascade's are its positions):
  -- one past it is the engine's own error, never a column dropped from the function's parameters
  andThen (gatherAll (\j => case indexList j (attributes m.stored) of
                              Found a => Done a
                              Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn (SubjectRelation m.relation)))) captured) $ \capturedAttrs =>
  let hookedIdents = map (\a => catAttribute sp.catalogue a.attributeName) capturedAttrs
      params = maintenanceParams m.keys capturedAttrs in
  andThen (planKernels names sp sz site params hookedIdents m.kernels ss) $ \(sts, afterKernels) =>
  andThen (planCallStmts names sp sz site params fns m.cascades afterKernels) $ \(cascades, rest) =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
  andThen (paramAt params (ByName reachedParam) (ParamRows m.keys)) $ \arrays =>
  andThen (paramAt params (ByName (show MkWholeGroups)) (ParamRows wholeHeading)) $ \(whole ::: _) =>
  andThen (gatherAll (\g => gatherAll (\(_, t, l) => sqlLit sp.catalogue.catSpell sp.catalogue.sqlNames t l) (forget g)) m.groups) $ \constants =>
  case map (\a => catAttribute sp.catalogue a.attributeName) (attributes m.keys) of
   [] => Internal (MkIce InPlanCatalogue (WasEmpty (EmptyOf MKey) (SubjectRelation m.relation)))
   (k :: ks) => case (maintenanceLock m.relation (k ::: ks) arrays whole, groupLocks m.relation constants whole) of
    (Found keyLock, Found groupLocked) =>
     let locks = groupLocked ++ [keyLock]
         lock1 = case groupLocked of { [] => keyLock ::: []; (gl :: _) => gl ::: [keyLock] }
         text = "maintain " ++ m.relation.schema.schemaText ++ "." ++ m.relation.name ++ "\n" ++ concatMap (\l => printSql (StmtSelect l) ++ "\n") locks
                ++ concatMap (\(kn, st) => kernelText kn ++ "\n" ++ printAdvice st.advice ++ "\n" ++ printBody st.sql ++ "\n") sts
                ++ concatMap (\(q, st) => "cascade " ++ q.schema.schemaText ++ "." ++ q.name ++ "\n" ++ printAdvice st.advice ++ "\n" ++ printBody st.sql ++ "\n") cascades
         name = Content WriteFn (contentOf WriteFn (bytesFromUtf8 text))
         planned = MkPlannedMaintenance m.relation m.keys params lock1 sts cascades name m.stored m.hooks captured in
     mapOutcome (\(ps, left) => (planned :: ps, left)) (planMaintenances names sp sz ((m.relation, name) :: fns) ms rest)
    _ => Internal (MkIce InPlanCatalogue (WasEmpty (EmptyOf MKey) (SubjectRelation m.relation)))

>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  andThen (paramAt params (ByName reachedParam) (ParamRows m.keys)) $ \bound =>
  -- the reached keys are the function's own column arrays (ColumnOf), never a caller's row array
  andThen (case bound of
             ColumnArrays as => Done as
             RowArray _ => Internal (MkIce InPlanCatalogue (Mistyping (TwoHeadings (SubjectRelation m.relation))))) $ \arrays =>
  case map (\a => catAttribute sp.catalogue a.attributeName) (attributes m.keys) of
   [] => Internal (MkIce InPlanCatalogue (WasEmpty (EmptyOf MKey) (SubjectRelation m.relation)))
   (k :: ks) => case maintenanceLock m.relation (k ::: ks) arrays of
    Missing => Internal (MkIce InPlanCatalogue (WasEmpty (EmptyOf MKey) (SubjectRelation m.relation)))
    Found lock =>
     let text = "maintain " ++ m.relation.schema.schemaText ++ "." ++ m.relation.name ++ "\n" ++ printSql (StmtSelect lock) ++ "\n"
                ++ concatMap (\(kn, st) => kernelText kn ++ "\n" ++ printAdvice st.advice ++ "\n" ++ printBody st.sql ++ "\n") sts
                ++ concatMap (\(q, st) => "cascade " ++ q.schema.schemaText ++ "." ++ q.name ++ "\n" ++ printAdvice st.advice ++ "\n" ++ printBody st.sql ++ "\n") cascades
         name = Content WriteFn (contentOf WriteFn (bytesFromUtf8 text))
         planned = MkPlannedMaintenance m.relation m.keys params lock sts cascades name m.stored m.hooks captured in
     mapOutcome (\(ps, left) => (planned :: ps, left)) (planMaintenances names sp sz ((m.relation, name) :: fns) ms rest)

>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
planGuard : {cs : CheckedSchema} -> {ixp : IndexPlan cs} -> {cat : AC.Catalogue} -> (rp : RobustPlan cat) -> (ix : ProgramIx cat dp)
         -> IndexNames ixp.indexes -> (Spelling (rosterOf (envOf cs))) -> SizeEnv -> (WriteIR (rosterOf (envOf cs))) -> (params : List (StmtParam (rosterOf (envOf cs))))
         -> (g : (GuardReady {r = rosterOf (envOf cs)} cs)) -> {ws : List (SeekDemand cs)} -> Seeks ixp (guardDemands g ws)
         -> Outcome (Decision {r = rosterOf (envOf cs)} ixp rp ix (length params), Seeks ixp ws)
planGuard _ _ _ _ _ _ _ Unguarded ss = Done (Direct, ss)
planGuard rp ix names sp sz w params (MatchRequired src v p) ss with (lockedAtEntry rp ix src) proof ok
  _ | False = refuseAt w.at (NotImplemented GuardWithoutSourceLock)
  _ | True =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    let (mine, rest) = splitSeeks {xs = p.demands} ss in
=======
    let (mine, rest) = splitSeeks {xs = p.query.demands} ss in
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    let (mine, rest) = splitSeeks {xs = p.query.demands} ss in
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    let (mine, rest) = splitSeeks {xs = p.query.demands} ss in
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    mapOutcome (\st => (Require src ok v st, rest)) (planProbeStmt names sp sz w params AsPlanned p mine)

planWrites : {cs : CheckedSchema} -> {ixp : IndexPlan cs} -> {0 v : PolicyViews (rosterOf (envOf cs))} -> {cat : AC.Catalogue} -> (rp : RobustPlan cat) -> IndexNames ixp.indexes -> (Spelling (rosterOf (envOf cs)))
          -> SizeEnv -> List (QualName, Obj) -> (wrs : List ((WriteReady {r = rosterOf (envOf cs)} cs) v)) -> {ws : List (SeekDemand cs)}
          -> Seeks ixp (writesDemands wrs ws) -> Outcome (List (PlannedWrite {r = rosterOf (envOf cs)} v ixp cat rp), Seeks ixp ws)
planWrites _ _ _ _ _ [] ss = Done ([], ss)
planWrites rp names sp sz fns (wr :: wrs) ss =
  let w = provedWriteIR wr.proved
      params = stmtParamsOf w.params
                 ++ concatMap (\(n, s) => map (SplitColumn n) s.read.head.attributes) (zip [0 .. length wr.splits] wr.splits)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
                 ++ concatMap (\c => let q = relRefName c.target in
                                      if elem q (writeAdded w) then map (AddedColumn q) c.targetHeading.attributes else [])
                              (writeChanges w) in
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
                 ++ concatMap (\(q, as) => map (AddedColumn q) as)
                              (nubBy (\x, y => fst x == fst y)
                                 (map (\c => let q = relRefName c.target in
                                             (q, if elem q (writeAdded w) then c.targetHeading.attributes else foundedLead c))
                                      (writeChanges w))) in
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
                 ++ concatMap (\c => let q = relRefName c.target in
                                      if elem q (writeAdded w) then map (AddedColumn q) c.targetHeading.attributes else [])
                              (writeChanges w) in
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  case programIx rp (provedWriteRef wr.proved).path of
    Missing => Internal (MkIce InPlanCatalogue (Missed (LookupDecl (provedWriteRef wr.proved).path)))
    Found ix =>
      andThen (planGuard rp ix names sp sz w params wr.admission ss) $ \(decision, afterDecision) =>
      andThen (planSplits names sp sz w params wr.splits afterDecision) $ \(splits, afterSplits) =>
      andThen (planInserts names sp sz w params wr.changes afterSplits) $ \(sts, afterInserts) =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
      andThen (planCalls names sp sz w params fns wr.maintenance afterInserts) $ \(maintained, afterMaintenance) =>
=======
      andThen (mapOutcome (\(xs, left) => (map (\(q, st) => MaintainCall q st) xs, left))
                 (planCallStmts names sp sz (MkPlanSite w.path noScans w.at) params fns wr.maintenance afterInserts)) $ \(maintained, afterMaintenance) =>
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
      andThen (mapOutcome (\(xs, left) => (map (\(q, st) => MaintainCall q st) xs, left))
                 (planCallStmts names sp sz (MkPlanSite w.path noScans w.at) params fns wr.maintenance afterInserts)) $ \(maintained, afterMaintenance) =>
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      andThen (mapOutcome (\(xs, left) => (map (\(q, st) => MaintainCall q st) xs, left))
                 (planCallStmts names sp sz (MkPlanSite w.path noScans w.at) params fns wr.maintenance afterInserts)) $ \(maintained, afterMaintenance) =>
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      andThen (planProbes names sp sz w params wr.probes afterMaintenance) $ \(probes, afterProbes) =>
      andThen (planReadBacks names sp w params wr.readBacks afterProbes) $ \(backs, afterBacks) =>
      andThen (planReadBacks names sp w params wr.arms afterBacks) $ \(arms, rest) =>
      mapOutcome (\(ws, left) => (MkPlannedWrite (provedWriteRef wr.proved) w ix (provedWriteProofs wr.proved) params decision splits (sts ++ maintained) probes backs arms :: ws, left))
        (planWrites rp names sp sz fns wrs rest)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  where
    -- the lead attributes of a change into a write-once group's member (Analysis.Catalogue.foundingOf), in the group
    -- key's order: its statement returns them, and Lower.Founding founds the keys of the rows it added alone
    foundedLead : {0 ls : List (Heading (rosterOf (envOf cs)))} -> Write.Change (rosterOf (envOf cs)) ls -> List (Attribute (rosterOf (envOf cs)))
    foundedLead c = case relationNamed cs (relRefName c.target) of
      Found r => case foundingOf cs r of
        FoundsAt _ lead => concatMap (\col => case indexList (columnPos col) c.targetHeading.attributes of { Found a => [a]; Missing => [] })
                             (neToList lead)
        FoundsNone => []
      Missing => []
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- A release made ready: its derived relation's body as a read of every row (no parameter, its result key's order),
-- optimized as any read is, its demands read off the term that runs, every relation the body reads declared scanned
-- whole (a release reads every row), and the attributes that term reads of each relation, read as the owner reads them:
-- every column of every relation of the catalogue granted, so the reading fails only on what no grant could serve.
record ReleaseReady {0 r : Roster} (k : ReaderKind) (0 s : CheckedSchema) (0 views : PolicyViews r) where
  constructor MkReleaseReady
  released : ReaderOf k views
  path : DeclPath
  releaseGates : List (Expr {r} [] TyBool)
  at : JsonPath
  sizes : SizeEnv
  scans : DeclaredScans
  head : Heading r
  term : Rel {r} [] [] head
  demands : List (SeekDemand s)
  columnsRead : List (QualName, List (Attribute r))

releaseReady : Dependencies -> (ls : LogicalSet) -> {0 v : PolicyViews (SetRoster ls)} -> OptFacts (SetRoster ls) -> (k : ReaderKind)
            -> ReaderOf {r = SetRoster ls} k v -> (reader : DeclPath) -> (q : QualName) -> Outcome (ReleaseReady {r = SetRoster ls} k (schemaOf ls) v)
releaseReady deps ls facts k rl reader q =
  let path = MkDeclPath DeclRelation q in
  case findFirst (\d => relationName d == q) (derivedRelations ls) of
    Missing => Internal (MkIce InPlanCatalogue (Missed (LookupDecl path)))
    Found d => case relDefinition d of
      Extensional _ _ => Internal (MkIce InPlanCatalogue (Missed (LookupDecl path)))
      Intensional body0 =>
        let at = declAt (envOf (schemaOf ls)) d.relDecl
            scans = declaredScans (map (\q => MkScanDeclaration q [q]) (map fst (readsOf (definitionsOf ls) body0))) in
        -- a publication's source view leaves its rows in its result key's order, as every read does: the order its plan
        -- walks its key index for, which its reader's advice re-roots (a release's entry orders nothing)
        andThen (case k of { ForPublication => orderedRoot ByResultKey body0; ForRelease => Done body0; ForFill => Done body0 }) $ \body =>
        andThen (optimizeRead (declaredCallBounds (schemaOf ls)) facts
                   (MkReadIR path at Many [] (OutNode _ []) (MkNestedPlan (bindDerivedReads (definitionsOf ls) body) ByResultKey NoChildren) Unpaged [] scans NoPremise)) $ \o =>
        case optimizedRead o of
          MkReadIR _ _ _ _ _ (MkNestedPlan {h = h'} root _ NoChildren) _ _ _ _ =>
            andThen (readingWith (MkSite reader path at) (refinementEqOf (rosterOf (envOf (schemaOf ls)))) owned [MkSomeRel [] [] h' root]) $ \reading =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
            mapOutcome (\ds => MkReleaseReady rl path (releasedGates ls (declPath (envOf (schemaOf ls)) d.relDecl)) at (optimizedSizes o) scans h' root ds (columnsOf reading.readColumns))
              (demandsOfRel (schemaOf ls) deps scans path at root)
          _ => Internal (MkIce InPlanCatalogue (Missed (LookupDecl path)))
  where
    headingOf : QualName -> List (Attribute (SetRoster ls))
    headingOf q = case findFirst (\d => relationName d == q) (relationsIR ls) of
      Found d => attributes (relationHeading d)
      Missing => []
    -- the owner's reading: every column of every relation of the catalogue
    owned : QualName -> ReadGrant (SetRoster ls)
    owned q = case headingOf q of
      [] => NoRead
      _ => ReadGranted EveryRow
    -- each relation read with the attributes of its heading the reading names, in heading order
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    columnsOf : TotalMap QualName (List String) -> List (QualName, List (Attribute (SetRoster ls)))
    columnsOf m = map (\(q, ns) => (q, filter (\a => elem (attrNameText (attributeName a)) ns) (headingOf q))) (mapToList m)
=======
    columnsOf : TotalMap QualName (List AttrName) -> List (QualName, List (Attribute (SetRoster ls)))
    columnsOf m = map (\(q, ns) => (q, filter (\a => elem (attributeName a) ns) (headingOf q))) (mapToList m)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
            andThen (columnsOf reading.readColumns) $ \cols =>
            mapOutcome (\ds => MkReleaseReady rl path (releasedGates ls (declPath (envOf (schemaOf ls)) d.relDecl)) at (optimizedSizes o) scans h' root ds cols)
              (demandsOfRel (schemaOf ls) deps scans path at root)
          _ => Internal (MkIce InPlanCatalogue (Missed (LookupDecl path)))
  where
    relationIn : QualName -> Lookup (RelationIR (schemaOf ls))
    relationIn q = findFirst (\d => relationName d == q) (relationsIR ls)
    -- the owner's reading: every column of every relation of the catalogue; a name of no relation of it, none
    owned : QualName -> ReadGrant (SetRoster ls)
    owned q = case relationIn q of
      Found _ => ReadGranted EveryRow
      Missing => NoRead
    -- each relation read with the attributes of its heading the reading names, in heading order: the reading read only
    -- relations `owned` granted, so one of no relation of the catalogue is the engine's own error
    columnsOf : TotalMap QualName (List AttrName) -> Outcome (List (QualName, List (Attribute (SetRoster ls))))
    columnsOf m = gatherAll (\(q, ns) => case relationIn q of
        Found d => Done (q, filter (\a => elem (attributeName a) ns) (attributes (relationHeading d)))
        Missing => Internal (MkIce InPlanCatalogue (Missed (LookupDecl (MkDeclPath DeclRelation q))))) (mapToList m)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

releaseDemands : List (ReleaseReady {r} k cs v) -> List (SeekDemand cs) -> List (SeekDemand cs)
releaseDemands [] ws = ws
releaseDemands (x :: xs) ws = x.demands ++ releaseDemands xs ws

-- One release planned against the installation's index plan with its own seeks: its statement binds nothing.
planRelease : {cs : CheckedSchema} -> {ixp : IndexPlan cs} -> {0 v : PolicyViews (rosterOf (envOf cs))} -> IndexNames ixp.indexes
           -> Spelling (rosterOf (envOf cs)) -> (rr : ReleaseReady {r = rosterOf (envOf cs)} k cs v) -> Seeks ixp rr.demands
           -> Outcome (PlannedDerivedRead {r = rosterOf (envOf cs)} k v ixp)
planRelease names sp rr seeks =
  let statement = paramSpelling sp ReaderClaims []
      inputs = MkPlanInputs (Val cs) rr.path rr.scans rr.demands seeks (topSizes rr.sizes) sp.catalogue (nameAt names) 0 WholeResult emptyMap [] 0 [] in
  andThen (planned rr.at (planRel inputs rr.term)) $ \pr =>
  andThen (occurrencesOf ixp pr.entry) $ \occs =>
  mapOutcome (\p => MkPlannedDerivedRead rr.released rr.head rr.releaseGates p.statement p.advice p.advised occs pr.entry rr.columnsRead)
    (projected rr.at statement AsPlanned pr.entry)

planReleases : {cs : CheckedSchema} -> {ixp : IndexPlan cs} -> {0 v : PolicyViews (rosterOf (envOf cs))} -> IndexNames ixp.indexes
            -> Spelling (rosterOf (envOf cs)) -> (rs : List (ReleaseReady {r = rosterOf (envOf cs)} k cs v))
            -> {ws : List (SeekDemand cs)} -> Seeks ixp (releaseDemands rs ws)
            -> Outcome (List (PlannedDerivedRead {r = rosterOf (envOf cs)} k v ixp), Seeks ixp ws)
planReleases _ _ [] ss = Done ([], ss)
planReleases names sp (x :: xs) ss =
  let (mine, rest) = splitSeeks {xs = x.demands} ss in
  andThen (planRelease names sp x mine) $ \p =>
  mapOutcome (\(ps, left) => (p :: ps, left)) (planReleases names sp xs rest)

-- A publication of a derived relation read at one key: the relation's rows binding each column of its declared key to
-- a parameter of its type (`k<position>`), σ_{k_i = $k_i}(relation), the read an importer binding the import's key
-- runs through its barrier view, its predicate pushed down into the source view.
keyedTerm : (h : Heading r) -> Rel {r} [] [] h -> List Nat -> Outcome (Rel {r} [] [] h, List (ParamSpec r))
keyedTerm h body ks =
  mapOutcome (\eqs => (mkLet body (mkJoin h (AtomsSnoc AtomsNil (AtomLet h (MkLetIx 0 Refl))) (map fst eqs) (identityProj h) SetHead), map snd eqs))
    (gatherAll eqAt ks)
  where
    eqAt : Nat -> Outcome (Expr {r} [h] TyBool, ParamSpec r)
    eqAt p with (fieldTyAt (attributes h) p) proof at
      _ | Found tp = let name = "k" ++ show p in
          Done (EApply (FnCompare CmpEq tp) (ArgCons (ECol (MkRowIx 0 Refl) (MkColIx p tp at)) (ArgCons (EParam name tp) ArgNil)),
                ScalarParam name tp)
      _ | Missing = Internal (MkIce InPlanCatalogue (Missed (LookupMember MKey WholeInstallation)))

||| A publication of a derived relation read at its key, made ready: as its whole read is, under its declared key.
record PubKeyReady {0 r : Roster} (0 s : CheckedSchema) where
  constructor MkPubKeyReady
  publication : QualName
  ||| How many leading columns of the declared key the read binds (1 to the key's width).
  bound : Nat
  path : DeclPath
  at : JsonPath
  sizes : SizeEnv
  scans : DeclaredScans
  params : List (ParamSpec r)
  head : Heading r
  term : Rel {r} [] [] head
  demands : List (SeekDemand s)

pubKeyReady : Dependencies -> (ls : LogicalSet) -> OptFacts (SetRoster ls) -> (QualName, QualName)
          -> Outcome (List (PubKeyReady {r = SetRoster ls} (schemaOf ls)))
pubKeyReady deps ls facts (pub, q) =
  let path = MkDeclPath DeclRelation q in
  case (findFirst (\d => relationName d == q) (derivedRelations ls), relationNamed (schemaOf ls) q) of
    (Found d, Found r) => case relDefinition d of
      Intensional body0 =>
        let at = declAt (envOf (schemaOf ls)) d.relDecl
            ks = neToList (keyPositions (schemaOf ls) r).neHead
            scans = declaredScans (map (\q => MkScanDeclaration q [q]) (map fst (readsOf (definitionsOf ls) body0))) in
        gatherAll (prefixReady path at scans body0 ks) [1 .. length ks]
      Extensional _ _ => Internal (MkIce InPlanCatalogue (Missed (LookupDecl path)))
    _ => Internal (MkIce InPlanCatalogue (Missed (LookupDecl path)))
  where
    -- the read binding the key's first j columns
    prefixReady : DeclPath -> JsonPath -> DeclaredScans -> {h : Heading (SetRoster ls)} -> Rel {r = SetRoster ls} [] [] h -> List Nat -> Nat
               -> Outcome (PubKeyReady {r = SetRoster ls} (schemaOf ls))
    prefixReady path at scans body0 ks j =
      andThen (keyedTerm _ body0 (take j ks)) $ \(term, params) =>
      andThen (optimizeRead (declaredCallBounds (schemaOf ls)) facts
                 (MkReadIR path at Many params (OutNode _ []) (MkNestedPlan term ByResultKey NoChildren) Unpaged [] scans NoPremise)) $ \o =>
      case optimizedRead o of
        MkReadIR _ _ _ ps _ (MkNestedPlan {h = h'} root _ NoChildren) _ _ _ _ =>
          mapOutcome (\ds => MkPubKeyReady pub j path at (optimizedSizes o) scans ps h' root ds)
            (demandsOfRel (schemaOf ls) deps scans path at root)
        _ => Internal (MkIce InPlanCatalogue (Missed (LookupDecl path)))

pubKeyDemands : List (PubKeyReady {r} cs) -> List (SeekDemand cs) -> List (SeekDemand cs)
pubKeyDemands [] ws = ws
pubKeyDemands (x :: xs) ws = x.demands ++ pubKeyDemands xs ws

-- One keyed publication read planned: its advice, the plan its importer's keyed read re-roots.
planPubKey : {cs : CheckedSchema} -> {ixp : IndexPlan cs} -> IndexNames ixp.indexes -> Spelling (rosterOf (envOf cs))
         -> (kr : PubKeyReady {r = rosterOf (envOf cs)} cs) -> Seeks ixp kr.demands -> Outcome KeyPrefixAdvice
planPubKey names sp kr seeks =
  let params = stmtParamsOf kr.params
      statement = paramSpelling sp ReaderClaims params
      inputs = MkPlanInputs (Val cs) kr.path kr.scans kr.demands seeks (topSizes kr.sizes) sp.catalogue (nameAt names) 0 WholeResult emptyMap [] 0 [] in
  andThen (planned kr.at (planRel inputs kr.term)) $ \pr =>
  mapOutcome (\p => MkKeyPrefixAdvice kr.publication kr.bound p.advice) (projected kr.at statement AsPlanned pr.entry)

planPubKeys : {cs : CheckedSchema} -> {ixp : IndexPlan cs} -> IndexNames ixp.indexes -> Spelling (rosterOf (envOf cs))
          -> (ks : List (PubKeyReady {r = rosterOf (envOf cs)} cs)) -> {ws : List (SeekDemand cs)} -> Seeks ixp (pubKeyDemands ks ws)
          -> Outcome (List KeyPrefixAdvice, Seeks ixp ws)
planPubKeys _ _ [] ss = Done ([], ss)
planPubKeys names sp (x :: xs) ss =
  let (mine, rest) = splitSeeks {xs = x.demands} ss in
  andThen (planPubKey names sp x mine) $ \p =>
  mapOutcome (\(ps, left) => (p :: ps, left)) (planPubKeys names sp xs rest)

-- The derived relations the storage plan stores, each filled at its table's creation.
storedRelations : LogicalSet -> List QualName
storedRelations ls = map (.name) (filter (\d => case d.storage of { Stored _ => True; _ => False }) (storagePlanOf ls).decisions)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| Each positioned page's rank index as its stored relation's row hook (Plan.Positioned): its Apply, called with the
||| removed and added rows' scope columns, then its order columns, so every write that changes the relation keeps the
||| counts its pages read. The hooks are the reads': a relation keeps a rank exactly where a page reads one, once however
||| many pages read it.
rankHooksOf : (cs : CheckedSchema) -> {0 v : PolicyViews (rosterOf (envOf cs))} -> Spelling (rosterOf (envOf cs))
           -> List ((Ready {r = rosterOf (envOf cs)} cs) v) -> Outcome (List (QualName, RowHook))
rankHooksOf cs sp rds = mapOutcome (nubBy (\(a, h), (b, g) => andB (a == b) (h.function == g.function)) . concat) (gatherAll hookOf rds)
  where
    hookOf : (Ready {r = rosterOf (envOf cs)} cs) v -> Outcome (List (QualName, RowHook))
    hookOf rd = case rd.paged of
      PositionedRead d =>
        let root = sp.catalogue.sqlNames.root in
        mapOutcome (\shape => [(d.relation, MkRowHook (rankFnName root shape (RankApply (rankFnName root shape RankInsert) (rankFnName root shape RankDelete)))
                                                      (case d.scope of
                                                         [] => d.order
                                                         (s :: ss) => s ::: (ss ++ forget d.order)))])
          (rankShapeOf rd.at cs sp.catalogue d)
      _ => Done []

||| A stored relation's row hooks.
hooksOn : List (QualName, RowHook) -> QualName -> List RowHook
hooksOn hs rel = map snd (filter (\(q, _) => q == rel) hs)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| Every proved program of the catalogue planned, every refusal gathered: each read made ready (optimized) and each||| write's statements made ready, then the installation's one index plan over the demands of exactly the terms that
||| run (the reads' ready terms, the writes' inserted queries, the writes' own target reads), then each read and each||| write planned against it with the seeks that plan made for it.
||| Each stored relation some write maintains (the logical set's storage plan, storagePlanOf) has its maintenance function
||| planned beside them, each write calling it over the keys its changes reach.
||| A load program's law probes (Lower.LoadLaws' lawDemands, every load's, `laws`) are demands of the same plan, last:
||| their seeks are answered beside the catalogue, so a law probe no planned index covers is the planner's internal error.
export
planCatalogue : (ls : LogicalSet) -> (ap : AccessProofs (SetRoster ls)) -> Spelling (SetRoster ls)
             -> (indexName : Index (schemaOf ls) -> Outcome QualIdent) -> ImportViews -> (laws : List (SeekDemand (schemaOf ls)))
             -> Outcome (pc : PlannedCatalogue {r = SetRoster ls} (schemaOf ls) ap ** Seeks (catalogueIndexes pc) laws)
planCatalogue ls ap sp indexName iv laws =
  let storage = storagePlanOf ls
      sz = catalogueEnv (declaredCallBounds (schemaOf ls)) (map extentOf (relationsIR ls)) in
  andThen (dependenciesOf (schemaOf ls)) $ \deps =>
  andThen (orderedChecks (schemaOf ls)) $ \checks =>
  andThen (catalogueOf ls checks) $ \cat =>
  andThen (planLocks cat) $ \prior =>
  andThen (inclusionFacts ls) $ \incs =>
  let inst = MkInstallationFacts sz incs
      -- a release or a publication is read in a session of its own, under whatever that transaction wrote
      anyTx = atStatement inst AnyTransaction in
  andThen (gatherAll (ready deps (schemaOf ls) (definitionsOf ls) (atStatement inst ReadCall)) (provedReads ap)) $ \rds =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
  andThen (rankHooksOf (schemaOf ls) sp rds) $ \rowHooks =>
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  andThen (rankHooksOf (schemaOf ls) sp rds) $ \rowHooks =>
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  andThen (rankHooksOf (schemaOf ls) sp rds) $ \rowHooks =>
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  andThen (gatherAll (writeReady deps ls inst cat checks) (provedWrites ap)) $ \wrs =>
  andThen (andThen (provedReleases (proofViews ap)) (gatherAll (\rl => releaseReady deps ls anyTx ForRelease rl (releasedPrincipal rl) (releasedRelation rl)))) $ \rels =>
  andThen (gatherAll (\(p, q) => releaseReady deps ls anyTx ForPublication (MkPublishedDerived p q) (MkDeclPath DeclPublication p) q) derivedPublications) $ \pubs =>
  -- a fill runs in the migration's transaction, under whatever it wrote before: read as in any transaction
  andThen (gatherAll (\q => releaseReady deps ls anyTx ForFill q (MkDeclPath DeclRelation q) q) (storedRelations ls)) $ \fls =>
  andThen (mapOutcome concat (gatherAll (pubKeyReady deps ls anyTx) derivedPublications)) $ \keyeds =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  andThen (gatherAll (\(rel, at) => andThen (storedRel ls rel at) (maintenanceReady deps ls)) (maintainedRelations storage)) $ \mrs =>
=======
  andThen (gatherAll (\(rel, at) => mapOutcome (\st => { hooks := hooksOn rowHooks rel } st) (storedRel ls rel at)) (maintainedRelations storage)) $ \sts =>
  andThen (gatherAll (\st => andThen (cascadesOf deps ls anyTx sts st) (\cs => maintenanceReady deps ls cs st)) sts) $ \unordered =>
  andThen (calleesFirst unordered) $ \mrs =>
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  andThen (gatherAll (\(rel, at) => mapOutcome (\st => { hooks := hooksOn rowHooks rel } st) (storedRel ls rel at)) (maintainedRelations storage)) $ \sts =>
  andThen (gatherAll (\st => andThen (cascadesOf deps ls anyTx sts st) (\cs => maintenanceReady deps ls cs st)) sts) $ \unordered =>
  andThen (calleesFirst unordered) $ \mrs =>
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  andThen (gatherAll (\(rel, at) => mapOutcome (\st => { hooks := hooksOn rowHooks rel } st) (storedRel ls rel at)) (maintainedRelations storage)) $ \sts =>
  andThen (gatherAll (\st => andThen (cascadesOf deps ls anyTx sts st) (\cs => maintenanceReady deps ls cs st)) sts) $ \unordered =>
  andThen (calleesFirst unordered) $ \mrs =>
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  andThen (guardLocks (concatMap (guardSources . admission) wrs) prior) $ \rp =>
  andThen (mapOutcome concat (gatherAll (writeDemands (schemaOf ls)) (writes (logicalPrograms ls)))) $ \ws =>
  andThen (planIndexes (schemaOf ls) deps (allDemands rds (releaseDemands rels (releaseDemands pubs (releaseDemands fls (pubKeyDemands keyeds (maintenancesDemands mrs (writesDemands wrs (ws ++ laws))))))))) $ \(MkPlanned ixp seeks) =>
  andThen (namesOf indexName ixp.indexes) $ \names =>
  andThen (planAll names sp iv rds seeks) $ \(reads, afterReads) =>
  andThen (planReleases names sp rels afterReads) $ \(released, afterReleases) =>
  andThen (planReleases names sp pubs afterReleases) $ \(published, afterPublished) =>
  andThen (planReleases names sp fls afterPublished) $ \(filled, afterFilled) =>
  andThen (planPubKeys names sp keyeds afterFilled) $ \(keyedAdvice, afterKeyed) =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  andThen (planMaintenances names sp sz mrs afterKeyed) $ \(maintained, rest) =>
=======
  andThen (planMaintenances names sp sz [] mrs afterKeyed) $ \(maintained, rest) =>
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  andThen (planMaintenances names sp sz [] mrs afterKeyed) $ \(maintained, rest) =>
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  andThen (planMaintenances names sp sz [] mrs afterKeyed) $ \(maintained, rest) =>
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  mapOutcome (\(planned, left) => (MkPlannedCatalogue ixp names reads released published keyedAdvice filled cat rp maintained planned ** snd (splitSeeks {xs = ws} left)))
    (planWrites rp names sp sz (map (\m => (m.relation, m.name)) maintained) wrs rest)
  where
    -- each publication of a derived relation, by its name and its relation's: its source view reads the relation's every
    -- row as the publisher
    derivedPublications : List (QualName, QualName)
    derivedPublications =
      let derived = map relationName (derivedRelations ls) in
      concatMap (\p => let q = declName (envOf (schemaOf ls)) (publicationRelation (schemaOf ls) p) in
                         if elem q derived then [(declName (envOf (schemaOf ls)) p, q)] else [])
                (declarations (envOf (schemaOf ls)) KPublication)
    -- The catalogue's writes, whose own target reads the index plan serves.
    writes : List (LogicalProgram (SetRoster ls)) -> List (WriteIR (SetRoster ls))
    writes [] = []
    writes (WriteLogical w :: ps) = w :: writes ps
    writes (ReadLogical _ :: ps) = writes ps
