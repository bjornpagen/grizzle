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
import Data.DPair
import Data.Vect
import Data.List1
import Data.Fin
import Data.List.Elem
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Base.Par
import Grizzle.Types
import Grizzle.TypeSpelling
import Grizzle.Refusal
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.Advice
import Grizzle.Sql.Reparam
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
import Grizzle.Access.Privileges
import Grizzle.Access.Endpoint
import Grizzle.Opt.Passes
import Grizzle.Opt.GroupPush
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
import Grizzle.Watch.Tables
import Grizzle.Watch.Append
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
import Grizzle.Sql.Rank
import Grizzle.Sql.RankName
import Grizzle.Plan.Positioned
import Grizzle.Plan.Budget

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
  computedCheckIdent : QualName -> IdentName -> Outcome SqlIdent
  ||| Where each watched table's changes append (Watch.Tables.watchedOf, from the installation's checked watches): every
  ||| change statement the planner prints asks it (Plan.Dml.projectDml).
  watched : Watched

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
  name : Name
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
||| columns the page's order reads, in that order, each anchor part one of them; or by position.
public export
data PlannedPage : {0 r : Roster} -> {0 s : CheckedSchema} -> IndexPlan s -> Type where
  NoPage : PlannedPage {r} plan
  KeysetPage : (after : AfterAnchorStmt {r} plan) -> (cursor : List1 (Attribute r)) -> PlannedPage {r} plan
  ||| A positioned page: its one statement (the read's parameters, then its position and its rows) reads from the row
  ||| at its position, which its rank index's Select finds (Sql.Rank: O(log n) nodes, then one seek of its order's
  ||| index), so it reads O(log n + k) rows at any position, never OFFSET; the index is `rank`, in `direction`.
  PositionedPage : (rank : RankShape) -> (direction : Grizzle.Logical.Rel.Direction) -> PlannedPage {r} plan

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

-- A late lock would move a split read across its declared lock point. `guardLocks` synchronizes a guard source `src`
-- at entry either by `WholeRelation src` or, when every touching write binds `src`'s declared lock group `g`, by
-- `KeyedGroup (Declared g)`.
lockedAtEntry : CheckedSchema -> RobustPlan cat -> ProgramIx cat dp -> AC.RelRef -> Bool
lockedAtEntry s rp ix src =
  lockPointOf rp ix == 0 && any matches (lockTakes rp ix)
  where
    matches : LockTake -> Bool
    matches t = case takeGroup t of
      WholeRelation r => r == src
      KeyedGroup (Declared g) => case relationNamed s src.relName of
        Found r => case definition s r of
          BaseMutable g' _ => declName (envOf s) g' == g
          BaseInsertOnly (ClockedUnder g' _) => declName (envOf s) g' == g
          _ => False
        Missing => False
      _ => False

data Decision : {0 r : Roster} -> {0 s : CheckedSchema} -> IndexPlan s -> RobustPlan cat -> ProgramIx cat dp -> Nat -> Type where
  Direct : Decision {r} p rp ix ar
  Require : (source : AC.RelRef) -> (0 underLock : lockedAtEntry s rp ix source = True)
         -> Violation -> Stmt {r} p ar -> Decision {r} p rp ix ar

||| A write's read-back planned: a read of the state after its changes, run inside the write function after its last
||| statement (Lower.Program), so it reads the write's rows and the tuples its changes added (`added R`, the function's
||| AddedColumn arrays) in the call's one round trip. Its parameters are the write's own (`ar`, every statement's), and
||| it reads under the writer side's claims, the caller's, as every statement of the function does. Its children are
||| planned as a read's are (planChildren), each over its parent's rows, which the function sends it as its parent's
||| answered arrays.
public export
record PlannedReadBack {0 r : Roster} {0 s : CheckedSchema} (plan : IndexPlan s) (ar : Nat) where
  constructor MkPlannedReadBack
  name : IdentName
  head : (Heading r)
  statement : SelectStmt ar
  advice : Advice
  ||| That its advice is its plan's (Plan.Dml.projectSelect printed both; B10).
  0 advised : PlanAdvised (BodySelect statement) advice
  ||| Each relation occurrence of the chosen plan.
  occurrences : List ((Occurrence {r}) plan)
  children : List (PlannedChild {r} plan)
  cost : StmtCost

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
  ||| Pre-delete erase guards planned before any change statement, checked under the lock statement.
  eraseGuards : List (PlannedProbe {r} plan (length params))
  ||| The stored rows each split change writes from, in change order.
  splitReads : List (SplitRead {r} plan (length params))
  statements : List (PlannedStmt {r} plan (length params))
  probes : List (PlannedProbe {r} plan (length params))
  ||| Its read-backs, in the program's order, each run in the function after its last statement.
  readBacks : List (PlannedReadBack {r} plan (length params))
  ||| Its pre-state refused and unchanged outcome arms' reads, in the program's order, evaluated before the first change.
  preState : List (PlannedReadBack {r} plan (length params))
  ||| Its committed outcome arms' reads, in the program's order (each the arm of its place in its IR's answer), each proved to yield at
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
writeStatements w =
  map (\eg => GuardBeforeEffects eg.violation eg.probe) w.eraseGuards
  ++ (case w.decision of
        Direct => w.statements
        Require _ _ v s => GuardBeforeEffects v s :: w.statements)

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

||| The write's pre-state outcome arms' reads, in the program's order.
export
writePreState : (w : PlannedWrite {r} v p c rp) -> List (PlannedReadBack {r} p (length (writeParams w)))
writePreState = (.preState)

||| The write's committed outcome arms' reads, in the program's order.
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

||| Rewrite installed-function references in a planned read's statement (used by `Lower.Program` to substitute finalized
||| caller- and advice-addressed `RankFunction` names on positioned pages while preserving `PlanAdvised`).
export
rewriteReadInstalledFns : (ObjRef -> ObjRef) -> PlannedRead {r} v p -> PlannedRead {r} v p
rewriteReadInstalledFns f (MkPlannedRead ref ir proved params stmt adv advised page occs hd chosen kids) =
  MkPlannedRead ref ir proved params (mapInstalledFnSelect f stmt) adv (renameInstalledFnSelectAdvised f advised)
    page occs hd chosen kids

||| Rewrite installed-function references in a planned write's `MaintainCall` statements (used by `Lower.Program` to
||| substitute finalized caller- and advice-addressed `MaintainSource` names while preserving `PlanAdvised`).
export
rewriteWriteMaintainCalls : (ObjRef -> ObjRef) -> PlannedWrite {r} v p c rp -> PlannedWrite {r} v p c rp
rewriteWriteMaintainCalls f w =
  MkPlannedWrite w.ref w.ir w.ix w.proved w.params w.decision w.eraseGuards w.splitReads (map one w.statements) w.probes w.readBacks w.preState w.arms
  where
    one : PlannedStmt {r} p ar -> PlannedStmt {r} p ar
    one (MaintainCall q (MkStmt sql adv advised occs binds cost)) =
      MaintainCall q (MkStmt (mapInstalledFn f sql) adv (renameInstalledFnAdvised f advised) occs binds cost)
    one st = st

||| A maintenance function's first statement: one exclusive transaction-scoped advisory lock per reached key, taken in
||| lock id order, so two writes reaching one key recompute it one after the other (each statement after it reads what
||| the other committed: READ COMMITTED takes a new snapshot per statement), and two writes never wait on each other
||| both ways. A key's id is hashtextextended of the relation's qualified name and the key's row text: two keys sharing
||| an id only wait on each other, never miss each other.
||| `SELECT pg_advisory_xact_lock(d.id) FROM (SELECT DISTINCT hashtextextended('<rel>' || ROW(r.k1, …)::text, 0) AS id
|||  FROM unnest($1, …) AS r(k1, …)) AS d ORDER BY d.id` (PostgreSQL evaluates a volatile select-list call after the sort),
||| `arrays` the reached keys' arrays among the function's statement parameters, one a key column `keys`. A call reaching
||| whole groups (`whole`, the groups' places, not empty) takes no key lock: its groups' exclusive locks (groupLock)
||| exclude every call reaching keys.
maintenanceLock : QualName -> List1 SqlIdent -> List1 (SqlExpr n NotNull) -> SqlExpr n NotNull -> Lookup (SelectStmt n)
maintenanceLock rel (k ::: ks) arrays whole = case textLit (rel.schema.schemaText ++ "." ++ rel.name.userNameText) of
    IsTextLit tag =>
      let r = aliasIdent (MkOccId 0)
          d = aliasIdent (MkOccId 1)
          ident = spell (FenceColumn 0)
          keyRow = ECast (ERow (map (ECol r) (k ::: ks))) (TyBuiltin TText)
          hashed = EFnCall (Catalog FnHashTextExtended) [EBinOp OpConcat (ELit tag) keyRow, ELit (LitInt 0)]
          ids = MkSelectStmt [] (BodySingle (MkSelectCore SelectDistinctAll (SelectExpr hashed (Labelled ident) ::: [])
                  [FromUnnest arrays r (FnCols (k :: ks))]
                  (WhereExpr (Holds (EBinOp OpEq (EFnCall (Catalog FnCardinality) [whole]) (ELit (LitInt 0))) ::: [])) [] NoHaving)) [] NoLimit NoOffset in
      Found (MkSelectStmt [] (BodySingle (MkSelectCore SelectAll
               (SelectExpr (EFnCall (Catalog FnAdvisoryXactLock) [ECol d ident]) DerivedLabel ::: [])
               [FromSubquery NonLateral ids d] NoWhere [] NoHaving))
             [MkOrderItem (ECol d ident) SortAsc] NoLimit NoOffset)
    _ => Missing

||| A maintenance function's locks of its relation's groups (each arm's constants, Plan.Catalogue's armGroup): one a
||| group, in lock id order, exclusive where the call reaches the group whole (its place among the groups in `whole`,
||| the call's int4 array) and shared elsewhere, before any key's lock, so a call reaching a group whole excludes every
||| call reaching keys of the relation, and calls reaching keys exclude only each other, by key. Their count is the
||| schema's (the relation's arms), never the data's.
||| `SELECT CASE WHEN g.i = ANY(whole) THEN pg_advisory_xact_lock(g.id) ELSE pg_advisory_xact_lock_shared(g.id) END
|||  FROM unnest(ARRAY[<id>, …], ARRAY[0, …]) AS g(id, i) ORDER BY g.id`, a group's id hashtextextended of the relation's
||| qualified name, `#` and the row text of its constants.
groupLock : QualName -> List1 (List1 (SqlExpr n NotNull)) -> SqlExpr n NotNull -> Lookup (SelectStmt n)
groupLock rel groups whole = case textLit (rel.schema.schemaText ++ "." ++ rel.name.userNameText ++ "#") of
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
public export
record PlannedMaintenance {0 r : Roster} {0 s : CheckedSchema} (plan : IndexPlan s) where
  constructor MkPlannedMaintenance
  relation : QualName
  keys : Heading r
  params : List (StmtParam r)
  ||| Its first statements: its groups' locks (groupLock, where it has groups), then the reached keys' (maintenanceLock).
  locks : List1 (SelectStmt (length params))
  statements : List (KernelStatement, Stmt {r} plan (length params))
  cascades : List (QualName, Stmt {r} plan (length params))
  name : Obj
  ||| The stored relation's heading, and the row hooks its kernels feed (each kernel's RETURNING of `hooked`, the
  ||| captured columns by heading position, labelled `c_<j>` in `hooked`'s order: removed rows' first, an update's added
  ||| ones' after them, `c_<length hooked + j>`): every column where a dependent's cascade reads them, else the hooks'.
  stored : Heading r
  hooks : List RowHook
  hooked : List Nat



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
  ||| Those keyed reads' occurrences: the indexes an importer's re-rooted read seeks.
  publicationKeyOccurrences : List ((Occurrence {r}) installationIndexes)
  ||| Every stored derived relation's fill (Analysis.Storage), one each: the rows its table is created with.
  fillReads : List (PlannedDerivedRead {r} ForFill (proofViews ap) installationIndexes)
  ||| The installation's catalogue (Analysis.Catalogue.catalogueOf) and its lock plan (Analysis.Robust.planLocks), built
  ||| once here: every lowering reads them, none derives them again.
  catalogue : AC.Catalogue
  robust : RobustPlan catalogue
  ||| Each stored relation's maintenance function, every write that changes it calling it.
  maintenance : List (PlannedMaintenance {r} installationIndexes)
  writes : List (PlannedWrite {r} (proofViews ap) installationIndexes catalogue robust)
  ||| Every principal's privileges derived from the pre-Opt access proofs augmented with the post-Opt proved logical IR
  ||| (strictly before physical planning and SQL projection, so Plan and Sql can never widen grants).
  privileges : DerivedPrivileges

||| Every principal's derived privileges from the proved logical IR (pre-Opt and post-Opt, before Plan/Sql).
export
cataloguePrivileges : (PlannedCatalogue {r} cs) ap -> DerivedPrivileges
cataloguePrivileges = (.privileges)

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

-- ---------------------------------------------------------------------------------------------------------------
-- The indexes the planned statements seek

-- The indexes a statement's occurrences seek.
occurrenceIndexes : {0 s : CheckedSchema} -> {0 p : IndexPlan s} -> List ((Occurrence {r}) p) -> List (Index s)
occurrenceIndexes [] = []
occurrenceIndexes (o :: os) = case o.probe of
  IndexSeek ix _ _ _ => ix :: occurrenceIndexes os
  RowsScan => occurrenceIndexes os
  TableScan => occurrenceIndexes os

stmtIndexes : {0 s : CheckedSchema} -> {0 p : IndexPlan s} -> Stmt {r} p ar -> List (Index s)
stmtIndexes st = occurrenceIndexes st.occurrences

mutual
  childIndexes : {0 s : CheckedSchema} -> {0 p : IndexPlan s} -> PlannedChild {r} p -> List (Index s)
  childIndexes (MkPlannedChild _ _ _ _ _ _ occs _ _ kids) = occurrenceIndexes occs ++ childrenIndexes kids

  childrenIndexes : {0 s : CheckedSchema} -> {0 p : IndexPlan s} -> List (PlannedChild {r} p) -> List (Index s)
  childrenIndexes [] = []
  childrenIndexes (c :: cs) = childIndexes c ++ childrenIndexes cs

readIndexes : {0 s : CheckedSchema} -> {0 p : IndexPlan s} -> PlannedRead {r} v p -> List (Index s)
readIndexes rd = occurrenceIndexes rd.occurrences ++ pageIndexes rd.page ++ childrenIndexes rd.children
  where
    pageIndexes : PlannedPage {r} p -> List (Index s)
    pageIndexes NoPage = []
    pageIndexes (KeysetPage after _) = occurrenceIndexes after.occurrences
    -- a positioned page reads its order index by its statement's own occurrence (R4-POS); its rank index is no
    -- index of the plan
    pageIndexes (PositionedPage _ _) = []

indexProbeIndexes : {0 s : CheckedSchema} -> {0 p : IndexPlan s} -> IndexProbe {r} p ar -> List (Index s)
indexProbeIndexes (UniqueNativeProbe pr) = stmtIndexes pr.probe
indexProbeIndexes (ExclusionNativeProbe pr) = stmtIndexes pr.probe

conflictIndexes : {0 s : CheckedSchema} -> {0 p : IndexPlan s} -> ConflictRead {r} p ar -> List (Index s)
conflictIndexes FirstWriterWins = []
conflictIndexes IdenticalByKey = []
conflictIndexes (ReplayIdentical pr) = stmtIndexes pr.probe
conflictIndexes (ReplaceByKey _ pr ixs) = stmtIndexes pr.probe ++ concatMap indexProbeIndexes ixs

accessIndexes : {0 s : CheckedSchema} -> {0 p : IndexPlan s} -> WriteAccess {r} p ar -> List (Index s)
accessIndexes (InsertRows _ _ c checks _) = conflictIndexes c ++ concatMap (\ic => stmtIndexes ic.probe) checks
accessIndexes (UpdateByKey _ _ _ ixs) = concatMap indexProbeIndexes ixs
accessIndexes (DeleteByKey _ _) = []

plannedStmtIndexes : {0 s : CheckedSchema} -> {0 p : IndexPlan s} -> PlannedStmt {r} p ar -> List (Index s)
plannedStmtIndexes (GuardBeforeEffects _ st) = stmtIndexes st
plannedStmtIndexes (ChangeStmt _ acc st checks) =
  accessIndexes acc ++ stmtIndexes st ++ concatMap (\nc => occurrenceIndexes [nc.parent] ++ stmtIndexes nc.probe.probe) checks
plannedStmtIndexes (AppendRun _ st) = stmtIndexes st
plannedStmtIndexes (AppendCheck _ _ st) = stmtIndexes st
plannedStmtIndexes (MaintainCall _ st) = stmtIndexes st
plannedStmtIndexes (UniqueCheck _ pr) = stmtIndexes pr.probe
plannedStmtIndexes (ExclusionCheck _ _ st) = stmtIndexes st

writeIndexes : {0 s : CheckedSchema} -> {0 p : IndexPlan s} -> PlannedWrite {r} v p c rp -> List (Index s)
writeIndexes w =
  decisionIndexes w.decision ++ concatMap (\eg => stmtIndexes eg.probe) w.eraseGuards
    ++ concatMap (\sr => stmtIndexes sr.stmt) w.splitReads ++ concatMap plannedStmtIndexes w.statements
    ++ concatMap (\pr => stmtIndexes pr.probe) w.probes ++ concatMap (\rb => occurrenceIndexes rb.occurrences ++ childrenIndexes rb.children) (w.readBacks ++ w.preState ++ w.arms)
  where
    decisionIndexes : Decision {r} p rp' ix ar -> List (Index s)
    decisionIndexes Direct = []
    decisionIndexes (Require _ _ _ st) = stmtIndexes st

||| Every index a planned statement of the catalogue seeks, by its occurrences: its reads' (their children's and
||| pages'), its releases', publications' and fills', its publications' keyed reads', its maintenance functions' and
||| its writes' every statement's. An index of the plan that none seeks is unused (Analysis.Index.unusedIndexes).
export
catalogueSeekIndexes : (PlannedCatalogue {r} cs) ap -> List (Index cs)
catalogueSeekIndexes pc =
  concatMap readIndexes pc.reads ++ concatMap (\d => occurrenceIndexes d.occurrences) pc.derivedReads
    ++ concatMap (\d => occurrenceIndexes d.occurrences) pc.publicationReads
    ++ occurrenceIndexes pc.publicationKeyOccurrences
    ++ concatMap (\d => occurrenceIndexes d.occurrences) pc.fillReads
    ++ concatMap (\m => concatMap (\(_, st) => stmtIndexes st) m.statements ++ concatMap (\(_, st) => stmtIndexes st) m.cascades) pc.maintenance
    ++ concatMap writeIndexes pc.writes

||| The fixed point of index planning, checked: every planned index of the plan (no key's, which enforces its key sought
||| or not) is one `used` names, the indexes the statements planned against the plan seek. One that none seeks is an
||| internal error naming its relation: every write would pay to maintain an index no read uses.
export
everyIndexSought : (cs : CheckedSchema) -> IndexPlan cs -> List (Index cs) -> Outcome ()
everyIndexSought cs plan used = case unusedIndexes plan used of
  [] => Done ()
  (ix :: _) => Internal (MkIce InPlanCatalogue (Disagreed IndexUnused (SubjectRelation (declName (envOf cs) ix.indexRel))))

refuseAt : JsonPath -> RefusalKind -> Outcome a
refuseAt p k = Refused (MkNonEmpty (MkRefusal (InDescription p) k) [])

-- A planner's answer as the pipeline's: a form it does not plan yet (a wide region's fence whose own accesses leave
-- one of its relations unreached) is NotImplemented at the program's node, a term the closure refuses keeps its
-- refusals, and every other answer is the planner's own error (a malformed problem, a missing seek, a plan that fails its
-- validation, a projection fault): an internal compiler error naming it.
planned : JsonPath -> Either PlanRefusal a -> Outcome a
planned _ (Right x) = Done x
planned at (Left (FormNotPlanned what)) = refuseAt at (NotImplemented what)
planned at (Left (PositionedNotBounded why)) = refuseAt at (PositionedUnbounded why)
planned _ (Left (TermRefused rs)) = Refused rs
planned _ (Left (TermBroken ice)) = Internal ice
planned at (Left RegionUnclosed) = refuseAt at (NotImplemented PlanUnclosedSelection)
planned at (Left (ImportSeekUnindexed rel)) = refuseAt at (ImportJoinUnindexed rel)
planned at (Left (FenceUnbuilt (FenceUngrounded _))) = refuseAt at (NotImplemented PlanUngroundedFence)
planned at (Left (FenceUnbuilt (UnpushedBarrierImport _))) = Internal (MkIce InPlanCatalogue (Rejected ImportBarrierUnpushed (SubjectNode at)))
planned at (Left (PlanInvalid _ ms)) =
  if any (\m => case m of { ImportSeekUnpushed _ => True; _ => False }) (forget ms)
    then Internal (MkIce InPlanCatalogue (Rejected ImportBarrierUnpushed (SubjectNode at)))
    else Internal (MkIce InPlanCatalogue (Rejected PlanFailed (SubjectNode at)))
planned at (Left (ProblemMalformed fs)) =
  if any (\f => case f of { BarrierImportUnpushed _ _ => True; _ => False }) (forget fs)
    then Internal (MkIce InPlanCatalogue (Rejected ImportBarrierUnpushed (SubjectNode at)))
    else Internal (MkIce InPlanCatalogue (Rejected PlanFailed (SubjectNode at)))
planned at (Left (NoJoinPlan _ members edges)) = Internal (MkIce InPlanCatalogue (NoJoinPlan members edges (SubjectNode at)))
planned at (Left _) = Internal (MkIce InPlanCatalogue (Rejected PlanFailed (SubjectNode at)))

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

-- How a ready read is planned: as one statement, its whole result, or as a keyset page's two, or as a positioned
-- page's one, from the row its rank index finds at its position.
data ReadPaging = WholeRead | KeysetRead | PositionedRead RankDemand

-- A nested read's child made ready to plan as its own statement: its name and cardinality, the heading of the parent
-- columns it is sent (those it reads) and their positions in its parent's result, its result order (its result key's,
-- or the one its author stated), its term (those rows dependently joined to its relation, ordered by that result
-- order, then optimized, so lateral decorrelation fuses the join into one region and each parent row drives the
-- child's keyed reads), the term's demands and its own children, each over its rows.
data ReadyChild : {0 r : Roster} -> (0 s : CheckedSchema) -> Type where
  MkReadyChild : Name -> Cardinality -> (sent : Heading r) -> (positions : List Nat) -> (head : Heading r) -> ResultOrder {r} head
              -> Rel {r} [] [] head -> List (SeekDemand s) -> List (ReadyChild {r} s) -> ReadyChild {r} s

-- Every demand of children and their children, each child's own, then its children's, in order.
childDemands : List (ReadyChild {r} s) -> List (SeekDemand s)
childDemands [] = []
childDemands (MkReadyChild _ _ _ _ _ _ _ ds kids :: more) = ds ++ (childDemands kids ++ childDemands more)

-- A read made ready to plan: optimized (its root as Logical.Build ordered it), its root's keyed reads, its children,
-- its node, the proofs of every principal serving it, and its verified post-Opt logical-IR read touches.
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
  postOptTouches : List ServedTouches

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

-- Optimize a term, push outer bindings into unbound GroupBy/Let subterms (and correlate join-bound unbound Lets),
-- and re-optimize if any rewrite fired so newly exposed simplifications (SelectDuplicate, SelfJoinCollapse,
-- KeyedAggregation) settle cleanly.
pushAndOptimize : {0 r : Roster} -> {0 cenv : List (Heading r)} -> {0 h : Heading r}
               -> PushMode -> Dependencies -> (facts : OptFacts r) -> Rel {r} [] cenv h
               -> Outcome (st : Rel {r} [] cenv h ** Optimizing facts st)
pushAndOptimize mode deps facts t0 =
  andThen (optimizeRel facts t0) $ \o1 =>
  case pushGroupBindingsIn mode deps (optimizedTerm o1) of
    Unchanged => Done (t0 ** o1)
    Pushed t1 => mapOutcome (\o2 => (t1 ** o2)) (optimizeRel facts t1)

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
          let body = case own of
                       OrderLimit input (ExactOrder _ Unlimited) _ => input
                       _ => own
              joined = orderedRootBy (resultOrderBy ch order body) (mkDJoin DInner (parentRowsRel sent) body (InnerOut ch (identityProj {ctx = [sent]} ch))) in
          andThen (pushAndOptimize ReadPush deps facts joined) $ \(_ ** o) =>
          let term = optimizedTerm o in
          -- its seeks are demanded of the regions its plan reads (a grouped child's one fused region, Plan.Rel)
          andThen (planned at (plannedRegions term)) $ \(RegionsOf regions) =>
          andThen (termReads cs deps scans path at regions) $ \tr =>
          andThen (readyChildren cs deps scans facts path at ch (p :: above) grand) $ \(grandkids, gw) =>
          andThen (case mkName n of
                     IsName childName => Done childName
                     EmptyName => Internal (MkIce InPlanCatalogue (Rejected PlanFailed (SubjectNode at)))) $ \childName =>
          mapOutcome (\(others, ow) => (MkReadyChild childName card sent read ch order term tr.demands grandkids :: others, tr.wholes ++ gw ++ ow))
            (readyChildren cs deps scans facts path at p above more)

-- Map parent output claims onto the narrowed heading `sent` sent to a nested child as `RowsOfParent`.
sentClaimsOf : Heading r -> Heading r -> List (Nat, Access.Terms.Bound r) -> List (Nat, Access.Terms.Bound r)
sentClaimsOf parentH sentH parentClaims =
  concatMap (\(pCol, b) => case indexList pCol (attributes parentH) of
    Missing => []
    Found a => case indexWhere (\sa => sa.attributeName == a.attributeName) (attributes sentH) of
      Found sCol => [(sCol, b)]
      Missing => []) parentClaims

-- A child's term as its admission read it (Access.ReadWrite's nestedReading, over the child's own root): without the
-- order readyChildren adds by its result key, which decides every row of one parent by construction (a grouped child's
-- grouping attributes, any other's whole heading: Check.Program's resultKeyOf) and which the admission never saw. An
-- order its author stated stands in the child's own root, where the admission judged it, so it is read as written.
admittedChildTerm : ResultOrder {r} h -> Rel {r} [] [] h -> Rel {r} [] [] h
admittedChildTerm ByResultKey (OrderLimit input (ExactOrder _ Unlimited) _) = input
admittedChildTerm _ term = term

-- Post-Opt `AsEmitted` refusal when `BeforeOpt` admits the exact same emitted term: every `InRead` gap was caused
-- solely by a materialized raising `Let` bound withholding reader pins, so normalize to `InRaisingBound` (`GZ0701`).
markRaisingBoundRefusal : NonEmpty Refusal -> NonEmpty Refusal
markRaisingBoundRefusal = neMap one
  where
    one : Refusal -> Refusal
    one (MkRefusal loc (AccessRefused p prog (ReadOutsideView q (MissingConditions InRead cs) br))) =
      MkRefusal loc (AccessRefused p prog (ReadOutsideView q (MissingConditions InRaisingBound cs) br))
    one r = r

-- Verify post-Opt nested children against one principal's `PolicyViews`, carrying `parentClaims` through `RowsOfParent`.
mutual
  verifyChildPostOpt : TermJudged -> Site -> RefinementEq r -> ViewsFor {r} v p -> (RowsSource -> List (Nat, Access.Terms.Bound r))
                    -> Heading r -> List (Nat, Access.Terms.Bound r) -> ReadyChild {r} cs -> Outcome Reading
  verifyChildPostOpt mode site eq vf baseRows parentH parentClaims (MkReadyChild _ _ sent _ ch order term _ grand) =
    let sClaims = sentClaimsOf parentH sent parentClaims
        rk = \src => case src of { RowsOfParent => sClaims; _ => baseRows src }
        (childOut, childClaims) = termReadingOverRows mode site eq (readGrant vf) (insertGrant vf) rk [] [] (admittedChildTerm order term) in
    mapOutcome (uncurry joinReading)
      (both childOut (verifyChildrenPostOpt mode site eq vf baseRows ch childClaims grand))

  verifyChildrenPostOpt : TermJudged -> Site -> RefinementEq r -> ViewsFor {r} v p -> (RowsSource -> List (Nat, Access.Terms.Bound r))
                       -> Heading r -> List (Nat, Access.Terms.Bound r) -> List (ReadyChild {r} cs) -> Outcome Reading
  verifyChildrenPostOpt _ _ _ _ _ _ _ [] = Done nothingRead
  verifyChildrenPostOpt mode site eq vf baseRows parentH parentClaims (c :: cs') =
    mapOutcome (uncurry joinReading)
      (both (verifyChildPostOpt mode site eq vf baseRows parentH parentClaims c)
            (verifyChildrenPostOpt mode site eq vf baseRows parentH parentClaims cs'))

-- Verify a post-Opt logical IR root and its children against one principal's `PolicyViews`.
verifyTermWith : TermJudged -> Site -> RefinementEq r -> ViewsFor {r} views p -> (RowsSource -> List (Nat, Access.Terms.Bound r))
              -> (h : Heading r) -> Rel {r} [] [] h -> List (ReadyChild {r} cs) -> Outcome Reading
verifyTermWith mode site eq vf baseRows h term children =
  let (rootOut, parentClaims) = termReadingOverRows mode site eq (readGrant vf) (insertGrant vf) baseRows [] [] term in
  mapOutcome (uncurry joinReading) (both rootOut (verifyChildrenPostOpt mode site eq vf baseRows h parentClaims children))

-- One proved read made ready: optimized (Opt.Passes) under inclusions admitted by every serving principal's
-- `PolicyViews`, verified post-Opt against every serving principal's `PolicyViews` (forbidding `SemijoinByInclusion`
-- if any principal's post-Opt check refuses), its demands read off the terms that run, and its verified post-Opt
-- read touches carried forward to `Access.Privileges` before physical planning or SQL projection runs.
ready : Dependencies -> (cs : CheckedSchema) -> Definitions (rosterOf (envOf cs)) -> (v : PolicyViews (rosterOf (envOf cs))) -> OptFacts (rosterOf (envOf cs)) -> ProvedRead {r = rosterOf (envOf cs)} v -> Outcome ((Ready {r = rosterOf (envOf cs)} cs) v)
ready deps cs defs v facts pr =
  let principals = map readPrincipal (neToList (provedReadProofs pr))
      rFacts = factsForPrincipals v principals facts in
  attempt 1 principals rFacts
  where
    boundPlan : NestedPlan {r = rosterOf (envOf cs)} [] [] t -> NestedPlan {r = rosterOf (envOf cs)} [] [] t
    boundPlan (MkNestedPlan root order kids) = MkNestedPlan (bindDerivedReads defs root) order kids

    -- Prove cardinality on the pre-derived-unfold term first when present (so derived relations read as atoms are
    -- checked before their definitions unfold), falling back to the optimized root if needed.
    checkCard : (ir : ReadIR (rosterOf (envOf cs))) -> {0 h : Heading (rosterOf (envOf cs))} -> Rel {r = rosterOf (envOf cs)} [] [] h -> Outcome ()
    checkCard ir root = case ir.readCardinalityView of
      UnfoldedView => provedCardinality cs defs ir.readPath.declName ir.readAt ir.readCardinality ir.readPremise root
      PreservedDerived (MkSomeRel _ _ _ pre) =>
        case provedCardinality cs defs ir.readPath.declName ir.readAt ir.readCardinality ir.readPremise pre of
          Done () => Done ()
          preErr => case provedCardinality cs defs ir.readPath.declName ir.readAt ir.readCardinality ir.readPremise root of
            Done () => Done ()
            rootErr => case preErr of
              Refused (MkNonEmpty (MkRefusal _ (CardinalityUnproved _ _ (Unreached _))) _) => preErr
              Refused (MkNonEmpty (MkRefusal _ (CardinalityUnproved _ _ (NotFixed _))) _) => preErr
              _ => rootErr

    verifyReadFor : TermJudged -> (ir : ReadIR (rosterOf (envOf cs))) -> (h : Heading (rosterOf (envOf cs)))
                 -> Rel {r = rosterOf (envOf cs)} [] [] h -> List (ReadyChild {r = rosterOf (envOf cs)} cs)
                 -> DeclPath -> Outcome ServedTouches
    verifyReadFor mode ir h root children p = case viewsOf v p of
      NoViews => Internal (MkIce InPlanCatalogue (Disagreed PrincipalViewless (SubjectDecl p)))
      ViewsFound vf =>
        let site = MkSite p ir.readPath ir.readAt
            eq = refinementEqOf (rosterOf (envOf cs)) in
        andThen (verifyTermWith mode site eq vf (\_ => []) h root children) $ \combined =>
        mapOutcome (\rd => MkServedTouches p AsReader (map (\(q, cols) => TouchRead q cols) (mapToList rd.readColumns)) [])
          (finishReading site combined)

    -- Only when `BeforeOpt` admits the exact emitted term for every serving principal is the `AsEmitted` refusal
    -- proved by construction to come solely from an unpinned raising materialized `Let` bound (actionable `GZ0701`);
    -- every other post-Opt disagreement remains an ICE (`Disagreed AdmissionAccess`).
    emittedPinOrIce : NonEmpty Refusal -> (ir : ReadIR (rosterOf (envOf cs))) -> (h : Heading (rosterOf (envOf cs)))
                   -> Rel {r = rosterOf (envOf cs)} [] [] h -> List (ReadyChild {r = rosterOf (envOf cs)} cs)
                   -> List DeclPath -> Outcome ((Ready {r = rosterOf (envOf cs)} cs) v)
    emittedPinOrIce rs ir h root children principals =
      case gatherAll (verifyReadFor BeforeOpt ir h root children) principals of
        Done _ => Refused (markRaisingBoundRefusal rs)
        _ => Internal (MkIce InPlanCatalogue (Disagreed AdmissionAccess (SubjectDecl ir.readPath)))

    -- Optimize under `f`, verify post-Opt logical IR against every serving principal's `PolicyViews`, and retry once
    -- with inclusions disabled (`fuel = 0`) if `SemijoinByInclusion` produced a term any principal's views refuse.
    attempt : Nat -> List DeclPath -> OptFacts (rosterOf (envOf cs)) -> Outcome ((Ready {r = rosterOf (envOf cs)} cs) v)
    attempt fuel principals f =
      -- a derived relation the read still reads by its name (a test's inner side) is read through its definition, bound
      -- once as a let of its own statement, before the read is optimized
      andThen (optimizeRead (declaredCallBounds cs) f ({ readPlan $= boundPlan } (provedReadIR pr))) $ \o =>
      case optimizedRead o of
        ir@(MkReadIR _ _ _ _ _ (MkNestedPlan {h} root0 _ kids) paging _ _ _ _) =>
          andThen (checkCard ir root0) $ \_ =>
          andThen (case pushGroupBindingsIn ReadPush deps root0 of
                     Unchanged => Done root0
                     Pushed t1 => mapOutcome optimizedTerm (optimizeRel f t1)) $ \root =>
          let pgOut : Outcome ReadPaging
              pgOut = case paging of
                Unpaged => Done WholeRead
                Paged PageKeyset => Done KeysetRead
                Paged PageBidirectional => refuseAt ir.readAt (NotImplemented PlanBidirectionalPage)
                Paged PagePositioned => mapOutcome PositionedRead (rankDemandOf ir.readAt root) in
          andThen pgOut $ \pg =>
          andThen (termReads cs deps ir.readScans ir.readPath ir.readAt root) $ \tr =>
          andThen (readyChildren cs deps ir.readScans f ir.readPath ir.readAt h [] kids) $ \(children, cw) =>
          andThen (scansUsed ir.readPath ir.readAt ir.readScans (tr.wholes ++ cw)) $ \_ =>
          case gatherAll (verifyReadFor AsEmitted ir h root children) principals of
            Done touches => Done (MkReady (provedReadRef pr) (provedReadProofs pr) ir ir.readAt (optimizedSizes o) h root tr.demands children pg touches)
            Internal ice => Internal ice
            Refused rs => case fuel of
              S next => if not (isNil f.inclusions)
                          then attempt next principals (withoutInclusions f)
                          else emittedPinOrIce rs ir h root children principals
              Z => emittedPinOrIce rs ir h root children principals

-- A read's parameters in $n order: each scalar parameter one, each relation parameter one array of its row type.
stmtParamsOf : List (ParamSpec r) -> List (StmtParam r)
stmtParamsOf = concatMap (\p => case p of
  ScalarParam n t => [ScalarArg n t]
  RowsParam n h => [RowsArg n h])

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
    bound (RowsArg n _) = elem (ReadsRows (RowsOfParam n)) reads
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

||| The name of a stored relation's maintenance function's keys parameter: the reached keys, one array per key attribute
||| (ColumnOf).
export
reachedParam : Name
reachedParam = MkName "reached" Refl

||| The rows a stored relation's maintenance captured, as a dependent's maintenance reads them: the rows its kernels
||| removed (an update's rows before it), and those they added (after it), each one array a captured column, each a rows
||| parameter of a name no author's parameter can spell (`#` is no name character).
public export
data CapturedRows = RemovedRows | AddedRows

export
Show CapturedRows where
  show RemovedRows = "#removed"
  show AddedRows = "#added"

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

-- The $n of each binding, by its position in the statement's parameters: a scalar parameter's one slot, of the type
-- its term states; a relation parameter's one array per field, exactly its heading's fields in its heading's order.
-- A name the statement does not bind, or binds at another type or heading, is an internal error: its terms are its
-- program's own, typed by the same check that made its parameters.
export
scalarParamAt : (ps : List (StmtParam r)) -> ParamKey -> ScalarTy r -> Outcome (SqlExpr (length ps) NotNull)
scalarParamAt {r} ps name t = mapOutcome EParam (go ps)
  where
    go : (qs : List (StmtParam r)) -> Outcome (Fin (length qs))
    go [] = Internal (MkIce InPlanCatalogue (Missed (LookupMember MParameter WholeInstallation)))
    go (ScalarArg m t' :: rest) =
      if ByName m == name
        then if t' == t then Done FZ else Internal (MkIce InPlanCatalogue (Mistyping (TermType (icedTy t) (icedTy t'))))
        else mapOutcome FS (go rest)
    go (_ :: rest) = mapOutcome FS (go rest)

export
pageParamAt : (ps : List (StmtParam r)) -> PageParam r -> Outcome (SqlExpr (length ps) NotNull)
pageParamAt {r} ps pp = mapOutcome EParam (go ps)
  where
    go : (qs : List (StmtParam r)) -> Outcome (Fin (length qs))
    go [] = Internal (MkIce InPlanCatalogue (Missed (LookupMember MParameter WholeInstallation)))
    go (PageArg pp' :: rest) = if pp' == pp then Done FZ else mapOutcome FS (go rest)
    go (_ :: rest) = mapOutcome FS (go rest)

export
rowsParamAt : (ps : List (StmtParam r)) -> ParamKey -> Heading r -> Outcome (RowsBound (length ps))
rowsParamAt {r} ps key h = case rowArg ps of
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
    go (ColumnOf m a :: rest) = if ByName (case m of { ReachedKeys => reachedParam.text; WholeGroupRows => show MkWholeGroups; RemovedCaptured => show RemovedRows; AddedCaptured => show AddedRows }) == key then (a, FZ) :: map (map FS) (go rest) else map (map FS) (go rest)
    go (_ :: rest) = map (map FS) (go rest)

-- A statement's spelling over its parameters: the program's claims and stamp (the lowering's), each parameter the
-- `$n` its position binds.
paramSpelling : (Spelling r) -> ClaimSide -> (ps : List (StmtParam r)) -> (StatementSpelling r) (length ps)
paramSpelling sp side ps =
  { stmtScalarParam := (\n => scalarParamAt ps (ByName n))
  , stmtRowsParam := rowsParamAt ps
  , stmtPageParam := pageParamAt ps } (sp.statement side)

-- A constant probe's occurrence: a local key seek, an imported barrier view probe, or none for a shared test (the
-- shared test's body's occurrences are its parts', which entryProblems walks).
probeOccurrence : {0 cs : CheckedSchema} -> {0 ixp : IndexPlan cs} -> ConstProbe {r} ixp -> List ((Occurrence {r}) ixp)
probeOccurrence (BySeek p) = [MkOccurrence p.occurrence (OwnRelation p.relation p.table)
                                (IndexSeek p.seek.index p.seek.member p.seek.spelled p.seek.shape) Unlocked [MkScanPredicate p.pred.spell]]
probeOccurrence (ByImport p) = [MkOccurrence p.occurrence (Imported p.relation p.view) RowsScan Unlocked [MkScanPredicate p.pred.spell]]
probeOccurrence (ByShared _ _) = []

-- A select-list mark's occurrence: a local relation read by its planned index seek (so the index plan's fixed point
-- counts the mark as a user of its index and retains it, and `probeLocalReads` / maintenance observe its table), an
-- imported relation read through its barrier view (so `readHasImport` and `probeImportReads` observe it), or none for
-- a shared test (the shared test's body's occurrences are its parts', which `entryProblems` walks).
markOccurrence : {0 cs : CheckedSchema} -> {0 ixp : IndexPlan cs} -> MarkSql ixp -> List ((Occurrence {r}) ixp)
markOccurrence (MarkBySeek occ rel tbl sk) =
  [MkOccurrence occ (OwnRelation rel tbl) (IndexSeek sk.index sk.member sk.spelled sk.shape) Unlocked []]
markOccurrence (MarkByImport occ rel v _ _) = [MkOccurrence occ (Imported rel v) RowsScan Unlocked []]
markOccurrence (MarkOfShared _) = []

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
      scanned (ImportView occ rel v _ _) _ = one occ (Imported rel v) RowsScan
      scanned (CteRel _ _ _) _ = Done []

  fenceOccurrences : {fv : Nat} -> (ixp : IndexPlan cs) -> Tele (FencePlan {r} ixp) fv -> Fin fv -> Outcome (List ((Occurrence {r}) ixp))
  fenceOccurrences {fv = Z} _ Lin f = absurd f
  fenceOccurrences {fv = S j} ixp (t :< fp) f = case peel f of
    LastOne => case fp of
      MkFencePlan (MkFence _ _ (RegionBody _ _) _) (ChosenRegion rp) =>
        mapOutcome (++ concatMap probeOccurrence rp.region.probes) (occurrencesIn ixp t rp.region rp.plan)
      -- a statement fence's occurrences are its own problems', which occurrencesOf walks (problemsOf)
      MkFencePlan (MkFence _ _ (StatementBody _ _) _) ChosenStatement => Done []
    Earlier e => fenceOccurrences ixp t e

-- The occurrences of a planned statement: every part's (its own, each arm's, each statement fence's); a problem's are
-- its join plan's, then its marks' and constant probes'; a row's its marks' and constant probes' alone.
occurrencesOf : (ixp : IndexPlan cs) -> PlanEntry {r} ixp h -> Outcome (List ((Occurrence {r}) ixp))
occurrencesOf {r} ixp e = mapOutcome concat (gatherAll (\(_, p) => partOccurrences p) (entryProblems e))
  where
    problemOccurrences : ProblemPlan {r} ixp h' -> Outcome (List ((Occurrence {r}) ixp))
    problemOccurrences pp =
      mapOutcome (++ (concatMap markOccurrence pp.sql.marks ++ concatMap probeOccurrence pp.top.region.probes))
        (occurrencesIn ixp pp.fences pp.top.region pp.top.plan)
    partOccurrences : PlanPart {r} ixp -> Outcome (List ((Occurrence {r}) ixp))
    partOccurrences (ProblemPart pp) = problemOccurrences pp
    partOccurrences (RowPart row) = Done (concatMap markOccurrence row.rowSql.marks ++ concatMap probeOccurrence row.rowProbes)
    partOccurrences (SharedPart _ _ _) = Done []

-- A keyset page's cursor: the result columns its root region's wanted order reads (Analysis.Closure's, each key
-- the output column it orders by), in that order; the planner's anchor compares its parts with exactly these keys.
-- Over an ordered FacetUnion, each arm is decomposed under that order and every arm must agree on the cursor columns.
cursorOf : JsonPath -> (h : (Heading r)) -> Rel {r} [] [] h -> Outcome (List1 (Attribute r))
cursorOf at h (OrderLimit (FacetUnion a b rest _) spec@(ExactOrder _ Unlimited) _) =
  andThen (gatherAll armPositions (a :: b :: rest)) $ \armPos => case armPos of
    (first :: others) =>
      if all (== first) others
        then attrsAt first
        else refuseAt at (NotImplemented PageOrderAcrossRelations)
    [] => Internal (MkIce InPlanCatalogue (WasEmpty (EmptyOf MArm) (SubjectNode at)))
  where
    armPositions : Rel {r} [] [] h -> Outcome (List Nat)
    armPositions arm = andThen (decompose (mkOrderLimit arm spec)) $ \rs => case rs.regions of
      (e :: _) => case e.want of
        Wants ks => Done (map keyOutput ks)
        WantUnplanned _ => refuseAt at (NotImplemented PageOrderOfNoColumn)
      [] => Internal (MkIce InPlanCatalogue (WasEmpty (EmptyOf MRegion) WholeInstallation))
    attrsAt : List Nat -> Outcome (List1 (Attribute r))
    attrsAt ks = andThen (gatherAll (\k => case indexList k h.attributes of
                                             Found a => Done a
                                             Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn (SubjectNode at)))) ks) $ \as =>
      case as of
        (x :: xs) => Done (x ::: xs)
        [] => refuseAt at (NotImplemented PageOfAtMostOneRow)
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
||| principal's name, its dedicated law barrier view (when a consumer law reads it and Check.Published proved the
||| publisher's relation closed), and how the publisher holds the rows.
public export
record ImportBarriers where
  constructor MkImportBarriers
  publisher : IdentName
  publication : QualName
  views : TotalMap UserName QualIdent
  lawView : Maybe QualIdent
  plan : ImportPlan
  barrier : ViewBarrier

||| Each imported relation's barrier views (Ddl.Published, one per principal its publication is offered to): its
||| publisher, and each offered principal's view by the principal's name. An installation importing nothing has none.
public export
record ImportViews where
  constructor MkImportViews
  consumer : IdentName
  byRelation : TotalMap QualName ImportBarriers

||| No import.
export
noImports : IdentName -> ImportViews
noImports root = MkImportViews root emptyMap

-- Each imported relation read by an installation-level law, mapped to its dedicated law barrier view and how the publisher holds its rows.
export
lawImportTargets : ImportViews -> TotalMap QualName ImportTarget
lawImportTargets iv = mapFromList (concatMap one (mapToList iv.byRelation))
  where
    one : (QualName, ImportBarriers) -> List (QualName, ImportTarget)
    one (q, b) = case b.lawView of
      Just v => [(q, MkImportTarget v b.plan b.barrier)]
      Nothing => []

-- Each child of a nested statement planned over its parent's rows, a read's (whole or paged) and a write's read-back's
-- alike: its statement binds the parameters of `own` its term reads (readBy: the read's, or the write's), then a
-- ParentField per parent column it is sent (at their positions in its parent's result), under `side`'s claims, and leads
-- with its parent-row number (Project's UnderParents); its own children likewise, over its rows. Each is planned at the
-- program `path`'s node `at`, reading the relations it declares read whole (`scans`), `imports` through their views.
planChildrenMemo : {cs : CheckedSchema} -> {ixp : IndexPlan cs} -> PlanMemo -> IndexNames ixp.indexes -> Spelling (rosterOf (envOf cs)) -> ClaimSide
                -> DeclPath -> DeclaredScans -> JsonPath -> SizeEnv -> TotalMap QualName ImportTarget -> List (StmtParam (rosterOf (envOf cs)))
                -> (kids : List (ReadyChild {r = rosterOf (envOf cs)} cs)) -> Seeks ixp (childDemands kids)
                -> Outcome (List (PlannedChild {r = rosterOf (envOf cs)} ixp), PlanMemo)
planChildrenMemo memo _ _ _ _ _ _ _ _ _ [] _ = Done ([], memo)
planChildrenMemo memo names sp side path scans at sizes imports own (MkReadyChild n card p positions ch _ term ds grand :: more) ss =
  let (mine, rest1) = splitSeeks {xs = ds} ss
      (theirs, rest) = splitSeeks {xs = childDemands grand} rest1
      ps = readBy term own ++ map ParentField p.attributes
      statement = paramSpelling sp side ps
      inputs = MkPlanInputs (Val cs) path scans ds mine (topSizes sizes) sp.catalogue (nameAt names) 0 WholeResult imports [] 0 [] KeepDeclaredRows DefaultSeeding in
  andThen (planned at (planRelMemo memo inputs term)) $ \(pr, m1) =>
  andThen (occurrencesOf ixp pr.entry) $ \occs =>
  andThen (projected at statement UnderParents pr.entry) $ \printed =>
  andThen (planChildrenMemo m1 names sp side path scans at sizes imports own grand theirs) $ \(grandkids, m2) =>
  mapOutcome (\(others, m3) => (MkPlannedChild n card p positions ps printed occs ch pr.entry grandkids :: others, m3))
    (planChildrenMemo m2 names sp side path scans at sizes imports own more rest)

planChildren : {cs : CheckedSchema} -> {ixp : IndexPlan cs} -> IndexNames ixp.indexes -> Spelling (rosterOf (envOf cs)) -> ClaimSide
            -> DeclPath -> DeclaredScans -> JsonPath -> SizeEnv -> TotalMap QualName ImportTarget -> List (StmtParam (rosterOf (envOf cs)))
            -> (kids : List (ReadyChild {r = rosterOf (envOf cs)} cs)) -> Seeks ixp (childDemands kids)
            -> Outcome (List (PlannedChild {r = rosterOf (envOf cs)} ixp))
planChildren names sp side path scans at sizes imports own kids ss =
  mapOutcome fst (planChildrenMemo emptyPlanMemo names sp side path scans at sizes imports own kids ss)

-- One ready read planned against the installation's index plan with its own seeks there: its statement and advice
-- projected, its parameters bound $1.. by the planner, and the facts of every occurrence of the chosen plan. A keyset
-- page is two statements: its first page (the read's parameters, then the page's rows) and its page after an anchor
-- (then each anchor part, the cursor's columns at their types), each planned so. A read of an import is planned once
-- per principal, each plan reading that principal's barrier views; any other read once for all its principals. Each
-- child of a nested read is its own statement over its parent's rows (planChildren).
planReadyMemo : {cs : CheckedSchema} -> {ixp : IndexPlan cs} -> {0 v : PolicyViews (rosterOf (envOf cs))} -> PlanMemo -> IndexNames ixp.indexes -> (Spelling (rosterOf (envOf cs))) -> ImportViews -> (rd : (Ready {r = rosterOf (envOf cs)} cs) v) -> Seeks ixp (readyDemands rd)
             -> Outcome (List (PlannedRead {r = rosterOf (envOf cs)} v ixp), PlanMemo)
planReadyMemo memo names sp iv rd seeks =
  case reads of
    [] => mapOutcome (\(p, m) => ([p], m)) (planFor memo emptyMap rd.proved)
    _ :: _ => mapOutcome (\ps => (ps, memo)) (gatherAll (\p => andThen (viewsOf p) (\vs => mapOutcome fst (planFor memo vs (neSingleton p)))) (neToList rd.proved))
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
      let u = (readPrincipal p).declName.name in
      mapOutcome mapFromList (gatherAll (\q => case lookupMap q iv.byRelation of
        Found b => case lookupMap u b.views of
          Found view => Done (q, MkImportTarget view b.plan b.barrier)
          Missing => refuseAt rd.at (NotARecipient (identNameText iv.consumer) u.userNameText (identNameText b.publisher) b.publication)
        Missing => Internal (MkIce InPlanCatalogue (Missed (LookupDecl (MkDeclPath DeclRelation q))))) reads)
    rootSeeks : Seeks ixp rd.rootDemands
    rootSeeks = fst (splitSeeks {xs = rd.rootDemands} seeks)
    childSeeks : Seeks ixp (childDemands rd.children)
    childSeeks = snd (splitSeeks {xs = rd.rootDemands} seeks)
    planOne : PlanMemo -> TotalMap QualName ImportTarget -> (ps : List (StmtParam (rosterOf (envOf cs)))) -> PageStmt
           -> Outcome (PrintedSelect (length ps), List ((Occurrence {r = rosterOf (envOf cs)}) ixp), PlannedRel {r = rosterOf (envOf cs)} ixp rd.head, PlanMemo)
    planOne m0 imports ps page =
      let statement = paramSpelling sp ReaderClaims ps
          inputs = MkPlanInputs (Val cs) rd.ref.path rd.ir.readScans rd.rootDemands rootSeeks (topSizes rd.sizes) sp.catalogue (nameAt names) 0 page imports [] 0 [] KeepDeclaredRows DefaultSeeding in
      andThen (planned rd.at (planRelMemo m0 inputs rd.term)) $ \(pr, m1) =>
      andThen (occurrencesOf ixp pr.entry) $ \occs =>
      mapOutcome (\p => (p, occs, pr, m1)) (projected rd.at statement AsPlanned pr.entry)
    -- the read's statements: its root's, whole or as its page's, then its children's, one per child over its parent's
    -- rows whatever reads the root (planChildren)
    planFor : PlanMemo -> TotalMap QualName ImportTarget -> NonEmpty (ReadProof v rd.ref) -> Outcome (PlannedRead {r = rosterOf (envOf cs)} v ixp, PlanMemo)
    planFor m0 imports proved =
      let base = readBy rd.term (stmtParamsOf rd.ir.readParams)
          planKids : PlanMemo -> Outcome (List (PlannedChild {r = rosterOf (envOf cs)} ixp), PlanMemo)
          planKids m = planChildrenMemo m names sp ReaderClaims rd.ref.path rd.ir.readScans rd.at rd.sizes imports (stmtParamsOf rd.ir.readParams) rd.children childSeeks in
      case rd.paged of
        WholeRead =>
          andThen (planOne m0 imports base WholeResult) $ \(p, occs, pr, m1) =>
          mapOutcome (\(ks, m2) => (MkPlannedRead rd.ref rd.ir proved base p.statement p.advice p.advised NoPage occs rd.head pr.entry ks, m2)) (planKids m1)
        KeysetRead =>
          let first = base ++ [PageArg PageRows] in
          andThen (cursorOf rd.at rd.head rd.term) $ \cursor =>
          let after = first ++ zipWith (\j, a => PageArg (AnchorPart j a.attributeTy)) (natsBelow (length (forget cursor))) (forget cursor) in
          andThen (planOne m0 imports first FirstPage) $ \(p, occs, pr, m1) =>
          andThen (planOne m1 imports after AfterAnchor) $ \(p', occs', pr', m2) =>
          mapOutcome (\(ks, m3) => (MkPlannedRead rd.ref rd.ir proved first p.statement p.advice p.advised
                        (KeysetPage (MkAfterAnchorStmt after p' occs' rd.head pr'.entry) cursor) occs rd.head pr.entry ks, m3)) (planKids m2)
        PositionedRead d =>
          let ps = base ++ [PageArg PagePosition, PageArg PageRows] in
          andThen (rankShapeOf rd.at cs sp.catalogue d) $ \shape =>
          -- Provisional placeholder rank function names (AdviceOff, no callers); Lower.Program rewrites them once
          -- AdviceMode, table column types, and every positioned page's canonical reader set are known.
          let root = sp.catalogue.sqlNames.root
              at = MkRankAt (rankFnName root AdviceOff [] shape (RankSelect (rankDirection d.direction)))
                     (rankFnName root AdviceOff [] shape (RankSelect SortAsc))
                     (rankFnName root AdviceOff [] shape (RankCount Below))
                     (rankFnName root AdviceOff [] shape (RankCount AtOrBelow)) d.scope in
          andThen (planOne m0 imports ps (AtPosition at)) $ \(p, occs, pr, m1) =>
          mapOutcome (\(ks, m2) => (MkPlannedRead rd.ref rd.ir proved ps p.statement p.advice p.advised (PositionedPage shape d.direction) occs rd.head pr.entry ks, m2)) (planKids m1)

-- Every read's demands, then the writes': the one demand list the installation's index plan is planned over, each-- read's own seeks split off its front in order (Analysis.Index.splitSeeks).
allDemands : List ((Ready {r} cs) v) -> List (SeekDemand cs) -> List (SeekDemand cs)
allDemands [] ws = ws
allDemands (rd :: rds) ws = readyDemands rd ++ allDemands rds ws

planAll : {cs : CheckedSchema} -> {ixp : IndexPlan cs} -> {0 v : PolicyViews (rosterOf (envOf cs))} -> PlanMemo -> IndexNames ixp.indexes -> (Spelling (rosterOf (envOf cs))) -> ImportViews -> (rds : List ((Ready {r = rosterOf (envOf cs)} cs) v)) -> {ws : List (SeekDemand cs)}
       -> Seeks ixp (allDemands rds ws) -> Sifted (List (PlannedRead {r = rosterOf (envOf cs)} v ixp), Seeks ixp ws, PlanMemo)
planAll memo names sp iv rds ss =
  let (items, left) = splitReadSeeks rds ss
      plannedItems = parMap (runOne memo) items
   in mergeItems plannedItems left memo
  where
    ReadItem : Type
    ReadItem = (rd : Ready {r = rosterOf (envOf cs)} cs v ** Seeks ixp (readyDemands rd))

    splitReadSeeks : (xs : List (Ready {r = rosterOf (envOf cs)} cs v)) -> {ws' : List (SeekDemand cs)}
                  -> Seeks ixp (allDemands xs ws') -> (List ReadItem, Seeks ixp ws')
    splitReadSeeks [] s = ([], s)
    splitReadSeeks (rd :: rest) s =
      let (mine, after) = splitSeeks {xs = readyDemands rd} s
          (more, tailS) = splitReadSeeks rest after
       in ((rd ** mine) :: more, tailS)

    runOne : PlanMemo -> ReadItem -> (Gathered, List (PlannedRead {r = rosterOf (envOf cs)} v ixp))
    runOne m (rd ** mine) =
      case planReadyMemo m names sp iv rd mine of
        Done (p, _) => (Clear, p)
        o => (gathered o, [])

    mergeItems : List (Gathered, List (PlannedRead {r = rosterOf (envOf cs)} v ixp)) -> Seeks ixp ws -> PlanMemo
              -> Sifted (List (PlannedRead {r = rosterOf (envOf cs)} v ixp), Seeks ixp ws, PlanMemo)
    mergeItems [] l m = MkSifted Clear ([], l, m)
    mergeItems ((g1, p1) :: rest) l m =
      case mergeItems rest l m of
        MkSifted g2 (p2, l2, m2) => MkSifted (g1 <+> g2) (p1 ++ p2, l2, m2)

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
-- Immediate (on a key's index), plus each cross-installation foreign key into an imported relation's key
-- (`importReferences`); one enforced AtCommit is a commit-time probe, and a set-wise one its own. A write's
-- target is its declaration, so no relation is without its foreign keys.
export
nativeFksOf : (cs : CheckedSchema) -> Decl (envOf cs) KRelation -> List (NativeFk (rosterOf (envOf cs)))
nativeFksOf cs rg = concatMap native (inclusionsOut cs rg) ++ concatMap importedRef (importReferences cs)
  where
    native : CheckedInclusion cs -> List (NativeFk (rosterOf (envOf cs)))
    native (NativeInclusion i) = case nativeEnforcement i of
      Immediate _ => [MkNativeFk (declaredRef cs (nativePath i)) (declName (envOf cs) (nativeChild i)) (declName (envOf cs) (nativeParent i))
                                 (map (\p => (childPos p, parentPos p)) (neToList (nativePairs i)))
                                 (heading (envOf cs) (nativeParent i)) (relRef cs (nativeParent i))]
      AtCommit => []
    native (SetWise _) = []
    importedRef : ImportReference cs -> List (NativeFk (rosterOf (envOf cs)))
    importedRef ref =
      if ref.child == rg
        then [MkNativeFk (declaredRef cs ref.constraint) (declName (envOf cs) ref.child) (declName (envOf cs) ref.parent)
                (map (\p => (columnPos p.childColumn, columnPos p.parentColumn)) (neToList ref.pairs))
                (heading (envOf cs) ref.parent) (relRef cs ref.parent)]
        else []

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
public export
record SpellOver (0 r : Roster) where
  constructor MkSpellOver
  spellOver : {0 a : Nat} -> (CatalogRender r) -> (SqlIdent -> Outcome (SqlExpr a NotNull)) -> Outcome (SqlExpr a NotNull)

-- A relation's computed attributes, each its term over the stored row (the catalogue's Computed role) and its spelling: none, the
-- stored row its whole heading, or the stored row's heading and each.
export
computedTerms : (cs : CheckedSchema) -> Decl (envOf cs) KRelation -> (th : (Heading (rosterOf (envOf cs)))) -> (sh ** List (IdentName, AnyExpr {r = rosterOf (envOf cs)} [sh], (SpellOver (rosterOf (envOf cs)))))
computedTerms cs rg th = case concatMap computedOf (neToList (columns cs rg)) of
    [] => (th ** [])
    terms => (storedHeading (envOf cs) rg ** terms)
  where
    computedOf : Column cs rg -> List (IdentName, AnyExpr {r = rosterOf (envOf cs)} [storedHeading (envOf cs) rg], (SpellOver (rosterOf (envOf cs))))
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
  computed : List (IdentName, AnyExpr {r} [stored])
  computedSql : List (IdentName, (SpellOver r))
  full : Proj {r} [ih] (attributes th)
  given : Proj {r} [ih] (attributes th)
  differs : List (IdentName, Expr {r} [ih] TyBool)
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
export
ownerStarts : (cs : CheckedSchema) -> {0 ctx : List (Heading (rosterOf (envOf cs)))} -> Decl (envOf cs) KRelation -> List (IdentName, AnyExpr {r = rosterOf (envOf cs)} ctx)
ownerStarts cs rg = concatMap start (neToList (columns cs rg))
  where
    start : Column cs rg -> List (IdentName, AnyExpr {r = rosterOf (envOf cs)} ctx)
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
            computedNamed : AttrName -> Lookup (IdentName, AnyExpr {r = rosterOf (envOf cs)} [ih])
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
      case (clockKeyOf clk, everyFound (\c => case identName c of
                                   NotIdentName _ => Missing
                                   IsIdentName u => case lookupAssoc (Authored u) gs of
                                     Found (Written e) => Found e
                                     Found (CheckedGiven e) => Found e
                                     _ => Missing) (neToList key),
            find (\a => attributeName a == n) (attributes th)) of
        (Found k, Found es, Just a) => let (_ ** as) = argsOfAny es in Found (MkAnyExpr (attributeTy a) (EStamp k (attributeTy a) as))
        _ => Missing
    differ : (AttrName -> Lookup (IdentName, AnyExpr {r = rosterOf (envOf cs)} [ih])) -> (AttrName, AnyExpr {r = rosterOf (envOf cs)} [ih]) -> Lookup (IdentName, Expr {r = rosterOf (envOf cs)} [ih] TyBool)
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
        compareMet op (MkAnyExpr tp (ECol (MkRowIx 0 Refl) pc)) (MkAnyExpr tc (ECol (MkRowIx 1 Refl) cc))
      _ => Missing

-- Each attribute of `ch` compared against the attribute of the same name and type in `ph` (row 0 vs row 1),
-- paired through `pairByName` so two separate position orders can never be zipped.
pairedByName : CmpOp -> (ph : Heading r) -> (ch : Heading r) -> Lookup (List (Expr {r} [ph, ch] TyBool))
pairedByName op ph ch = case pairByName ph ch of
  Missing => Missing
  Found ps => everyFound (\(MkSameAttrPair t _ pc cc) =>
    compareMet op (MkAnyExpr t (ECol (MkRowIx 0 Refl) pc)) (MkAnyExpr t (ECol (MkRowIx 1 Refl) cc))) ps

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

||| A refinement's base type, by its slot (the checked schema's, Check.Catalogue.refinementBaseTy).
public export
BaseOf : Roster -> Type
BaseOf r = Slot r KRefinement -> ScalarTy r

||| A checked schema's refinements' bases.
refinementBase : (s : CheckedSchema) -> BaseOf (rosterOf (envOf s))
refinementBase s q = refinementBaseTy s (MkDecl q)

||| A column a predecessor reads, at its non-negative integer base: `natural` as itself, or a refinement over
||| `natural`/`int2`/`int4`/`int8` read at its base (`FnAtBase`, a refinement only narrowing its base, so its value is
||| the same integer and its predecessor the base's), `Missing` for any other type (Check.Schema admits a predecessor
||| over non-negative integer types alone). The base is read as `ValuesOfBase`: the probe compares integers, and no
||| interval of the refinement is asked of it.
predBase : BaseOf r -> AnyExpr {r} ctx -> Lookup (t : ScalarTy r ** Expr {r} ctx t)
predBase _ (MkAnyExpr TyNatural x) = Found (TyNatural ** x)
predBase baseOf e@(MkAnyExpr (TyRefinement q) _) = case baseOf q of
  TyNatural => unwrap TyNatural
  TyInt2 => unwrap TyInt2
  TyInt4 => unwrap TyInt4
  TyInt8 => unwrap TyInt8
  _ => Missing
  where
    unwrap : (bt : ScalarTy r) -> Lookup (t : ScalarTy r ** Expr {r} ctx t)
    unwrap bt = case applyFn (FnAtBase q bt ValuesOfBase) [e] of
      Found b => case asTyped bt b of
        IsTyped x => Found (bt ** x)
        NotTyped _ => Missing
      Missing => Missing
predBase _ _ = Missing

-- Look up the scalar type of one arm field of a sum-typed column in the checked schema.
sumFieldTy : (s : CheckedSchema) -> ScalarTy (rosterOf (envOf s)) -> Name -> Name -> Lookup (ScalarTy (rosterOf (envOf s)))
sumFieldTy s (TySum q) tg fl = case lookupAssoc tg.text (neToList (sumArms (envOf s) (MkDecl q))) of
  Found fields => lookupAssoc fl.text fields
  Missing => Missing
sumFieldTy _ _ _ _ = Missing

-- Tag-equality guard `sumTag(e) = tag` for a sum-typed expression.
sumTagGuard : (s : CheckedSchema) -> {0 ctx : List (Heading (rosterOf (envOf s)))} -> {t : ScalarTy (rosterOf (envOf s))}
           -> Expr {r = rosterOf (envOf s)} ctx t -> Name -> Lookup (Expr {r = rosterOf (envOf s)} ctx TyBool)
sumTagGuard s {t = TySum q} e tg =
  let tagTy = sumTagTy s (MkDecl q) in
  case applyFn (FnCompare CmpEq tagTy) [MkAnyExpr tagTy (ESumTag tagTy e), MkAnyExpr tagTy (ELit tagTy (LitText tg.text))] of
    Found eq => case asTyped TyBool eq of
      IsTyped b => Found b
      NotTyped _ => Missing
    Missing => Missing
sumTagGuard _ _ _ = Missing

-- A column `x` read under a side's reading against the other side's: the parent's column (row 0) at the value the
-- child's (row 1) gives it. Both values read: parent = child. The child's predecessor read: parent = (child - 1), the
-- child above zero (`readGuards`). The parent's predecessor read: parent = child + 1. Both predecessors: parent = child,
-- the child above zero. A sum-arm field read extracts `ESumField` (with the parent's tag guard when read on the parent).
readPaired : (cs : CheckedSchema) -> (ph : Heading (rosterOf (envOf cs))) -> (ch : Heading (rosterOf (envOf cs))) -> List ProbePair
          -> Lookup (List (Expr {r = rosterOf (envOf cs)} [ph, ch] TyBool))
readPaired cs ph ch pps = mapLookup concat (everyFound pair pps)
  where
    baseOf : BaseOf (rosterOf (envOf cs))
    baseOf = refinementBase cs
    andThenLookup : Lookup a -> (a -> Lookup b) -> Lookup b
    andThenLookup (Found x) f = f x
    andThenLookup Missing _ = Missing
    equalAs : (t : ScalarTy (rosterOf (envOf cs))) -> AnyExpr {r = rosterOf (envOf cs)} [ph, ch] -> AnyExpr {r = rosterOf (envOf cs)} [ph, ch]
           -> Lookup (Expr {r = rosterOf (envOf cs)} [ph, ch] TyBool)
    equalAs t x y = case applyFn (FnCompare CmpEq t) [x, y] of
      Found eq => case asTyped TyBool eq of
        IsTyped b => Found b
        NotTyped _ => Missing
      Missing => Missing
    castNat8 : Expr {r = rosterOf (envOf cs)} [ph, ch] TyNatural -> Lookup (Expr {r = rosterOf (envOf cs)} [ph, ch] TyInt8)
    castNat8 e = case applyFn (FnCast TyNatural TyInt8) [MkAnyExpr TyNatural e] of
      Found e8 => case asTyped TyInt8 e8 of
        IsTyped x => Found x
        NotTyped _ => Missing
      Missing => Missing
    -- parent = child - 1 (when subOne = True) or parent = child + 1 (when subOne = False), at their common integer base.
    shiftedPair : Bool -> AnyExpr {r = rosterOf (envOf cs)} [ph, ch] -> AnyExpr {r = rosterOf (envOf cs)} [ph, ch]
               -> Lookup (Expr {r = rosterOf (envOf cs)} [ph, ch] TyBool)
    shiftedPair subOne parent child =
      andThenLookup (predBase baseOf parent) (\(tp ** p) =>
      andThenLookup (predBase baseOf child) (\(tc ** c) =>
        case decEq tp tc of
          Yes Refl => shiftAt tp p c
          No _ => shiftMixed tp p tc c))
      where
        subOneAt : (t : ScalarTy (rosterOf (envOf cs))) -> Expr {r = rosterOf (envOf cs)} [ph, ch] t
                -> Lookup (AnyExpr {r = rosterOf (envOf cs)} [ph, ch])
        subOneAt TyNatural c = case applyFn (FnArith Sub TyNatural) [MkAnyExpr TyNatural c, MkAnyExpr TyNatural naturalOne] of
          Found d => applyFn (FnCast TyInt8 TyNatural) [d]
          Missing => Missing
        subOneAt t c = applyFn (FnArith Sub t) [MkAnyExpr t c, MkAnyExpr t (ELit t (LitInteger 1))]

        shiftAt : (t : ScalarTy (rosterOf (envOf cs))) -> Expr {r = rosterOf (envOf cs)} [ph, ch] t
               -> Expr {r = rosterOf (envOf cs)} [ph, ch] t -> Lookup (Expr {r = rosterOf (envOf cs)} [ph, ch] TyBool)
        shiftAt t p c =
          let shifted = if subOne
                then subOneAt t c
                else applyFn (FnArith Add t) [MkAnyExpr t c, MkAnyExpr t (ELit t (LitInteger 1))]
          in andThenLookup shifted (equalAs t (MkAnyExpr t p))

        shiftMixed : (tp : ScalarTy (rosterOf (envOf cs))) -> Expr {r = rosterOf (envOf cs)} [ph, ch] tp
                  -> (tc : ScalarTy (rosterOf (envOf cs))) -> Expr {r = rosterOf (envOf cs)} [ph, ch] tc
                  -> Lookup (Expr {r = rosterOf (envOf cs)} [ph, ch] TyBool)
        shiftMixed TyInt8 p TyNatural c = andThenLookup (castNat8 c) (\c8 => shiftAt TyInt8 p c8)
        shiftMixed TyNatural p TyInt8 c = andThenLookup (castNat8 p) (\p8 => shiftAt TyInt8 p8 c)
        shiftMixed _ _ _ _ = Missing
    sumExtract : {tp : ScalarTy (rosterOf (envOf cs))} -> Expr {r = rosterOf (envOf cs)} [ph, ch] tp -> Name -> Name
              -> Lookup (AnyExpr {r = rosterOf (envOf cs)} [ph, ch])
    sumExtract e tg fl = mapLookup (\ft => MkAnyExpr ft (ESumField e tg fl ft)) (sumFieldTy cs tp tg fl)
    pair : ProbePair -> Lookup (List (Expr {r = rosterOf (envOf cs)} [ph, ch] TyBool))
    pair pp = case (lookupColAt ph pp.parentAt, lookupColAt ch pp.childAt) of
      (ColFound tp pc, ColFound tc cc) =>
        let pExpr = ECol (MkRowIx 0 Refl) pc
            cExpr = ECol (MkRowIx 1 Refl) cc
            parent = MkAnyExpr tp pExpr
            child = MkAnyExpr tc cExpr
        in case (pp.childRead, pp.parentRead) of
             (AsValue, AsValue) => mapLookup (\e => [e]) (equalAs tp parent child)
             (AsPredecessor, AsPredecessor) =>
               case equalAs tp parent child of
                 Found e => Found [e]
                 Missing => andThenLookup (predBase baseOf parent) (\(t1 ** p) =>
                            andThenLookup (predBase baseOf child) (\(t2 ** c) =>
                              case decEq t1 t2 of
                                Yes Refl => mapLookup (\e => [e]) (equalAs t1 (MkAnyExpr t1 p) (MkAnyExpr t1 c))
                                No _ => Missing))
             (AsPredecessor, AsValue) => mapLookup (\e => [e]) (shiftedPair True parent child)
             (AsValue, AsPredecessor) => mapLookup (\e => [e]) (shiftedPair False parent child)
             (AsSumField ctg cfl, AsValue) =>
               andThenLookup (sumExtract cExpr ctg cfl) (\cv => mapLookup (\e => [e]) (equalAs tp parent cv))
             (AsValue, AsSumField ptg pfl) =>
               andThenLookup (sumTagGuard cs pExpr ptg) (\pg =>
               andThenLookup (sumExtract pExpr ptg pfl) (\(MkAnyExpr pt pv) =>
                 mapLookup (\e => [pg, e]) (equalAs pt (MkAnyExpr pt pv) child)))
             (AsSumField ctg cfl, AsSumField ptg pfl) =>
               andThenLookup (sumTagGuard cs pExpr ptg) (\pg =>
               andThenLookup (sumExtract pExpr ptg pfl) (\(MkAnyExpr pt pv) =>
               andThenLookup (sumExtract cExpr ctg cfl) (\cv =>
                 mapLookup (\e => [pg, e]) (equalAs pt (MkAnyExpr pt pv) cv))))
             (AsSumField ctg cfl, AsPredecessor) =>
               andThenLookup (sumExtract cExpr ctg cfl) (\cv =>
                 mapLookup (\e => [e]) (shiftedPair False parent cv))
             (AsPredecessor, AsSumField ptg pfl) =>
               andThenLookup (sumTagGuard cs pExpr ptg) (\pg =>
               andThenLookup (sumExtract pExpr ptg pfl) (\pv =>
                 mapLookup (\e => [pg, e]) (shiftedPair True pv child)))
      _ => Missing

-- The arrivals a non-plain read of the child admits: each child column read as its predecessor above zero (a row whose
-- value is 0 is no tuple of the side), and each child column read as a sum-arm field holding that arm's tag.
readGuards : (cs : CheckedSchema) -> (ch : Heading (rosterOf (envOf cs))) -> List ProbePair
          -> Lookup (List (Expr {r = rosterOf (envOf cs)} [ch] TyBool))
readGuards cs ch pps = everyFound guard (filter childGuarded pps)
  where
    baseOf : BaseOf (rosterOf (envOf cs))
    baseOf = refinementBase cs
    childGuarded : ProbePair -> Bool
    childGuarded pp = case pp.childRead of { AsValue => False; AsPredecessor => True; AsSumField _ _ => True }
    guard : ProbePair -> Lookup (Expr {r = rosterOf (envOf cs)} [ch] TyBool)
    guard pp = case (pp.childRead, lookupColAt ch pp.childAt) of
      (AsPredecessor, ColFound t cc) => case predBase baseOf (MkAnyExpr t (ECol (MkRowIx 0 Refl) cc)) of
        Found (bt ** c) => case applyFn (FnCompare CmpGt bt) [MkAnyExpr bt c, MkAnyExpr bt (ELit bt (LitInteger 0))] of
          Found gt => case asTyped TyBool gt of
            IsTyped b => Found b
            NotTyped _ => Missing
          Missing => Missing
        Missing => Missing
      (AsSumField tg _, ColFound _ cc) => sumTagGuard cs (ECol (MkRowIx 0 Refl) cc) tg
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
missingFromAll : (ch : (Heading r)) -> Rel {r} renv [] ch -> NonEmpty (Rel {r} renv [ch] ph) -> (named : List Nat) -> Lookup (kh ** Rel {r} renv [] kh)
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

-- Result of restricting any relation by a predicate over its output heading: never fails with TestStands.
data RestrictedRel : {0 r : Roster} -> List (Heading r) -> Heading r -> Type where
  RestrictedTerm : Rel {r} renv [] h -> RestrictedRel {r} renv h
  RestrictedToEmpty : RestrictedRel {r} renv h

-- Restrict any relation `rg` by predicate `p` over its output heading `h`: fuses into `Join` via `Opt.restrict`, pushes
-- into `FacetUnion` arms, `Let` bodies, and (for total predicates) `DJoin DSemi`/`DAnti` left sides, and falls back to
-- `Let rg (σ_p(AtomLet 0))` for any other shape (`GroupBy`, `OrderLimit`, non-total predicate over `DJoin`), never
-- raising `ShapeNotOneBlock`.
mutual
  restrictTotal : {0 renv : List (Heading r)} -> {0 h : Heading r} -> Rel {r} renv [] h -> Expr {r} [h] TyBool -> RestrictedRel {r} renv h
  restrictTotal rg p = case restrict rg p of
    Restricted rg' _ _ _ => RestrictedTerm rg'
    RestrictedEmpty _ => RestrictedToEmpty
    TestStands => case rg of
      DJoin DSemi l right SemiOut _ => case graded (exprGrade p) of
        IsTotal _ => case restrictTotal l p of
          RestrictedTerm l' => RestrictedTerm (mkDJoin DSemi l' right SemiOut)
          RestrictedToEmpty => RestrictedToEmpty
        MayRaises => wrapFilter rg p
      DJoin DAnti l right AntiOut _ => case graded (exprGrade p) of
        IsTotal _ => case restrictTotal l p of
          RestrictedTerm l' => RestrictedTerm (mkDJoin DAnti l' right AntiOut)
          RestrictedToEmpty => RestrictedToEmpty
        MayRaises => wrapFilter rg p
      FacetUnion a b rest _ =>
        let rA = case restrictTotal a p of { RestrictedTerm x => [x]; RestrictedToEmpty => [] }
            rB = case restrictTotal b p of { RestrictedTerm x => [x]; RestrictedToEmpty => [] }
         in case rA ++ rB ++ restrictTotalArms rest p of
          [] => RestrictedToEmpty
          [x] => RestrictedTerm x
          (x :: y :: more) => RestrictedTerm (mkFacetUnion x y more)
      Let bound body _ => case restrictTotal body p of
        RestrictedTerm b' => RestrictedTerm (mkLet bound b')
        RestrictedToEmpty => RestrictedToEmpty
      _ => wrapFilter rg p
    where
      wrapFilter : Rel {r} renv [] h -> Expr {r} [h] TyBool -> RestrictedRel {r} renv h
      wrapFilter r0 p0 = case headingOfRel r0 of
        MkHeadingOf hd => RestrictedTerm (mkLet r0 (mkJoin hd (AtomsSnoc AtomsNil (AtomLet hd (MkLetIx Z Refl))) [p0] (identityProj {ctx = []} hd) BagHead))

  restrictTotalArms : {0 renv : List (Heading r)} -> {0 h : Heading r} -> List (Rel {r} renv [] h) -> Expr {r} [h] TyBool -> List (Rel {r} renv [] h)
  restrictTotalArms [] _ = []
  restrictTotalArms (a :: as) p = case restrictTotal a p of
    RestrictedTerm a' => a' :: restrictTotalArms as p
    RestrictedToEmpty => restrictTotalArms as p

||| A term a write states, optimized and its demands read off the optimized term.
export
writeTerm : (cs : CheckedSchema) -> {0 h : Heading (rosterOf (envOf cs))} -> OptFacts (rosterOf (envOf cs)) -> Dependencies -> DeclaredScans -> DeclPath -> JsonPath
         -> Rel {r = rosterOf (envOf cs)} [] [] h -> Outcome (WriteTerm {r = rosterOf (envOf cs)} cs h)
writeTerm cs facts deps sc path at t =
  andThen (pushAndOptimize DeltaPush deps facts t) $ \(_ ** o) => mapOutcome (MkWriteTerm o) (demandsOfRel cs deps sc path at (optimizedTerm o))

||| The facts every statement of a write is optimized under: those holding after the call's writes, each of its changes'
||| targets (a statement inside the call follows a subset of them, so what holds after all of them holds there).
writeFacts : InstallationFacts r -> WriteIR r -> OptFacts r
writeFacts inst w = atStatement inst (AfterCall (writtenBy w))

||| One probe made ready: its term (the submitted projection that violates), optimized, with the demands its plan reads.
record ProbeTerm {0 r : Roster} (0 s : CheckedSchema) where
  constructor MkProbeTerm
  head : (Heading r)
  query : WriteTerm {r} s head

||| A native foreign key out of an insert's relation made ready: the inclusion and its probe, the submitted foreign-key
||| columns no parent row holds.
record ForeignKeyReady {0 r : Roster} (0 s : CheckedSchema) where
  constructor MkForeignKeyReady
  inclusion : (NativeFk r)
  probe : (ProbeTerm {r} s)

||| How an insert meets a stored row of its key: the relation stores nothing beyond its key (a row of the key is the
||| submitted row), or the probe of the submitted keys whose stored row differs on some column.
data ConflictReady : {0 r : Roster} -> (0 s : CheckedSchema) -> Type where
  KeepFirst : ConflictReady {r} s
  KeyAlone : ConflictReady {r} s
  ReplayProbe : ProbeTerm {r} s -> ConflictReady {r} s
  ReplaceProbe : List1 AttrName -> ProbeTerm {r} s -> ConflictReady {r} s

||| A fold's step, as the advance aggregates it: one per new member (count), a member column, or one field of one arm
||| of a sum-typed member column.
public export
data StepSpell : CheckedSchema -> Type where
  StepCounted : StepSpell cs
  StepValued : IdentName -> StepSpell cs
  StepArmValued : IdentName -> ScalarTy (rosterOf (envOf cs)) -> Name -> Name -> StepSpell cs

||| An end of a family's owner, as the append advances it: its monoid, its identity (the value over no member, what an
||| owner's insert writes), its step, its optional row-local member filter, and its column on the owner. A sequence's
||| count is one: the count fold of its members.
public export
record EndSpell (cs : CheckedSchema) where
  constructor MkEndSpell
  monoid : MonoidDesc
  identity : Integer
  step : StepSpell cs
  filter : Maybe (m : Decl (envOf cs) KRelation ** TupleCheck (heading (envOf cs) m))
  end : IdentName

||| What an append checks of its new members' positions: that they continue their owner's count (a sequence), or nothing
||| (a counted family's members have none).
public export
data PositionCheck = CheckPositions IdentName | UnpositionedMembers

-- The member column a check reads.
checkedNames : PositionCheck -> List IdentName
checkedNames (CheckPositions p) = [p]
checkedNames UnpositionedMembers = []

||| A member relation's family, as an insert appending to it advances it: its owner, its group paired in order with the
||| owner's key (member column, owner column), its position, its ends (the count first), and the sequence whose rule
||| its positions' check refuses under, named on the member relation.
public export
record FamilyAppend (cs : CheckedSchema) where
  constructor MkFamilyAppend
  sequence : QualName
  member : QualName
  owner : QualName
  group : List1 (IdentName, IdentName)
  positions : PositionCheck
  ends : List1 (EndSpell cs)

-- A fold's step as the advance aggregates it, and every member column its step or filter reads (none for an unfiltered count).
export
stepSpellOf : (s : CheckedSchema) -> {0 rg : Decl (envOf s) KRelation} -> FoldStep s rg m -> StepSpell s
stepSpellOf _ StepOneEach = StepCounted
stepSpellOf s (StepOf _ v) = StepValued (columnName s v)
stepSpellOf s (StepArmField _ v tag fld) = StepArmValued (columnName s v) (columnType s v) tag fld

stepDirectNames : (s : CheckedSchema) -> {0 rg : Decl (envOf s) KRelation} -> {0 m : MonoidDesc} -> FoldStep s rg m -> List IdentName
stepDirectNames _ StepOneEach = []
stepDirectNames s (StepOf _ v) = [columnName s v]
stepDirectNames s (StepArmField _ v _ _) = [columnName s v]

foldDirectNames : (s : CheckedSchema) -> CheckedFold s -> List IdentName
foldDirectNames s f =
  let stepCs = stepDirectNames s f.step
      fltCs = case f.filter of
        Nothing => []
        Just flt => concatMap (\(_, p) => case findFirst (\c => columnPos c == p) (neToList (columns s f.member)) of
                                            Found c => [columnName s c]
                                            Missing => []) (exprCols (tupleCheckPred flt))
  in nub (stepCs ++ fltCs)

||| One family an insert appends to, with its owners' locks' term (the arrivals'
||| groups), and the new members' term (the arrivals its member relation does not already hold, by its key: a replay
||| advances nothing), each made ready.
data AppendReady : {0 r : Roster} -> (0 s : CheckedSchema) -> Type where
  Appends : FamilyAppend s -> ProbeTerm {r} s -> ProbeTerm {r} s -> AppendReady {r} s

appendDemands : List (AppendReady {r} cs) -> List (SeekDemand cs) -> List (SeekDemand cs)
appendDemands [] ws = ws
appendDemands (Appends _ groups fresh :: xs) ws = groups.query.demands ++ fresh.query.demands ++ appendDemands xs ws

||| A hierarchy's relation, as an insert of it grows the hierarchy: its group, each member column paired with the owner
||| column it names (the root's columns themselves, the parent the start); its position and its count.
public export
record HierarchyGrowth where
  constructor MkHierarchyGrowth
  relation : QualName
  group : List1 (IdentName, IdentName)
  position : IdentName
  count : IdentName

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

public export
data IndexConflict = UniqueAtOtherKey | ExcludedByRange

||| A unique or overlap index of a change's relation beside its primary key: the constraint its refusal stands for, its
||| probe (the conflicting rows' primary keys), and any scans declared solely for an expression-only or equal-less
||| fallback probe.
public export
record UniqueReady {0 r : Roster} (0 s : CheckedSchema) where
  constructor MkUniqueReady
  conflict : IndexConflict
  stands : ConstraintRef
  probe : ProbeTerm {r} s
  scans : DeclaredScans

uniqueDemands : List (UniqueReady {r} cs) -> List (SeekDemand cs) -> List (SeekDemand cs)
uniqueDemands [] ws = ws
uniqueDemands (u :: us) ws = u.probe.query.demands ++ uniqueDemands us ws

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
data InputRule = SuppliedComputed IdentName | TupleRule ConstraintRef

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
  query : WriteTerm {r} s written
  ||| The rows it inserts, unordered: the arrivals a commit-time probe of a set-wise check out of its relation reads.
  arrivals : Rel {r} [] [] head
  ||| The target key's columns, the order a batch's rows are inserted (and locked) in.
  keyColumns : List Nat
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
  append : List (AppendReady {r} s)
  ||| The hierarchy its relation grows, if any: its parents advanced after the insert.
  growth : (GrowthReady {r} s)
  ||| Each unique index of its relation beside its primary key a row could meet, checked after the insert.
  uniques : List (UniqueReady {r} s)
  ||| When no post-insert probe can identify an exclusion, PostgreSQL must raise it itself.
  nativeExclusion : Bool

||| One non-key column an update by key sets: its target attribute name and the typed expression over the submitted
||| input row (`[ih]`) computing its new value (a caller-given column, or the writing transaction's timestamp / epoch
||| microseconds).
record KeyedSet (0 r : Roster) (0 ih : Heading r) where
  constructor MkKeyedSet
  attr : AttrName
  value : AnyExpr {r} [ih]

||| What a keyed change does to the stored rows of its submitted keys: sets these non-key columns (each with its typed
||| expression over the input row), or deletes them (by full primary key, primary-key prefix, or a declared secondary
||| index seek for an erasable link).
data KeyedKind : {0 r : Roster} -> (0 s : CheckedSchema) -> (0 ih : Heading r) -> Type where
  SetColumns : List1 (KeyedSet r ih) -> KeyedKind {r} s ih
  DeleteRows : KeyedKind {r} s ih
  DeleteUnderRows : KeyedKind {r} s ih
  DeleteUnderIndexRows : (seek : SeekDemand s) -> KeyedKind {r} s ih

-- The non-key columns an update sets, each paired with its typed value expression over the input row `[ih]`:
-- caller-given columns (`AssignFrom`, including any numeric widening cast), `g.transactionTime(g.timestamp)`
-- (`AssignNow`, lowered as `ETransactionTime`), and `g.transactionTime(g.int8)` or a refinement over `int8`
-- (`AssignFrom` carrying the epoch-microseconds expression over `ETransactionTime`). Computed (`GENERATED ALWAYS AS
-- (...) STORED`), kept, stamped, and database-accumulated/positioned columns are excluded from `SET`.
keyedSetsOf : (fs : List (Attribute r)) -> Assignment {r} [ih] fs -> List AttrName -> List (KeyedSet r ih)
keyedSetsOf [] AssignNil _ = []
keyedSetsOf (f :: fs) (AssignFrom e rest) key =
  let tl = keyedSetsOf fs rest key in
  if elem (attributeName f) key then tl else MkKeyedSet (attributeName f) (MkAnyExpr (attributeTy f) e) :: tl
keyedSetsOf (f :: fs) (AssignNow _ rest) key =
  let tl = keyedSetsOf fs rest key in
  if elem (attributeName f) key then tl else MkKeyedSet (attributeName f) (MkAnyExpr TyTimestamp ETransactionTime) :: tl
keyedSetsOf (_ :: fs) (AssignFilled rest) key = keyedSetsOf fs rest key
keyedSetsOf (_ :: fs) (AssignStamped _ rest) key = keyedSetsOf fs rest key
keyedSetsOf (_ :: fs) (AssignChecked _ rest) key = keyedSetsOf fs rest key
keyedSetsOf (_ :: fs) (AssignKept rest) key = keyedSetsOf fs rest key

||| An update or delete of a mutable relation by its key, made ready: its input rows ordered by the key (the order the
||| stored rows are reached and row-locked in), the key's columns (named alike in the input and the relation), and what
||| it does to them.
-- Which keyed operation a change is.
data KeyedKindOf = UpdateOf | DeleteOf | DeleteUnderOf DeleteUnderKind

record KeyedReady {0 r : Roster} (0 s : CheckedSchema) where
  constructor MkKeyedReady
  change : Nat
  target : QualName
  input : (Heading r)
  query : WriteTerm {r} s input
  key : List1 AttrName
  kind : KeyedKind {r} s input
  fact : ChangeFact
  ||| The family its member relation removes from, if any: its owners locked and their counts undone before the delete.
  remove : List (AppendReady {r} s)
  ||| Touched secondary unique, partial unique, and overlap exclusion probes caught natively on keyed updates.
  uniques : List (UniqueReady {r} s)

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

-- Direct projection from an update's assignment when every attribute is caller-given (`AssignFrom`), avoiding an extra
-- table seek on the child for full-row updates.
allAssignedFrom : Assignment {r} ctx fs -> Lookup (Proj {r} ctx fs)
allAssignedFrom AssignNil = Found ProjNil
allAssignedFrom (AssignFrom e rest) = mapLookup (ProjCons e) (allAssignedFrom rest)
allAssignedFrom _ = Missing

-- The post-update rows of `child` produced by an unguarded update or owner put (orig pre-split, c post-split): when every
-- column of `child` is `AssignFrom`, projects directly off `c.input`; otherwise (partial updates with `AssignKept`,
-- computed or database-filled columns), joins `c.input` with `child` on `child`'s primary key and projects `child.*`
-- (after the change has locked or inserted every submitted key).
updateArrivals : (cs : CheckedSchema) -> (child : Decl (envOf cs) KRelation) -> JsonPath -> DeclPath
              -> (orig, c : Change (rosterOf (envOf cs)) [])
              -> Outcome (Rel {r = rosterOf (envOf cs)} [] [] (heading (envOf cs) child))
updateArrivals cs child at path orig c = case orig.guards of
  (_ :: _) => refuseAt at (NotImplemented PlanGuardedUpdateOrDelete)
  [] => case decEq c.targetHeading (heading (envOf cs) child) of
    No _ => Internal (MkIce InPlanCatalogue (Mistyping (TwoHeadings (SubjectRelation (declName (envOf cs) child)))))
    Yes same =>
      let asg = replace {p = \h => Assignment {r = rosterOf (envOf cs)} [c.inputHeading] (attributes h)} same c.assignment in
      case c.input of
        Join _ atoms sel proj _ _ =>
          let through = throughHead atoms proj in
          case allAssignedFrom asg of
            Found full => Done (mkJoin (heading (envOf cs) child) atoms sel (substProj through full) BagHead)
            Missing =>
              andThen childPkConds $ \conds =>
                Done (mkJoin (heading (envOf cs) child) (AtomsSnoc atoms (AtomRel (relRef cs child)))
                        (map (thinExpr (Drop ThinId)) sel ++ map (substExpr (SubstKeep through)) conds)
                        (identityProj (heading (envOf cs) child)) BagHead)
        other =>
          case allAssignedFrom asg of
            Found full =>
              Done (mkLet other (mkJoin (heading (envOf cs) child) (AtomsSnoc AtomsNil (AtomLet c.inputHeading (MkLetIx 0 Refl))) [] full BagHead))
            Missing =>
              andThen childPkConds $ \conds =>
                Done (mkLet other (mkJoin (heading (envOf cs) child)
                        (AtomsSnoc (AtomsSnoc AtomsNil (AtomLet c.inputHeading (MkLetIx 0 Refl))) (AtomRel (relRef cs child)))
                        conds (identityProj (heading (envOf cs) child)) BagHead))
  where
    childPkConds : Outcome (List (Expr {r = rosterOf (envOf cs)} [heading (envOf cs) child, c.inputHeading] TyBool))
    childPkConds =
      let pkCols = neToList (primaryKey cs child)
          inPos : Column cs child -> Lookup (Nat, Nat)
          inPos col = mapLookup (\i => (i, columnPos col))
                        (indexWhere (\a => a.attributeName == Authored (columnName cs col)) (attributes c.inputHeading)) in
      case everyFound inPos pkCols of
        Missing => Internal (MkIce InPlanCatalogue (Missed (LookupMember MColumn (SubjectDecl path))))
        Found pkPairs => case pairedWith CmpEq (heading (envOf cs) child) c.inputHeading pkPairs of
          Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn (SubjectDecl path)))
          Found conds => Done conds

-- ---------------------------------------------------------------------------------------------------------------
-- Secondary unique, partial unique, and overlap exclusion conflict probes (shared by insert, put, and keyed update)

-- Every unique index beside the primary key whose plain columns do not already cover the primary key (every column is
-- NOT NULL and key columns have reflexive value equality, so equal plain columns imply equal primary key).
probedUniqueIndexes : (cs : CheckedSchema) -> (rg : Decl (envOf cs) KRelation) -> List Nat -> List (ConstraintRef, UniqueIndex cs rg)
probedUniqueIndexes cs rg key = concatMap one (uniqueIndexesOf cs rg)
  where
    one : UniqueIndex cs rg -> List (ConstraintRef, UniqueIndex cs rg)
    one ix =
      let plainCols : List Nat
          plainCols = concatMap (\kt => case kt of { KeyCol col => [columnPos col]; KeySumField _ _ _ => [] }) (neToList ix.terms) in
      if all (\j => elem j plainCols) key then []
      else case ix.origin of
        UniquePrimary => []
        UniqueImplied _ => []
        UniqueDeclared d _ => [(ConstraintDecl (declName (envOf cs) d), ix)]
        UniqueSelected d => [(ConstraintDecl (declName (envOf cs) d), ix)]

-- A temporal key supporting a PERIOD reference can include the whole primary key among its equality columns; such a
-- conflict implies equal primary keys and is already covered by the primary key.
independentOverlapKeys : (cs : CheckedSchema) -> (rg : Decl (envOf cs) KRelation) -> List Nat -> List (OverlapKeyEntry cs rg)
independentOverlapKeys cs rg key =
  filter (\k => not (all (\j => elem j (map columnPos k.equal)) key)) (overlapKeys cs rg)

hasPlainKeyCol : {0 cs : CheckedSchema} -> {0 rg : Decl (envOf cs) KRelation} -> NonEmpty (KeyTerm cs rg) -> Bool
hasPlainKeyCol ts = any (\kt => case kt of { KeyCol _ => True; KeySumField _ _ _ => False }) (neToList ts)

-- Equality between row 0 and row 1 of `[hd, hd]` on one key term (plain column or extracted sum-arm field).
keyTermEq : (cs : CheckedSchema) -> {0 rg : Decl (envOf cs) KRelation} -> (hd : Heading (rosterOf (envOf cs)))
         -> KeyTerm cs rg -> Lookup (Expr {r = rosterOf (envOf cs)} [hd, hd] TyBool)
keyTermEq _ hd (KeyCol col) = case lookupColAt hd (columnPos col) of
  ColFound t ci => case applyFn (FnCompare CmpEq t) [MkAnyExpr t (ECol (MkRowIx 0 Refl) ci), MkAnyExpr t (ECol (MkRowIx 1 Refl) ci)] of
    Found eq => case asTyped TyBool eq of { IsTyped b => Found b; NotTyped _ => Missing }
    Missing => Missing
  ColMissing => Missing
keyTermEq cs hd (KeySumField col tg fl) = case lookupColAt hd (columnPos col) of
  ColFound t ci => case sumFieldTy cs t tg fl of
    Found ft =>
      let lhs = MkAnyExpr ft (ESumField (ECol (MkRowIx 0 Refl) ci) tg fl ft)
          rhs = MkAnyExpr ft (ESumField (ECol (MkRowIx 1 Refl) ci) tg fl ft) in
      case applyFn (FnCompare CmpEq ft) [lhs, rhs] of
        Found eq => case asTyped TyBool eq of { IsTyped b => Found b; NotTyped _ => Missing }
        Missing => Missing
    Missing => Missing
  ColMissing => Missing

-- Bitmask of the nine overlapping Allen interval relations (4+8+16+32+64+512+1024+2048+4096 = 7804): exact match
-- to PostgreSQL's range overlap operator `&&` (disjoint relations before/meets/after/metBy and empty ranges return 0).
allenOverlapMask : Integer
allenOverlapMask = 7804

-- Conflict predicate between row 0 and row 1 of `[hd, hd]` for an overlap key: equality on every `k.equal` column and
-- range overlap on `k.period`.
overlapConflictEqs : (cs : CheckedSchema) -> {0 rg : Decl (envOf cs) KRelation} -> (hd : Heading (rosterOf (envOf cs)))
                  -> OverlapKeyEntry cs rg -> Lookup (List (Expr {r = rosterOf (envOf cs)} [hd, hd] TyBool))
overlapConflictEqs cs hd k =
  case (everyFound (\col => keyTermEq cs hd (KeyCol col)) k.equal, lookupColAt hd (columnPos k.period)) of
    (Found eqs, ColFound (TyRange rt) ci) =>
      case applyFn (FnRange Allen rt)
             [ MkAnyExpr (TyRange rt) (ECol (MkRowIx 0 Refl) ci)
             , MkAnyExpr TyInt4 (ELit TyInt4 (LitInteger allenOverlapMask))
             , MkAnyExpr (TyRange rt) (ECol (MkRowIx 1 Refl) ci) ] of
        Found ov => case asTyped TyBool ov of
          IsTyped b => Found (eqs ++ [b])
          NotTyped _ => Missing
        Missing => Missing
    _ => Missing

withTargetScan : DeclaredScans -> QualName -> DeclaredScans
withTargetScan sc rel = declaredScans (MkScanDeclaration rel [rel] :: scanDeclarations sc)

-- Build one native conflict probe (`PutOp` or `UpdateOp`), catching both stored-row conflicts (excluding self by PK)
-- and batch-internal conflicts among distinct PKs in `selected`. For single-row writes with no plain equality column
-- (sum-arm-only partial index or equal-less overlap key), PostgreSQL has already confirmed the constraint fired on
-- that sole row, so projecting its PK requires no scan of `rg`.
nativeConflictProbe : Dependencies -> DeclaredScans -> (cs : CheckedSchema) -> OptFacts (rosterOf (envOf cs)) -> JsonPath -> DeclPath
                   -> (rg : Decl (envOf cs) KRelation) -> List Nat -> Bool -> IndexConflict -> ConstraintRef
                   -> Rel {r = rosterOf (envOf cs)} [] [] (heading (envOf cs) rg)
                   -> List (Expr {r = rosterOf (envOf cs)} [heading (envOf cs) rg, heading (envOf cs) rg] TyBool)
                   -> List (Expr {r = rosterOf (envOf cs)} [heading (envOf cs) rg, heading (envOf cs) rg] TyBool)
                   -> Bool
                   -> Outcome (UniqueReady {r = rosterOf (envOf cs)} cs)
nativeConflictProbe deps sc cs facts at path rg key oneRow kind ref selected eqs extraStored canSeekStored =
  let rel = declName (envOf cs) rg
      subject = SubjectRelation rel
      scans = if canSeekStored || oneRow then sc else withTargetScan sc rel in
  case pairedWith CmpNe (heading (envOf cs) rg) (heading (envOf cs) rg) (map (\k => (k, k)) key) of
    Found (d :: ds) =>
      let nePred = disjoin (MkNonEmpty d ds)
          storedConds = eqs ++ (nePred :: extraStored)
          batchConds = eqs ++ [nePred]
          probeLookup : Lookup (kh ** Rel {r = rosterOf (envOf cs)} [] [] kh)
          probeLookup =
            if oneRow then
              if canSeekStored then
                probeTermOn StoredRowDiffers (heading (envOf cs) rg) selected (heading (envOf cs) rg) (relRef cs rg) storedConds key
              else
                mapLookup (\(kh ** pkProj) =>
                  (kh ** mkLet selected (mkJoin kh (AtomsSnoc AtomsNil (AtomLet (heading (envOf cs) rg) (MkLetIx 0 Refl))) [] pkProj BagHead)))
                  (keyHeadOf (heading (envOf cs) rg) key)
            else
              let letRef : Rel {r = rosterOf (envOf cs)} [heading (envOf cs) rg] [] (heading (envOf cs) rg)
                  letRef = mkJoin (heading (envOf cs) rg) (AtomsSnoc AtomsNil (AtomLet (heading (envOf cs) rg) (MkLetIx 0 Refl))) [] (identityProj (heading (envOf cs) rg)) BagHead
                  storedInner : Rel {r = rosterOf (envOf cs)} [heading (envOf cs) rg] [heading (envOf cs) rg] (heading (envOf cs) rg)
                  storedInner = mkJoin (heading (envOf cs) rg) (AtomsSnoc AtomsNil (AtomRel (relRef cs rg))) storedConds (identityProj {ctx = [heading (envOf cs) rg]} (heading (envOf cs) rg)) BagHead
                  batchInner : Rel {r = rosterOf (envOf cs)} [heading (envOf cs) rg] [heading (envOf cs) rg] (heading (envOf cs) rg)
                  batchInner = mkJoin (heading (envOf cs) rg) (AtomsSnoc AtomsNil (AtomLet (heading (envOf cs) rg) (MkLetIx 0 Refl))) batchConds (identityProj {ctx = [heading (envOf cs) rg]} (heading (envOf cs) rg)) BagHead in
              case (probeOver StoredRowDiffers (heading (envOf cs) rg) letRef storedInner key, probeOver StoredRowDiffers (heading (envOf cs) rg) letRef batchInner key) of
                (Found (kh1 ** a1), Found (kh2 ** a2)) => case decEq kh1 kh2 of
                  Yes Refl => Found (kh1 ** mkLet selected (mkFacetUnion a1 a2 []))
                  No _ => Missing
                _ => Missing in
      case probeLookup of
        Found (kh ** term) =>
          mapOutcome (\wt => MkUniqueReady kind ref (MkProbeTerm kh wt) scans)
            (writeTerm cs facts deps scans path at term)
        Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn subject))
    _ => Internal (MkIce InPlanCatalogue (PastItsEnd MKey subject))

-- Proposed post-update rows of `rg` formed by joining `c.input` (`atoms`, `sel`, `through`) with stored `rg` (`self`)
-- on the primary key, taking updated columns from `c.assignment` (`AssignFrom`/`AssignNow`), keeping untouched columns
-- from `self`, and recomputing every `Computed` column over the resulting stored row.
postUpdateRel : (cs : CheckedSchema) -> (rg : Decl (envOf cs) KRelation) -> {0 ls, out : List (Heading (rosterOf (envOf cs)))}
             -> (c : Change (rosterOf (envOf cs)) [])
             -> Atoms {r = rosterOf (envOf cs)} ls [] out -> List (Expr {r = rosterOf (envOf cs)} out TyBool)
             -> Subst {r = rosterOf (envOf cs)} [c.inputHeading] out
             -> Outcome (Rel {r = rosterOf (envOf cs)} ls [] (heading (envOf cs) rg))
postUpdateRel cs rg c atoms sel through =
  let subject = SubjectRelation (declName (envOf cs) rg) in
  case decEq c.targetHeading (heading (envOf cs) rg) of
    No _ => Internal (MkIce InPlanCatalogue (Mistyping (TwoHeadings subject)))
    Yes same =>
      let asg = replace {p = \h => Assignment {r = rosterOf (envOf cs)} [c.inputHeading] (attributes h)} same c.assignment
          gs = givenOf (attributes (heading (envOf cs) rg)) asg
          atoms' = AtomsSnoc atoms (AtomRel (relRef cs rg))
          liftIn : {0 t : ScalarTy (rosterOf (envOf cs))} -> Expr {r = rosterOf (envOf cs)} [c.inputHeading] t
                -> Expr {r = rosterOf (envOf cs)} (heading (envOf cs) rg :: out) t
          liftIn e = thinExpr (Drop ThinId) (substExpr through e)
          selfCol : AttrName -> Lookup (AnyExpr {r = rosterOf (envOf cs)} (heading (envOf cs) rg :: out))
          selfCol n = case lookupColNamed (heading (envOf cs) rg) n of
            ColFound t ci => Found (MkAnyExpr t (ECol (MkRowIx Z Refl) ci))
            ColMissing => Missing
          storedAt : AttrName -> Lookup (AnyExpr {r = rosterOf (envOf cs)} (heading (envOf cs) rg :: out))
          storedAt n = case lookupAssoc n gs of
            Found (Written (MkAnyExpr t e)) => Found (MkAnyExpr t (liftIn e))
            Found TransactionNow => Found (MkAnyExpr TyTimestamp ETransactionTime)
            _ => selfCol n
          pkEq : Column cs rg -> Lookup (Expr {r = rosterOf (envOf cs)} (heading (envOf cs) rg :: out) TyBool)
          pkEq col =
            let nm = Authored (columnName cs col) in
            case (lookupColAt (heading (envOf cs) rg) (columnPos col), lookupAssoc nm gs) of
              (ColFound t ci, Found (Written (MkAnyExpr t' e))) => case decEq t t' of
                Yes Refl => case applyFn (FnCompare CmpEq t) [MkAnyExpr t (ECol (MkRowIx Z Refl) ci), MkAnyExpr t (liftIn e)] of
                  Found eq => case asTyped TyBool eq of { IsTyped b => Found b; NotTyped _ => Missing }
                  Missing => Missing
                No _ => Missing
              (ColFound t ci, Found (CheckedGiven (MkAnyExpr t' e))) => case decEq t t' of
                Yes Refl => case applyFn (FnCompare CmpEq t) [MkAnyExpr t (ECol (MkRowIx Z Refl) ci), MkAnyExpr t (liftIn e)] of
                  Found eq => case asTyped TyBool eq of { IsTyped b => Found b; NotTyped _ => Missing }
                  Missing => Missing
                No _ => Missing
              _ => Missing in
      case computedTerms cs rg (heading (envOf cs) rg) of
        (sh ** terms) =>
          case (everyFound pkEq (neToList (primaryKey cs rg)), projNamed (attributes sh) storedAt) of
            (Found pkEqs, Found storedProj) =>
              let dropAtoms : {0 mid : List (Heading (rosterOf (envOf cs)))} -> Atoms {r = rosterOf (envOf cs)} ls [] mid -> Thin {r = rosterOf (envOf cs)} [] mid
                  dropAtoms AtomsNil = ThinId
                  dropAtoms (AtomsSnoc rest _) = Drop (dropAtoms rest)
                  dropAtoms (AtomsBuiltin rest _ _) = Drop (dropAtoms rest)
                  sigma : Subst {r = rosterOf (envOf cs)} [sh] (heading (envOf cs) rg :: out)
                  sigma = SubstRow storedProj (SubstThin (dropAtoms atoms'))
                  fullAt : AttrName -> Lookup (AnyExpr {r = rosterOf (envOf cs)} (heading (envOf cs) rg :: out))
                  fullAt n = case findFirst (\(a, _, _) => isAuthored a n) terms of
                    Found (_, MkAnyExpr t e, _) => Found (MkAnyExpr t (substExpr sigma e))
                    Missing => storedAt n in
              case projNamed (attributes (heading (envOf cs) rg)) fullAt of
                Found fullProj =>
                  Done (mkJoin (heading (envOf cs) rg) atoms' (map (thinExpr (Drop ThinId)) sel ++ pkEqs) fullProj BagHead)
                Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn subject))
            _ => Internal (MkIce InPlanCatalogue (PastItsEnd MKey subject))

-- Pre- and post-update projection for a member relation `rg` updated in place: joins `c.input` (`atoms`, `sel`,
-- `through`) with stored `rg` (`self`) on `rg`'s primary key and projects each group column in `groupPos` under its
-- authored name (from `self`), plus each fold-read column `p` in `foldPos` twice — `Positional 0 p` (stored old
-- value from `self`, including stored computed columns) and `Positional 1 p` (post-update new value via `fullAt`,
-- including recomputed computed columns and `ETransactionTime`). With `foldPos = []`, projects only the group keys.
updateFoldDeltaRel : (cs : CheckedSchema) -> (rg : Decl (envOf cs) KRelation) -> {0 ls, out : List (Heading (rosterOf (envOf cs)))}
                  -> (c : Change (rosterOf (envOf cs)) [])
                  -> Atoms {r = rosterOf (envOf cs)} ls [] out -> List (Expr {r = rosterOf (envOf cs)} out TyBool)
                  -> Subst {r = rosterOf (envOf cs)} [c.inputHeading] out
                  -> (groupPos : List Nat) -> (foldPos : List Nat)
                  -> Outcome (dh : Heading (rosterOf (envOf cs)) ** Rel {r = rosterOf (envOf cs)} ls [] dh)
updateFoldDeltaRel cs rg c atoms sel through groupPos foldPos =
  let subject = SubjectRelation (declName (envOf cs) rg) in
  case decEq c.targetHeading (heading (envOf cs) rg) of
    No _ => Internal (MkIce InPlanCatalogue (Mistyping (TwoHeadings subject)))
    Yes same =>
      let asg = replace {p = \h => Assignment {r = rosterOf (envOf cs)} [c.inputHeading] (attributes h)} same c.assignment
          gs = givenOf (attributes (heading (envOf cs) rg)) asg
          atoms' = AtomsSnoc atoms (AtomRel (relRef cs rg))
          liftIn : {0 t : ScalarTy (rosterOf (envOf cs))} -> Expr {r = rosterOf (envOf cs)} [c.inputHeading] t
                -> Expr {r = rosterOf (envOf cs)} (heading (envOf cs) rg :: out) t
          liftIn e = thinExpr (Drop ThinId) (substExpr through e)
          selfCol : AttrName -> Lookup (AnyExpr {r = rosterOf (envOf cs)} (heading (envOf cs) rg :: out))
          selfCol n = case lookupColNamed (heading (envOf cs) rg) n of
            ColFound t ci => Found (MkAnyExpr t (ECol (MkRowIx Z Refl) ci))
            ColMissing => Missing
          selfAtPos : Nat -> Lookup (AnyExpr {r = rosterOf (envOf cs)} (heading (envOf cs) rg :: out))
          selfAtPos p = case lookupColAt (heading (envOf cs) rg) p of
            ColFound t ci => Found (MkAnyExpr t (ECol (MkRowIx Z Refl) ci))
            ColMissing => Missing
          storedAt : AttrName -> Lookup (AnyExpr {r = rosterOf (envOf cs)} (heading (envOf cs) rg :: out))
          storedAt n = case lookupAssoc n gs of
            Found (Written (MkAnyExpr t e)) => Found (MkAnyExpr t (liftIn e))
            Found TransactionNow => Found (MkAnyExpr TyTimestamp ETransactionTime)
            _ => selfCol n
          pkEq : Column cs rg -> Lookup (Expr {r = rosterOf (envOf cs)} (heading (envOf cs) rg :: out) TyBool)
          pkEq col =
            let nm = Authored (columnName cs col) in
            case (lookupColAt (heading (envOf cs) rg) (columnPos col), lookupAssoc nm gs) of
              (ColFound t ci, Found (Written (MkAnyExpr t' e))) => case decEq t t' of
                Yes Refl => case applyFn (FnCompare CmpEq t) [MkAnyExpr t (ECol (MkRowIx Z Refl) ci), MkAnyExpr t (liftIn e)] of
                  Found eq => case asTyped TyBool eq of { IsTyped b => Found b; NotTyped _ => Missing }
                  Missing => Missing
                No _ => Missing
              (ColFound t ci, Found (CheckedGiven (MkAnyExpr t' e))) => case decEq t t' of
                Yes Refl => case applyFn (FnCompare CmpEq t) [MkAnyExpr t (ECol (MkRowIx Z Refl) ci), MkAnyExpr t (liftIn e)] of
                  Found eq => case asTyped TyBool eq of { IsTyped b => Found b; NotTyped _ => Missing }
                  Missing => Missing
                No _ => Missing
              _ => Missing in
      case computedTerms cs rg (heading (envOf cs) rg) of
        (sh ** terms) =>
          case (everyFound pkEq (neToList (primaryKey cs rg)), projNamed (attributes sh) storedAt) of
            (Found pkEqs, Found storedProj) =>
              let dropAtoms : {0 mid : List (Heading (rosterOf (envOf cs)))} -> Atoms {r = rosterOf (envOf cs)} ls [] mid -> Thin {r = rosterOf (envOf cs)} [] mid
                  dropAtoms AtomsNil = ThinId
                  dropAtoms (AtomsSnoc rest _) = Drop (dropAtoms rest)
                  dropAtoms (AtomsBuiltin rest _ _) = Drop (dropAtoms rest)
                  sigma : Subst {r = rosterOf (envOf cs)} [sh] (heading (envOf cs) rg :: out)
                  sigma = SubstRow storedProj (SubstThin (dropAtoms atoms'))
                  fullAt : AttrName -> Lookup (AnyExpr {r = rosterOf (envOf cs)} (heading (envOf cs) rg :: out))
                  fullAt n = case findFirst (\(a, _, _) => isAuthored a n) terms of
                    Found (_, MkAnyExpr t e, _) => Found (MkAnyExpr t (substExpr sigma e))
                    Missing => storedAt n
                  fullAtPos : Nat -> Lookup (AnyExpr {r = rosterOf (envOf cs)} (heading (envOf cs) rg :: out))
                  fullAtPos p = case indexList p (attributes (heading (envOf cs) rg)) of
                    Found a => fullAt a.attributeName
                    Missing => Missing
                  deltaAt : AttrName -> Lookup (AnyExpr {r = rosterOf (envOf cs)} (heading (envOf cs) rg :: out))
                  deltaAt n@(Authored _) = selfCol n
                  deltaAt (Positional Z p) = selfAtPos p
                  deltaAt (Positional (S Z) p) = fullAtPos p
                  deltaAt (Positional _ _) = Missing in
              case (everyFound (\p => indexList p (attributes (heading (envOf cs) rg))) (nub groupPos),
                    everyFound (\p => mapLookup (\a => (p, a.attributeTy)) (indexList p (attributes (heading (envOf cs) rg)))) (nub foldPos)) of
                (Found gAttrs, Found fTys) =>
                  let fAttrs = concatMap (\(p, t) => [MkAttribute (Positional Z p) t, MkAttribute (Positional (S Z) p) t]) fTys in
                  case mkHeading (gAttrs ++ fAttrs) of
                    AttributeTwice _ => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn subject))
                    HeadingOk dh _ => case projNamed (attributes dh) deltaAt of
                      Found deltaProj =>
                        Done (dh ** mkJoin dh atoms' (map (thinExpr (Drop ThinId)) sel ++ pkEqs) deltaProj BagHead)
                      Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn subject))
                _ => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn subject))
            _ => Internal (MkIce InPlanCatalogue (PastItsEnd MKey subject))

-- A change made ready to plan as an insert of its input's rows, or its refusal: this slice plans an insert that
-- refuses a key conflict, of one match region (a relation parameter's rows, its parameters, or a join), unguarded.
insertReady : Dependencies -> DeclaredScans -> (cs : CheckedSchema) -> OptFacts (rosterOf (envOf cs)) -> JsonPath -> DeclPath -> Nat -> ChangeFact -> (Change (rosterOf (envOf cs)) [])
           -> Outcome (InsertReady {r = rosterOf (envOf cs)} cs)
insertReady deps sc cs facts at path i fact c = case (c.op, c.guards, c.input) of
  (UpdateOp, _, _) => Internal (MkIce InPlanCatalogue (Unproduced (ShapeWriteOp Update) (SubjectDecl path)))
  (DeleteOp, _, _) => Internal (MkIce InPlanCatalogue (Unproduced (ShapeWriteOp Delete) (SubjectDecl path)))
  (DeleteUnderOp _, _, _) => Internal (MkIce InPlanCatalogue (Unproduced (ShapeWriteOp Delete) (SubjectDecl path)))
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
        andThen (writeTerm cs facts deps sc path at term) $ \query =>
        andThen (gatherAll (foreignKey key arrivals) (nativeFksOf cs rg)) $ \fks =>
        andThen (tupleFailures cs rg row) $ \rules =>
        let given = map (\(a, e) => (SuppliedComputed a, e)) row.differs in
        andThen (gatherAll (inputCheck atoms sel through row (neToList key)) (given ++ rules)) $ \ccs =>
        andThen (appendOf rg atoms sel through row arrivals) $ \ap =>
        andThen (growthOf rg arrivals) $ \gr =>
        andThen (uniqueChecks rg atoms sel through arrivals (neToList key)) $ \us =>
        -- The insert's proposed identities belong only to a new key. Later probes over a put
        -- of an owner must see the actual row under lock, including a replaced key's stored totals.
        andThen (postRows rg arrivals) $ \actual =>
        mapOutcome (\cf => MkInsertReady i q c.targetHeading row.stored query actual (neToList key) fact (filter (\fk => not (any (\a => checkedBy a fk) ap)) fks) cf ccs arity ap gr us (andB (not (isNil (overlapKeys cs rg))) (isNil us)))
          (conflictOf row.callerGiven row.stored arrivals (neToList key))
  (_, _ :: _, _) => refuseAt at (NotImplemented WriteUnplannedGuards)
  (_, [], _) => refuseAt at (NotImplemented WriteBeyondOneRegion)
  where
    postRows : (rg : Decl (envOf cs) KRelation) -> Rel {r = rosterOf (envOf cs)} [] [] c.targetHeading
            -> Outcome (Rel {r = rosterOf (envOf cs)} [] [] c.targetHeading)
    postRows rg proposed = case c.op of
      PutOp => if any (\col => case columnRole cs col of { Accumulated => True; _ => False }) (neToList (columns cs rg))
        then case decEq (heading (envOf cs) rg) c.targetHeading of
          No _ => Internal (MkIce InPlanCatalogue (Mistyping (TwoHeadings (SubjectRelation (relRefName c.target)))))
          Yes same => mapOutcome (\rows => replace {p = \h => Rel {r = rosterOf (envOf cs)} [] [] h} same rows) (updateArrivals cs rg at path c c)
        else Done proposed
      _ => Done proposed

    -- a sequence's own inclusion, when its new members' positions are checked: the check refuses a member of no owner
    -- (23514 under the sequence) before the insert, so its native foreign key never fires and no probe is planned
    checkedBy : (AppendReady {r = rosterOf (envOf cs)} cs) -> (ForeignKeyReady {r = rosterOf (envOf cs)} cs) -> Bool
    checkedBy (Appends fa _ _) fk = case (fa.positions, fk.inclusion.fkConstraint) of
      (CheckPositions _, ConstraintDecl q) => q == fa.sequence
      _ => False
    -- Each secondary unique, partial unique, and overlap exclusion index of the relation:
    -- - For `InsertOp`: checked after the insert (`ON CONFLICT DO NOTHING` skips every conflict) in deterministic
    --   order (ordinary unique indexes first, then overlap exclusion constraints). A sole independent overlap key
    --   attributes any remaining missing primary key; two or more overlap keys probe each directly.
    -- - For `PutOp`: planned as native conflict probes caught by `PlNative` on 23505/23P01, checking both stored-row
    --   collisions (excluding self by primary key) and batch-internal collisions among distinct primary keys.
    uniqueChecks : (rg : Decl (envOf cs) KRelation) -> {0 out : List (Heading (rosterOf (envOf cs)))}
                -> Atoms {r = rosterOf (envOf cs)} [] [] out -> List (Expr {r = rosterOf (envOf cs)} out TyBool)
                -> Subst {r = rosterOf (envOf cs)} [c.inputHeading] out
                -> Rel {r = rosterOf (envOf cs)} [] [] c.targetHeading -> List Nat
                -> Outcome (List (UniqueReady {r = rosterOf (envOf cs)} cs))
    uniqueChecks rg atoms sel through arrivals key = case decEq c.targetHeading (heading (envOf cs) rg) of
      No _ => Internal (MkIce InPlanCatalogue (Mistyping (TwoHeadings (SubjectRelation (relRefName c.target)))))
      Yes same =>
        let ps = probedUniqueIndexes cs rg key
            (plainPs, sumOnlyPs) = partition (\(_, ix) => hasPlainKeyCol ix.terms) ps
            orderedPs = plainPs ++ sumOnlyPs
            proposed = replace {p = \h => Rel {r = rosterOf (envOf cs)} [] [] h} same arrivals
            candidates = independentOverlapKeys cs rg key
            canUseMissingPkForSumOnly = isNil candidates && length sumOnlyPs == 1 in
        case c.op of
          InsertOp _ =>
            andThen (mapOutcome concat (gatherAll (checkInsert canUseMissingPkForSumOnly proposed) orderedPs)) $ \us =>
            case candidates of
              [] => Done us
              [k] =>
                mapOutcome (\p => us ++ [MkUniqueReady ExcludedByRange (declaredRef cs k.decl) p sc])
                  (ready sc (SubjectRelation (relRefName c.target))
                         (probeTerm NoParentHolds ph proposed ph (relRef cs rg) (map (\j => (j, j)) key) [] key))
              ks =>
                mapOutcome (\os => us ++ os) (gatherAll (checkInsertOverlap proposed) ks)
          PutOp =>
            if isNil ps && isNil candidates then Done []
            else
              let touchesAcc : List Nat -> Bool
                  touchesAcc ts = any (\col => case columnRole cs col of
                                                 Accumulated => elem (columnPos col) ts
                                                 _ => False) (neToList (columns cs rg))
                  needsAccRows = any (\(_, ix) => touchesAcc (uniqueTouchPositions cs rg ix)) ps
                                   || any (\k => touchesAcc (overlapTouchPositions cs rg k)) candidates in
              andThen (if needsAccRows then putProposedWithAcc rg atoms sel through proposed key else Done proposed) $ \putRows =>
              andThen (mapOutcome concat (gatherAll (checkPutUnique putRows) ps)) $ \us =>
              mapOutcome (\os => us ++ os) (gatherAll (checkPutOverlap putRows) candidates)
          _ => Done []
      where
        ph : Heading (rosterOf (envOf cs))
        ph = heading (envOf cs) rg
        rel : QualName
        rel = relRefName c.target
        targetScans : DeclaredScans
        targetScans = withTargetScan sc rel
        ready : DeclaredScans -> Subject -> Lookup (kh ** Rel {r = rosterOf (envOf cs)} [] [] kh) -> Outcome (ProbeTerm {r = rosterOf (envOf cs)} cs)
        ready scans _ (Found (kh ** t)) = mapOutcome (MkProbeTerm kh) (writeTerm cs facts deps scans path at t)
        ready _ what Missing = Internal (MkIce InPlanCatalogue (PastItsEnd MColumn what))
        putProposedWithAcc : (rg' : Decl (envOf cs) KRelation) -> {0 out' : List (Heading (rosterOf (envOf cs)))}
                          -> Atoms {r = rosterOf (envOf cs)} [] [] out' -> List (Expr {r = rosterOf (envOf cs)} out' TyBool)
                          -> Subst {r = rosterOf (envOf cs)} [c.inputHeading] out'
                          -> Rel {r = rosterOf (envOf cs)} [] [] (heading (envOf cs) rg') -> List Nat
                          -> Outcome (Rel {r = rosterOf (envOf cs)} [] [] (heading (envOf cs) rg'))
        putProposedWithAcc rg' atoms' sel' through' prop key' =
          andThen (postUpdateRel cs rg' c atoms' sel' through') $ \existing =>
          case pairedWith CmpEq (heading (envOf cs) rg') (heading (envOf cs) rg') (map (\j => (j, j)) key') of
            Found eqs =>
              let fresh = mkDJoin DAnti prop (mkJoin (heading (envOf cs) rg') (AtomsSnoc AtomsNil (AtomRel (relRef cs rg'))) eqs (identityProj {ctx = [heading (envOf cs) rg']} (heading (envOf cs) rg')) BagHead) AntiOut in
              Done (mkFacetUnion existing fresh [])
            Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MKey (SubjectRelation rel)))
        checkInsert : Bool -> Rel {r = rosterOf (envOf cs)} [] [] (heading (envOf cs) rg) -> (ConstraintRef, UniqueIndex cs rg)
                   -> Outcome (List (UniqueReady {r = rosterOf (envOf cs)} cs))
        checkInsert soleSumOnly arr (ref, ix) =
          let subject = SubjectRelation rel in
          case (everyFound (keyTermEq cs ph) (neToList ix.terms), pairedWith CmpNe ph ph (map (\k => (k, k)) key)) of
            (Found eqs, Found (d :: ds)) => case ix.rows of
              UniqueOverEvery =>
                mapOutcome (\u => [MkUniqueReady UniqueAtOtherKey ref u sc])
                  (ready sc subject (probeTermOn StoredRowDiffers ph arr ph (relRef cs rg) (eqs ++ [disjoin (MkNonEmpty d ds)]) key))
              UniqueOverSelected t => case restrictTotal arr (tupleCheckPred t) of
                RestrictedTerm selected =>
                  if hasPlainKeyCol ix.terms
                    then mapOutcome (\u => [MkUniqueReady UniqueAtOtherKey ref u sc])
                           (ready sc subject (probeTermOn StoredRowDiffers ph selected ph (relRef cs rg)
                                                     (eqs ++ [disjoin (MkNonEmpty d ds), substExpr (SubstKeep (SubstThin (Drop ThinId))) (tupleCheckPred t)]) key))
                    else if soleSumOnly
                      then mapOutcome (\u => [MkUniqueReady UniqueAtOtherKey ref u sc])
                             (ready sc subject (probeTerm NoParentHolds ph selected ph (relRef cs rg) (map (\j => (j, j)) key) [] key))
                      else mapOutcome (\u => [MkUniqueReady UniqueAtOtherKey ref u targetScans])
                             (ready targetScans subject (probeTermOn StoredRowDiffers ph selected ph (relRef cs rg)
                                                           (eqs ++ [disjoin (MkNonEmpty d ds), substExpr (SubstKeep (SubstThin (Drop ThinId))) (tupleCheckPred t)]) key))
                -- no inserted row is one it selects: none can meet it
                RestrictedToEmpty => Done []
            _ => Internal (MkIce InPlanCatalogue (PastItsEnd MKey subject))
        checkInsertOverlap : Rel {r = rosterOf (envOf cs)} [] [] (heading (envOf cs) rg) -> OverlapKeyEntry cs rg
                          -> Outcome (UniqueReady {r = rosterOf (envOf cs)} cs)
        checkInsertOverlap arr k =
          let subject = SubjectRelation rel
              scans = if isNil k.equal then targetScans else sc in
          case (overlapConflictEqs cs ph k, pairedWith CmpNe ph ph (map (\j => (j, j)) key)) of
            (Found eqs, Found (d :: ds)) =>
              mapOutcome (\u => MkUniqueReady ExcludedByRange (declaredRef cs k.decl) u scans)
                (ready scans subject (probeTermOn StoredRowDiffers ph arr ph (relRef cs rg) (eqs ++ [disjoin (MkNonEmpty d ds)]) key))
            _ => Internal (MkIce InPlanCatalogue (PastItsEnd MKey subject))
        checkPutUnique : Rel {r = rosterOf (envOf cs)} [] [] (heading (envOf cs) rg) -> (ConstraintRef, UniqueIndex cs rg)
                      -> Outcome (List (UniqueReady {r = rosterOf (envOf cs)} cs))
        checkPutUnique arr (ref, ix) =
          let subject = SubjectRelation rel in
          case everyFound (keyTermEq cs ph) (neToList ix.terms) of
            Found eqs => case ix.rows of
              UniqueOverEvery =>
                mapOutcome (\u => [u])
                  (nativeConflictProbe deps sc cs facts at path rg key fact.oneRow UniqueAtOtherKey ref arr eqs [] (hasPlainKeyCol ix.terms))
              UniqueOverSelected t => case restrictTotal arr (tupleCheckPred t) of
                RestrictedTerm selected =>
                  mapOutcome (\u => [u])
                    (nativeConflictProbe deps sc cs facts at path rg key fact.oneRow UniqueAtOtherKey ref selected eqs
                       [substExpr (SubstKeep (SubstThin (Drop ThinId))) (tupleCheckPred t)] (hasPlainKeyCol ix.terms))
                RestrictedToEmpty => Done []
            Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MKey subject))
        checkPutOverlap : Rel {r = rosterOf (envOf cs)} [] [] (heading (envOf cs) rg) -> OverlapKeyEntry cs rg
                       -> Outcome (UniqueReady {r = rosterOf (envOf cs)} cs)
        checkPutOverlap arr k =
          let subject = SubjectRelation rel in
          case overlapConflictEqs cs ph k of
            Found eqs =>
              nativeConflictProbe deps sc cs facts at path rg key fact.oneRow ExcludedByRange (declaredRef cs k.decl) arr eqs [] (not (isNil k.equal))
            Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MKey subject))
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
            let pairName : ColumnPair cs q.relation q.relation -> (IdentName, IdentName)
                pairName pr = (columnName cs (childColumn pr), columnName cs (parentColumn pr))
                growth = MkHierarchyGrowth (relRefName c.target) (pairName q.group.neHead ::: map pairName q.group.neTail) (columnName cs q.position) (columnName cs q.count)
            in case restrictTotal (replace {p = \h => Rel {r = rosterOf (envOf cs)} [] [] h} same arrivals) (tupleCheckPred q.members) of
                 RestrictedTerm members => mapOutcome (\query => Grows growth (MkProbeTerm (heading (envOf cs) q.relation) query)) (writeTerm cs facts deps sc path at members)
                 RestrictedToEmpty => Done NoGrowth
        _ => refuseAt at (NotImplemented PutIntoSequenceMembers)
    -- the family its member relation appends to: none, or its sequence's owner, group, position and ends (the count
    -- first, then each fold's), with the arrivals' groups (whose owners it locks) and its new members (the arrivals the
    -- relation does not hold by its key), each made ready. A drawn position, a fold's running pair and a put into the
    -- members are not yet appended to, refused at the change.
    appendOf : Decl (envOf cs) KRelation -> Atoms {r = rosterOf (envOf cs)} [] [] out -> List (Expr {r = rosterOf (envOf cs)} out TyBool) -> Subst {r = rosterOf (envOf cs)} [c.inputHeading] out
            -> InsertRow {r = rosterOf (envOf cs)} c.inputHeading c.targetHeading -> Rel {r = rosterOf (envOf cs)} [] [] c.targetHeading -> Outcome (List (AppendReady {r = rosterOf (envOf cs)} cs))
    appendOf rg atoms sel through row arrivals = gatherAll oneFamily (memberSequences cs rg)
      where
        running : CheckedFold cs -> Bool
        running f = case f.pair of
          Running _ _ => True
          NoRunning => False
        endOf : CheckedFold cs -> EndSpell cs
        endOf f = MkEndSpell f.monoid (identity f.admits)
                    (stepSpellOf cs f.step) (map (\flt => (f.member ** flt)) f.filter) (columnName cs f.end)
        stepNames : CheckedFold cs -> List IdentName
        stepNames f = foldDirectNames cs f
        positionOf : IdentName -> Lookup Nat
        positionOf n = indexWhere (\a => isAuthored n a.attributeName) (attributes c.targetHeading)
        made : Lookup (kh ** Rel {r = rosterOf (envOf cs)} [] [] kh) -> Outcome (ProbeTerm {r = rosterOf (envOf cs)} cs)
        made (Found (kh ** t)) = mapOutcome (MkProbeTerm kh) (writeTerm cs facts deps sc path at t)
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
              ends = MkEndSpell MonoidCount 0 StepCounted Nothing (columnName cs sq.count) ::: map endOf folds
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
        oneFamily : CheckedSequence cs -> Outcome (AppendReady {r = rosterOf (envOf cs)} cs)
        oneFamily sq = case (c.op, sq.ordering) of
            (InsertOp RefuseConflict, PositionedAt pos) => case (columnRole cs pos, any running (foldsOver cs sq)) of
              (ByCaller, False) => familyOf sq (CheckPositions (columnName cs pos))
              (ByCaller, True) => refuseAt at (NotImplemented FoldRunningPairAppended)
              _ => refuseAt at (NotImplemented SequenceDrawingPositions)
            -- a counted family's members: inserted, or put where its group lies in the key, so a replaced row keeps its
            -- owner and only a new key appends
            (InsertOp RefuseConflict, Unpositioned) => familyOf sq UnpositionedMembers
            (PutOp, Unpositioned) =>
              if groupInKey sq && all (\f => case (f.monoid, f.filter) of { (MonoidCount, Nothing) => True; _ => False }) (foldsOver cs sq)
                then familyOf sq UnpositionedMembers
                else refuseAt at (NotImplemented PutIntoSequenceMembers)
            _ => refuseAt at (NotImplemented PutIntoSequenceMembers)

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
        mapOutcome (\query => MkInputCheckReady rule (MkProbeTerm kh query)) (writeTerm cs facts deps sc path at term)

    readyProbe : Subject -> Lookup (kh ** Rel {r = rosterOf (envOf cs)} [] [] kh) -> Outcome (ProbeTerm {r = rosterOf (envOf cs)} cs)
    readyProbe _ (Found (kh ** t)) = mapOutcome (MkProbeTerm kh) (writeTerm cs facts deps sc path at t)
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

    -- A put writes each key once. Its duplicate probe projects the submitted keys as a bag, and its DO UPDATE sets only
    -- the non-key stored columns (computed columns are GENERATED ALWAYS AS STORED and recomputed by PostgreSQL).
    conflictOf : List AttrName -> Heading (rosterOf (envOf cs)) -> Rel {r = rosterOf (envOf cs)} [] [] c.targetHeading -> List Nat -> Outcome (ConflictReady {r = rosterOf (envOf cs)} cs)
    conflictOf given stored arrivals key = case siteOf c of
      InsertSite _ => replayOf given arrivals key
      InsertOrSelectSite _ _ => Done KeepFirst
      PutSite _ _ set => case filter (\n => any (\a => a.attributeName == n) stored.attributes) set of
        [] => refuseAt at (NotImplemented PutOfNoValues)
        (f :: fs) => case (arrivals, keyHeadOf c.targetHeading key) of
          (Join _ atoms sel proj BagHead _, Found (kh ** keys)) =>
            let term = mkJoin kh atoms sel (substProj (throughHead atoms proj) keys) BagHead in
            mapOutcome (\query => ReplaceProbe (f ::: fs) (MkProbeTerm kh query)) (writeTerm cs facts deps sc path at term)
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

||| A column of a guard term's binding row (a match region's joined row, Check.Program's): one of the input row's, by
||| its position in the relation input's heading, or one of a relation read beside it, which no guard term reads.
public export
data BoundColumn = InputColumn Nat | ReadColumn

||| How a guard term reads one row of its context: the relation the guard seeks; the insert's input row (a row of its
||| relation input's stage); a binding row, column by column; or a row no guard term reads (another relation read
||| beside the input).
public export
data GuardRow = ProbedRow | InputRow | BindingRow (List BoundColumn) | UnreadRow

||| What a guard's terms read beside its own relation: the input row (each staged row sought on its own), or the load's
||| parameters, literals and transaction time alone (one seek a load, whatever its rows).
public export
data GuardScope = OverInputRow | OverParameters

||| A relation an insert of a load reads beside its relation input: the input rows it holds of (Holding: an atom of the
||| input's region, or a semijoin's relation) or lacks (Lacking: an antijoin's) are the rows the insert writes. It is
||| sought by its whole primary key, each key column (its position in `heading`) bound to a term reading no other such
||| relation, then kept where `residual` holds; every term is over `ctx`, whose rows `rows` name in order. Whether it
||| holds is read in the state before the load, as the write function's one stratum reads it, so it is the same for
||| every document (no change over a relation input writes its relation: LoadLaws refuses that).
public export
record LoadGuard (0 r : Roster) where
  constructor MkLoadGuard
  ask : LawAsk
  relation : QualName
  heading : Heading r
  scope : GuardScope
  {0 ctx : List (Heading r)}
  rows : List GuardRow
  bound : NonEmpty (Nat, AnyExpr {r} ctx)
  residual : List (Expr {r} ctx TyBool)

||| A load's insert, read one row of its relation input `h` at a time (row 0 of `[h]`, a row of that input's stage), with
||| the facts the per-call insert derives (insertReady, through the same InsertRow, tupleFailures and inclusions): the
||| row its relation stores (`full`, a computed column by its term) and the row as the caller gave it (`given`, the
||| keys an input check names), the selection its region keeps rows by, the relations it reads beside its input
||| (`guards`: a row is written only where each holds), its relation's primary key and the columns a
||| replay compares (replayedColumns; none, a replay is identical by its key), each input check in the order the
||| per-call write runs them (each given computed value, then each tuple rule) and each foreign key out of its relation
||| PostgreSQL checks at the insert, in declaration order.
public export
record LoadInsert {0 r : Roster} (h : Heading r) where
  constructor MkLoadInsert
  change : Nat
  ||| The relation input it reads (its parameter's name, which names the input's stage).
  rows : Name
  target : QualName
  targetHeading : Heading r
  full : Proj {r} [h] (attributes targetHeading)
  given : Proj {r} [h] (attributes targetHeading)
  selection : List (Expr {r} [h] TyBool)
  guards : List (LoadGuard r)
  key : NonEmpty Nat
  replayed : List Nat
  inputChecks : List (InputRule, Expr {r} [h] TyBool)
  inclusions : List (LoadFk r)

||| A load's change as Lower.LoadLaws reads it: an insert over a relation input's rows (StagedInsert), judged document
||| by document; or a change reading no relation input (OnceALoad), which the write function runs once a load, as a
||| call's change, its refusal the load's (a raise fails the whole load, as it fails a call).
public export
data LoadChange : (0 r : Roster) -> Type where
  StagedInsert : (h : Heading r) -> LoadInsert {r} h -> LoadChange r
  OnceALoad : (target : QualName) -> LoadChange r

-- A load's change refused for what it reads beside its relation input.
loadReadRefused : JsonPath -> LoadReadFault -> Outcome a
loadReadRefused at f = refuseAt at (NotImplemented (LoadRead f))

-- What one atom of a change's input region reads: its relation input's rows (by name), a stored relation, or anything
-- else.
data LoadAtom : (0 r : Roster) -> Type where
  LoadsInput : Name -> LoadAtom r
  LoadsStored : (h : Heading r) -> RelRef {r} h -> LoadAtom r
  LoadsOther : LoadAtom r

loadAtomOf : Atom {r} renv cenv h -> LoadAtom r
loadAtomOf (AtomRows (RowsOfParam p) _) = case mkName p of
  IsName n => LoadsInput n
  EmptyName => LoadsOther
loadAtomOf (AtomRel ref@(MkRelRef _ hd _ _)) = LoadsStored hd ref
loadAtomOf _ = LoadsOther

-- A region's atoms' reads, in its row context's order (the last atom first).
loadAtomsOf : Atoms {r} renv cenv out -> List (LoadAtom r)
loadAtomsOf AtomsNil = []
loadAtomsOf (AtomsSnoc rest a) = loadAtomOf a :: loadAtomsOf rest
loadAtomsOf (AtomsBuiltin rest _ _) = LoadsOther :: loadAtomsOf rest

-- Every row of a region's context dropped (a region over no correlation row).
dropRegionRows : Atoms {r} renv [] mid -> Thin {r} [] mid
dropRegionRows AtomsNil = ThinId
dropRegionRows (AtomsSnoc rest _) = Drop (dropRegionRows rest)
dropRegionRows (AtomsBuiltin rest _ _) = Drop (dropRegionRows rest)

-- The region's row context thinned to its relation input's row, at context position k.
inputRowThin : Atoms {r} renv [] out -> Nat -> Lookup (h : Heading r ** Thin {r} [h] out)
inputRowThin (AtomsSnoc rest (AtomRows _ hd)) Z = Found (hd ** Keep (dropRegionRows rest))
inputRowThin (AtomsSnoc rest _) (S k) = mapLookup (\(h ** t) => (h ** Drop t)) (inputRowThin rest k)
inputRowThin (AtomsBuiltin rest _ _) (S k) = mapLookup (\(h ** t) => (h ** Drop t)) (inputRowThin rest k)
inputRowThin _ _ = Missing

-- An equality binding a column of context row k: the column's position and the other side, which reads not row k.
keyBindingOf : Nat -> Expr {r} ctx TyBool -> Lookup (Nat, AnyExpr {r} ctx)
keyBindingOf k (EApply (FnCompare CmpEq t) (ArgCons a (ArgCons b ArgNil))) = case (side a b, side b a) of
    (Found x, _) => Found x
    (Missing, y) => y
  where
    side : Expr {r} ctx t -> Expr {r} ctx t -> Lookup (Nat, AnyExpr {r} ctx)
    side (ECol (MkRowIx row _) c) other =
      if row == k && not (maskHas (exprMask other) k) then Found (colPos c, MkAnyExpr t other) else Missing
    side _ _ = Missing
keyBindingOf _ _ = Missing

-- A guard's terms split: each key column (at `keys`) its first binding equality, the rest kept as its residual.
guardKeyed : JsonPath -> QualName -> Nat -> NonEmpty Nat -> List (Expr {r} ctx TyBool) -> Outcome (NonEmpty (Nat, AnyExpr {r} ctx), List (Expr {r} ctx TyBool))
guardKeyed at q k keys terms =
  let numbered = indexed terms
      chosen = map (\p => findFirst (\(_, e) => case keyBindingOf k e of { Found (c, _) => c == p; Missing => False }) numbered) (neToList keys) in
  case everyFound id chosen of
    Missing => loadReadRefused at (UnkeyedRead q)
    Found picks => case concatMap bound picks of
      (x :: xs) => Done (MkNonEmpty x xs, map snd (filter (\(j, _) => not (elem j (map fst picks))) numbered))
      [] => loadReadRefused at (UnkeyedRead q)
  where
    bound : (Nat, Expr {r} ctx TyBool) -> List (Nat, AnyExpr {r} ctx)
    bound (_, e) = case keyBindingOf k e of
      Found b => [b]
      Missing => []

-- Where a conjunct of a change's input region stands: over the input row alone (or no row), or over one stored
-- relation (and maybe the input row), at its context position.
data GuardPlaced : (0 r : Roster) -> List (Heading r) -> Type where
  OverInput : Expr {r} out TyBool -> GuardPlaced r out
  OverRead : Nat -> Expr {r} out TyBool -> GuardPlaced r out

-- A change's input region read as a load insert's: its relation input (its name, its atom's place in the rule, its
-- heading and the thinning of the region's rows to its row), the selection over that row, and the guard of each stored
-- relation it reads beside it.
record GuardedRegion (0 r : Roster) (0 out : List (Heading r)) where
  constructor MkGuardedRegion
  param : Name
  inputIndex : Nat
  input : Heading r
  toInput : Thin {r} [input] out
  selection : List (Expr {r} [input] TyBool)
  guards : List (LoadGuard r)
  reads : List QualName

guardedRegionOf : {0 out : List (Heading r)} -> JsonPath -> Atoms {r} renv [] out -> List (Expr {r} out TyBool) -> Outcome (GuardedRegion r out)
guardedRegionOf {out} at atoms sel =
  let reads = indexed (loadAtomsOf atoms)
      n = length reads
      stored = concatMap storedAt reads in
  case (concatMap inputAt reads, any (\(_, a) => case a of { LoadsOther => True; _ => False }) reads) of
    ([(p, name)], False) => case inputRowThin atoms p of
      Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MAttribute WholeInstallation))
      Found (h ** thin) =>
        andThen (gatherAll (place (map fst stored)) sel) $ \placed =>
        andThen (gatherAll (local h thin) (concatMap onInput placed)) $ \kept =>
        andThen (gatherAll (guardOf p reads placed) stored) $ \gs =>
        Done (MkGuardedRegion name (minus (minus n 1) p) h thin kept gs (map (\(_, q, _) => q) stored))
    _ => loadReadRefused at ReadBeyondKeyedTests
  where
    inputAt : (Nat, LoadAtom r) -> List (Nat, Name)
    inputAt (p, LoadsInput name) = [(p, name)]
    inputAt _ = []
    storedAt : (Nat, LoadAtom r) -> List (Nat, QualName, (hd : Heading r ** RelRef {r} hd))
    storedAt (k, LoadsStored hd ref) = [(k, relRefName ref, (hd ** ref))]
    storedAt _ = []
    place : List Nat -> Expr {r} out TyBool -> Outcome (GuardPlaced r out)
    place ks e = case filter (maskHas (exprMask e)) ks of
      [] => Done (OverInput e)
      [k] => Done (OverRead k e)
      _ => loadReadRefused at ReadOfReads
    onInput : GuardPlaced r out -> List (Expr {r} out TyBool)
    onInput (OverInput e) = [e]
    onInput (OverRead _ _) = []
    local : (h : Heading r) -> Thin {r} [h] out -> Expr {r} out TyBool -> Outcome (Expr {r} [h] TyBool)
    local _ thin e = case strengthenExpr (Thinned thin) e of
      Strong e' => Done e'
      ReadsDropped => loadReadRefused at ReadBeyondKeyedTests
    onRead : Nat -> GuardPlaced r out -> List (Expr {r} out TyBool)
    onRead k (OverRead k' e) = if k == k' then [e] else []
    onRead _ (OverInput _) = []
    roleOf : Nat -> Nat -> (Nat, LoadAtom r) -> GuardRow
    roleOf p k (j, _) = if j == k then ProbedRow else if j == p then InputRow else UnreadRow
    guardOf : Nat -> List (Nat, LoadAtom r) -> List (GuardPlaced r out) -> (Nat, QualName, (hd : Heading r ** RelRef {r} hd)) -> Outcome (LoadGuard r)
    guardOf p reads placed (k, q, (hd ** ref)) =
      let terms = concatMap (onRead k) placed in
      mapOutcome (\(bound, residual) =>
          MkLoadGuard Holding q hd (if any (\e => maskHas (exprMask e) p) terms then OverInputRow else OverParameters)
            {ctx = out} (map (roleOf p k) reads) bound residual)
        (guardKeyed at q k (relRefKeys ref).neHead terms)

-- A binding row's column as a guard term reads it: the input row's (atom `i` of the rule) at its position, or another
-- relation's.
boundColumnOf : Nat -> Attribute r -> BoundColumn
boundColumnOf i a = case attributeName a of
  Positional i' j => if i' == i then InputColumn j else ReadColumn
  _ => ReadColumn

-- A binding row's column kept where it is one of the input row's (atom `i` of the rule).
keepInputColumn : Nat -> (b : Heading r) -> {0 tp : ScalarTy r} -> ColIx b tp -> Lookup (ColIx b tp)
keepInputColumn i b c = case indexList (colPos c) (attributes b) of
  Found a => case boundColumnOf i a of
    InputColumn _ => Found c
    ReadColumn => Missing
  Missing => Missing

-- A binding row's column read as the input row's (atom `i` of the rule): its column of the same position and type.
byInputColumn : Nat -> (bm : Heading r) -> (h : Heading r) -> {0 tp : ScalarTy r} -> ColIx bm tp -> Lookup (ColIx h tp)
byInputColumn i bm h (MkColIx p t _) = case indexList p (attributes bm) of
  Found a => case boundColumnOf i a of
    InputColumn j => case lookupColAt h j of
      ColFound t' c => case decEq t' t of
        Yes Refl => Found c
        No _ => Missing
      ColMissing => Missing
    ReadColumn => Missing
  Missing => Missing

-- A test of a guarded region's binding row `b` (a semijoin or an antijoin): one stored relation, sought by its whole
-- primary key, its terms reading the binding row's input columns alone.
testGuardOf : JsonPath -> Nat -> (b : Heading r) -> DKind -> Rel {r} renv [b] rh -> Outcome (LoadGuard r)
testGuardOf at i b k (Join _ (AtomsSnoc AtomsNil (AtomRel ref@(MkRelRef q hd _ _))) sel _ _ _) =
  case strengthenList (NKeep (Narrow (\c => keepInputColumn i b c) (Thinned ThinId))) sel of
    ListReadDropped => loadReadRefused at ReadOfReads
    StrongList _ =>
      mapOutcome (\(bound, residual) =>
          MkLoadGuard (case k of { DAnti => Lacking; _ => Holding }) q hd
            (if any (\e => maskHas (exprMask e) 1) sel then OverInputRow else OverParameters)
            [ProbedRow, BindingRow (map (boundColumnOf i) (attributes b))] bound residual)
        (guardKeyed at q 0 (relRefKeys ref).neHead sel)
testGuardOf at _ _ _ _ = loadReadRefused at ReadBeyondKeyedTests

-- A let's bound as a guarded region: semijoins and antijoins, each of one stored relation, over one match region, its
-- binding row `b` (the bound's heading).
data TestChain : (0 r : Roster) -> List (Heading r) -> Heading r -> Type where
  MkTestChain : (b : Heading r) -> (0 same : b = l) -> {0 out : List (Heading r)} -> Atoms {r} renv [] out -> List (Expr {r} out TyBool)
          -> List (DKind, Exists (\rh => Rel {r} renv [b] rh)) -> TestChain r renv l

withChainTest : DKind -> Rel {r} renv [l] rh -> TestChain r renv l -> TestChain r renv l
withChainTest k right (MkTestChain b same atoms sel ts) = MkTestChain b same atoms sel (ts ++ [(k, Evidence rh (rewrite same in right))])

testChainOf : JsonPath -> Rel {r} renv [] l -> Outcome (TestChain r renv l)
testChainOf _ (Join hd atoms sel _ _ _) = Done (MkTestChain hd Refl atoms sel [])
testChainOf at (DJoin DSemi left right SemiOut _) = mapOutcome (withChainTest DSemi right) (testChainOf at left)
testChainOf at (DJoin DAnti left right AntiOut _) = mapOutcome (withChainTest DAnti right) (testChainOf at left)
testChainOf at _ = loadReadRefused at ReadBeyondKeyedTests

-- A load insert's input read: its relation input (by name), that input's heading, the selection over its row, the
-- substitution of the insert's input row by it, and its guards.
record LoadInput (0 r : Roster) (0 ih : Heading r) where
  constructor MkLoadInput
  param : Name
  input : Heading r
  selection : List (Expr {r} [input] TyBool)
  through : Subst {r} [ih] [input]
  guards : List (LoadGuard r)

-- The first relation a region reads beside its input (what a row taking another's value is refused naming).
firstGuardRead : JsonPath -> GuardedRegion r out -> (QualName -> Outcome a) -> Outcome a
firstGuardRead at rr k = case rr.reads of
  (q :: _) => k q
  [] => loadReadRefused at ReadBeyondKeyedTests

-- A change's input as a load insert reads it: one match region over its relation input's rows and stored relations
-- sought by key, its head the input row's columns; or such a region let-bound under semijoins and antijoins of one
-- stored relation each, its head over the bound row (Check.Program's binding row) reading the input's columns alone.
loadInputOf : JsonPath -> Rel {r} renv [] ih -> Outcome (LoadInput r ih)
loadInputOf at (Join _ atoms sel proj _ _) =
  andThen (guardedRegionOf at atoms sel) $ \rr =>
  case strengthenProj (Thinned rr.toInput) proj of
    StrongProj p => Done (MkLoadInput rr.param rr.input rr.selection (SubstRow p (SubstThin (Drop ThinId))) rr.guards)
    ProjReadsDropped => firstGuardRead at rr (\q => loadReadRefused at (RowFromRead q))
loadInputOf at (Let bound (Join _ (AtomsSnoc AtomsNil (AtomLet bm _)) [] proj _ _) _) =
  andThen (testChainOf at bound) $ \(MkTestChain b _ atoms sel tests) =>
  andThen (guardedRegionOf at atoms sel) $ \rr =>
  andThen (gatherAll (\(k, Evidence _ inner) => testGuardOf at rr.inputIndex b k inner) tests) $ \tested =>
  case strengthenProj (Narrow (\c => byInputColumn rr.inputIndex bm rr.input c) (Thinned ThinId)) proj of
    StrongProj p => Done (MkLoadInput rr.param rr.input rr.selection (SubstRow p (SubstThin (Drop ThinId))) (rr.guards ++ tested))
    ProjReadsDropped => firstGuardRead at rr (\q => loadReadRefused at (RowFromRead q))
loadInputOf at _ = loadReadRefused at ReadBeyondKeyedTests

||| A load's change as Lower.LoadLaws judges it. A change reading no relation input is the load's once (OnceALoad).
||| A change reading one is an insert refusing a key conflict, of one match region over that input's rows and stored
||| relations each sought by its whole primary key (or such a region under semijoins and antijoins of one such relation
||| each), its row the input row's alone, into a relation no hierarchy grows, admitting caller-written sequences / counted
||| families / folds, cross-installation closed-publisher foreign keys (`importReferences`), and independent
||| `WITHOUT OVERLAPS` keys enforced by `ExclusionCheck` (StagedInsert, its guards the relations it reads beside the
||| input). Any other change over a relation input is refused at the program's node, NotImplemented (LoadWrite, or
||| LoadRead naming what it reads), never judged otherwise.
export
loadChangeOf : (cs : CheckedSchema) -> {0 ls : List (Heading (rosterOf (envOf cs)))} -> JsonPath -> Nat -> Change (rosterOf (envOf cs)) ls -> Outcome (LoadChange (rosterOf (envOf cs)))
loadChangeOf cs at i c =
  if not (any readsInput (relParams c.input)) then Done (OnceALoad (relRefName c.target)) else
  case (c.op, c.guards) of
    (InsertOp RefuseConflict, []) =>
      andThen (loadInputOf at c.input) $ \inp =>
      andThen (relationAt cs (relRefName c.target)) $ \rg =>
      let key = (relRefKeys c.target).neHead
          seqs = memberSequences cs rg
          indepOverlaps = filter (independent key) (overlapKeys cs rg) in
      case (all supportedSeq seqs, hierarchyOf cs rg, overlapAdmitted rg key indepOverlaps) of
        (True, Missing, True) =>
          andThen (insertRow cs rg c.inputHeading c.targetHeading c.assignment inp.through) $ \found => case found of
            Missing => refuseAt at (NotImplemented LoadWrite)
            Found row =>
              andThen (tupleFailures cs rg row) $ \rules =>
              let positionedSeqPaths = concatMap positionedPath seqs in
              andThen (mapOutcome concat (gatherAll (inclusion positionedSeqPaths) (inclusionsOut cs rg))) $ \localFks =>
              let impFks = concatMap (importedRef rg) (importReferences cs)
                  fks = localFks ++ impFks
                  through = inp.through
                  checks = map (\(rule, e) => (rule, substExpr through e)) (map (\(a, e) => (SuppliedComputed a, e)) row.differs ++ rules) in
              Done (StagedInsert inp.input (MkLoadInsert i inp.param (relRefName c.target) c.targetHeading (substProj through row.full) (substProj through row.given)
                            inp.selection inp.guards key (replayedColumns c.targetHeading row.callerGiven (neToList key)) checks fks))
        _ => refuseAt at (NotImplemented LoadWrite)
    _ => refuseAt at (NotImplemented LoadWrite)
  where
    readsInput : ParamRead (rosterOf (envOf cs)) -> Bool
    readsInput (ReadsRows (RowsOfParam _)) = True
    readsInput _ = False
    runningFold : CheckedFold cs -> Bool
    runningFold f = case f.pair of
      Running _ _ => True
      NoRunning => False
    supportedSeq : CheckedSequence cs -> Bool
    supportedSeq sq = case sq.ordering of
      Unpositioned => True
      PositionedAt pos => case (columnRole cs pos, any runningFold (foldsOver cs sq)) of
        (ByCaller, False) => True
        _ => False
    positionedPath : CheckedSequence cs -> List QualName
    positionedPath sq = case sq.ordering of
      PositionedAt _ => [declName (envOf cs) (nativePath sq.inclusion)]
      Unpositioned => []
    independent : NonEmpty Nat -> OverlapKeyEntry cs rg -> Bool
    independent key k = not (all (\j => elem j (map columnPos k.equal)) (neToList key))
    hasSecondaryUnique : (rg : Decl (envOf cs) KRelation) -> NonEmpty Nat -> Bool
    hasSecondaryUnique rg key = any isSec (uniqueIndexesOf cs rg)
      where
        isSec : UniqueIndex cs rg -> Bool
        isSec ix =
          let plainCols : List Nat
              plainCols = concatMap (\kt => case kt of { KeyCol col => [columnPos col]; KeySumField _ _ _ => [] }) (neToList ix.terms) in
          if all (\j => elem j plainCols) (neToList key) then False
          else case ix.origin of
            UniquePrimary => False
            UniqueImplied _ => False
            UniqueDeclared _ _ => True
            UniqueSelected _ => True
    overlapAdmitted : (rg : Decl (envOf cs) KRelation) -> NonEmpty Nat -> List (OverlapKeyEntry cs rg) -> Bool
    overlapAdmitted _ _ [] = True
    overlapAdmitted rg key [_] = case (definition cs rg, erasableGroupOf cs rg) of
      (BaseInsertOnly _, Missing) => True
      (BaseMutable _ _, Missing) => not (hasSecondaryUnique rg key)
      _ => False
    overlapAdmitted _ _ (_ :: _ :: _) = False
    inclusion : List QualName -> CheckedInclusion cs -> Outcome (List (LoadFk (rosterOf (envOf cs))))
    inclusion skip (NativeInclusion i) = case nativeEnforcement i of
      Immediate _ =>
        if elem (declName (envOf cs) (nativePath i)) skip
          then Done []
          else Done [MkLoadFk (declaredRef cs (nativePath i)) (declName (envOf cs) (nativeParent i))
                              (neMap (\p => (childPos p, parentPos p)) (nativePairs i))]
      AtCommit => Done []
    inclusion _ (SetWise _) = Done []
    importedRef : Decl (envOf cs) KRelation -> ImportReference cs -> List (LoadFk (rosterOf (envOf cs)))
    importedRef rg ref =
      if ref.child == rg
        then [MkLoadFk (declaredRef cs ref.constraint) (declName (envOf cs) ref.parent)
                       (neMap (\p => (columnPos p.childColumn, columnPos p.parentColumn)) ref.pairs)]
        else []

-- An update or delete by key made ready: its input term (parameter rows, split read, or unsplit relation expression),
-- unguarded, ordered by the target key columns ascending (named alike in the input, Check.Program), and the columns an
-- update sets (from its input, by name).
keyedReady : Dependencies -> DeclaredScans -> (cs : CheckedSchema) -> OptFacts (rosterOf (envOf cs)) -> JsonPath -> DeclPath -> Nat -> ChangeFact -> (Change (rosterOf (envOf cs)) []) -> KeyedKindOf -> Outcome (KeyedReady {r = rosterOf (envOf cs)} cs)
keyedReady deps sc cs facts at path i fact c op = case c.guards of
  (_ :: _) => refuseAt at (NotImplemented PlanGuardedUpdateOrDelete)
  [] =>
    let MkNonEmpty key _ = relRefKeys c.target in
    -- a delete under a key reaches its rows by the key's lead, or by an erasable link's declared secondary columns
    let reach = case op of
          DeleteUnderOf UnderPrimaryLead => take (length (attributes c.inputHeading)) (neToList key)
          DeleteUnderOf (UnderSecondaryCols cols) => neToList cols
          _ => neToList key in
    case everyFound (\p => indexList p (attributes c.targetHeading)) reach of
      Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn (SubjectRelation (relRefName c.target))))
      Found [] => Internal (MkIce InPlanCatalogue (WasEmpty (EmptyOf MColumn) (SubjectRelation (relRefName c.target))))
      Found (k :: ks) =>
        let names = attributeName k ::: map attributeName ks in
        case everyFound (\n => case lookupColNamed c.inputHeading n of
                                  ColFound t ix => Found (MkOrderKey (ECol (MkRowIx 0 Refl) ix) Asc)
                                  ColMissing => Missing) (forget names) of
          Found (o :: os) =>
            let orderedInput = case c.input of
                  OrderLimit _ _ _ => mkLet c.input (mkJoin c.inputHeading (AtomsSnoc AtomsNil (AtomLet c.inputHeading (MkLetIx 0 Refl))) [] (identityProj {ctx = []} c.inputHeading) BagHead)
                  Fix _ _ _ => mkLet c.input (mkJoin c.inputHeading (AtomsSnoc AtomsNil (AtomLet c.inputHeading (MkLetIx 0 Refl))) [] (identityProj {ctx = []} c.inputHeading) BagHead)
                  DJoin DMark _ _ _ _ => mkLet c.input (mkJoin c.inputHeading (AtomsSnoc AtomsNil (AtomLet c.inputHeading (MkLetIx 0 Refl))) [] (identityProj {ctx = []} c.inputHeading) BagHead)
                  _ => c.input
                term = mkOrderLimit orderedInput (ExactOrder (MkOrderBy o os) Unlimited) in
            andThen (kindOf names) $ \kind =>
            andThen (removeOf c.input) $ \remove =>
            andThen (updateUniques c.input kind (neToList key)) $ \uniques =>
            mapOutcome (\query => MkKeyedReady i (relRefName c.target) c.inputHeading query names kind fact remove uniques)
              (writeTerm cs facts deps sc path at term)
          _ => Internal (MkIce InPlanCatalogue (Missed (LookupMember MColumn (SubjectDecl path))))
  where
    -- For each family, maintain its owner accumulators before the keyed change: on DeleteOp over a counted family,
    -- lock owners and subtract the removed members' contributions (Check.Schema.Fold.Maintains m RemoveMember); on
    -- UpdateOp touching one or more folds' step or filter columns (leaving group and position untouched), lock owners
    -- and apply the exact net delta `SUM(new) - SUM(old)` across every touched invertible non-running fold
    -- (Check.Schema.Fold.IsGroup). Non-invertible (max) folds, running pairs, group-moving updates, sequence removals,
    -- and deletes under a key are refused at the change, never guessed.
    removeOf : Rel {r = rosterOf (envOf cs)} [] [] c.inputHeading -> Outcome (List (AppendReady {r = rosterOf (envOf cs)} cs))
    removeOf term = case relationNamed cs (relRefName c.target) of
      Missing => Internal (MkIce InPlanCatalogue (Missed (LookupDecl (MkDeclPath DeclRelation (relRefName c.target)))))
      Found rg => mapOutcome concat (gatherAll (oneRemoval rg) (memberSequences cs rg))
      where
        invertible : CheckedFold cs -> Bool
        invertible f = case maintainsRemoval f.monoid of
          Yes _ => True
          No _ => False
        isRunning : CheckedFold cs -> Bool
        isRunning f = case f.pair of
          Running _ _ => True
          NoRunning => False
        plainCount : CheckedFold cs -> Bool
        plainCount f = case (f.monoid, f.filter) of
          (MonoidCount, Nothing) => True
          _ => False
        inputAt : IdentName -> Lookup Nat
        inputAt n = indexWhere (\a => isAuthored n a.attributeName) (attributes c.inputHeading)
        targetAt : IdentName -> Lookup Nat
        targetAt n = indexWhere (\a => isAuthored n a.attributeName) (attributes c.targetHeading)
        removal : CheckedSequence cs -> List (CheckedFold cs) -> Outcome (AppendReady {r = rosterOf (envOf cs)} cs)
        removal sq folds =
          let MkNonEmpty p0 ps = nativePairs sq.inclusion
              pairName = \pr => (columnName cs (childColumn pr), columnName cs (parentColumn pr))
              group = pairName p0 ::: map pairName ps
              ends = MkEndSpell MonoidCount 0 StepCounted Nothing (columnName cs sq.count)
                       ::: map (\f => MkEndSpell f.monoid (identity f.admits) (stepSpellOf cs f.step)
                                        (map (\flt => (f.member ** flt)) f.filter) (columnName cs f.end)) folds
              MkNonEmpty primaryKey _ = relRefKeys c.target in
          case everyFound (\k => case indexList k (attributes c.targetHeading) of
                                    Found a => mapLookup (\i => (i, k)) (indexWhere (\b => b.attributeName == a.attributeName) (attributes c.inputHeading))
                                    Missing => Missing)
                 (neToList primaryKey) of
            Missing => refuseAt at (NotImplemented ChangingValuedFoldMember)
            Found keyPairs =>
              case (all plainCount folds, everyFound inputAt (map fst (forget group))) of
                (True, Found gpos) =>
                  case probeTerm StoredRowDiffers c.inputHeading term c.targetHeading c.target keyPairs [] gpos of
                    Found (kh ** t) =>
                      mapOutcome (\query => let gone = MkProbeTerm kh query in
                                         Appends (MkFamilyAppend (declName (envOf cs) (nativePath sq.inclusion)) (relRefName c.target) (declName (envOf cs) sq.owner)
                                                    group UnpositionedMembers ends) gone gone)
                        (writeTerm cs facts deps sc path at t)
                    Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn (SubjectRelation (relRefName c.target))))
                _ =>
                  let named = nub (map fst (forget group) ++ concatMap (foldDirectNames cs) folds) in
                  case (pairedWith CmpEq c.targetHeading c.inputHeading keyPairs, everyFound targetAt named) of
                    (Found eqs, Found npos) => case keyHeadOf c.targetHeading npos of
                      Found (kh ** proj) =>
                        let joined = mkLet term (mkJoin kh (AtomsSnoc (AtomsSnoc AtomsNil (AtomLet c.inputHeading (MkLetIx 0 Refl))) (AtomRel c.target))
                                                          eqs (substProj (SubstThin (Keep (Drop ThinId))) proj) BagHead) in
                        mapOutcome (\query => let gone = MkProbeTerm kh query in
                                           Appends (MkFamilyAppend (declName (envOf cs) (nativePath sq.inclusion)) (relRefName c.target) (declName (envOf cs) sq.owner)
                                                      group UnpositionedMembers ends) gone gone)
                          (writeTerm cs facts deps sc path at joined)
                      Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn (SubjectRelation (relRefName c.target))))
                    _ => refuseAt at (NotImplemented ChangingValuedFoldMember)
        updateDelta : Decl (envOf cs) KRelation -> CheckedSequence cs -> List1 (CheckedFold cs) -> Outcome (AppendReady {r = rosterOf (envOf cs)} cs)
        updateDelta rg sq touchedFolds =
          let MkNonEmpty p0 ps = nativePairs sq.inclusion
              pairName = \pr => (columnName cs (childColumn pr), columnName cs (parentColumn pr))
              group = pairName p0 ::: map pairName ps
              groupPos = nub (map (columnPos . childColumn) (neToList (nativePairs sq.inclusion)))
              ends = map (\f => MkEndSpell f.monoid (identity f.admits) (stepSpellOf cs f.step)
                                  (map (\flt => (f.member ** flt)) f.filter) (columnName cs f.end)) touchedFolds
              foldNames = nub (concatMap (foldDirectNames cs) (forget touchedFolds)) in
          case everyFound targetAt foldNames of
            Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn (SubjectRelation (relRefName c.target))))
            Found foldPos =>
              let groupsO : Outcome (kh ** Rel {r = rosterOf (envOf cs)} [] [] kh)
                  groupsO = case everyFound inputAt (map fst (forget group)) of
                    Found gpos => case keyHeadOf c.inputHeading gpos of
                      Found (gh ** gproj) => case term of
                        Join _ atoms sel proj BagHead _ =>
                          Done (gh ** mkJoin gh atoms sel (substProj (throughHead atoms proj) gproj) BagHead)
                        other =>
                          Done (gh ** mkLet other (mkJoin gh (AtomsSnoc AtomsNil (AtomLet c.inputHeading (MkLetIx 0 Refl))) [] gproj BagHead))
                      Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn (SubjectRelation (relRefName c.target))))
                    Missing => case term of
                      Join _ atoms sel proj BagHead _ =>
                        updateFoldDeltaRel cs rg c atoms sel (throughHead atoms proj) groupPos []
                      other =>
                        let letAtoms : Atoms {r = rosterOf (envOf cs)} [c.inputHeading] [] [c.inputHeading]
                            letAtoms = AtomsSnoc AtomsNil (AtomLet c.inputHeading (MkLetIx 0 Refl)) in
                        mapOutcome (\(gh ** r0) => (gh ** mkLet other r0))
                          (updateFoldDeltaRel cs rg c letAtoms [] (SubstThin ThinId) groupPos [])
                  deltaO : Outcome (dh ** Rel {r = rosterOf (envOf cs)} [] [] dh)
                  deltaO = case term of
                    Join _ atoms sel proj BagHead _ =>
                      updateFoldDeltaRel cs rg c atoms sel (throughHead atoms proj) groupPos foldPos
                    other =>
                      let letAtoms : Atoms {r = rosterOf (envOf cs)} [c.inputHeading] [] [c.inputHeading]
                          letAtoms = AtomsSnoc AtomsNil (AtomLet c.inputHeading (MkLetIx 0 Refl)) in
                      mapOutcome (\(dh ** r0) => (dh ** mkLet other r0))
                        (updateFoldDeltaRel cs rg c letAtoms [] (SubstThin ThinId) groupPos foldPos) in
              andThen groupsO $ \(gh ** gRel) =>
              andThen deltaO $ \(dh ** dRel) =>
              andThen (writeTerm cs facts deps sc path at gRel) $ \gQuery =>
              mapOutcome (\dQuery =>
                Appends (MkFamilyAppend (declName (envOf cs) (nativePath sq.inclusion)) (relRefName c.target) (declName (envOf cs) sq.owner)
                           group UnpositionedMembers ends)
                        (MkProbeTerm gh gQuery) (MkProbeTerm dh dQuery))
                (writeTerm cs facts deps sc path at dRel)
        oneRemoval : Decl (envOf cs) KRelation -> CheckedSequence cs -> Outcome (List (AppendReady {r = rosterOf (envOf cs)} cs))
        oneRemoval rg sq =
          let folds = foldsOver cs sq in
          case (op, sq.ordering) of
            (DeleteOf, Unpositioned) =>
              if all invertible folds then mapOutcome (\x => [x]) (removal sq folds) else refuseAt at (NotImplemented ChangingValuedFoldMember)
            (UpdateOf, _) =>
              let setCols = AC.updateDirectPositions c
                  groupPos = map (columnPos . childColumn) (neToList (nativePairs sq.inclusion))
                  touchedGroup = any (\p => elem p groupPos) setCols
                  touchedPos = case sq.ordering of
                    PositionedAt pos => elem (columnPos pos) setCols
                    Unpositioned => False
                  touchedFolds = filter (\f => any (\p => elem p setCols) (AC.foldTouchPositions cs f)) folds in
              if touchedPos then refuseAt at (NotImplemented RemovingSequenceMember)
              else if touchedGroup then refuseAt at (NotImplemented ChangingValuedFoldMember)
              else case touchedFolds of
                [] => Done []
                (f0 :: fs) =>
                  if all (\f => invertible f && not (isRunning f)) (f0 :: fs)
                    then mapOutcome (\x => [x]) (updateDelta rg sq (f0 ::: fs))
                    else refuseAt at (NotImplemented ChangingValuedFoldMember)
            (_, PositionedAt _) => refuseAt at (NotImplemented RemovingSequenceMember)
            _ => refuseAt at (NotImplemented ChangingValuedFoldMember)
    -- Native conflict probes for secondary unique indexes, partial unique indexes, and overlap keys touched by an
    -- update: a partial unique index is touched only when the update sets one of its key columns or predicate columns
    -- (including stored inputs of computed columns); disjoint updates emit zero probes.
    updateUniques : Rel {r = rosterOf (envOf cs)} [] [] c.inputHeading
                 -> KeyedKind {r = rosterOf (envOf cs)} cs c.inputHeading -> List Nat
                 -> Outcome (List (UniqueReady {r = rosterOf (envOf cs)} cs))
    updateUniques inputRel (SetColumns sets1) key = case relationNamed cs (relRefName c.target) of
      Missing => Internal (MkIce InPlanCatalogue (Missed (LookupDecl (MkDeclPath DeclRelation (relRefName c.target)))))
      Found rg =>
        let setPos : List Nat
            setPos = concatMap (\s => case indexWhere (\b => b.attributeName == s.attr) (attributes c.targetHeading) of
                                        Found p => [p]
                                        Missing => []) (forget sets1)
            touchedU = filter (\(_, ix) => any (\p => elem p setPos) (uniqueTouchPositions cs rg ix)) (probedUniqueIndexes cs rg key)
            touchedO = filter (\k => any (\p => elem p setPos) (overlapTouchPositions cs rg k)) (independentOverlapKeys cs rg key)
            subject = SubjectRelation (relRefName c.target)
            proposedOf : Outcome (Rel {r = rosterOf (envOf cs)} [] [] (heading (envOf cs) rg))
            proposedOf = case inputRel of
              Join _ atoms sel proj _ _ => postUpdateRel cs rg c atoms sel (throughHead atoms proj)
              other =>
                let letAtoms : Atoms {r = rosterOf (envOf cs)} [c.inputHeading] [] [c.inputHeading]
                    letAtoms = AtomsSnoc AtomsNil (AtomLet c.inputHeading (MkLetIx 0 Refl)) in
                mapOutcome (mkLet other) (postUpdateRel cs rg c letAtoms [] (SubstThin ThinId)) in
        if isNil touchedU && isNil touchedO then Done []
        else
          andThen proposedOf $ \proposed =>
          andThen (mapOutcome concat (gatherAll (checkUnique rg subject proposed) touchedU)) $ \us =>
          mapOutcome (\os => us ++ os) (gatherAll (checkOverlap rg subject proposed) touchedO)
      where
        checkUnique : (rg : Decl (envOf cs) KRelation) -> Subject
                   -> Rel {r = rosterOf (envOf cs)} [] [] (heading (envOf cs) rg) -> (ConstraintRef, UniqueIndex cs rg)
                   -> Outcome (List (UniqueReady {r = rosterOf (envOf cs)} cs))
        checkUnique rg subject proposed (ref, ix) = case everyFound (keyTermEq cs (heading (envOf cs) rg)) (neToList ix.terms) of
          Found eqs => case ix.rows of
            UniqueOverEvery =>
              mapOutcome (\u => [u])
                (nativeConflictProbe deps sc cs facts at path rg key fact.oneRow UniqueAtOtherKey ref proposed eqs [] (hasPlainKeyCol ix.terms))
            UniqueOverSelected t => case restrictTotal proposed (tupleCheckPred t) of
              RestrictedTerm selected =>
                mapOutcome (\u => [u])
                  (nativeConflictProbe deps sc cs facts at path rg key fact.oneRow UniqueAtOtherKey ref selected eqs
                     [substExpr (SubstKeep (SubstThin (Drop ThinId))) (tupleCheckPred t)] (hasPlainKeyCol ix.terms))
              RestrictedToEmpty => Done []
          Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MKey subject))
        checkOverlap : (rg : Decl (envOf cs) KRelation) -> Subject
                    -> Rel {r = rosterOf (envOf cs)} [] [] (heading (envOf cs) rg) -> OverlapKeyEntry cs rg
                    -> Outcome (UniqueReady {r = rosterOf (envOf cs)} cs)
        checkOverlap rg subject proposed k = case overlapConflictEqs cs (heading (envOf cs) rg) k of
          Found eqs =>
            nativeConflictProbe deps sc cs facts at path rg key fact.oneRow ExcludedByRange (declaredRef cs k.decl) proposed eqs [] (not (isNil k.equal))
          Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MKey subject))
    updateUniques _ DeleteRows _ = Done []
    updateUniques _ DeleteUnderRows _ = Done []
    updateUniques _ (DeleteUnderIndexRows _) _ = Done []
    kindOf : List1 AttrName -> Outcome (KeyedKind {r = rosterOf (envOf cs)} cs c.inputHeading)
    kindOf names = case op of
      DeleteOf => Done DeleteRows
      DeleteUnderOf UnderPrimaryLead => Done DeleteUnderRows
      DeleteUnderOf (UnderSecondaryCols cols) => case relationNamed cs (relRefName c.target) of
        Missing => Internal (MkIce InPlanCatalogue (Missed (LookupDecl (MkDeclPath DeclRelation (relRefName c.target)))))
        Found rg =>
          mapOutcome (\eqs => DeleteUnderIndexRows (MkSeekDemand rg eqs NoRange [] TargetRow path at [] BtreeSeek))
            (columnsAt cs rg (sort (nub (map cast (neToList cols)))))
      UpdateOf => case keyedSetsOf (attributes c.targetHeading) c.assignment (forget names) of
        (s :: ss) => Done (SetColumns (s ::: ss))
        [] => refuseAt at (NotImplemented PlanUpdateSettingNothing)

-- A change made ready by its operation.
changeReady : Dependencies -> DeclaredScans -> (cs : CheckedSchema) -> OptFacts (rosterOf (envOf cs)) -> JsonPath -> DeclPath -> Nat -> ChangeFact -> (Change (rosterOf (envOf cs)) []) -> Outcome (ChangeReady {r = rosterOf (envOf cs)} cs)
changeReady deps sc cs facts at path i fact c = case c.op of
  UpdateOp => mapOutcome KeyedChange (keyedReady deps sc cs facts at path i fact c UpdateOf)
  DeleteOp => mapOutcome KeyedChange (keyedReady deps sc cs facts at path i fact c DeleteOf)
  DeleteUnderOp k => mapOutcome KeyedChange (keyedReady deps sc cs facts at path i fact c (DeleteUnderOf k))
  _ => mapOutcome InsertChange (insertReady deps sc cs facts at path i fact c)

insertsOf : List (ChangeReady {r} cs) -> List (InsertReady {r} cs)
insertsOf = concatMap (\cr => case cr of { InsertChange ir => [ir]; KeyedChange _ => [] })

||| What a locking probe answers (LocksParents):
||| - `ArrivalsAnswer`: the planned rows themselves, by their key positions (arriving child rows no locked parent holds);
||| - `ChildrenAnswer`: the rows of `child` at a planned value no locked parent holds (delete leavers), sought by
|||   `childSeek` (its paired columns' seek), `pairs` each planned row's position with the child position it lands on,
|||   filtered by `childRows`;
||| - `KeyedChildrenAnswer`: the rows of `child` matching a planned parent primary key (put leavers), sought by
|||   `childSeek` (the child columns paired with the parent's primary key), `keyPairs` each planned row's position with
|||   the child key position it lands on, `checkPairs` each paired (child, parent) position tested against the locked
|||   parent rows, filtered by `childRows`.
||| An additional sum-arm field match on the outer child row of a locking leavers probe: `c.<childCol>` holds `tag` and
||| its arm field `field` equals `r.<inputPos>` from the deleted/put parent row.
public export
record ChildSumMatch where
  constructor MkChildSumMatch
  inputPos : Nat
  childColPos : Nat
  tag : Name
  field : Name

public export
data LockedAnswers : (0 s : CheckedSchema) -> Type where
  ArrivalsAnswer : (key : NonEmpty Nat) -> LockedAnswers s
  ChildrenAnswer : (child : Decl (envOf s) KRelation) -> (childSeek : SeekDemand s) -> (pairs : List (Nat, Nat))
                -> (sumMatches : List ChildSumMatch)
                -> (childRows : SideRowsIR {r = rosterOf (envOf s)} (heading (envOf s) child)) -> LockedAnswers s
  KeyedChildrenAnswer : (child : Decl (envOf s) KRelation) -> (childSeek : SeekDemand s) -> (keyPairs : List (Nat, Nat))
                     -> (sumKeyMatches : List ChildSumMatch)
                     -> (checkPairs : NonEmpty (Nat, SideRead, Nat))
                     -> (childRows : SideRowsIR {r = rosterOf (envOf s)} (heading (envOf s) child)) -> LockedAnswers s

||| How a commit-time probe reads the parent its answer rests on: plainly (its rows only arrive, or are a definition's),
||| its term the violation query; or, where the parent may lose rows, locking the parent rows at the planned rows' values
||| (`lockPairs`: each planned row's position with the parent position it seeks on) in the parent's key order under
||| `share`, filtered by `parentRows` and projecting `parentProjected`, sought by `parentSeek`, its answers read against
||| the locked rows alone (Plan.Dml's DmlLockingProbe, one statement): the parent row an answer rests on is one it holds
||| a lock on, so no concurrent write moves it away before the prober ends (Check.Schema.SetWise, ParentLock).
public export
data ProbeRead : (0 s : CheckedSchema) -> Type where
  ReadsPlainly : ProbeRead s
  LocksParents : (parent : Decl (envOf s) KRelation) -> (parentSeek : SeekDemand s) -> (lockPairs : NonEmpty (Nat, Nat))
              -> (parentProjected : NonEmpty Nat) -> (parentRows : SideRowsIR {r = rosterOf (envOf s)} (heading (envOf s) parent))
              -> (share : ParentLock) -> (answers : LockedAnswers s) -> ProbeRead s

||| A locking probe's own demands: its parent's seek, then its children's.
readDemands : ProbeRead s -> List (SeekDemand s)
readDemands ReadsPlainly = []
readDemands (LocksParents _ parentSeek _ _ _ _ (ArrivalsAnswer _)) = [parentSeek]
readDemands (LocksParents _ parentSeek _ _ _ _ (ChildrenAnswer _ childSeek _ _ _)) = [parentSeek, childSeek]
readDemands (LocksParents _ parentSeek _ _ _ _ (KeyedChildrenAnswer _ childSeek _ _ _ _)) = [parentSeek, childSeek]

-- A commit-time probe made ready: the inclusion dependency it checks (its constraint and child relation), its term and
-- the demands its plan reads off that term, and how it reads the parent its answer rests on (`reads`). A plain probe's
-- term is the arrivals no parent row holds: `let a = (arrivals ▷ σ_pairs parent) in π_key a`, the arrivals the insert of
-- the child's rows reads (Plan.Rel plans the antijoin's inner side by its own planned seek of the parent), each
-- counterexample named by the child's primary key (the rows a refusal names). A locking probe's term is the rows its lock
-- and its answers read (LocksParents).
public export
record ProbeReady {0 r : Roster} (0 s : CheckedSchema) where
  constructor MkProbeReady
  inclusion : ConstraintRef
  child : QualName
  head : (Heading r)
  query : WriteTerm {r} s head
  reads : ProbeRead s

||| A probe's demands, in the order its plan splits them: its term's, then its lock's.
probeReadyDemands : ProbeReady {r} s -> List (SeekDemand s)
probeReadyDemands p = p.query.demands ++ readDemands p.reads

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

-- An inclusion's sides' typed selections (SideRowsIR), aligned to the sides' headings.
sideRowsOf : (ls : LogicalSet) -> (child, parent : Decl (envOf (schemaOf ls)) KRelation) -> DeclPath -> SetWiseLaw
          -> (childReads : List Nat) -> (parentReads : List Nat)
          -> Outcome (SideRowsIR {r = SetRoster ls} (heading (envOf (schemaOf ls)) child), SideRowsIR {r = SetRoster ls} (heading (envOf (schemaOf ls)) parent))
sideRowsOf _ _ _ _ _ [] [] = Done (EveryRowIR, EveryRowIR)
sideRowsOf ls child parent path law _ _ = case inclusionSides ls path law of
  Missing => Internal (MkIce InPlanCatalogue (Missed (LookupDecl path)))
  Found sides => case (decEq sides.childHeading (heading (envOf (schemaOf ls)) child), decEq sides.parentHeading (heading (envOf (schemaOf ls)) parent)) of
    (Yes cEq, Yes pEq) => Done (replace {p = SideRowsIR} cEq sides.childRows, replace {p = SideRowsIR} pEq sides.parentRows)
    _ => Internal (MkIce InPlanCatalogue (Mistyping (TwoHeadings (SubjectDecl path))))

-- An inclusion's sides' selections over its child's and parent's rows: none where both sides name every row, else the
-- ones the logical set typed for its path and its law (a hierarchy states two laws under its one path).
selectionsOf : (ls : LogicalSet) -> (ch : Heading (SetRoster ls)) -> (ph : Heading (SetRoster ls)) -> DeclPath -> SetWiseLaw -> (childReads : List Nat)
            -> (parentReads : List Nat) -> Outcome (List (Expr {r = SetRoster ls} [ch] TyBool), List (Expr {r = SetRoster ls} [ph] TyBool))
selectionsOf _ _ _ _ _ [] [] = Done ([], [])
selectionsOf ls ch ph path law _ _ = case inclusionSides ls path law of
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
fuseInto (DJoin DSemi left right SemiOut _) body@(Join h (AtomsSnoc AtomsNil (AtomLet _ (MkLetIx Z Refl))) [] p BagHead _) =
  case (fuseInto left body, strengthenRel (Narrow (plainFrom h p) (Thinned ThinId)) right) of
    (Found l', StrongRel right') => Found (mkDJoin DSemi l' right' SemiOut)
    _ => Missing
fuseInto (DJoin DAnti left right AntiOut _) body@(Join h (AtomsSnoc AtomsNil (AtomLet _ (MkLetIx Z Refl))) [] p BagHead _) =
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
probeOn rows body = case fuseInto rows body of
  Found t => t
  Missing => mkLet rows body

-- A term of arrivals read as a bag: a probe names each counterexample once whatever its multiplicity, so a set head's
-- deduplication is dropped from the region under the existence tests, inside unfused arrival lets, and across union arms.
mutual
  asBag : Rel {r} renv cenv h -> Rel {r} renv cenv h
  asBag (Join hd atoms sel p _ _) = mkJoin hd atoms sel p BagHead
  asBag (DJoin DSemi left right SemiOut _) = mkDJoin DSemi (asBag left) right SemiOut
  asBag (DJoin DAnti left right AntiOut _) = mkDJoin DAnti (asBag left) right AntiOut
  asBag (Let bound body _) = mkLet (asBag bound) (asBag body)
  asBag (FacetUnion a b rest _) = mkFacetUnion (asBag a) (asBag b) (asBagList rest)
  asBag rg = rg

  asBagList : List (Rel {r} renv cenv h) -> List (Rel {r} renv cenv h)
  asBagList [] = []
  asBagList (x :: xs) = asBag x :: asBagList xs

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

-- Row-only substitution for inlining plain total derived `Join` definitions into a reading region.
data InlineSub : {0 r : Roster} -> List (Heading r) -> List (Heading r) -> Type where
  ISThin : Thin {r} xs ys -> InlineSub {r} xs ys
  ISRow  : Proj {r} ys (attributes h) -> InlineSub {r} xs ys -> InlineSub {r} (h :: xs) ys

thinInlineSub : Thin {r} ys zs -> InlineSub {r} xs ys -> InlineSub {r} xs zs
thinInlineSub t (ISThin u) = ISThin (thinTrans u t)
thinInlineSub t (ISRow p s) = ISRow (thinProj t p) (thinInlineSub t s)

inlineToSubst : InlineSub {r} xs ys -> Subst {r} xs ys
inlineToSubst (ISThin t) = SubstThin t
inlineToSubst (ISRow p s) = SubstRow p (inlineToSubst s)

record InlinedAtoms {0 r : Roster} (renv : List (Heading r)) (c : List (Heading r)) (out : List (Heading r)) where
  constructor MkInlinedAtoms
  0 newOut : List (Heading r)
  atoms    : Atoms {r} renv c newOut
  extraSel : List (Expr {r} newOut TyBool)
  sub      : InlineSub {r} out newOut

-- Whether `AtomLet k` is read anywhere beneath a `GroupBy`, `OrderLimit`, or `Fix` inside a term (where inlining a
-- set-headed derived `Join` as a bag could alter multiplicities).
mutual
  letUnderSensitive : Nat -> Rel {r} renv c h -> Bool
  letUnderSensitive k (Join _ _ _ _ _ _) = False
  letUnderSensitive k (GroupBy _ inp _ _) = mentionsLetHere k inp
  letUnderSensitive k (OrderLimit inp _ _) = mentionsLetHere k inp
  letUnderSensitive k (Fix b a _) = mentionsLetHere k b || mentionsLetHere (S k) a
  letUnderSensitive k (FacetUnion a b rest _) =
    letUnderSensitive k a || letUnderSensitive k b || letUnderSensitiveArms k rest
  letUnderSensitive k (Let b y _) = letUnderSensitive k b || letUnderSensitive (S k) y
  letUnderSensitive k (DJoin _ l rg _ _) = letUnderSensitive k l || letUnderSensitive k rg

  letUnderSensitiveArms : Nat -> List (Rel {r} renv c h) -> Bool
  letUnderSensitiveArms _ [] = False
  letUnderSensitiveArms k (a :: as) = letUnderSensitive k a || letUnderSensitiveArms k as

  mentionsLetHere : Nat -> Rel {r} renv c h -> Bool
  mentionsLetHere k (Join _ atoms _ _ _ _) = mentionsLetInAtoms k atoms
  mentionsLetHere k (GroupBy _ inp _ _) = mentionsLetHere k inp
  mentionsLetHere k (OrderLimit inp _ _) = mentionsLetHere k inp
  mentionsLetHere k (Fix b a _) = mentionsLetHere k b || mentionsLetHere (S k) a
  mentionsLetHere k (FacetUnion a b rest _) =
    mentionsLetHere k a || mentionsLetHere k b || mentionsLetArms k rest
  mentionsLetHere k (Let b y _) = mentionsLetHere k b || mentionsLetHere (S k) y
  mentionsLetHere k (DJoin _ l rg _ _) = mentionsLetHere k l || mentionsLetHere k rg

  mentionsLetArms : Nat -> List (Rel {r} renv c h) -> Bool
  mentionsLetArms _ [] = False
  mentionsLetArms k (a :: as) = mentionsLetHere k a || mentionsLetArms k as

  mentionsLetInAtoms : Nat -> Atoms {r} renv c out -> Bool
  mentionsLetInAtoms _ AtomsNil = False
  mentionsLetInAtoms k (AtomsSnoc rest (AtomLet _ ix)) = letPos ix == k || mentionsLetInAtoms k rest
  mentionsLetInAtoms k (AtomsSnoc rest _) = mentionsLetInAtoms k rest
  mentionsLetInAtoms k (AtomsBuiltin rest _ _) = mentionsLetInAtoms k rest

record LocalThinnedAtoms {0 r : Roster} (renv : List (Heading r)) (c' : List (Heading r)) (out : List (Heading r)) where
  constructor MkLocalThinnedAtoms
  0 out' : List (Heading r)
  atoms  : Atoms {r} renv c' out'
  thin   : Thin {r} out out'

thinAtomsLocal : Thin {r} c c' -> Atoms {r} renv c out -> LocalThinnedAtoms {r} renv c' out
thinAtomsLocal t AtomsNil = MkLocalThinnedAtoms _ AtomsNil t
thinAtomsLocal t (AtomsSnoc rest a) = case thinAtomsLocal t rest of
  MkLocalThinnedAtoms _ rest' tl =>
    MkLocalThinnedAtoms _ (AtomsSnoc rest' (instAtom ThinId (SubstThin t) NoParams NoRows a)) (Keep tl)
thinAtomsLocal t (AtomsBuiltin rest b hd) = case thinAtomsLocal t rest of
  MkLocalThinnedAtoms _ rest' tl => MkLocalThinnedAtoms _ (AtomsBuiltin rest' (thinBuiltin tl b) hd) (Keep tl)

-- Inline every `AtomDerived q` whose definition is a single total-head `Join` directly into the reading `Join`, without
-- crossing `GroupBy`/`OrderLimit`/`Fix` (so probes reading a plain derived join multiple times, like `SittingMember` in
-- `LinearPresentations`, fuse every copy into the region instead of leaving an unbound multi-use CTE). Returns whether
-- any atom was inlined so `inlineDerivedJoins` stops immediately at the fixed point.
mutual
  inlineDerivedStep : {renv, c : List (Heading r)} -> Definitions r -> Rel {r} renv c h -> (Bool, Rel {r} renv c h)
  inlineDerivedStep {renv} {c} d t@(Join hd atoms sel p sb _) =
    case inlineAtoms renv c d atoms of
      (False, _) => (False, t)
      (True, MkInlinedAtoms _ atoms' extra sub) =>
        let s = inlineToSubst sub in
        (True, mkJoin hd atoms' (extra ++ map (substExpr s) sel) (substProj s p) sb)
  inlineDerivedStep d t@(FacetUnion a b rest _) =
    let (ca, a') = inlineDerivedStep d a
        (cb, b') = inlineDerivedStep d b
        (cr, rest') = inlineDerivedArms d rest in
    if ca || cb || cr then (True, mkFacetUnion a' b' rest') else (False, t)
  inlineDerivedStep d t@(Let bound body _) = case headingOfRel bound of
    MkHeadingOf _ =>
      let (cb, bound') = if letUnderSensitive 0 body then (False, bound) else inlineDerivedStep d bound
          (cy, body') = inlineDerivedStep d body in
      if cb || cy then (True, mkLet bound' body') else (False, t)
  inlineDerivedStep d t@(DJoin DSemi l rg SemiOut _) = case headingOfRel l of
    MkHeadingOf _ =>
      let (cl, l') = inlineDerivedStep d l
          (cr, rg') = inlineDerivedStep d rg in
      if cl || cr then (True, mkDJoin DSemi l' rg' SemiOut) else (False, t)
  inlineDerivedStep d t@(DJoin DAnti l rg AntiOut _) = case headingOfRel l of
    MkHeadingOf _ =>
      let (cl, l') = inlineDerivedStep d l
          (cr, rg') = inlineDerivedStep d rg in
      if cl || cr then (True, mkDJoin DAnti l' rg' AntiOut) else (False, t)
  inlineDerivedStep d t@(DJoin DInner l rg out _) = case headingOfRel l of
    MkHeadingOf _ =>
      let (cl, l') = inlineDerivedStep d l
          (cr, rg') = inlineDerivedStep d rg in
      if cl || cr then (True, mkDJoin DInner l' rg' out) else (False, t)
  inlineDerivedStep d t@(DJoin DMark l rg out _) = case headingOfRel l of
    MkHeadingOf _ =>
      let (cl, l') = inlineDerivedStep d l
          (cr, rg') = inlineDerivedStep d rg in
      if cl || cr then (True, mkDJoin DMark l' rg' out) else (False, t)
  inlineDerivedStep _ rg = (False, rg)

  inlineDerivedArms : {renv, c : List (Heading r)} -> Definitions r -> List (Rel {r} renv c h) -> (Bool, List (Rel {r} renv c h))
  inlineDerivedArms _ [] = (False, [])
  inlineDerivedArms d (a :: as) =
    let (ca, a') = inlineDerivedStep d a
        (cas, as') = inlineDerivedArms d as in
    (ca || cas, a' :: as')

  inlineAtoms : (renv, c : List (Heading r)) -> Definitions r -> Atoms {r} renv c out -> (Bool, InlinedAtoms {r} renv c out)
  inlineAtoms _ c _ AtomsNil = (False, MkInlinedAtoms c AtomsNil [] (ISThin ThinId))
  inlineAtoms renv c d (AtomsSnoc rest a) =
    let (ch, MkInlinedAtoms ro ratoms rsel rsub) = inlineAtoms renv c d rest in
    case a of
      AtomDerived (MkDerivedRef q dh _) => case lookupMap q d of
        Found def => case decEq def.defHeading dh of
          Yes Refl => case def.defBody of
            Join _ batoms bsel bhead _ _ => case graded (projGrade bhead) of
              IsTotal _ =>
                let MkLocalThinnedAtoms _ batoms' thB = thinAtomsLocal (nilThin c) (letsAtoms (nilThin renv) batoms)
                    MkGraft no newAtoms fromB fromR = graft batoms' ratoms
                    toNew = thinTrans thB fromB
                    bhead' = thinProj toNew bhead
                    bsel' = map (thinExpr toNew) bsel
                    rsel' = map (thinExpr fromR) rsel
                in (True, MkInlinedAtoms no newAtoms (bsel' ++ rsel') (ISRow bhead' (thinInlineSub fromR rsub)))
              MayRaises => (ch, keepAtom ratoms rsel rsub a)
            _ => (ch, keepAtom ratoms rsel rsub a)
          No _ => (ch, keepAtom ratoms rsel rsub a)
        Missing => (ch, keepAtom ratoms rsel rsub a)
      _ => (ch, keepAtom ratoms rsel rsub a)
    where
      nilThin : (xs : List (Heading r)) -> Thin [] xs
      nilThin [] = ThinId
      nilThin (_ :: xs) = Drop (nilThin xs)

      keepAtom : {0 ro : List (Heading r)} -> Atoms {r} renv c ro -> List (Expr {r} ro TyBool)
              -> InlineSub {r} mid ro -> Atom {r} renv c ah -> InlinedAtoms {r} renv c (ah :: mid)
      keepAtom ratoms rsel rsub atm =
        case atomHeadingOf atm of
          MkHeadingOf ah =>
            MkInlinedAtoms (ah :: ro) (AtomsSnoc ratoms atm)
              (map (thinExpr (Drop ThinId)) rsel)
              (ISRow (identityProj {ctx = ro} ah) (thinInlineSub (Drop ThinId) rsub))
  inlineAtoms renv c d (AtomsBuiltin rest b hd) =
    let (ch, MkInlinedAtoms ro ratoms rsel rsub) = inlineAtoms renv c d rest
        b' = substBuiltin (inlineToSubst rsub) b
    in case builtinHeadingOf b' hd of
      MkHeadingOf bh =>
        (ch, MkInlinedAtoms (bh :: ro) (AtomsBuiltin ratoms b' hd)
          (map (thinExpr (Drop ThinId)) rsel)
          (ISRow (identityProj {ctx = ro} bh) (thinInlineSub (Drop ThinId) rsub)))
    where
      builtinHeadingOf : Builtin {r} ctx f -> (0 _ : builtinHeading f = bh) -> HeadingOf {r} bh
      builtinHeadingOf (BRest _ _) Refl = MkHeadingOf restHeading
      builtinHeadingOf (BSplit _ _) Refl = MkHeadingOf piecesHeading
      builtinHeadingOf (BSplitLast _ _) Refl = MkHeadingOf splitLastHeading
      builtinHeadingOf (BTokens _) Refl = MkHeadingOf tokensHeading
      builtinHeadingOf (BSeries _ _) Refl = MkHeadingOf seriesHeading
      builtinHeadingOf (BSumArm _ _ _ _ _ h) Refl = MkHeadingOf h

inlineDerivedJoins : Definitions r -> Rel {r} [] [] h -> Rel {r} [] [] h
inlineDerivedJoins d t = rounds (S (mapSize d)) t
  where
    rounds : Nat -> Rel {r} [] [] h -> Rel {r} [] [] h
    rounds Z x = x
    rounds (S k) x = case inlineDerivedStep d x of
      (False, x') => x'
      (True, x') => rounds k x'

-- Replace every `AtomDerived q` inside a term with `AtomLet hq ix`.
mutual
  derivedToLet : QualName -> (hq : Heading r) -> LetIx {r} renv hq -> Rel {r} renv c h -> Rel {r} renv c h
  derivedToLet q hq ix (Join hd atoms sel p sb _) = mkJoin hd (derivedToLetAtoms q hq ix atoms) sel p sb
  derivedToLet q hq ix (GroupBy hd inp g _) = mkGroupBy hd (derivedToLet q hq ix inp) g
  derivedToLet q hq ix (OrderLimit inp spec _) = mkOrderLimit (derivedToLet q hq ix inp) spec
  derivedToLet q hq ix (FacetUnion a b rest _) =
    mkFacetUnion (derivedToLet q hq ix a) (derivedToLet q hq ix b) (derivedToLetArms q hq ix rest)
  derivedToLet q hq ix (Fix b a _) =
    mkFix (derivedToLet q hq ix b) (derivedToLet q hq (letThin (Drop ThinId) ix) a)
  derivedToLet q hq ix (Let b y _) =
    mkLet (derivedToLet q hq ix b) (derivedToLet q hq (letThin (Drop ThinId) ix) y)
  derivedToLet q hq ix (DJoin k l rg out _) = mkDJoin k (derivedToLet q hq ix l) (derivedToLet q hq ix rg) out

  derivedToLetArms : QualName -> (hq : Heading r) -> LetIx {r} renv hq -> List (Rel {r} renv c h) -> List (Rel {r} renv c h)
  derivedToLetArms _ _ _ [] = []
  derivedToLetArms q hq ix (a :: as) = derivedToLet q hq ix a :: derivedToLetArms q hq ix as

  derivedToLetAtoms : QualName -> (hq : Heading r) -> LetIx {r} renv hq -> Atoms {r} renv c out -> Atoms {r} renv c out
  derivedToLetAtoms _ _ _ AtomsNil = AtomsNil
  derivedToLetAtoms q hq ix (AtomsSnoc rest a) = AtomsSnoc (derivedToLetAtoms q hq ix rest) (derivedToLetAtom q hq ix a)
  derivedToLetAtoms q hq ix (AtomsBuiltin rest b hd) = AtomsBuiltin (derivedToLetAtoms q hq ix rest) b hd

  derivedToLetAtom : QualName -> (hq : Heading r) -> LetIx {r} renv hq -> Atom {r} renv c h -> Atom {r} renv c h
  derivedToLetAtom q hq ix a@(AtomDerived (MkDerivedRef n hd _)) =
    if n == q then (case decEq hq hd of { Yes Refl => AtomLet hq ix; No _ => a }) else a
  derivedToLetAtom _ _ _ a = a

-- Bind derived relations read by name directly inside a correlated existence test's right side so each test receives
-- its own local `Let` within its correlation scope (e.g. `LimitedTestAttempt` pairProbe testing `UnlimitedMember` on
-- both sides without hoisting one shared `Let` above both antijoins). Checks `derivedReadsByName` once per round and
-- stops immediately when no remaining read is in `d` (eliminating `O(|d|^2)` redundant term walks).
bindDerivedHere : {renv, c : List (Heading r)} -> Definitions r -> Rel {r} renv c h -> Rel {r} renv c h
bindDerivedHere {renv} {c} d t0 = rounds (S (mapSize d)) t0
  where
    nilThin : (xs : List (Heading r)) -> Thin [] xs
    nilThin [] = ThinId
    nilThin (_ :: xs) = Drop (nilThin xs)

    bindOne : Rel {r} renv c h' -> (QualName, DefinitionOf r) -> Rel {r} renv c h'
    bindOne t (q, def) =
      mkLet (thinRel (nilThin c) (thinLets (nilThin renv) def.defBody))
            (derivedToLet q def.defHeading (MkLetIx 0 Refl) (thinLets (Drop ThinId) t))

    -- Bind every derived relation currently named in `t`, in ascending key order (matching `mapToList d`).
    rounds : Nat -> Rel {r} renv c h' -> Rel {r} renv c h'
    rounds Z t = t
    rounds (S k) t =
      case derivedReadsByName t of
        [] => t
        rs =>
          let present = foldl (\m, q => case lookupMap q d of
                                          Found def => insertMap q def m
                                          Missing => m) emptyMap rs
           in if mapSize present == 0
                then t
                else rounds k (foldl bindOne t (mapToList present))

-- An existence test's right side (`DJoin DSemi` / `DJoin DAnti`) ignores its output heading (`SemiOut`/`AntiOut`).
-- `Check.Program` builds existence tests with the 0-column `truthHeading`, which `Plan.Rel.fencedStatement` refuses
-- when a bound derived relation forces fencing. When the test is a single-atom `Join` with 0 output columns over a
-- non-empty atom heading `ah`, project `identityProj ah` so a fenced existence test carries a non-empty heading.
nonEmptyTestHead : {0 renv, c : List (Heading r)} -> {0 h : Heading r} -> Rel {r} renv c h -> (h' : Heading r ** Rel {r} renv c h')
nonEmptyTestHead {c} rg@(Join hd (AtomsSnoc AtomsNil a) sel _ sb _) =
  if isNil hd.attributes
    then case atomHeadingOf a of
      MkHeadingOf ah =>
        if isNil ah.attributes then (hd ** rg)
        else (ah ** mkJoin ah (AtomsSnoc AtomsNil a) sel (identityProj {ctx = c} ah) sb)
    else (hd ** rg)
nonEmptyTestHead rg = case headingOfRel rg of
  MkHeadingOf hh => (hh ** rg)

mutual
  bindDerivedInTests : {renv, c : List (Heading r)} -> Definitions r -> Rel {r} renv c h -> Rel {r} renv c h
  bindDerivedInTests d (DJoin DSemi l rg SemiOut _) = case headingOfRel l of
    MkHeadingOf _ =>
      let (_ ** rg0) = nonEmptyTestHead (bindDerivedInTests d rg) in
      mkDJoin DSemi (bindDerivedInTests d l) (bindDerivedHere d rg0) SemiOut
  bindDerivedInTests d (DJoin DAnti l rg AntiOut _) = case headingOfRel l of
    MkHeadingOf _ =>
      let (_ ** rg0) = nonEmptyTestHead (bindDerivedInTests d rg) in
      mkDJoin DAnti (bindDerivedInTests d l) (bindDerivedHere d rg0) AntiOut
  bindDerivedInTests d (DJoin k l rg out _) = case headingOfRel l of
    MkHeadingOf _ => mkDJoin k (bindDerivedInTests d l) (bindDerivedInTests d rg) out
  bindDerivedInTests d (Let b y _) = case headingOfRel b of
    MkHeadingOf _ => mkLet (bindDerivedInTests d b) (bindDerivedInTests d y)
  bindDerivedInTests d (FacetUnion a b rest _) =
    mkFacetUnion (bindDerivedInTests d a) (bindDerivedInTests d b) (bindDerivedInTestsArms d rest)
  bindDerivedInTests _ t = t

  bindDerivedInTestsArms : {renv, c : List (Heading r)} -> Definitions r -> List (Rel {r} renv c h) -> List (Rel {r} renv c h)
  bindDerivedInTestsArms _ [] = []
  bindDerivedInTestsArms d (a :: as) = bindDerivedInTests d a :: bindDerivedInTestsArms d as

||| A probe's term as the planner reads it: every plain total derived `Join` it reads is inlined into each reading region
||| (so multi-use derived joins like `SittingMember` fuse into every site rather than scanning whole), every derived
||| relation read inside an existence test is bound locally within that test's correlation scope, and any remaining
||| derived relation is bound by a let of its definition (Logical.Definitions.bindDerivedReads) and fused into its reader.
readyTerm : Definitions r -> Rel {r} [] [] h -> Rel {r} [] [] h
readyTerm d t = fuseLets (bindDerivedReads d (bindDerivedInTests d (inlineDerivedJoins d t)))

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

-- An arrivals term as ArrivalLets: its lets fused (fuseLets), any stacked lets fusion cannot set kept around the core
-- region, and any union split arm by arm. Each kept let's bound, like the core, is read as a bag (asBag): its rows are
-- read only under the probe's existence tests, which name each counterexample once whatever its multiplicity, so its
-- set head would be a deduplication no reader needs, and the region the planner fences it as would be an existence
-- test over a set-headed binding.
mutual
  peelArrivals : (renv : List (Heading r)) -> (forall g . Rel {r} renv [] g -> Rel {r} [] [] g)
              -> Rel {r} renv [] h -> Lookup (List (ArrivalLets {r} h))
  peelArrivals renv wrap (Let bound body _) = case headingOfRel bound of
    MkHeadingOf l => peelArrivals (l :: renv) (\x => wrap (mkLet (asBag bound) x)) body
  peelArrivals renv wrap (FacetUnion a b rest _) =
    case (peelArrivals renv wrap a, peelArrivals renv wrap b, peelArrivalsAll renv wrap rest) of
      (Found as, Found bs, Found rs) => Found (as ++ bs ++ rs)
      _ => Missing
  peelArrivals renv wrap core@(Join _ _ _ _ _ _) = Found [MkArrivalLets renv (asBag core) wrap]
  peelArrivals renv wrap core@(DJoin DSemi _ _ SemiOut _) = Found [MkArrivalLets renv (asBag core) wrap]
  peelArrivals renv wrap core@(DJoin DAnti _ _ AntiOut _) = Found [MkArrivalLets renv (asBag core) wrap]
  peelArrivals _ _ _ = Missing

  peelArrivalsAll : (renv : List (Heading r)) -> (forall g . Rel {r} renv [] g -> Rel {r} [] [] g)
                 -> List (Rel {r} renv [] h) -> Lookup (List (ArrivalLets {r} h))
  peelArrivalsAll _ _ [] = Found []
  peelArrivalsAll renv wrap (x :: xs) = case (peelArrivals renv wrap x, peelArrivalsAll renv wrap xs) of
    (Found y, Found ys) => Found (y ++ ys)
    _ => Missing

arrivalLetsOf : Rel {r} [] [] h -> Lookup (List (ArrivalLets {r} h))
arrivalLetsOf t = peelArrivals [] id (fuseLets (asBag t))

||| All column positions of `rg` that are `Accumulated`, plus any computed column of `rg` reading one.
export
accumulatedColumnsOf : (cs : CheckedSchema) -> Decl (envOf cs) KRelation -> List Nat
accumulatedColumnsOf cs rg =
  nub (concatMap (\c => case columnRole cs c of
         Accumulated => neToList (affectedColumnDeps cs rg (columnPos c))
         _ => []) (neToList (columns cs rg)))

-- Refresh `ir.arrivals` by joining against the live table `rg` on its primary key when `bodyDemands` reads an
-- accumulated column (or a computed column reading one) of `ir.target`, so commit-time arrival probes observe
-- post-advance totals and pre-existing totals on identical PK replays rather than static monoid identities.
liveInsertArrivals : (cs : CheckedSchema) -> Lookup (TotalMap QualName ColDemand)
                  -> (ir : InsertReady {r = rosterOf (envOf cs)} cs)
                  -> Rel {r = rosterOf (envOf cs)} [] [] ir.head
liveInsertArrivals cs bodyDemands ir = case ir.arrivals of
  Join _ atoms sel proj _ _ =>
    if readsTable ir.target atoms then ir.arrivals
    else case relationNamed cs ir.target of
      Missing => ir.arrivals
      Found rg =>
        let accs = accumulatedColumnsOf cs rg in
        if isNil accs || not (demandsTouchColumns bodyDemands ir.target accs) then ir.arrivals
        else case decEq (heading (envOf cs) rg) ir.head of
          No _ => ir.arrivals
          Yes eq =>
            let pkPairs = map (\k => (k, k)) (neToList (keyPositions cs rg).neHead) in
            case pairedWith CmpEq (heading (envOf cs) rg) ir.head pkPairs of
              Missing => ir.arrivals
              Found eqs =>
                replace {p = \h => Rel {r = rosterOf (envOf cs)} [] [] h} eq $
                  mkJoin (heading (envOf cs) rg) (AtomsSnoc atoms (AtomRel (relRef cs rg)))
                    (map (thinExpr (Drop ThinId)) sel ++ map (substExpr (SubstKeep (throughHead atoms proj))) eqs)
                    (identityProj (heading (envOf cs) rg)) BagHead
  _ => ir.arrivals
  where
    readsTable : {0 rv, cv, out : List (Heading (rosterOf (envOf cs)))} -> QualName -> Atoms {r = rosterOf (envOf cs)} rv cv out -> Bool
    readsTable _ AtomsNil = False
    readsTable q (AtomsSnoc rest (AtomRel (MkRelRef q' _ _ _))) = q == q' || readsTable q rest
    readsTable q (AtomsSnoc rest _) = readsTable q rest
    readsTable q (AtomsBuiltin rest _ _) = readsTable q rest

||| The rows an insert makes arrive in a derived relation `q` (heading `h`): each term of its definition's arrivals
||| (Logical.Definitions.arrivalsThrough, one per positive read of the inserted relation, a union's arm by arm), fused
||| into one match region under its existence tests (Opt.Rules.Region.regionFusion) and read as a bag, any lets no
||| fusion sets into their reader kept around it (arrivalLetsOf). A term none of that holds (a grouping, an order, a
||| lateral join) is refused, never read whole.
definedArrivalsOf : (cs : CheckedSchema) -> JsonPath -> Definitions (rosterOf (envOf cs)) -> (q : QualName)
                 -> (h : Heading (rosterOf (envOf cs))) -> InsertReady {r = rosterOf (envOf cs)} cs
                 -> Outcome (List (ArrivalLets {r = rosterOf (envOf cs)} h))
definedArrivalsOf cs at d q h ir =
  andThen (definitionAt d q h) $ \body =>
  let bodyDemands = transitiveTableDemands d allSetDemand body
      arrs = liveInsertArrivals cs bodyDemands ir in
  mapOutcome concat $
  gatherAll (\t => case arrivalLetsOf t of
                     Found als => Done als
                     Missing => refuseAt at (NotImplemented ProbeUnfusedDerivedArrivals))
            (arrivalsThrough d ir.target ir.head arrs body)

||| The probe of a tuple constraint over a derived relation (Logical.DerivedCheck) for a write's inserts: for each insert
||| into a relation the definition reads positively, each term of the relation's arrivals (definedArrivalsOf), the rows
||| of it the predicate rejects, `let a = arrivals in π_key σ_¬predicate a`, named by the relation's primary key. The
||| arrivals are the inserted rows joined, by the planner's seeks, to the other relations the definition reads, so the
||| probe reads no relation whole.
tupleArrivals : Dependencies -> (ls : LogicalSet) -> OptFacts (SetRoster ls) -> WriteIR (SetRoster ls) -> List (InsertReady {r = SetRoster ls} (schemaOf ls)) -> DerivedTupleCheck (schemaOf ls)
             -> Outcome (List (ProbeReady {r = SetRoster ls} (schemaOf ls)))
tupleArrivals deps ls facts w irs c =
  let d = definitionsOf ls
      q = declName (envOf (schemaOf ls)) (tupleCheckRelation c)
      MkNonEmpty key _ = keyPositions (schemaOf ls) (tupleCheckRelation c)
      ref = ConstraintDecl (declName (envOf (schemaOf ls)) (tupleCheckPath c))
      rejects = exprNot (tupleCheckPred (tupleCheckOf c))
      positive = \t => any (\(x, how) => andB (x == t) (how == ReadsPositively)) (sideReadsOf d q)
  in andThen (gatherAll (definedArrivalsOf (schemaOf ls) w.at d q (heading (envOf (schemaOf ls)) (tupleCheckRelation c))) (filter (\ir => positive ir.target) irs)) $ \arrivals =>
     case keyHeadOf (heading (envOf (schemaOf ls)) (tupleCheckRelation c)) (neToList key) of
       Found (kh ** proj) =>
         gatherAll (\a => let term = readyTerm d $ a.wrap (probeOn a.core (mkJoin kh (AtomsSnoc AtomsNil (AtomLet (heading (envOf (schemaOf ls)) (tupleCheckRelation c)) (MkLetIx 0 Refl))) [rejects] proj BagHead)) in
                          mapOutcome (\query => MkProbeReady ref q kh query ReadsPlainly) (writeTerm (schemaOf ls) facts deps noScans w.path w.at term))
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

||| A term as the planner plans it (Plan.Rel.tested): one match region over no correlation row (under lets `renv`),
||| under existence tests of one table each, innermost first.
record TestedIn {0 r : Roster} (renv : List (Heading r)) (h : Heading r) where
  constructor MkTested
  0 out : List (Heading r)
  atoms : Atoms {r} renv [] out
  sel : List (Expr {r} out TyBool)
  proj : Proj {r} out (attributes h)
  tests : List (SideTest {r} h)

||| A closed tested term (no enclosing lets).
Tested : {0 r : Roster} -> Heading r -> Type
Tested {r} h = TestedIn {r} [] h

-- A term in the planner's tested form, or Missing (a union, a grouping, an order, a test over several relations).
testedOf : Rel {r} renv [] h -> Lookup (TestedIn {r} renv h)
testedOf (Join _ atoms sel proj _ _) = Found (MkTested _ atoms sel proj [])
testedOf (DJoin DSemi l (Join _ (AtomsSnoc AtomsNil (AtomRel ref@(MkRelRef _ th _ _))) conj _ sb _) SemiOut _) =
  mapLookup (\t => { tests := t.tests ++ [MkSideTest False th ref conj sb] } t) (testedOf l)
testedOf (DJoin DAnti l (Join _ (AtomsSnoc AtomsNil (AtomRel ref@(MkRelRef _ th _ _))) conj _ sb _) AntiOut _) =
  mapLookup (\t => { tests := t.tests ++ [MkSideTest True th ref conj sb] } t) (testedOf l)
testedOf _ = Missing

-- An existence test of one table on a term's rows, correlated by the term's row: NOT EXISTS (anti) or EXISTS.
testOn : (h : Heading r) -> Rel {r} renv [] h -> SideTest {r} h -> Rel renv [] h
testOn h l t =
  let inner = mkJoin t.th (AtomsSnoc AtomsNil (AtomRel t.rel)) t.conj (identityProj {ctx = [h]} t.th) t.rows in
  if t.anti then mkDJoin DAnti l inner AntiOut else mkDJoin DSemi l inner SemiOut

-- A term read as the rows of a statement: an existence test at its top laid under a let its one region reads, as every
-- probe's is, so the planner plans its region and its tests as one.
asRows : (h : Heading r) -> Rel {r} renv [] h -> Rel {r} renv [] h
asRows h t@(DJoin _ _ _ _ _) = mkLet t (mkJoin h (AtomsSnoc AtomsNil (AtomLet h (MkLetIx 0 Refl))) [] (identityProj {ctx = []} h) BagHead)
asRows _ t = t

-- A heading's column positions, in order.
positionsOf : Heading r -> List Nat
positionsOf h = map fst (indexed (attributes h))

-- A term's union arms, or the term itself.
armsOf : Rel renv cenv h -> List (Rel renv cenv h)
armsOf (FacetUnion a b rest _) = a :: b :: rest
armsOf rel = [rel]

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
pairName : PairRow -> Nat -> IdentNameCheck
pairName ArrivalRow j = identName ("l" ++ show j)
pairName ArmRow j = identName ("rel" ++ show j)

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
      IsIdentName u => Found (MkAttribute (Authored u) (attributeTy a))
      NotIdentName _ => Missing

-- One side of a pair row (`l` or `r`) read as a row of `h`: each of its columns by position.
sideOf : PairRow -> (h : Heading r) -> (hc : Heading r) -> Lookup (Proj {r} [hc] (attributes h))
sideOf side h hc = projNamed (attributes h) (\u => case findIndex (\a => attributeName a == u) (attributes h) of
  Nothing => Missing
  Just j => case pairName side (finToNat j) of
    IsIdentName v => case lookupColNamed hc (Authored v) of
      ColFound t c => Found (MkAnyExpr t (ECol (MkRowIx 0 Refl) c))
      ColMissing => Missing
    NotIdentName _ => Missing)

-- The thinning of no relation into an environment.
thinFromNil : (xs : List (Heading r)) -> Thin [] xs
thinFromNil [] = ThinId
thinFromNil (_ :: xs) = Drop (thinFromNil xs)

||| One existence test over any correlated term (a single table, a derived relation, a multi-atom join, or a nested
||| existence test such as `Invalidation ▷ Reinstatement`), correlated by the tested row (row 0 of its correlation
||| environment) under enclosing lets `renv`.
data PairTest : {0 r : Roster} -> (renv : List (Heading r)) -> (h : Heading r) -> Type where
  MkPairTest : (anti : Bool) -> {0 rh : Heading r} -> (inner : Rel {r} renv [h] rh) -> PairTest {r} renv h

||| A match region under any chain of semijoins and antijoins (`PairTest`, innermost first), under enclosing lets `renv`.
record PairTestedIn {0 r : Roster} (renv : List (Heading r)) (h : Heading r) where
  constructor MkPairTested
  0 out : List (Heading r)
  atoms : Atoms {r} renv [] out
  sel : List (Expr {r} out TyBool)
  proj : Proj {r} out (attributes h)
  tests : List (PairTest {r} renv h)

-- A term as a match region under any chain of semijoins and antijoins, or Missing (a union, a grouping, an order).
pairTestedOf : Rel {r} renv [] h -> Lookup (PairTestedIn {r} renv h)
pairTestedOf (Join _ atoms sel proj _ _) = Found (MkPairTested _ atoms sel proj [])
pairTestedOf (DJoin DSemi l right SemiOut _) =
  mapLookup (\t => { tests := t.tests ++ [MkPairTest False right] } t) (pairTestedOf l)
pairTestedOf (DJoin DAnti l right AntiOut _) =
  mapLookup (\t => { tests := t.tests ++ [MkPairTest True right] } t) (pairTestedOf l)
pairTestedOf _ = Missing

-- Attach one `PairTest` onto a term's rows.
pairTestOn : Rel {r} renv [] h -> PairTest {r} renv h -> Rel {r} renv [] h
pairTestOn l (MkPairTest True inner) = mkDJoin DAnti l inner AntiOut
pairTestOn l (MkPairTest False inner) = mkDJoin DSemi l inner SemiOut

||| One side of a key's pair probe, a term standing for rows of the derived relation's heading `h` under lets `renv`:
||| a term in `PairTestedIn` form over its own heading `wide`, and the row of `h` each of its rows stands for (`post`),
||| among those meeting `postSel`. A term in `PairTestedIn` form is its own side (`wide` is `h`, each row itself); a
||| region under existence tests that a definition binds by a let whose body, one region over the let alone, projects it
||| (an arm under an antijoin: its tests read columns its head drops, so they stay on the wide row) is that region, read
||| through the body's projection and selection.
record PairSide {0 r : Roster} (renv : List (Heading r)) (h : Heading r) where
  constructor MkPairSide
  wide : Heading r
  tested : PairTestedIn {r} renv wide
  post : Proj {r} [wide] (attributes h)
  postSel : List (Expr {r} [wide] TyBool)

||| An arrivals side of a key's pair probe under any unfused outer arrival lets (`renv`, innermost first; `wrap` binds
||| them around the pair probe's term).
record ArrivalSide {0 r : Roster} (h : Heading r) where
  constructor MkArrivalSide
  renv : List (Heading r)
  side : PairSide {r} renv h
  wrap : forall g . Rel {r} renv [] g -> Rel {r} [] [] g

-- An arrivals term (Logical.Definitions.arrivalsThrough) as sides of a pair probe: its lets fused where they are read
-- (fuseLets), outer unfused lets kept as arrival CTEs (wrap), a wide tested binding kept inline where its body reads
-- it alone, and any union split arm by arm.
mutual
  peelPairSides : (renv : List (Heading r)) -> (forall g . Rel {r} renv [] g -> Rel {r} [] [] g)
               -> (h : Heading r) -> Rel {r} renv [] h -> Lookup (List (ArrivalSide {r} h))
  peelPairSides renv wrap h (Let b body@(Join _ (AtomsSnoc AtomsNil (AtomLet lb (MkLetIx Z Refl))) sel p _ _) _) =
    case (headingOfRel b, pairTestedOf b) of
      (MkHeadingOf hb, Found tt) => case decEq lb hb of
        Yes Refl => Found [MkArrivalSide renv (MkPairSide hb tt p sel) wrap]
        No _ => Missing
      (MkHeadingOf l, Missing) => peelPairSides (l :: renv) (\x => wrap (mkLet (asBag b) x)) h body
  peelPairSides renv wrap h (Let b body _) = case headingOfRel b of
    MkHeadingOf l => peelPairSides (l :: renv) (\x => wrap (mkLet (asBag b) x)) h body
  peelPairSides renv wrap h (FacetUnion a b rest _) =
    case (peelPairSides renv wrap h a, peelPairSides renv wrap h b, peelPairSidesAll renv wrap h rest) of
      (Found as, Found bs, Found rs) => Found (as ++ bs ++ rs)
      _ => Missing
  peelPairSides renv wrap h t =
    mapLookup (\tt => [MkArrivalSide renv (MkPairSide h tt (identityProj h) []) wrap]) (pairTestedOf t)

  peelPairSidesAll : (renv : List (Heading r)) -> (forall g . Rel {r} renv [] g -> Rel {r} [] [] g)
                  -> (h : Heading r) -> List (Rel {r} renv [] h) -> Lookup (List (ArrivalSide {r} h))
  peelPairSidesAll _ _ _ [] = Found []
  peelPairSidesAll renv wrap h (x :: xs) = case (peelPairSides renv wrap h x, peelPairSidesAll renv wrap h xs) of
    (Found y, Found ys) => Found (y ++ ys)
    _ => Missing

arrivalSidesOf : (h : Heading r) -> Rel {r} [] [] h -> Lookup (List (ArrivalSide {r} h))
arrivalSidesOf h t = peelPairSides [] id h (asBag (fuseLets (asBag t)))

||| A definition arm peeled on top of an arrival side's outer lets `renvA`: any unfused outer lets of the arm (e.g. a
||| `GroupBy` CTE) stack inside `renvA` with `liftA` lifting `renvA` into the combined `renvAB`.
record ArmOnArrival {0 r : Roster} (renvA : List (Heading r)) (h : Heading r) where
  constructor MkArmOnArrival
  renvAB : List (Heading r)
  liftA  : Thin {r} renvA renvAB
  sideB  : PairSide {r} renvAB h
  wrapAB : forall g . Rel {r} renvAB [] g -> Rel {r} [] [] g

mutual
  peelArmOn : {0 renvA : List (Heading r)} -> (renv : List (Heading r)) -> Thin {r} renvA renv
           -> (forall g . Rel {r} renv [] g -> Rel {r} [] [] g)
           -> (h : Heading r) -> Rel {r} renv [] h -> Lookup (List (ArmOnArrival {r} renvA h))
  peelArmOn renv liftA wrap h (Let b body@(Join _ (AtomsSnoc AtomsNil (AtomLet lb (MkLetIx Z Refl))) sel p _ _) _) =
    case (headingOfRel b, pairTestedOf b) of
      (MkHeadingOf hb, Found tt) => case decEq lb hb of
        Yes Refl => Found [MkArmOnArrival renv liftA (MkPairSide hb tt p sel) wrap]
        No _ => Missing
      (MkHeadingOf l, Missing) => peelArmOn (l :: renv) (Drop liftA) (\x => wrap (mkLet (asBag b) x)) h body
  peelArmOn renv liftA wrap h (Let b body _) = case headingOfRel b of
    MkHeadingOf l => peelArmOn (l :: renv) (Drop liftA) (\x => wrap (mkLet (asBag b) x)) h body
  peelArmOn renv liftA wrap h (FacetUnion a b rest _) =
    case (peelArmOn renv liftA wrap h a, peelArmOn renv liftA wrap h b, peelArmOnAll renv liftA wrap h rest) of
      (Found as, Found bs, Found rs) => Found (as ++ bs ++ rs)
      _ => Missing
  peelArmOn renv liftA wrap h t =
    mapLookup (\tt => [MkArmOnArrival renv liftA (MkPairSide h tt (identityProj h) []) wrap]) (pairTestedOf t)

  peelArmOnAll : {0 renvA : List (Heading r)} -> (renv : List (Heading r)) -> Thin {r} renvA renv
              -> (forall g . Rel {r} renv [] g -> Rel {r} [] [] g)
              -> (h : Heading r) -> List (Rel {r} renv [] h) -> Lookup (List (ArmOnArrival {r} renvA h))
  peelArmOnAll _ _ _ _ [] = Found []
  peelArmOnAll renv liftA wrap h (x :: xs) = case (peelArmOn renv liftA wrap h x, peelArmOnAll renv liftA wrap h xs) of
    (Found y, Found ys) => Found (y ++ ys)
    _ => Missing

armSidesOn : (a : ArrivalSide {r} h) -> (h : Heading r) -> Rel {r} [] [] h -> Lookup (List (ArmOnArrival {r} a.renv h))
armSidesOn a h b = peelArmOn a.renv ThinId a.wrap h (asBag (fuseLets (asBag (thinLets (thinFromNil a.renv) b))))

||| The probe of a derived relation's key (Logical.DerivedCheck) for one arrival side (under `renvA`, lifted by `liftA`
||| into `renv`) and one arm of its definition (under `renv`): `let p = (arrivals × arm, the key equal, some other column
||| not) in π_key p.l`, one region over both sides' atoms under both sides' tests, each test read through the side of
||| the pair row it tested, so the arm's relations are sought by the arrival's key. Missing where a column has no equality.
pairProbe : {renvA, renv : List (Heading r)} -> (h : Heading r) -> (key : List Nat) -> (others : List Nat)
         -> Thin {r} renvA renv -> PairSide {r} renvA h -> PairSide {r} renv h -> Lookup (kh ** Rel {r} renv [] kh)
pairProbe {renvA} {renv} h key others liftA sa sb = case graft sb.tested.atoms (letsAtoms liftA sa.tested.atoms) of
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
                       tested = foldl pairTestOn base (map (moved liftA hc sa.wide la) sa.tested.tests ++ map (moved ThinId hc sb.wide rb) sb.tested.tests)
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
            IsIdentName v => if Authored v == u then (case lookupColAt hx j of
                                              ColFound t (MkColIx pos _ prf) => Found (MkAnyExpr t (projAt px pos prf))
                                              ColMissing => Missing)
                            else Missing
            NotIdentName _ => Missing) (positionsOf hx)
    -- a test over a row of `w` under lets `env`, lifted into `renv` and read over the pair row through the side it tested
    moved : {0 env : List (Heading r)} -> Thin {r} env renv -> (hc : Heading r) -> (w : Heading r) -> Proj {r} [hc] (attributes w) -> PairTest {r} env w -> PairTest {r} renv hc
    moved lift hc w side (MkPairTest anti inner) =
      MkPairTest anti (instRel lift (SubstRow side (SubstThin (Drop ThinId))) NoParams NoRows inner)

-- Plan key-pair probes for a list of arrival sides against every arm of a derived relation's definition.
planKeyPairs : Dependencies -> (ls : LogicalSet) -> OptFacts (SetRoster ls) -> WriteIR (SetRoster ls)
            -> (c : DerivedKeyCheck (schemaOf ls)) -> (h : Heading (SetRoster ls)) -> Rel {r = SetRoster ls} [] [] h
            -> List (ArrivalSide {r = SetRoster ls} h)
            -> Outcome (List (ProbeReady {r = SetRoster ls} (schemaOf ls)))
planKeyPairs deps ls facts w c h body arrivals =
  let d = definitionsOf ls
      q = declName (envOf (schemaOf ls)) (keyCheckRelation c)
      keyCols = neToList (keyCheckPositions c)
      others = filter (\j => not (elem j keyCols)) (positionsOf h)
  in mapOutcome concat $
     gatherAll (\(a, b) => case armSidesOn a h b of
                  Found sbs =>
                    gatherAll (\ab => case pairProbe h keyCols others ab.liftA a.side ab.sideB of
                                 Found (kh ** term0) =>
                                   let term = readyTerm d (ab.wrapAB term0) in
                                   mapOutcome (\query => MkProbeReady (keyCheckRef c) q kh query ReadsPlainly) (writeTerm (schemaOf ls) facts deps noScans w.path w.at term)
                                 Missing => refuseAt w.at (NotImplemented ProbeDerivedKeyArm)) sbs
                  Missing => refuseAt w.at (NotImplemented ProbeDerivedKeyArm))
               [(a, b) | a <- arrivals, b <- armsOf body]

||| The probe of a derived relation's key its body does not prove (Logical.DerivedCheck) for a write's inserts: for each
||| insert into a relation the definition reads positively, each term of the relation's arrivals (arrivalSidesOf) and
||| each arm of its definition (armSidesOn), the arriving rows some row of the arm agrees with on the key and differs
||| from elsewhere (pairProbe), named by the key. The arm's relations are sought by the arrival's key: no relation is
||| read whole.
keyArrivals : Dependencies -> (ls : LogicalSet) -> OptFacts (SetRoster ls) -> WriteIR (SetRoster ls) -> List (InsertReady {r = SetRoster ls} (schemaOf ls)) -> DerivedKeyCheck (schemaOf ls)
           -> Outcome (List (ProbeReady {r = SetRoster ls} (schemaOf ls)))
keyArrivals deps ls facts w irs c =
  let d = definitionsOf ls
      h = heading (envOf (schemaOf ls)) (keyCheckRelation c)
      q = declName (envOf (schemaOf ls)) (keyCheckRelation c)
      positive = \t => any (\(x, how) => andB (x == t) (how == ReadsPositively)) (sideReadsOf d q)
  in andThen (definitionAt d q h) $ \body =>
     let bodyDemands = transitiveTableDemands d allSetDemand body in
     andThen (mapOutcome concat $
              gatherAll (\t => case arrivalSidesOf h t of
                                 Found ss => Done ss
                                 Missing => refuseAt w.at (NotImplemented ProbeUnfusedDerivedArrivals))
                        (concatMap (\ir => arrivalsThrough d ir.target ir.head (liveInsertArrivals (schemaOf ls) bodyDemands ir) body) (filter (\ir => positive ir.target) irs))) $ \arrivals =>
     planKeyPairs deps ls facts w c h body arrivals

-- A column at a position of a heading, by its name.
attrAt : Heading r -> Nat -> Lookup AttrName
attrAt hd c = mapLookup (.attributeName) (indexList c (attributes hd))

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

-- Every atom of `Atoms` with its row index in `out` (outermost atom = row 0).
data ProbeAtomKind = KindTable QualName | KindDerived QualName | KindLet Nat | KindOther

atomsIndexed : Atoms {r} renv c out -> List (Nat, ProbeAtomKind)
atomsIndexed AtomsNil = []
atomsIndexed (AtomsSnoc rest a) =
  let k = case a of
            AtomRel (MkRelRef q _ _ _) => KindTable q
            AtomDerived (MkDerivedRef q _ _) => KindDerived q
            AtomLet _ ix => KindLet (letPos ix)
            _ => KindOther
  in (0, k) :: map (\(i, x) => (S i, x)) (atomsIndexed rest)
atomsIndexed (AtomsBuiltin rest _ _) = (0, KindOther) :: map (\(i, x) => (S i, x)) (atomsIndexed rest)

-- Independent closed let bindings peeled from a term, innermost last-peeled at index 0 of `renv`.
data ClosedLets : {0 r : Roster} -> List (Heading r) -> Type where
  NoClosedLets : ClosedLets {r} []
  ConsClosedLet : ClosedLets {r} renv -> (l : Heading r) -> Rel {r} [] [] l -> ClosedLets {r} (l :: renv)

-- Strengthen a term reading no enclosing let to a closed term (`renv = []`).
closeRelLets : {renv : List (Heading r)} -> Rel {r} renv [] h -> Lookup (Rel {r} [] [] h)
closeRelLets {renv = []} t = Found t
closeRelLets {renv = _ :: _} t = case dropLet t of
  Dropped t' => closeRelLets t'
  ReadsLet => Missing

record PeeledClosed {0 r : Roster} (qh : Heading r) where
  constructor MkPeeledClosed
  {peeledEnv : List (Heading r)}
  peeledLets : ClosedLets {r} peeledEnv
  peeledCore : Rel {r} peeledEnv [] qh

peelClosedLets : {renv : List (Heading r)} -> ClosedLets {r} renv -> Rel {r} renv [] qh -> PeeledClosed {r} qh
peelClosedLets acc t@(Let bound body _) = case headingOfRel bound of
  MkHeadingOf l => case closeRelLets bound of
    Found closedBound => peelClosedLets (ConsClosedLet acc l closedBound) body
    Missing => MkPeeledClosed acc t
peelClosedLets acc core = MkPeeledClosed acc core

closedLetsThin : ClosedLets {r} renv -> Thin [] renv
closedLetsThin NoClosedLets = ThinId
closedLetsThin (ConsClosedLet rest _ _) = Drop (closedLetsThin rest)

wrapClosedLets : ClosedLets {r} renv -> Rel {r} renv [] kh -> Rel {r} [] [] kh
wrapClosedLets NoClosedLets body = body
wrapClosedLets (ConsClosedLet rest _ bound) body =
  wrapClosedLets rest (mkLet (thinLets (closedLetsThin rest) bound) body)

-- Restrict a match region `Join` (or a semijoin/antijoin chain over one) by joining `AtomLet kh (MkLetIx 0 Refl)`
-- into its base region with equalities equating each bound expression over the region's heading `b` to the
-- corresponding column of `kh`.
restrictBaseByKeys : {0 renv : List (Heading r)} -> (ch : Heading r) -> (kh : Heading r) -> (b : Heading r)
                  -> List (Nat, AnyExpr {r} [b]) -> Rel {r} renv [] b -> Lookup (Rel {r} (kh :: renv) [] b)
restrictBaseByKeys ch kh b bound (Join _ atoms sel p sb _) =
  let atoms' = AtomsSnoc (letsAtoms (Drop ThinId) atoms) (AtomLet kh (MkLetIx 0 Refl))
      p' = substProj (SubstThin (Drop ThinId)) p
      sel' = map (substExpr (SubstThin (Drop ThinId))) sel
  in mapLookup (\eqs => mkJoin b atoms' (sel' ++ eqs) p' sb)
               (everyFound (keyEquality p' (Drop (atomsThin atoms))) bound)
  where
    keyEquality : {0 o : List (Heading r)} -> Proj {r} (kh :: o) (attributes b) -> Thin [] (kh :: o)
               -> (Nat, AnyExpr {r} [b]) -> Lookup (Expr {r} (kh :: o) TyBool)
    keyEquality p' t (c, MkAnyExpr tp e) = case mapLookup (.attributeName) (indexList c (attributes ch)) of
      Found u => case lookupColNamed kh u of
        ColFound tk ck => compareMet CmpEq (MkAnyExpr tp (substExpr (SubstRow p' (SubstThin t)) e)) (MkAnyExpr tk (ECol (MkRowIx 0 Refl) ck))
        ColMissing => Missing
      Missing => Missing
restrictBaseByKeys ch kh b bound (DJoin DSemi left right SemiOut _) =
  mapLookup (\l' => mkDJoin DSemi l' (thinLets (Drop ThinId) right) SemiOut) (restrictBaseByKeys ch kh b bound left)
restrictBaseByKeys ch kh b bound (DJoin DAnti left right AntiOut _) =
  mapLookup (\l' => mkDJoin DAnti l' (thinLets (Drop ThinId) right) AntiOut) (restrictBaseByKeys ch kh b bound left)
restrictBaseByKeys _ _ _ _ _ = Missing

-- Restrict a closed region term (a Join, a semijoin/antijoin chain, or a correlated rule's `Let cur (Join [AtomLet 0])`)
-- to rows whose paired output columns lie in `k = π_keys(a)` (a set).
restrictTermByKeys : (ch : Heading r) -> (h : Heading r) -> (pairs : List (Nat, Nat)) -> Rel {r} [] [] ch -> Rel {r} [] [] h -> Lookup (Rel {r} [] [] h)
restrictTermByKeys ch h pairs a term = case pairs of
  [] => Missing
  (_ :: _) => case keyHeadOf ch (nub (map fst pairs)) of
    Missing => Missing
    Found (kh ** kp) =>
      let keys = probeOn a (mkJoin kh (AtomsSnoc AtomsNil (AtomLet ch (MkLetIx 0 Refl))) [] kp SetHead) in
      mapLookup (mkLet keys) (pushKeys h kh pairs term)
  where
    colOf : (th : Heading r) -> (Nat, Nat) -> Lookup (Nat, AnyExpr {r} [th])
    colOf th (c, o) = case lookupColAt th o of
      ColFound tp col => Found (c, MkAnyExpr tp (ECol (MkRowIx 0 Refl) col))
      ColMissing => Missing

    pushKeys : (th : Heading r) -> (kh : Heading r) -> List (Nat, Nat) -> Rel {r} [] [] th -> Lookup (Rel {r} [kh] [] th)
    pushKeys th kh ps t@(Join _ _ _ _ _ _) = case everyFound (colOf th) ps of
      Found bound => restrictBaseByKeys ch kh th bound t
      Missing => Missing
    pushKeys th kh ps t@(DJoin DSemi _ _ SemiOut _) = case everyFound (colOf th) ps of
      Found bound => restrictBaseByKeys ch kh th bound t
      Missing => Missing
    pushKeys th kh ps t@(DJoin DAnti _ _ AntiOut _) = case everyFound (colOf th) ps of
      Found bound => restrictBaseByKeys ch kh th bound t
      Missing => Missing
    pushKeys th kh ps (Let bound body@(Join _ (AtomsSnoc AtomsNil (AtomLet b (MkLetIx Z Refl))) _ p _ _) _) =
      case everyFound (\(c, o) => mapLookup (\j => (c, j)) (plainColumn th p o)) ps of
        Found bps => mapLookup (\bound' => mkLet bound' (thinLets (Keep (Drop ThinId)) body)) (pushKeys b kh bps bound)
        Missing => Missing
    pushKeys _ _ _ _ = Missing

-- Restrict an aggregation `γ_g(R)` (optionally under closed `SetLet` bindings of its inputs, such as `throughCounts`
-- over `testParts` and `memberPlaces`, or `partSizes` over `memberPlaces`) to the groups whose paired key columns lie
-- in the distinct projection `k = π_keys(a)` of `a`. Sound for any non-empty subset S ⊆ G of the group keys: because
-- `k` is a set, every row belonging to a group whose S-projection lies in `k` joins once (keeping the group whole),
-- while every other group drops out entirely.
keyedGroupsOn : (ch : Heading r) -> (ph : Heading r) -> (pairs : List (Nat, Nat)) -> Rel {r} [] [] ch -> Rel {r} [] [] ph -> Lookup (Rel {r} [] [] ph)
keyedGroupsOn {r} ch ph pairs a agg = case peelClosedLets NoClosedLets agg of
  MkPeeledClosed {peeledEnv = aggEnv} aggLets (GroupBy _ input@(Join inner atoms sel p sb _) g _) =>
    let cols = indexed (groupColumns (attributes ph) g)
        keyCols = filterMapLookup (\(o, c) => case c of { ByKey e => Found (o, e); Aggregated => Missing }) cols
        bound = filterMapLookup (\(o, e) => mapLookup (\(c, _) => (c, e)) (findFirst (\(_, p') => p' == o) pairs)) keyCols
    in case bound of
         [] => Missing
         (_ :: _) =>
           let indexedAtoms = atomsIndexed atoms
               hasTables = any (\(_, k) => case k of { KindTable _ => True; _ => False }) indexedAtoms
               eqs = filterMapLookup columnEquality (concatMap conjuncts sel)
               boundClasses = filterMapLookup (\(o, MkAnyExpr _ e) =>
                                case findFirst (\(_, p') => p' == o) pairs of
                                  Found (c, _) => case plainCols (substExpr (SubstRow p (SubstThin (atomsThin atoms))) e) of
                                    [cell] => Found (c, equalClass eqs cell)
                                    _ => Missing
                                  Missing => Missing) keyCols
               restrictLets : {0 env : List (Heading r)} -> Nat -> ClosedLets {r} env -> Lookup (ClosedLets {r} env, Bool)
               restrictLets _ NoClosedLets = Found (NoClosedLets, False)
               restrictLets idx (ConsClosedLet rest lh lb) =
                 case restrictLets (S idx) rest of
                   Missing => Missing
                   Found (rest', prevAny) =>
                     let rows = map fst (filter (\(_, k) => case k of { KindLet j => j == idx; _ => False }) indexedAtoms)
                         pairsForRow : Nat -> List (Nat, Nat)
                         pairsForRow rw = nub (filterMapLookup (\(c, cls) =>
                                            mapLookup (\(_, lCol) => (c, lCol)) (findFirst (\(r', _) => r' == rw) cls)) boundClasses)
                         sharedPairs : List (Nat, Nat)
                         sharedPairs = case rows of
                           [] => []
                           (r0 :: rs) => filter (\pr => all (\rj => elem pr (pairsForRow rj)) rs) (pairsForRow r0)
                     in case sharedPairs of
                          [] => Found (ConsClosedLet rest' lh lb, prevAny)
                          (_ :: _) => case restrictTermByKeys ch lh sharedPairs a lb of
                            Found lb' => Found (ConsClosedLet rest' lh lb', True)
                            Missing => Missing
           in case restrictLets 0 aggLets of
                Missing => Missing
                Found (aggLets', anyLetRestricted) =>
                  if hasTables
                    then case keyHeadOf ch (nub (map fst bound)) of
                           Missing => Missing
                           Found (kh ** kp) =>
                             let keys = probeOn a (mkJoin kh (AtomsSnoc AtomsNil (AtomLet ch (MkLetIx 0 Refl))) [] kp SetHead) in
                             mapLookup (\input' => wrapClosedLets aggLets' (mkLet (thinLets (thinFromNil aggEnv) keys) (mkGroupBy ph input' g)))
                                       (restrictBaseByKeys ch kh inner bound input)
                    else if anyLetRestricted
                           then Found (wrapClosedLets aggLets' (mkGroupBy ph input g))
                           else Missing
  _ => Missing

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
keyedGroups {r} ch ph pairs a arm@(GroupBy _ (Join _ _ _ _ _ _) g _) =
  let cols = indexed (groupColumns (attributes ph) g)
      keyCols = filterMapLookup (\(o, c) => case c of { ByKey e => Found (o, e); Aggregated => Missing }) cols
  in case filterMapLookup (\(o, _) => if any (\(_, p') => p' == o) pairs then Missing else attrAt ph o) keyCols of
       (u :: us) => GroupKeyUnbound (MkNonEmpty u us)
       [] => case keyedGroupsOn ch ph pairs a arm of
         Found g' => GroupsAtKeys g'
         Missing => GroupsUnplanned
keyedGroups _ _ _ _ _ = GroupsUnplanned

-- A term restricted by a side's selection predicates over its output heading: into a match region via Opt's restrict,
-- through a semijoin or antijoin when the selection is total, or into the body of a correlated rule's let.
restrictCore : Rel {r} renv [] h -> List (Expr {r} [h] TyBool) -> Lookup (Rel {r} renv [] h)
restrictCore t [] = Found t
restrictCore t (c :: cs) = go t (conjoin (c :: cs))
  where
    go : {0 env : List (Heading r)} -> Rel {r} env [] h -> Expr {r} [h] TyBool -> Lookup (Rel {r} env [] h)
    go rg p = case restrict rg p of
      Restricted rg' _ _ _ => Found rg'
      RestrictedEmpty _ => case headingOfRel rg of { MkHeadingOf hd => Found (emptyOf hd) }
      TestStands => case rg of
        DJoin DSemi l right SemiOut _ => case graded (exprGrade p) of
          IsTotal _ => mapLookup (\l' => mkDJoin DSemi l' right SemiOut) (go l p)
          MayRaises => Missing
        DJoin DAnti l right AntiOut _ => case graded (exprGrade p) of
          IsTotal _ => mapLookup (\l' => mkDJoin DAnti l' right AntiOut) (go l p)
          MayRaises => Missing
        Let bound body@(Join _ (AtomsSnoc AtomsNil (AtomLet _ (MkLetIx Z Refl))) _ _ _ _) _ =>
          mapLookup (\b' => mkLet bound b') (go body p)
        _ => Missing

||| The probes of a set-wise check over a derived side for given child rows (a derived parent's, or a table's): each child
||| row satisfying the child side's selection sought in the parent at the paired columns (and the parent side's selection),
||| a table parent by its paired columns, a derived one through its definition, one existence test per arm: an arm
||| restricted to the child row's values (Logical.Definitions.restrictTo), every region projecting a paired column bound
||| by the row; an aggregating arm its groups at the rows' keys (keyedGroups), let-bound around the probe and tested by
||| the paired columns. A row is a counterexample where no arm holds it (missingFromAll). Every region's relations are
||| sought by the row (the planner's seek demands, covered by the index plan; a relation no seek reaches is refused
||| UndeclaredScan). Each counterexample is named by the child's key.
childProbes : Dependencies -> (ls : LogicalSet) -> OptFacts (SetRoster ls) -> WriteIR (SetRoster ls) -> (k : SetWiseCheck (schemaOf ls))
           -> List (ArrivalLets {r = SetRoster ls} (heading (envOf (schemaOf ls)) (checkChild k)))
           -> Outcome (List (ProbeReady {r = SetRoster ls} (schemaOf ls)))
childProbes deps ls facts w k rows =
  let d = definitionsOf ls
      child = declName (envOf (schemaOf ls)) (checkChild k)
      path = declPath (envOf (schemaOf ls)) (checkPath k)
      pairs = neToList (pairedPositions k)
      MkNonEmpty key _ = keyPositions (schemaOf ls) (checkChild k)
  in andThen (selectionsOf ls CH PH path (checkLaw k) (sideReads (checkChildRows k)) (sideReads (checkParentRows k))) $ \(childSel, parentSel) =>
     gatherAll (\a => andThen (case restrictCore a.core childSel of
                                 Found core' => Done (MkArrivalLets a.renv core' a.wrap)
                                 Missing => refuseAt w.at (NotImplemented ProbeSelectedDerivedSide)) $ \a' =>
                      andThen (parentTests d CH pairs parentSel a') $ \tests => case tests.tests of
                        [] => Internal (MkIce InPlanCatalogue (WasEmpty (EmptyOf MArm) (SubjectDecl path)))
                        (t :: ts) => case missingFromAll CH tests.arrivals (MkNonEmpty t ts) (neToList key) of
                          Found (kh ** term) =>
                            let probe = readyTerm d (tests.wrap term) in
                            mapOutcome (\query => MkProbeReady (declaredRef (schemaOf ls) (checkPath k)) child kh query ReadsPlainly) (writeTerm (schemaOf ls) facts deps noScans w.path w.at probe)
                          Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn (SubjectDecl path))))
               rows
  where
    0 R : Roster
    R = rosterOf (envOf (schemaOf ls))

    PH : Heading R
    PH = heading (envOf (schemaOf ls)) (checkParent k)

    CH : Heading R
    CH = heading (envOf (schemaOf ls)) (checkChild k)

    -- the parent rows an arrival `a` (correlation row 0 of each test) is tested against, one existence test each: a
    -- table's rows by its paired columns (and parent selection); a derived one's each arm of its definition, restricted
    -- by the parent selection and to the arrival's values (Logical.Definitions.restrictTo), or an aggregation's groups
    -- at the arrivals' keys (keyedGroups)
    parentTests : Definitions R -> (ch : Heading R) -> List (Nat, Nat) -> List (Expr {r = R} [PH] TyBool) -> ArrivalLets {r = R} ch -> Outcome (ParentTests {r = R} ch PH)
    parentTests d ch pairs parentSel a = case lookupMap (declName (envOf (schemaOf ls)) (checkParent k)) d of
      Missing => case pairedWith CmpEq PH ch pairs of
        Found eqs => Done (correlatedTest (testsOver a) (mkJoin PH (AtomsSnoc AtomsNil (AtomRel (relRef (schemaOf ls) (checkParent k)))) (eqs ++ map underArrival parentSel)
                                                                 (identityProj {ctx = [ch]} PH) BagHead))
        Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn (SubjectDecl (declPath (envOf (schemaOf ls)) (checkPath k)))))
      Found _ =>
        -- a derived parent's commit probe reads plainly (ReadsPlainly): Analysis.Catalogue models the check as a
        -- Denial over both sides' base reads and records PredSel on every undoable read of the parent (mutable tables,
        -- antijoins, aggregates), so Analysis.Robust's LockGroupBarrier serializes any concurrent writer that can
        -- remove a parent row before either write's first statement (no row lock is declared to Analysis.RowOrder).
        andThen (definitionAt d (declName (envOf (schemaOf ls)) (checkParent k)) PH) $ \body =>
        foldOutcome (\acc, arm => armTest acc arm) (testsOver a) (parentArms body)
      where
        parentArms : Rel {r = R} [] [] PH -> List (Rel {r = R} [] [] PH)
        parentArms (Let bound y@(Join _ (AtomsSnoc AtomsNil (AtomLet _ (MkLetIx Z Refl))) _ _ _ _) _) =
          map (\arm => mkLet arm y) (unionArms bound)
        parentArms body = unionArms body

        liftOne : {0 l : Heading R} -> {0 cv : List (Heading R)} -> {0 ch0 : Heading R} -> RowIx {r = R} cv ch0 -> RowIx {r = R} (l :: cv) ch0
        liftOne (MkRowIx n prf) = MkRowIx (S n) prf

        splitInner : {0 lh, rh : Heading R} -> {0 cv : List (Heading R)} -> (b1 : Heading R)
                  -> Proj {r = R} (rh :: lh :: cv) (attributes b1) -> List (Nat, Nat)
                  -> Lookup (List (Nat, Nat), List (Nat, Nat))
        splitInner _ _ [] = Found ([], [])
        splitInner b1 p1 ((o, c) :: rest) = case lookupColAt b1 o of
          ColFound _ (MkColIx pos _ prf) => case projAt p1 pos prf of
            ECol (MkRowIx Z _) (MkColIx rc _ _) => mapLookup (\(ls', rs') => (ls', (rc, c) :: rs')) (splitInner b1 p1 rest)
            ECol (MkRowIx (S Z) _) (MkColIx lc _ _) => mapLookup (\(ls', rs') => ((lc, c) :: ls', rs')) (splitInner b1 p1 rest)
            _ => Missing
          ColMissing => Missing

        mutual
          restrictArm : {0 rv, cv : List (Heading R)} -> {0 h : Heading R} -> (ch0 : Heading R) -> RowIx {r = R} cv ch0
                     -> List (Nat, Nat) -> Rel {r = R} rv cv h -> Lookup (Rel {r = R} rv cv h)
          restrictArm _ _ [] term = Found term
          restrictArm ch0 ri prs t@(Join _ _ _ _ _ _) = restrictTo ch0 ri prs t
          restrictArm ch0 ri prs (FacetUnion a0 b0 rest _) =
            case (restrictArm ch0 ri prs a0, restrictArm ch0 ri prs b0, restrictArmAll ch0 ri prs rest) of
              (Found a', Found b', Found rest') => Found (mkFacetUnion a' b' rest')
              _ => Missing
          restrictArm ch0 ri prs (DJoin DSemi left right SemiOut _) =
            mapLookup (\l => mkDJoin DSemi l right SemiOut) (restrictArm ch0 ri prs left)
          restrictArm ch0 ri prs (DJoin DAnti left right AntiOut _) =
            mapLookup (\l => mkDJoin DAnti l right AntiOut) (restrictArm ch0 ri prs left)
          restrictArm ch0 ri prs (DJoin DInner left right (InnerOut b1 p1) _) =
            case splitInner b1 p1 prs of
              Found (lps, rps) => case (restrictArm ch0 ri lps left, restrictArm ch0 (liftOne ri) rps right) of
                (Found l', Found r') => Found (mkDJoin DInner l' r' (InnerOut b1 p1))
                _ => Missing
              Missing => Missing
          restrictArm ch0 ri prs (Let bound body@(Join hd (AtomsSnoc AtomsNil (AtomLet _ (MkLetIx Z Refl))) _ p _ _) _) =
            let through = filterMapLookup (\(o, c) => mapLookup (\j => (j, c)) (plainColumn hd p o)) prs
                stay = filter (\(o, _) => not (isFound (plainColumn hd p o))) prs
            in case (restrictArm ch0 ri through bound, restrictArm ch0 ri stay body) of
                 (Found b', Found y') => Found (mkLet b' y')
                 _ => Missing
          restrictArm ch0 ri prs (Let bound body _) =
            mapLookup (\y' => mkLet bound y') (restrictArm ch0 ri prs body)
          restrictArm _ _ _ _ = Missing

          restrictArmAll : {0 rv, cv : List (Heading R)} -> {0 h : Heading R} -> (ch0 : Heading R) -> RowIx {r = R} cv ch0
                        -> List (Nat, Nat) -> List (Rel {r = R} rv cv h) -> Lookup (List (Rel {r = R} rv cv h))
          restrictArmAll _ _ _ [] = Found []
          restrictArmAll ch0 ri prs (x :: xs) = case (restrictArm ch0 ri prs x, restrictArmAll ch0 ri prs xs) of
            (Found x', Found xs') => Found (x' :: xs')
            _ => Missing

        armTest : ParentTests {r = R} ch PH -> Rel {r = R} [] [] PH -> Outcome (ParentTests {r = R} ch PH)
        armTest acc arm@(GroupBy _ _ _ _) = case keyedGroups ch PH pairs (a.wrap a.core) arm of
          GroupsAtKeys g => case pairedWith CmpEq PH ch pairs of
            Found eqs => Done (groupTest PH acc g (eqs ++ map underArrival parentSel))
            Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn (SubjectDecl (declPath (envOf (schemaOf ls)) (checkPath k)))))
          GroupKeyUnbound unbound => refuseAt w.at (NotImplemented (ProbeGroupKeyUnbound (declName (envOf (schemaOf ls)) (checkParent k)) unbound))
          GroupsUnplanned => refuseAt w.at (NotImplemented ProbeJoinedDerivedParent)
        armTest acc arm = case restrictCore arm parentSel of
          Missing => refuseAt w.at (NotImplemented ProbeSelectedDerivedSide)
          Found arm' => case restrictArm ch (MkRowIx 0 Refl) (map (\(c, p) => (p, c)) pairs) (thinRel (Drop ThinId) arm') of
            Found t => Done (correlatedTest acc t)
            -- an order and limit, a recursion, a lateral join on the path to a paired column
            Missing => refuseAt w.at (NotImplemented ProbeJoinedDerivedParent)

||| The probes of a set-wise check over a derived side that the write's inserts make child rows arrive in: for each
||| insert into a relation the child reads positively, the child rows it adds (the child's own inserted rows, or each
||| term of its definition's arrivals, Logical.Definitions.arrivalsThrough, fused into one match region), each sought in
||| the parent (childProbes). A derived relation has no table of its own, so it is never read by name.
definedArrivals : Dependencies -> (ls : LogicalSet) -> OptFacts (SetRoster ls) -> (WriteIR (rosterOf (envOf (schemaOf ls)))) -> List (InsertReady {r = rosterOf (envOf (schemaOf ls))} (schemaOf ls)) -> SetWiseCheck (schemaOf ls)
               -> Outcome (List (ProbeReady {r = rosterOf (envOf (schemaOf ls))} (schemaOf ls)))
definedArrivals deps ls facts w irs k =
  let d = definitionsOf ls
      child = declName (envOf (schemaOf ls)) (checkChild k)
      readPositively = \q => any (\(rg, how) => andB (rg == q) (how == ReadsPositively)) (sideReadsOf d child)
  in andThen (gatherAll (arrivalsOf d child (heading (envOf (schemaOf ls)) (checkChild k))) (filter (\ir => readPositively ir.target) irs)) $ \arrivals =>
     childProbes deps ls facts w k (concat arrivals)
  where
    -- the child rows an insert makes arrive: its rows where the child is the relation inserted into, else each term of
    -- the child definition's arrivals, fused into one match region
    arrivalsOf : Definitions (rosterOf (envOf (schemaOf ls))) -> QualName -> (ch : (Heading (rosterOf (envOf (schemaOf ls))))) -> (InsertReady {r = rosterOf (envOf (schemaOf ls))} (schemaOf ls)) -> Outcome (List (ArrivalLets {r = rosterOf (envOf (schemaOf ls))} ch))
    arrivalsOf d child ch ir = case lookupMap child d of
      Missing => case decEq ir.head ch of
        Yes Refl => Done [ownArrivals ir.arrivals]
        No _ => Internal (MkIce InPlanCatalogue (Mistyping (TwoHeadings (SubjectRelation child))))
      Found _ => definedArrivalsOf (schemaOf ls) w.at d child ch ir

||| How a leaver source pins a column of the parent: to a column of its rows, or to the literal the arm projects there.
data LeaverPin : (0 r : Roster) -> Type where
  PinColumn : Nat -> LeaverPin r
  PinLiteral : ScalarTy r -> Literal -> LeaverPin r

||| The rows of a relation whose arrival under an antijoin of a derived parent's arm removes the arm's rows they match:
||| `delta`, the arrivals of the antijoin's one tested relation (the write's own rows, or that relation's arrivals
||| through its definition), each pinned parent column (`pins`, by its position) read off a column of them (the column
||| the antijoin's conjuncts equate with it) or the arm's literal there. Every row the arm loses lies at the pinned
||| values of one of them.
record LeaverSource {0 r : Roster} where
  constructor MkLeaverSource
  xh : Heading r
  delta : Rel {r} [] [] xh
  pins : List (Nat, LeaverPin r)

||| How an arm states a paired parent column off its binding row (the row its antijoins test): a column of that row, or
||| a literal.
data BindingCell : (0 r : Roster) -> Type where
  OfBinding : Nat -> BindingCell r
  OfLiteral : ScalarTy r -> Literal -> BindingCell r

||| The sources of the rows a derived parent (heading `ph`, definition `body`) loses when an insert's rows arrive in `t`,
||| arm by arm (each arm of its union). An arm is a chain of antijoins `B ▷ R1 .. ▷ Rn` over a binding row: the parent's
||| own row, or a rule's (`let cur = (B ▷ R1 ..) in π(cur)`, Check.Program's correlated rule), its paired parent columns
||| each a column of that row or a literal the projection states. It loses the rows each Ri that reads `t` positively
||| gains a match for, Ri one region over one relation X (the write's `t` itself, or a derived relation, whose arrivals
||| are Logical.Definitions.arrivalsThrough's terms), each paired parent column pinned where Ri's conjuncts equate its
||| binding column with a column of X's row, or at its literal. Missing where an arm loses rows otherwise: B, or an arm
||| of any other form, reading `t` other than positively; an Ri reading `t` below an aggregation or other than through
||| one region of one relation (an Ri reading `t` only negatively gains the arm rows, and loses it none).
-- Equality on `LeaverPin` for deduplicating identical pin lists produced across union arms for the same delta.
samePin : LeaverPin r -> LeaverPin r -> Bool
samePin (PinColumn x) (PinColumn y) = x == y
samePin (PinLiteral t1 l1) (PinLiteral t2 l2) = andB (t1 == t2) (l1 == l2)
samePin _ _ = False

samePinList : List (Nat, LeaverPin r) -> List (Nat, LeaverPin r) -> Bool
samePinList [] [] = True
samePinList ((c1, p1) :: xs) ((c2, p2) :: ys) = andB (andB (c1 == c2) (samePin p1 p2)) (samePinList xs ys)
samePinList _ _ = False

-- Deduplicate leaver sources sharing the same source heading `xh` and pin list (when all stem from one `delta`).
dedupSameDelta : (xh : Heading r) -> List (LeaverSource {r}) -> List (LeaverSource {r})
dedupSameDelta xh = go []
  where
    go : List (List (Nat, LeaverPin r)) -> List (LeaverSource {r}) -> List (LeaverSource {r})
    go _ [] = []
    go seen (s :: ss) = case decEq s.xh xh of
      Yes _ =>
        if any (samePinList s.pins) seen then go seen ss
        else s :: go (s.pins :: seen) ss
      No _ => s :: go seen ss

||| How a write moves rows of a base relation `t` in the antijoin chain walk: rows leave (`DeleteOp`/`DeleteUnderOp`),
||| rows change on `mods` (`PutOp`/`UpdateOp`), or rows arrive (`InsertOp`).
data DeltaDirection
  = DeltaLeaves
  | DeltaChanges (List Nat)
  | DeltaArrives

||| Direction-aware leaver sources for a derived relation `body` (heading `ph`, paired columns `paired`) when base table
||| `t` moves as `dir` states: `delta` (heading `xh`) holds the write's affected rows of `t`, `tColToX` maps each column
||| position of `t` available on `delta`, and `allowDerived` permits chasing `t` through derived relations read inside
||| antijoins (`arrivalsThrough`). Under `DeltaArrives`, a depth-two read of `t` (negative inside an antijoin's right
||| side) only removes rows from that right side and therefore removes no row from `body` (`Found []`), while a depth-one
||| read pins leavers and any opaque read (depth >= 3, aggregation, order, recursion) stays `Missing`. Under `DeltaLeaves`
||| or `DeltaChanges`, any depth-two or opaque read stays `Missing` (never silently `Found []`).
leaverSourcesBody : {0 r : Roster} -> Definitions r -> (ph : Heading r) -> List Nat -> (t : QualName)
                 -> (xh : Heading r) -> Rel {r} [] [] xh -> (Nat -> Lookup Nat) -> Bool -> DeltaDirection
                 -> ((dh : Heading r) -> List Nat -> Rel {r} [] [] dh -> Lookup (List (LeaverSource {r})))
                 -> Rel {r} [] [] ph -> Lookup (List (LeaverSource {r}))
leaverSourcesBody d ph paired t xh delta tColToX allowDerived dir recurse body =
  mapLookup (dedupSameDelta xh . concat) (everyFound (arm False) (unionArms body))
  where
    mentionsT : Rel {r} rv cv hd -> Bool
    mentionsT term = any (\(q, _) => q == t) (readsOf d term)

    onlyPositively : List (QualName, ReadHow) -> Bool
    onlyPositively = all (\(q, how) => orB (q /= t) (how == ReadsPositively))

    -- the arrivals of a derived relation `q` an antijoin reads positively (when `allowDerived` holds)
    arrivalsAt : QualName -> (dh : Heading r) -> Lookup (List (Rel {r} [] [] dh))
    arrivalsAt q dh =
      if not allowDerived then Missing
      else case lookupMap q d of
        Found def => case decEq def.defHeading dh of
          Yes Refl => case arrivalsThrough d t xh delta def.defBody of
            [] => Missing
            ds@(_ :: _) => Found ds
          No _ => Missing
        Missing => Missing

    -- extract LeaverSources from an antijoin's right side correlated by binding row `b` (at depth `bDepth` in `cenv`).
    mutual
      tested : {0 rv, cv : List (Heading r)} -> Nat -> List (Nat, BindingCell r) -> Rel {r} rv cv rh
            -> Lookup (List (LeaverSource {r}))
      tested bDepth cells right =
        let rr = readsOf d right
            hasPos = any (\(q, how) => andB (q == t) (how == ReadsPositively)) rr
            hasNeg = any (\(q, how) => andB (q == t) (how == ReadsNegatively)) rr
            hasOpq = any (\(q, how) => andB (q == t) (how == ReadsOpaquely)) rr
        in if not (orB hasPos (orB hasNeg hasOpq)) then Found []
           else if hasOpq then Missing
           else case dir of
             DeltaLeaves =>
               if hasNeg then Missing else Found []
             DeltaChanges _ =>
               if hasNeg then Missing else testedBody bDepth cells right
             DeltaArrives =>
               if not hasPos then Found [] else testedBody bDepth cells right

      testedBody : {0 rv, cv : List (Heading r)} -> Nat -> List (Nat, BindingCell r) -> Rel {r} rv cv rh
                -> Lookup (List (LeaverSource {r}))
      testedBody bDepth cells right = case right of
        Join _ atoms sel _ _ _ =>
          let eqs = filterMapLookup columnEquality (concatMap conjuncts sel)
              bRow = atomsCount atoms + bDepth
              atomSources : (Nat, ProbeAtomKind) -> Lookup (List (LeaverSource {r}))
              atomSources (rw, KindTable q) =
                if q /= t then Found []
                else
                  let pins = filterMapLookup (\(c, cell) => case cell of
                                 OfLiteral tl lit => Found (c, PinLiteral tl lit)
                                 OfBinding j =>
                                   firstFound (\(r', tc) => if r' == rw then mapLookup (\xc => (c, PinColumn xc)) (tColToX tc) else Missing)
                                              (equalClass eqs (bRow, j))) cells
                  in case pins of
                       [] => Missing
                       (_ :: _) => Found [MkLeaverSource xh delta pins]
              atomSources (rw, KindDerived q) =
                let qr = sideReadsOf d q in
                if not (any (\(q', _) => q' == t) qr) then Found []
                else if any (\(q', how) => andB (q' == t) (how == ReadsOpaquely)) qr then Missing
                else if all (\(q', how) => orB (q' /= t) (how == ReadsNegatively)) qr then
                  (case dir of { DeltaArrives => Found []; _ => Missing })
                else case lookupMap q d of
                  Found def =>
                    let dh = def.defHeading
                        pins = filterMapLookup (\(c, cell) => case cell of
                                   OfLiteral tl lit => Found (c, PinLiteral tl lit)
                                   OfBinding j =>
                                     firstFound (\(r', dc) => if r' == rw then Found (c, PinColumn dc) else Missing)
                                                (equalClass eqs (bRow, j))) cells
                    in case pins of
                         [] => Missing
                         (_ :: _) => mapLookup (map (\dx => MkLeaverSource dh dx pins)) (arrivalsAt q dh)
                  Missing => Missing
              atomSources (_, KindLet _) = Found []
              atomSources (_, KindOther) = Found []
          in mapLookup concat (everyFound atomSources (atomsIndexed atoms))
        FacetUnion a b' rest _ =>
          case (tested bDepth cells a, tested bDepth cells b', testedAll bDepth cells rest) of
            (Found as, Found bs, Found rs) => Found (as ++ bs ++ rs)
            _ => Missing
        Let bound body' _ =>
          if not (mentionsT bound) then tested bDepth cells body'
          else case body' of
            Join _ (AtomsSnoc AtomsNil (AtomLet _ (MkLetIx Z Refl))) _ _ _ _ => tested bDepth cells bound
            _ => Missing
        DJoin DAnti l rg AntiOut _ =>
          let rgSafe = case dir of
                DeltaArrives => onlyPositively (readsOf d rg)
                _ => not (mentionsT rg)
          in if rgSafe then tested bDepth cells l else Missing
        DJoin DSemi l rg SemiOut _ =>
          case (tested bDepth cells l, tested (S bDepth) cells rg) of
            (Found ls, Found rs) => Found (ls ++ rs)
            _ => Missing
        _ => Missing

      testedAll : {0 rv, cv : List (Heading r)} -> Nat -> List (Nat, BindingCell r) -> List (Rel {r} rv cv rh)
               -> Lookup (List (LeaverSource {r}))
      testedAll _ _ [] = Found []
      testedAll bDepth cells (x :: xs) = case (tested bDepth cells x, testedAll bDepth cells xs) of
        (Found y, Found ys) => Found (y ++ ys)
        _ => Missing

    -- A chain's base region (or a non-antijoin arm): carries no leavers when it reads `t` only positively, or (under
    -- `DeltaArrives`) when every derived atom it reads by name has its own leavers accounted for recursively.
    baseLeavers : {0 rv : List (Heading r)} -> (b : Heading r) -> List (Nat, BindingCell r) -> Rel {r} rv [] b
               -> Lookup (List (LeaverSource {r}))
    baseLeavers b cells base =
      if onlyPositively (readsOf d base) then Found []
      else case (dir, base) of
        (DeltaArrives, Join _ atoms sel pBase _ _) =>
          let eqs = filterMapLookup columnEquality (concatMap conjuncts sel)
              lits : List (Nat, LeaverPin r)
              lits = filterMapLookup (\(c, cell) => case cell of
                       OfLiteral tl lit => Found (c, PinLiteral tl lit)
                       OfBinding j => case lookupColAt b j of
                         ColFound _ (MkColIx pos _ prf) => case projAt pBase pos prf of
                           ELit tl lit => Found (c, PinLiteral tl lit)
                           _ => Missing
                         ColMissing => Missing) cells
              forAtom : (Nat, ProbeAtomKind) -> Lookup (List (LeaverSource {r}))
              forAtom (rw, KindDerived q') =
                if onlyPositively (sideReadsOf d q') then Found []
                else case lookupMap q' d of
                  Missing => Missing
                  Found def =>
                    let parentToQ : List (Nat, Nat)
                        parentToQ = concatMap (\(c, cell) => case cell of
                                      OfLiteral _ _ => []
                                      OfBinding j => case lookupColAt b j of
                                        ColFound _ (MkColIx pos _ prf) => case plainCols (projAt pBase pos prf) of
                                          [rc] => filterMapLookup (\(r', qc) => if r' == rw then Found (c, qc) else Missing) (equalClass eqs rc)
                                          _ => []
                                        ColMissing => []) cells
                    in case recurse def.defHeading (nub (map snd parentToQ)) def.defBody of
                         Missing => Missing
                         Found [] => Found []
                         Found srcs@(_ :: _) =>
                           everyFound (\src =>
                             let renamed = concatMap (\(c, qc) =>
                                             case findFirst (\(qc', _) => qc' == qc) src.pins of
                                               Found (_, pin) => [(c, pin)]
                                               Missing => []) parentToQ
                                 allPins = renamed ++ lits
                             in case allPins of
                                  [] => Missing
                                  (_ :: _) => Found (MkLeaverSource src.xh src.delta allPins)) srcs
              forAtom (_, KindTable _) = Found []
              forAtom (_, KindLet _) = Found []
              forAtom (_, KindOther) = Found []
          in mapLookup concat (everyFound forAtom (atomsIndexed atoms))
        _ => Missing

    -- an arm's antijoins down to its base, over the binding row `b`, each right side's sources
    chain : {0 rv : List (Heading r)} -> (b : Heading r) -> List (Nat, BindingCell r) -> Rel {r} rv [] b
         -> Lookup (List (LeaverSource {r}))
    chain b cells (DJoin DAnti left right AntiOut _) = case (chain b cells left, tested 0 cells right) of
      (Found ss, Found more) => Found (ss ++ more)
      _ => Missing
    chain b cells (DJoin DSemi left right SemiOut _) =
      if onlyPositively (readsOf d right) then chain b cells left else Missing
    chain b cells base = baseLeavers b cells base

    -- a paired column as the parent's own row states it: its literal where the chain's base projects one, else itself
    ownCell : {0 rv : List (Heading r)} -> Rel {r} rv [] ph -> Nat -> (Nat, BindingCell r)
    ownCell (DJoin DAnti left _ AntiOut _) c = ownCell left c
    ownCell (DJoin DSemi left _ SemiOut _) c = ownCell left c
    ownCell (Join _ _ _ p _ _) c = case lookupColAt ph c of
      ColFound _ (MkColIx pos _ prf) => case projAt p pos prf of
        ELit tl lit => (c, OfLiteral tl lit)
        _ => (c, OfBinding c)
      ColMissing => (c, OfBinding c)
    ownCell _ c = (c, OfBinding c)

    -- a paired column as a rule's projection of its binding row states it: a column of that row, or a literal
    ruleCell : (b : Heading r) -> Proj {r} [b] (attributes ph) -> Nat -> Lookup (Nat, BindingCell r)
    ruleCell b p c = case lookupColAt ph c of
      ColFound _ (MkColIx pos _ prf) => case projAt p pos prf of
        ELit tl lit => Found (c, OfLiteral tl lit)
        _ => mapLookup (\j => (c, OfBinding j)) (plainColumn ph p c)
      ColMissing => Missing

    arm : {0 rv : List (Heading r)} -> Bool -> Rel {r} rv [] ph -> Lookup (List (LeaverSource {r}))
    arm _ a@(DJoin DAnti _ _ AntiOut _) = chain ph (map (ownCell a) paired) a
    arm _ a@(DJoin DSemi _ _ SemiOut _) = chain ph (map (ownCell a) paired) a
    arm _ a@(Let bound body _) = case body of
      Join _ (AtomsSnoc AtomsNil (AtomLet b (MkLetIx Z Refl))) _ p _ _ =>
        chain b (filterMapLookup (ruleCell b p) paired) bound
      _ => if not (mentionsT bound) then arm True body
           else if onlyPositively (readsOf d a) then Found [] else Missing
    arm _ a = baseLeavers ph (map (ownCell a) paired) a

leaverSourcesFuel : {0 r : Roster} -> Nat -> Definitions r -> (ph : Heading r) -> List Nat -> (t : QualName)
                 -> (xh : Heading r) -> Rel {r} [] [] xh -> (Nat -> Lookup Nat) -> Bool -> DeltaDirection
                 -> Rel {r} [] [] ph -> Lookup (List (LeaverSource {r}))
leaverSourcesFuel Z d ph paired t xh delta tColToX allowDerived dir body =
  leaverSourcesBody d ph paired t xh delta tColToX allowDerived dir (\_, _, _ => Missing) body
leaverSourcesFuel (S k) d ph paired t xh delta tColToX allowDerived dir body =
  leaverSourcesBody d ph paired t xh delta tColToX allowDerived dir
    (\dh, ps, bd => leaverSourcesFuel k d dh ps t xh delta tColToX allowDerived dir bd) body

leaverSourcesWith : {0 r : Roster} -> Definitions r -> (ph : Heading r) -> List Nat -> (t : QualName)
                 -> (xh : Heading r) -> Rel {r} [] [] xh -> (Nat -> Lookup Nat) -> Bool -> DeltaDirection
                 -> Rel {r} [] [] ph -> Lookup (List (LeaverSource {r}))
leaverSourcesWith d = leaverSourcesFuel (S (mapSize d)) d

||| The sources of the rows a derived parent (heading `ph`, definition `body`) loses when an insert's rows arrive in `t`,
||| arm by arm (each arm of its union).
leaverSources : {0 r : Roster} -> Definitions r -> (ph : Heading r) -> List Nat -> (t : QualName) -> (ht : Heading r) -> Rel {r} [] [] ht
             -> Rel {r} [] [] ph -> Lookup (List (LeaverSource {r}))
leaverSources d ph paired t ht delta body = leaverSourcesWith d ph paired t ht delta Found True DeltaArrives body

||| What a pin binds in a child arm: an output column of the region it reaches, or a literal the arm's rule projects
||| where the pinned column stands (the pin's value must be that literal).
data PinTarget : (0 r : Roster) -> Type where
  AtOutput : Nat -> PinTarget r
  AtValue : ScalarTy r -> Literal -> PinTarget r

-- Pin a term living under `renv` (holding the source's rows `xh` at let index `ix`) to `pins`: pushes the join with
-- `AtomLet xh ix` past semijoins, antijoins, correlated-rule wrappers, and enclosing helper `Let`s.
pinRelAt : {0 r : Roster} -> {0 renv : List (Heading r)} -> {0 h : Heading r}
        -> (xh : Heading r) -> LetIx {r} renv xh -> List (PinTarget r, LeaverPin r) -> Rel {r} renv [] h
        -> Lookup (Rel {r} renv [] h)
pinRelAt xh ix pins (Join hd atoms sel p _ _) =
  let p' = substProj (SubstThin (Drop ThinId)) p in
  mapLookup (\eqs => mkJoin hd (AtomsSnoc atoms (AtomLet xh ix))
                       (map (substExpr (SubstThin (Drop ThinId))) sel ++ eqs) p' BagHead)
            (everyFound (pinEq hd p') pins)
  where
    pinExpr : LeaverPin r -> Lookup (AnyExpr {r} (xh :: out))
    pinExpr (PinColumn x) = case lookupColAt xh x of
      ColFound tx cx => Found (MkAnyExpr tx (ECol (MkRowIx 0 Refl) cx))
      ColMissing => Missing
    pinExpr (PinLiteral tl lit) = Found (MkAnyExpr tl (ELit tl lit))
    pinEq : (hd : Heading r) -> Proj {r} (xh :: out) (attributes hd) -> (PinTarget r, LeaverPin r) -> Lookup (Expr {r} (xh :: out) TyBool)
    pinEq hd p' (AtOutput c, pin) = case lookupColAt hd c of
      ColFound tp (MkColIx pos _ prf) => case pinExpr pin of
        Found e => compareMet CmpEq (MkAnyExpr tp (projAt p' pos prf)) e
        Missing => Missing
      ColMissing => Missing
    pinEq _ _ (AtValue tv v, pin) = case pinExpr pin of
      Found e => compareMet CmpEq (MkAnyExpr tv (ELit tv v)) e
      Missing => Missing
pinRelAt xh ix pins (DJoin DSemi left right SemiOut _) =
  mapLookup (\l => mkDJoin DSemi l right SemiOut) (pinRelAt xh ix pins left)
pinRelAt xh ix pins (DJoin DAnti left right AntiOut _) =
  mapLookup (\l => mkDJoin DAnti l right AntiOut) (pinRelAt xh ix pins left)
pinRelAt xh ix pins (Let bound body@(Join hd (AtomsSnoc AtomsNil (AtomLet b (MkLetIx Z Refl))) _ p _ _) _) =
  case everyFound retarget pins of
    Found bpins => mapLookup (\bound' => mkLet bound' body) (pinRelAt xh ix bpins bound)
    Missing => Missing
  where
    retarget : (PinTarget r, LeaverPin r) -> Lookup (PinTarget r, LeaverPin r)
    retarget (AtOutput c, pin) = case lookupColAt hd c of
      ColFound _ (MkColIx pos _ prf) => case projAt p pos prf of
        ELit tl lit => Found (AtValue tl lit, pin)
        _ => mapLookup (\j => (AtOutput j, pin)) (plainColumn hd p c)
      ColMissing => Missing
    retarget at = Found at
pinRelAt xh ix pins (Let bound body _) =
  mapLookup (\body' => mkLet bound body') (pinRelAt xh (letThin (Drop ThinId) ix) pins body)
pinRelAt _ _ _ _ = Missing

||| A child arm's rows at a leaver source's pinned values: the arm's region (under its existence tests and any outer
||| helper lets) joined to the source's rows (a let, row 0 of the region), each pinned target equal to its pin.
childAtPins : {0 r : Roster} -> {0 h : Heading r} -> (xh : Heading r) -> List (PinTarget r, LeaverPin r) -> Rel {r} [] [] h -> Lookup (Rel {r} [xh] [] h)
childAtPins xh pins term = pinRelAt xh (MkLetIx 0 Refl) pins (thinLets (Drop ThinId) term)

||| The probes of a set-wise check over a derived parent whose rows the write's inserts remove (`inserted`, each a relation
||| the parent's definition reads under an antijoin, Analysis.Catalogue's DerivedLeavers): the parent's rows each insert
||| can remove, as sources pinning their paired values (leaverSources, read from the write's own rows through the
||| definition), and the child's rows at each source's pins (each arm of its definition, or the child table, joined to
||| the source's rows: childAtPins), each sought in the parent after the write (childProbes, every arm of its
||| definition): a source's row is a parent row that may have left, not one that did, so a child row another arm still
||| holds is no counterexample. Per inserted row: a keyed seek of each relation the source's arrivals and the child's
||| arm read, and the child's parent tests: O(k log n), never a scan (a read no seek reaches is refused UndeclaredScan).
||| A parent losing rows in a way leaverSources does not read, or a child arm no region holds, is refused
||| (ProbeDerivedRowsOtherwise).
derivedLeavers : Dependencies -> (ls : LogicalSet) -> OptFacts (SetRoster ls) -> WriteIR (SetRoster ls) -> List (InsertReady {r = SetRoster ls} (schemaOf ls))
              -> SetWiseCheck (schemaOf ls) -> NonEmpty QualName -> Outcome (List (ProbeReady {r = SetRoster ls} (schemaOf ls)))
derivedLeavers deps ls facts w irs k inserted =
  let d = definitionsOf ls
      child = declName (envOf (schemaOf ls)) (checkChild k)
      parent = declName (envOf (schemaOf ls)) (checkParent k)
      ph = heading (envOf (schemaOf ls)) (checkParent k)
      pairs = neToList (pairedPositions k)
  in andThen (definitionAt d parent ph) $ \body =>
     andThen (childArms d child) $ \arms =>
     andThen (gatherAll (\ir => case leaverSources d ph (map snd pairs) ir.target ir.head ir.arrivals body of
                                  Found ss => Done ss
                                  Missing => refuseAt w.at (NotImplemented ProbeDerivedRowsOtherwise))
                        (filter (\ir => elem ir.target (neToList inserted)) irs)) $ \sources =>
     andThen (mapOutcome concat $
              gatherAll (\(src, a) => case childAtPins src.xh (childPins pairs src.pins) a of
                                        Found at => case arrivalLetsOf (mkLet src.delta at) of
                                          Found als => Done als
                                          Missing => refuseAt w.at (NotImplemented ProbeUnfusedDerivedArrivals)
                                        Missing => refuseAt w.at (NotImplemented ProbeDerivedRowsOtherwise))
                        [(src, a) | src <- concat sources, a <- arms]) $ \children =>
     childProbes deps ls facts w k children
  where
    -- the child's arms: its definition's, or the child table read as one region
    childArms : Definitions (SetRoster ls) -> QualName -> Outcome (List (Rel {r = SetRoster ls} [] [] (heading (envOf (schemaOf ls)) (checkChild k))))
    childArms d child = case lookupMap child d of
      Found _ => mapOutcome unionArms (definitionAt d child (heading (envOf (schemaOf ls)) (checkChild k)))
      Missing => Done [mkJoin (heading (envOf (schemaOf ls)) (checkChild k)) (AtomsSnoc AtomsNil (AtomRel (relRef (schemaOf ls) (checkChild k)))) []
                              (identityProj {ctx = []} (heading (envOf (schemaOf ls)) (checkChild k))) BagHead]
    -- each pinned parent column's pin at the child column paired with it
    childPins : List (Nat, Nat) -> List (Nat, LeaverPin (SetRoster ls)) -> List (PinTarget (SetRoster ls), LeaverPin (SetRoster ls))
    childPins prs ps = concatMap (\(c, p) => map (\(_, pin) => (AtOutput c, pin)) (filter (\(p', _) => p' == p) ps)) prs

-- Every arriving change's rows for a child base relation: each InsertOp/PutOp (`InsertReady`) and each unguarded
-- UpdateOp (`updateArrivals`) targeting `child`.
childArrivals : (ls : LogicalSet) -> List (InsertReady {r = SetRoster ls} (schemaOf ls))
             -> List (Change (rosterOf (envOf (schemaOf ls))) [], Change (rosterOf (envOf (schemaOf ls))) [])
             -> (child : Decl (envOf (schemaOf ls)) KRelation) -> JsonPath -> DeclPath
             -> Outcome (NonEmpty (Rel {r = SetRoster ls} [] [] (heading (envOf (schemaOf ls)) child)))
childArrivals ls irs paired child at path =
  let childName = declName (envOf (schemaOf ls)) child
      ins = filter (\ir => ir.target == childName) irs
      upds = filter (\(_, c) => andB (relRefName c.target == childName) (isUpdate c.op)) paired in
  andThen (gatherAll fromInsert ins) $ \insTerms =>
  andThen (gatherAll (\(orig, c) => updateArrivals (schemaOf ls) child at path orig c) upds) $ \updTerms =>
  case insTerms ++ updTerms of
    [] => Internal (MkIce InPlanCatalogue (Missed (LookupMember MWrite (SubjectRelation childName))))
    (r :: rs) => Done (MkNonEmpty r rs)
  where
    isUpdate : Grizzle.Logical.Write.ChangeOp -> Bool
    isUpdate UpdateOp = True
    isUpdate _ = False
    fromInsert : InsertReady {r = SetRoster ls} (schemaOf ls) -> Outcome (Rel {r = SetRoster ls} [] [] (heading (envOf (schemaOf ls)) child))
    fromInsert ir = case decEq ir.head (heading (envOf (schemaOf ls)) child) of
      Yes eq => Done (replace {p = \h => Rel {r = SetRoster ls} [] [] h} eq ir.arrivals)
      No _ => Internal (MkIce InPlanCatalogue (Mistyping (TwoHeadings (SubjectRelation (declName (envOf (schemaOf ls)) child)))))

||| The probes of a set-wise check's arriving child rows into a table parent: for each insert, put, or update into the
||| child, its rows the child's selection picks (and, for a child column read as its predecessor, above zero), none of
||| which the parent rows its selection picks hold by the pairs' readings (`let a = (arrivals ▷ σ parent) in π_key a`),
||| each counterexample named by the child's key.
plainArrivals : Dependencies -> (ls : LogicalSet) -> OptFacts (SetRoster ls) -> (WriteIR (rosterOf (envOf (schemaOf ls))))
             -> List (InsertReady {r = rosterOf (envOf (schemaOf ls))} (schemaOf ls))
             -> List (Change (rosterOf (envOf (schemaOf ls))) [], Change (rosterOf (envOf (schemaOf ls))) [])
             -> SetWiseCheck (schemaOf ls)
             -> Outcome (List (ProbeReady {r = rosterOf (envOf (schemaOf ls))} (schemaOf ls)))
plainArrivals deps ls facts w irs paired k =
  let MkNonEmpty key _ = keyPositions (schemaOf ls) (checkChild k)
      path = declPath (envOf (schemaOf ls)) (checkPath k) in
  andThen (childArrivals ls irs paired (checkChild k) w.at path) $ \rawArrivals =>
  -- each side's rows as the IR typed them once (Logical.Build.inclusionSides): the arrivals the child's selection
  -- picks, probed against the parent rows its selection picks
  andThen (selectionsOf ls (heading (envOf (schemaOf ls)) (checkChild k)) (heading (envOf (schemaOf ls)) (checkParent k)) path (checkLaw k) (sideReads (checkChildRows k)) (sideReads (checkParentRows k))) $ \(childSel, parentSel) =>
  -- a child column read as its predecessor admits only arrivals above zero there; a sum-arm field admits only that arm
  andThen (case readGuards (schemaOf ls) (heading (envOf (schemaOf ls)) (checkChild k)) (neToList (probePairs k)) of
             Found gs => Done (childSel ++ gs)
             Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn (SubjectDecl path)))) $ \childSel =>
  -- each pair by its readings, then the parent's selection under the arrival
  case readPaired (schemaOf ls) (heading (envOf (schemaOf ls)) (checkParent k)) (heading (envOf (schemaOf ls)) (checkChild k)) (neToList (probePairs k)) of
    Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn (SubjectDecl path)))
    Found eqs =>
      gatherAll (\raw =>
        let arrivals = case childSel of
              [] => raw
              (c :: more) => case restrictTotal raw (conjoin (c :: more)) of
                RestrictedTerm rg => rg
                RestrictedToEmpty => emptyOf (heading (envOf (schemaOf ls)) (checkChild k)) in
        case probeTermOn NoParentHolds (heading (envOf (schemaOf ls)) (checkChild k)) arrivals (heading (envOf (schemaOf ls)) (checkParent k)) (relRef (schemaOf ls) (checkParent k))
                         (eqs ++ map underArrival parentSel) (neToList key) of
          Found (kh ** term) =>
            mapOutcome (\query => MkProbeReady (declaredRef (schemaOf ls) (checkPath k)) (declName (envOf (schemaOf ls)) (checkChild k)) kh query ReadsPlainly) (writeTerm (schemaOf ls) facts deps noScans w.path w.at term)
          Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn (SubjectDecl path))))
        (neToList rawArrivals)

||| The families a relation owns, each its member relation and its group's (member, owner) heading positions.
familiesOwnedBy : (s : CheckedSchema) -> Decl (envOf s) KRelation -> List (QualName, List (Nat, Nat))
familiesOwnedBy s owner = concatMap one (declarations (envOf s) KConstraint)
  where
    one : Decl (envOf s) KConstraint -> List (QualName, List (Nat, Nat))
    one k = case constraintRole s k of
      SequenceOf q => if declName (envOf s) q.owner == declName (envOf s) owner
                        then [(declName (envOf s) q.member, map (\pr => (childPos pr, parentPos pr)) (neToList (nativePairs q.inclusion)))]
                        else []
      -- a hierarchy's relation owns its own members, grouped by its root's columns and its parent
      HierarchyOf q => if declName (envOf s) q.relation == declName (envOf s) owner
                         then [(declName (envOf s) q.relation, map (\pr => (childPos pr, parentPos pr)) (neToList q.group))]
                         else []
      _ => []

-- Precomputed schema-wide lookups shared across all writes and commit probes (avoiding O(W * P * R) repeated
-- `emptyRelations`, `advancedOwnerColumns`, and `foldTriggersByMember` scans).
record ProbeSchemaCache where
  constructor MkProbeSchemaCache
  emptyRelSet : TotalMap QualName ()
  advOwnersByMember : TotalMap QualName (List (QualName, NonEmpty Nat))
  foldTriggers : TotalMap QualName (List (List Nat, QualName, NonEmpty Nat))
  defDemands : TotalMap QualName (Lookup (TotalMap QualName ColDemand))
  denialDemands : TotalMap QualName (Lookup (TotalMap QualName ColDemand))

probeSchemaCacheOf : (ls : LogicalSet) -> ProbeSchemaCache
probeSchemaCacheOf ls =
  let defs = definitionsOf ls
      denials = denialsIR ls
      empties = foldl (\m, q => insertMap q () m) emptyMap (emptyRelations (schemaOf ls))
      dDems = foldl (\m, (q, def) => insertMap q (transitiveTableDemands defs allSetDemand def.defBody) m) emptyMap (mapToList defs)
      denDems = foldl (\m, dc => insertMap (declName (envOf (schemaOf ls)) dc.denialDecl) (transitiveTableDemands defs allSetDemand dc.denialBody) m) emptyMap denials
   in MkProbeSchemaCache empties (advancedOwnerColumns (schemaOf ls)) (AC.foldTriggersByMember (schemaOf ls)) dDems denDems

cachedBodyDemand : ProbeSchemaCache -> Definitions r -> QualName -> Rel {r} [] [] h -> Lookup (TotalMap QualName ColDemand)
cachedBodyDemand pcache d q body = case lookupMap q pcache.defDemands of
  Found dem => dem
  Missing => case lookupMap q pcache.denialDemands of
    Found dem => dem
    Missing => transitiveTableDemands d allSetDemand body

-- Family owners and affected column positions (accumulators plus computed columns reading them) that a change
-- `ch` advances (inserts/puts/deletes advance every owner column of `ch.target`; updates advance only the owner
-- columns of folds/groups touched by `ch`'s directly assigned non-key columns).
advancedOwnersFor : ProbeSchemaCache -> Change r [] -> List (QualName, NonEmpty Nat)
advancedOwnersFor cache ch = case ch.op of
  UpdateOp =>
    let setCols = AC.updateDirectPositions ch in
    concatMap (\(touch, o, ps) => if any (\p => elem p setCols) touch then [(o, ps)] else [])
              (entriesAt (relRefName ch.target) cache.foldTriggers)
  _ => entriesAt (relRefName ch.target) cache.advOwnersByMember

||| The probes of a set-wise check whose parent's paired accumulator the write's appends or fold updates move
||| (`ProbeAdvances`), for the owners those changes advanced: for each insert or fold-advancing update on a member
||| relation of a family the parent owns, the child rows at the advanced owners' keys (each child column paired by
||| value with a column of the parent's primary key, equal to the member column the family pairs with that column),
||| none of which a parent row holds by the pairs' readings:
||| `let a = members in π_key ((a ⋈ child) ▷ σ parent)`, each counterexample named by the child's key. Per advanced
||| owner: one seek of the child by the owner's key and one seek of the parent by the pairs.
advancedChildren : ProbeSchemaCache -> Dependencies -> (ls : LogicalSet) -> OptFacts (SetRoster ls) -> (WriteIR (rosterOf (envOf (schemaOf ls))))
                -> List (InsertReady {r = rosterOf (envOf (schemaOf ls))} (schemaOf ls))
                -> List (Change (rosterOf (envOf (schemaOf ls))) [], Change (rosterOf (envOf (schemaOf ls))) [])
                -> SetWiseCheck (schemaOf ls)
                -> Outcome (List (ProbeReady {r = rosterOf (envOf (schemaOf ls))} (schemaOf ls)))
advancedChildren pcache deps ls facts w irs paired k =
  probesAt (heading (envOf (schemaOf ls)) (checkChild k)) (relRef (schemaOf ls) (checkChild k))
           (heading (envOf (schemaOf ls)) (checkParent k)) (relRef (schemaOf ls) (checkParent k))
  where
    byValue : ProbePair -> Bool
    byValue pp = case (pp.childRead, pp.parentRead) of
      (AsValue, AsValue) => True
      _ => False
    path : DeclPath
    path = declPath (envOf (schemaOf ls)) (checkPath k)
    parentName : QualName
    parentName = declName (envOf (schemaOf ls)) (checkParent k)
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
    updateSources : Outcome (List (mh : Heading (rosterOf (envOf (schemaOf ls))) ** (Rel {r = rosterOf (envOf (schemaOf ls))} [] [] mh, List (Nat, Nat))))
    updateSources = mapOutcome concat $ gatherAll oneUpd paired
      where
        oneUpd : (Change (rosterOf (envOf (schemaOf ls))) [], Change (rosterOf (envOf (schemaOf ls))) [])
              -> Outcome (List (mh : Heading (rosterOf (envOf (schemaOf ls))) ** (Rel {r = rosterOf (envOf (schemaOf ls))} [] [] mh, List (Nat, Nat))))
        oneUpd (orig, ch) = case ch.op of
          UpdateOp =>
            let m = relRefName ch.target
                groups = filter (\(m', _) => m' == m) (familiesOwnedBy (schemaOf ls) (checkParent k))
                advancesParent = any (\(o, _) => o == parentName) (advancedOwnersFor pcache ch) in
            if not advancesParent || isNil groups then Done []
            else case relationNamed (schemaOf ls) m of
              Missing => Internal (MkIce InPlanCatalogue (Missed (LookupDecl (MkDeclPath DeclRelation m))))
              Found mDecl =>
                mapOutcome (\postRows => map (\(_, gp) => (heading (envOf (schemaOf ls)) mDecl ** (postRows, gp))) groups)
                  (updateArrivals (schemaOf ls) mDecl w.at w.path orig ch)
          _ => Done []
    probesAt : (ch : Heading (rosterOf (envOf (schemaOf ls)))) -> RelRef {r = rosterOf (envOf (schemaOf ls))} ch
            -> (ph : Heading (rosterOf (envOf (schemaOf ls)))) -> RelRef {r = rosterOf (envOf (schemaOf ls))} ph
            -> Outcome (List (ProbeReady {r = rosterOf (envOf (schemaOf ls))} (schemaOf ls)))
    probesAt ch childRef ph parentRef =
      andThen (selectionsOf ls ch ph path (checkLaw k) (sideReads (checkChildRows k)) (sideReads (checkParentRows k))) $ \(childSel, parentSel) =>
      andThen (case readGuards (schemaOf ls) ch pps of
                 Found gs => Done (childSel ++ gs)
                 Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn (SubjectDecl path)))) $ \childRows =>
      andThen updateSources $ \updSrcs =>
      let insSrcs : List (mh : Heading (rosterOf (envOf (schemaOf ls))) ** (Rel {r = rosterOf (envOf (schemaOf ls))} [] [] mh, List (Nat, Nat)))
          insSrcs = concatMap (\ir => map (\(_, gp) => (ir.head ** (ir.arrivals, gp))) (filter (\(m, _) => m == ir.target) (familiesOwnedBy (schemaOf ls) (checkParent k)))) irs in
      gatherAll (\(mh ** (rows, gp)) => case joinsOf gp of
          Missing => refuseAt w.at (NotImplemented PlanChildrenProbe)
          Found joins => case (pairedWith CmpEq ch mh joins, readPaired (schemaOf ls) ph ch pps) of
            (Found conds, Found eqs) =>
              let body = mkJoin ch (AtomsSnoc (AtomsSnoc AtomsNil (AtomLet mh (MkLetIx 0 Refl))) (AtomRel childRef))
                           (conds ++ map underArrival childRows) (identityProj {ctx = [mh]} ch) BagHead in
              case probeTermOn NoParentHolds ch (probeOn rows body) ph parentRef (eqs ++ map underArrival parentSel) childKey of
                Found (kh ** term) =>
                  mapOutcome (\query => MkProbeReady (declaredRef (schemaOf ls) (checkPath k)) (declName (envOf (schemaOf ls)) (checkChild k)) kh query ReadsPlainly)
                    (writeTerm (schemaOf ls) facts deps noScans w.path w.at term)
                Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn (SubjectDecl path)))
            _ => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn (SubjectDecl path))))
        (insSrcs ++ updSrcs)

-- A relation's primary key's heading positions (its first key).
primaryKeyOf : (s : CheckedSchema) -> Decl (envOf s) KRelation -> NonEmpty Nat
primaryKeyOf s r = let MkNonEmpty pk _ = keyPositions s r in pk

-- Positions ascending: a heading's columns in its own order, the order a refusal names a key's columns in.
ascending : NonEmpty Nat -> NonEmpty Nat
ascending (MkNonEmpty x xs) = case sort (x :: xs) of
  (y :: ys) => MkNonEmpty y ys
  [] => MkNonEmpty x xs

-- A locking probe's parts its two kinds share (Check.Schema.SetWise's ProbeBothWays: the parent may lose rows): the
-- check's pairs (parent read as value; child read as value or sum-arm field), and the parent's seek by its paired
-- columns. A predecessor pair or duplicate parent/plain-child column has no locking probe yet, refused (PlanLockingProbe).
lockingPairs : (s : CheckedSchema) -> JsonPath -> DeclPath -> SetWiseCheck s -> Outcome (NonEmpty ProbePair, SeekDemand s)
lockingPairs s at path k =
  let pairs = probePairs k
      parentAts : List Nat
      parentAts = map (.parentAt) (neToList pairs)
      plainChildAts : List Nat
      plainChildAts = concatMap (\pp => case pp.childRead of { AsValue => [pp.childAt]; _ => [] }) (neToList pairs) in
  if not (andB (all admitted (neToList pairs))
            (andB (length (nub parentAts) == length parentAts) (length (nub plainChildAts) == length plainChildAts)))
    then refuseAt at (NotImplemented PlanLockingProbe)
    else mapOutcome (\eqs => (pairs, MkSeekDemand (checkParent k) eqs NoRange [] TargetRow path at [] BtreeSeek))
           (columnsAt s (checkParent k) (map cast parentAts))
  where
    admitted : ProbePair -> Bool
    admitted (MkProbePair _ AsValue _ AsValue) = True
    admitted (MkProbePair _ (AsSumField _ _) _ AsValue) = True
    admitted _ = False

-- The arrivals' probe of a check whose parent may lose rows, made ready: the rows every insert, put, or update makes
-- arrive in its child (restricted by the child's side selection and any sum-arm tag guards, with sum-arm field values
-- projected onto synthetic positional columns when present), the parent rows at their paired values locked, each
-- arrival no locked parent row holds answered by the child's key (Plan.Dml's DmlLockingProbe).
lockedArrivals : Dependencies -> (ls : LogicalSet) -> OptFacts (SetRoster ls) -> WriteIR (rosterOf (envOf (schemaOf ls)))
              -> List (InsertReady {r = rosterOf (envOf (schemaOf ls))} (schemaOf ls))
              -> List (Change (rosterOf (envOf (schemaOf ls))) [], Change (rosterOf (envOf (schemaOf ls))) [])
              -> SetWiseCheck (schemaOf ls) -> ParentLock -> Outcome (List (ProbeReady {r = rosterOf (envOf (schemaOf ls))} (schemaOf ls)))
lockedArrivals deps ls facts w irs paired k lock =
  let child = declName (envOf (schemaOf ls)) (checkChild k)
      path = declPath (envOf (schemaOf ls)) (checkPath k) in
  andThen (lockingPairs (schemaOf ls) w.at w.path k) $ \(pairs, parentSeek) =>
  andThen (sideRowsOf ls (checkChild k) (checkParent k) path (checkLaw k) (sideReads (checkChildRows k)) (sideReads (checkParentRows k))) $ \(childRows, parentRows) =>
  andThen (case readGuards (schemaOf ls) (heading (envOf (schemaOf ls)) (checkChild k)) (neToList pairs) of
             Found gs => Done gs
             Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn (SubjectDecl path)))) $ \guards =>
  andThen (childArrivals ls irs paired (checkChild k) w.at path) $ \rawArrivals =>
  let selPreds : List (Expr {r = SetRoster ls} [heading (envOf (schemaOf ls)) (checkChild k)] TyBool)
      selPreds = (case childRows of { EveryRowIR => []; SelectedIR tc => [tupleCheckPred tc] }) ++ guards
      arrived : List (Rel {r = SetRoster ls} [] [] (heading (envOf (schemaOf ls)) (checkChild k)))
      arrived = concatMap (restrictBy selPreds) (neToList rawArrivals) in
  case arrived of
    [] => Done []
    (rg :: more) =>
      let term = case more of
            [] => rg
            (b :: rest) => mkFacetUnion rg b rest
          hasSum = any (\pp => case pp.childRead of { AsSumField _ _ => True; _ => False }) (neToList pairs) in
      if not hasSum
        then mapOutcome (\query => [MkProbeReady (declaredRef (schemaOf ls) (checkPath k)) child (heading (envOf (schemaOf ls)) (checkChild k)) query
                                      (LocksParents (checkParent k) parentSeek (neMap (\p => (p.childAt, p.parentAt)) pairs)
                                         (neMap (.parentAt) pairs) parentRows lock
                                         (ArrivalsAnswer (ascending (primaryKeyOf (schemaOf ls) (checkChild k)))))])
               (writeTerm (schemaOf ls) facts deps noScans w.path w.at term)
        else projectWithSums (heading (envOf (schemaOf ls)) (checkChild k)) child path pairs parentSeek parentRows term
  where
    restrictBy : {0 h : Heading (SetRoster ls)} -> List (Expr {r = SetRoster ls} [h] TyBool)
              -> Rel {r = SetRoster ls} [] [] h -> List (Rel {r = SetRoster ls} [] [] h)
    restrictBy [] r0 = unionArms r0
    restrictBy (g :: gs) r0 = case restrictTotal r0 (conjoin (g :: gs)) of
      RestrictedTerm rg => unionArms rg
      RestrictedToEmpty => []
    sumSpec : (cs : CheckedSchema) -> (ch : Heading (rosterOf (envOf cs))) -> (Nat, ProbePair)
           -> Lookup (Nat, Nat, Name, Name, ScalarTy (rosterOf (envOf cs)))
    sumSpec cs ch (idx, MkProbePair ca (AsSumField tg fl) _ _) = case indexList ca (attributes ch) of
      Found a => mapLookup (\ft => (idx, ca, tg, fl, ft)) (sumFieldTy cs a.attributeTy tg fl)
      Missing => Missing
    sumSpec _ _ _ = Missing
    buildProj : (cs : CheckedSchema) -> (ch : Heading (rosterOf (envOf cs)))
             -> List (Nat, Nat, Name, Name, ScalarTy (rosterOf (envOf cs)))
             -> (fs : List (Attribute (rosterOf (envOf cs)))) -> Lookup (Proj {r = rosterOf (envOf cs)} [ch] fs)
    buildProj _ _ _ [] = Found ProjNil
    buildProj cs ch specs (MkAttribute nm ty :: rest) = case (nm, buildProj cs ch specs rest) of
      (Positional 0 idx, Found ps) => case findFirst (\(i, _, _, _, _) => i == idx) specs of
        Found (_, ca, tg, fl, ft) => case (lookupColAt ch ca, decEq ft ty) of
          (ColFound _ ci, Yes Refl) => Found (ProjCons (ESumField (ECol (MkRowIx 0 Refl) ci) tg fl ty) ps)
          _ => Missing
        Missing => Missing
      (an, Found ps) => case lookupColNamed ch an of
        ColFound t ci => case decEq t ty of
          Yes Refl => Found (ProjCons (ECol (MkRowIx 0 Refl) ci) ps)
          No _ => Missing
        ColMissing => Missing
      (_, Missing) => Missing
    posIn : Heading r -> AttrName -> Lookup Nat
    posIn hd nm = indexWhere (\a => a.attributeName == nm) (attributes hd)
    projectWithSums : (ch : Heading (rosterOf (envOf (schemaOf ls)))) -> QualName -> DeclPath
                   -> NonEmpty ProbePair -> SeekDemand (schemaOf ls) -> SideRowsIR {r = rosterOf (envOf (schemaOf ls))} (heading (envOf (schemaOf ls)) (checkParent k))
                   -> Rel {r = rosterOf (envOf (schemaOf ls))} [] [] ch
                   -> Outcome (List (ProbeReady {r = rosterOf (envOf (schemaOf ls))} (schemaOf ls)))
    projectWithSums ch child path pairs parentSeek parentRows term =
      let indexedPairs = zip [0 .. length (neToList pairs)] (neToList pairs)
          sumEntries = filter (\(_, pp) => case pp.childRead of { AsSumField _ _ => True; _ => False }) indexedPairs in
      case everyFound (sumSpec (schemaOf ls) ch) sumEntries of
        Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn (SubjectDecl path)))
        Found specs =>
          let extraAttrs = map (\(idx, _, _, _, ft) => MkAttribute (Positional 0 idx) ft) specs in
          case mkHeading (attributes ch ++ extraAttrs) of
            AttributeTwice _ => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn (SubjectDecl path)))
            HeadingOk extH _ => case buildProj (schemaOf ls) ch specs (attributes extH) of
              Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn (SubjectDecl path)))
              Found proj =>
                let mapPair : (Nat, ProbePair) -> Lookup (Nat, Nat)
                    mapPair (idx, MkProbePair ca (AsSumField _ _) pa _) = mapLookup (\p => (p, pa)) (posIn extH (Positional 0 idx))
                    mapPair (_, MkProbePair ca _ pa _) = case indexList ca (attributes ch) of
                      Found a => mapLookup (\p => (p, pa)) (posIn extH a.attributeName)
                      Missing => Missing
                    mapKey : Nat -> Lookup Nat
                    mapKey kp = case indexList kp (attributes ch) of
                      Found a => posIn extH a.attributeName
                      Missing => Missing in
                case (everyFound mapPair indexedPairs, everyFound mapKey (neToList (ascending (primaryKeyOf (schemaOf ls) (checkChild k))))) of
                  (Found (lp0 :: lps), Found (kp0 :: kps)) =>
                    let extTerm = probeOn term (mkJoin extH (AtomsSnoc AtomsNil (AtomLet ch (MkLetIx 0 Refl))) [] proj BagHead) in
                    mapOutcome (\query => [MkProbeReady (declaredRef (schemaOf ls) (checkPath k)) child extH query
                                             (LocksParents (checkParent k) parentSeek (MkNonEmpty lp0 lps)
                                                (neMap (.parentAt) pairs) parentRows lock
                                                (ArrivalsAnswer (MkNonEmpty kp0 kps)))])
                      (writeTerm (schemaOf ls) facts deps noScans w.path w.at extTerm)
                  _ => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn (SubjectDecl path)))

-- The leavers' probe of a check whose parent may lose rows, made ready:
-- - for one unguarded delete of the parent: if all paired parent columns lie in the delete input, seek the child by its
--   plain paired columns and match any sum-arm paired columns against the deleted row (`ChildrenAnswer`); otherwise, if
--   the paired parent columns cover the parent's primary key (which the delete input carries), seek the child by the plain
--   primary-key columns and verify against locked surviving parent rows (`KeyedChildrenAnswer`);
-- - for one unguarded put of the parent whose paired parent columns cover the parent's whole primary key: seek the child
--   by the plain primary-key columns and verify all paired columns (plain and sum-arm) against locked parent rows.
lockedLeavers : Dependencies -> (ls : LogicalSet) -> OptFacts (SetRoster ls) -> WriteIR (rosterOf (envOf (schemaOf ls)))
             -> List (InsertReady {r = rosterOf (envOf (schemaOf ls))} (schemaOf ls))
             -> List (Change (rosterOf (envOf (schemaOf ls))) [], Change (rosterOf (envOf (schemaOf ls))) [])
             -> SetWiseCheck (schemaOf ls) -> ParentLock
             -> Outcome (ProbeReady {r = rosterOf (envOf (schemaOf ls))} (schemaOf ls))
lockedLeavers deps ls facts w irs paired k lock =
  let parent = declName (envOf (schemaOf ls)) (checkParent k)
      parentHeading = heading (envOf (schemaOf ls)) (checkParent k)
      path = declPath (envOf (schemaOf ls)) (checkPath k)
      touching = filter (\(_, c) => relRefName c.target == parent) paired in
  andThen (lockingPairs (schemaOf ls) w.at w.path k) $ \(pairs, parentSeek) =>
  andThen (sideRowsOf ls (checkChild k) (checkParent k) path (checkLaw k) (sideReads (checkChildRows k)) (sideReads (checkParentRows k))) $ \(childRows, parentRows) =>
  case filter (\(_, c) => not (inserting c.op)) touching of
    [(orig, c)] => case (c.op, orig.guards) of
      (DeleteOp, []) => deleteProbe c pairs parentSeek childRows parentRows
      (DeleteUnderOp _, []) => deleteProbe c pairs parentSeek childRows parentRows
      (UpdateOp, []) => keyedLeaverProbe c pairs childRows parentRows
      (PutOp, []) => putProbe pairs childRows parentRows
      _ => refuseAt w.at (NotImplemented PlanChildrenProbe)
    _ => refuseAt w.at (NotImplemented PlanChildrenProbe)
  where
    inserting : Grizzle.Logical.Write.ChangeOp -> Bool
    inserting (InsertOp _) = True
    inserting _ = False
    -- the position in `ih` of the parent's column at `pos`, by its name
    inputAt : Heading r -> Heading r -> Nat -> Lookup Nat
    inputAt ih ph pos = case indexList pos (attributes ph) of
      Found a => findIndexOf (\b => b.attributeName == a.attributeName) (attributes ih)
      Missing => Missing
      where
        findIndexOf : (Attribute r -> Bool) -> List (Attribute r) -> Lookup Nat
        findIndexOf _ [] = Missing
        findIndexOf f (x :: xs) = if f x then Found 0 else mapLookup S (findIndexOf f xs)
    splitChildPairs : Heading r -> Heading r -> List ProbePair -> Lookup (List (Nat, Nat), List ChildSumMatch)
    splitChildPairs ih ph ps = go ps
      where
        go : List ProbePair -> Lookup (List (Nat, Nat), List ChildSumMatch)
        go [] = Found ([], [])
        go (MkProbePair ca AsValue pa _ :: rest) = case (inputAt ih ph pa, go rest) of
          (Found i, Found (plains, sums)) => Found ((i, ca) :: plains, sums)
          _ => Missing
        go (MkProbePair ca (AsSumField tg fl) pa _ :: rest) = case (inputAt ih ph pa, go rest) of
          (Found i, Found (plains, sums)) => Found (plains, MkChildSumMatch i ca tg fl :: sums)
          _ => Missing
        go (_ :: _) = Missing
    keyedLeaverProbe : Change (rosterOf (envOf (schemaOf ls))) [] -> NonEmpty ProbePair
                    -> SideRowsIR {r = SetRoster ls} (heading (envOf (schemaOf ls)) (checkChild k))
                    -> SideRowsIR {r = SetRoster ls} (heading (envOf (schemaOf ls)) (checkParent k))
                    -> Outcome (ProbeReady {r = rosterOf (envOf (schemaOf ls))} (schemaOf ls))
    keyedLeaverProbe c pairs childRows parentRows =
      let parentHeading = heading (envOf (schemaOf ls)) (checkParent k)
          pkPos = neToList (primaryKeyOf (schemaOf ls) (checkParent k)) in
      case everyFound (\pk => findFirst (\pr => pr.parentAt == pk) (neToList pairs)) pkPos of
        Found pkPairs@(_ :: _) =>
          case (everyFound (\pr => mapLookup (\i => (i, pr.parentAt)) (inputAt c.inputHeading parentHeading pr.parentAt)) pkPairs,
                splitChildPairs c.inputHeading parentHeading pkPairs) of
            (Found (lv :: lvs), Found (kv :: kvs, sumKeyMatches)) =>
              andThen (columnsAt (schemaOf ls) (checkParent k) (map cast pkPos)) $ \pkEqs =>
              andThen (columnsAt (schemaOf ls) (checkChild k) (map (cast . snd) (kv :: kvs))) $ \childKeyEqs =>
              mapOutcome (\query => MkProbeReady (declaredRef (schemaOf ls) (checkPath k)) (declName (envOf (schemaOf ls)) (checkChild k)) c.inputHeading query
                                   (LocksParents (checkParent k) (MkSeekDemand (checkParent k) pkEqs NoRange [] TargetRow w.path w.at [] BtreeSeek)
                                      (MkNonEmpty lv lvs) (neMap (.parentAt) pairs) parentRows lock
                                      (KeyedChildrenAnswer (checkChild k) (MkSeekDemand (checkChild k) childKeyEqs NoRange [] TargetRow w.path w.at [] BtreeSeek)
                                         (kv :: kvs) sumKeyMatches (neMap (\pr => (pr.childAt, pr.childRead, pr.parentAt)) pairs) childRows)))
                (writeTerm (schemaOf ls) facts deps noScans w.path w.at c.input)
            (Found (lv :: lvs), Found ([], sm :: sms)) =>
              andThen (columnsAt (schemaOf ls) (checkParent k) (map cast pkPos)) $ \pkEqs =>
              andThen (columnsAt (schemaOf ls) (checkChild k) [cast sm.childColPos]) $ \childKeyEqs =>
              mapOutcome (\query => MkProbeReady (declaredRef (schemaOf ls) (checkPath k)) (declName (envOf (schemaOf ls)) (checkChild k)) c.inputHeading query
                                   (LocksParents (checkParent k) (MkSeekDemand (checkParent k) pkEqs NoRange [] TargetRow w.path w.at [] BtreeSeek)
                                      (MkNonEmpty lv lvs) (neMap (.parentAt) pairs) parentRows lock
                                      (KeyedChildrenAnswer (checkChild k) (MkSeekDemand (checkChild k) childKeyEqs NoRange [] TargetRow w.path w.at [] (SumFieldSeek sm.tag sm.field))
                                         [] (sm :: sms) (neMap (\pr => (pr.childAt, pr.childRead, pr.parentAt)) pairs) childRows)))
                (writeTerm (schemaOf ls) facts deps noScans w.path w.at c.input)
            _ => refuseAt w.at (NotImplemented PlanChildrenProbe)
        _ => refuseAt w.at (NotImplemented PlanChildrenProbe)
    deleteProbe : Change (rosterOf (envOf (schemaOf ls))) [] -> NonEmpty ProbePair -> SeekDemand (schemaOf ls)
               -> SideRowsIR {r = SetRoster ls} (heading (envOf (schemaOf ls)) (checkChild k))
               -> SideRowsIR {r = SetRoster ls} (heading (envOf (schemaOf ls)) (checkParent k))
               -> Outcome (ProbeReady {r = rosterOf (envOf (schemaOf ls))} (schemaOf ls))
    deleteProbe c pairs parentSeek childRows parentRows =
      let parentHeading = heading (envOf (schemaOf ls)) (checkParent k) in
      case (everyFound (\p => mapLookup (\i => (i, p.parentAt)) (inputAt c.inputHeading parentHeading p.parentAt)) (neToList pairs),
            splitChildPairs c.inputHeading parentHeading (neToList pairs)) of
        (Found (v :: vs), Found (cp :: cps, sumMatches)) =>
          andThen (columnsAt (schemaOf ls) (checkChild k) (map (cast . snd) (cp :: cps))) $ \childEqs =>
          mapOutcome (\query => MkProbeReady (declaredRef (schemaOf ls) (checkPath k)) (declName (envOf (schemaOf ls)) (checkChild k)) c.inputHeading query
                               (LocksParents (checkParent k) parentSeek (MkNonEmpty v vs) (neMap (.parentAt) pairs) parentRows lock
                                  (ChildrenAnswer (checkChild k) (MkSeekDemand (checkChild k) childEqs NoRange [] TargetRow w.path w.at [] BtreeSeek)
                                     (cp :: cps) sumMatches childRows)))
            (writeTerm (schemaOf ls) facts deps noScans w.path w.at c.input)
        (Found (v :: vs), Found ([], sm :: sms)) =>
          andThen (columnsAt (schemaOf ls) (checkChild k) [cast sm.childColPos]) $ \childEqs =>
          mapOutcome (\query => MkProbeReady (declaredRef (schemaOf ls) (checkPath k)) (declName (envOf (schemaOf ls)) (checkChild k)) c.inputHeading query
                               (LocksParents (checkParent k) parentSeek (MkNonEmpty v vs) (neMap (.parentAt) pairs) parentRows lock
                                  (ChildrenAnswer (checkChild k) (MkSeekDemand (checkChild k) childEqs NoRange [] TargetRow w.path w.at [] (SumFieldSeek sm.tag sm.field))
                                     [] (sm :: sms) childRows)))
            (writeTerm (schemaOf ls) facts deps noScans w.path w.at c.input)
        -- If the inclusion pairs a non-PK parent column (absent from DeleteOp's key-only input), fall back to locking
        -- by the parent's primary key (exact same shape as PutOp leavers) whenever all parent PK columns are paired.
        _ => keyedLeaverProbe c pairs childRows parentRows
    putProbe : NonEmpty ProbePair
            -> SideRowsIR {r = SetRoster ls} (heading (envOf (schemaOf ls)) (checkChild k))
            -> SideRowsIR {r = SetRoster ls} (heading (envOf (schemaOf ls)) (checkParent k))
            -> Outcome (ProbeReady {r = rosterOf (envOf (schemaOf ls))} (schemaOf ls))
    putProbe pairs childRows parentRows =
      let parent = declName (envOf (schemaOf ls)) (checkParent k)
          parentHeading = heading (envOf (schemaOf ls)) (checkParent k)
          pkPos = neToList (primaryKeyOf (schemaOf ls) (checkParent k)) in
      case filter (\ir => ir.target == parent) irs of
        [ir] => case everyFound (\pk => findFirst (\pr => pr.parentAt == pk) (neToList pairs)) pkPos of
          Found pkPairs@(_ :: _) => case (ir.arrivals, keyHeadOf ir.head pkPos) of
            (Join _ atoms sel proj BagHead _, Found (kh ** keyProj)) =>
              case (everyFound (\pr => mapLookup (\i => (i, pr.parentAt)) (inputAt kh parentHeading pr.parentAt)) pkPairs,
                    splitChildPairs kh parentHeading pkPairs) of
                (Found (lv :: lvs), Found (kv :: kvs, sumKeyMatches)) =>
                  let keyTerm = mkJoin kh atoms sel (substProj (throughHead atoms proj) keyProj) BagHead in
                  andThen (columnsAt (schemaOf ls) (checkParent k) (map cast pkPos)) $ \pkEqs =>
                  andThen (columnsAt (schemaOf ls) (checkChild k) (map (cast . snd) (kv :: kvs))) $ \childKeyEqs =>
                  mapOutcome (\query => MkProbeReady (declaredRef (schemaOf ls) (checkPath k)) (declName (envOf (schemaOf ls)) (checkChild k)) kh query
                                       (LocksParents (checkParent k) (MkSeekDemand (checkParent k) pkEqs NoRange [] TargetRow w.path w.at [] BtreeSeek)
                                          (MkNonEmpty lv lvs) (neMap (.parentAt) pairs) parentRows lock
                                          (KeyedChildrenAnswer (checkChild k) (MkSeekDemand (checkChild k) childKeyEqs NoRange [] TargetRow w.path w.at [] BtreeSeek)
                                             (kv :: kvs) sumKeyMatches (neMap (\pr => (pr.childAt, pr.childRead, pr.parentAt)) pairs) childRows)))
                    (writeTerm (schemaOf ls) facts deps noScans w.path w.at keyTerm)
                (Found (lv :: lvs), Found ([], sm :: sms)) =>
                  let keyTerm = mkJoin kh atoms sel (substProj (throughHead atoms proj) keyProj) BagHead in
                  andThen (columnsAt (schemaOf ls) (checkParent k) (map cast pkPos)) $ \pkEqs =>
                  andThen (columnsAt (schemaOf ls) (checkChild k) [cast sm.childColPos]) $ \childKeyEqs =>
                  mapOutcome (\query => MkProbeReady (declaredRef (schemaOf ls) (checkPath k)) (declName (envOf (schemaOf ls)) (checkChild k)) kh query
                                       (LocksParents (checkParent k) (MkSeekDemand (checkParent k) pkEqs NoRange [] TargetRow w.path w.at [] BtreeSeek)
                                          (MkNonEmpty lv lvs) (neMap (.parentAt) pairs) parentRows lock
                                          (KeyedChildrenAnswer (checkChild k) (MkSeekDemand (checkChild k) childKeyEqs NoRange [] TargetRow w.path w.at [] (SumFieldSeek sm.tag sm.field))
                                             [] (sm :: sms) (neMap (\pr => (pr.childAt, pr.childRead, pr.parentAt)) pairs) childRows)))
                    (writeTerm (schemaOf ls) facts deps noScans w.path w.at keyTerm)
                (Found (_ :: _), Found ([], [])) => refuseAt w.at (NotImplemented PlanChildrenProbe)
                _ => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn (SubjectRelation parent)))
            _ => Internal (MkIce InPlanCatalogue (Unproduced ShapeBag (SubjectRelation parent)))
          _ => refuseAt w.at (NotImplemented PlanChildrenProbe)
        [] => Internal (MkIce InPlanCatalogue (Missed (LookupMember MWrite (SubjectRelation parent))))
        _ => refuseAt w.at (NotImplemented PlanChildrenProbe)

-- How a term reads let index `k` (same sign rules as Logical.Definitions.letReads, with single positive let-binding
-- propagation matching Logical.Definitions.boundHow).
boundSign : ReadHow -> List ReadHow -> ReadHow
boundSign s [] = s
boundSign s [ReadsPositively] = s
boundSign s uses = if all (== ReadsNegatively) uses then underAntijoin s else ReadsOpaquely

mutual
  letUses : Nat -> ReadHow -> Rel {r} renv c h -> List ReadHow
  letUses k s (Join _ atoms _ _ _ _) = letUsesAtoms k s atoms
  letUses k _ (GroupBy _ input _ _) = letUses k ReadsOpaquely input
  letUses k _ (OrderLimit input _ _) = letUses k ReadsOpaquely input
  letUses k s (FacetUnion a b rest _) = letUses k s a ++ letUses k s b ++ letUsesAll k s rest
  letUses k _ (Fix base arm _) = letUses k ReadsOpaquely base ++ letUses (S k) ReadsOpaquely arm
  letUses k s (Let bound body _) = letUses k (boundSign s (letUses 0 ReadsPositively body)) bound ++ letUses (S k) s body
  letUses k s (DJoin DAnti left right _ _) = letUses k s left ++ letUses k (underAntijoin s) right
  letUses k s (DJoin DSemi left right _ _) = letUses k s left ++ letUses k s right
  letUses k s (DJoin DInner left right _ _) = letUses k s left ++ letUses k s right
  letUses k s (DJoin DMark left right _ _) = letUses k s left ++ letUses k ReadsOpaquely right

  letUsesAll : Nat -> ReadHow -> List (Rel {r} renv c h) -> List ReadHow
  letUsesAll _ _ [] = []
  letUsesAll k s (x :: xs) = letUses k s x ++ letUsesAll k s xs

  letUsesAtoms : Nat -> ReadHow -> Atoms {r} renv c out -> List ReadHow
  letUsesAtoms _ _ AtomsNil = []
  letUsesAtoms k s (AtomsSnoc rest (AtomLet _ ix)) = (if letPos ix == k then [s] else []) ++ letUsesAtoms k s rest
  letUsesAtoms k s (AtomsSnoc rest _) = letUsesAtoms k s rest
  letUsesAtoms k s (AtomsBuiltin rest _ _) = letUsesAtoms k s rest

-- Output column positions of an aggregation (directly or under closed `SetLet` bindings) that are group-key columns.
aggKeyPositions : (ph : Heading r) -> Rel {r} [] [] ph -> Lookup (List Nat)
aggKeyPositions ph agg = case peelClosedLets NoClosedLets agg of
  MkPeeledClosed _ (GroupBy _ (Join _ _ _ _ _ _) g _) =>
    Found (filterMapLookup (\(o, c) => case c of { ByKey _ => Found o; Aggregated => Missing }) (indexed (groupColumns (attributes ph) g)))
  _ => Missing

-- Look up the closed let binding at index `idx` of `ClosedLets`, returning its heading and closed body.
lookupClosedLet : Nat -> ClosedLets {r} env -> Lookup (lh : Heading r ** Rel {r} [] [] lh)
lookupClosedLet _ NoClosedLets = Missing
lookupClosedLet Z (ConsClosedLet _ lh lb) = Found (lh ** lb)
lookupClosedLet (S k) (ConsClosedLet rest _ _) = lookupClosedLet k rest

-- For every occurrence of base table `t` inside an aggregation `agg` (heading `ph`), the non-empty list of
-- `(tCol, phOutKeyCol)` pairs equated transitively by column equalities. Missing if `agg` is not a supported
-- aggregation shape or if any occurrence of `t` inside `agg` fails to bind at least one group-key column.
aggTargetKeyPairs : Definitions r -> QualName -> (ph : Heading r) -> Rel {r} [] [] ph -> Lookup (List (List (Nat, Nat)))
aggTargetKeyPairs {r} d t ph agg = case peelClosedLets NoClosedLets agg of
  MkPeeledClosed aggLets (GroupBy _ (Join inner atoms sel p _ _) g _) =>
    let cols = indexed (groupColumns (attributes ph) g)
        keyCells = filterMapLookup (\(o, c) => case c of
                     ByKey (MkAnyExpr _ e) => case plainCols (substExpr (SubstRow p (SubstThin (atomsThin atoms))) e) of
                       [cell] => Found (cell, o)
                       _ => Missing
                     Aggregated => Missing) cols
        eqs = filterMapLookup columnEquality (concatMap conjuncts sel)
        keyClasses = map (\(cell, o) => (equalClass eqs cell, o)) keyCells
    in case mapLookup (\xss => nub (concat xss)) (everyFound (checkAggAtom aggLets keyClasses) (atomsIndexed atoms)) of
         Found ps@(_ :: _) => Found ps
         _ => Missing
  _ => Missing
  where
    readsTarget : Rel {r} rv cv hd -> Bool
    readsTarget term = any (\(q', _) => q' == t) (readsOf d term)

    pairsInJoin : List ((Nat, Nat), Nat) -> Atoms {r} rv cv out -> List (Expr {r} out TyBool) -> Lookup (List (List (Nat, Nat)))
    pairsInJoin keyCells atoms sel =
      let eqs = filterMapLookup columnEquality (concatMap conjuncts sel)
          keyClasses = map (\(cell, o) => (equalClass eqs cell, o)) keyCells
      in mapLookup concat (everyFound (checkAtom keyClasses) (atomsIndexed atoms))
      where
        checkAtom : List (List (Nat, Nat), Nat) -> (Nat, ProbeAtomKind) -> Lookup (List (List (Nat, Nat)))
        checkAtom kcs (rw, KindTable q) =
          if q /= t then Found []
          else case nub (filterMapLookup (\(cls, o) => mapLookup (\(_, tc) => (tc, o)) (findFirst (\(r', _) => r' == rw) cls)) kcs) of
            [] => Missing
            ps => Found [ps]
        checkAtom _ (_, KindDerived q) = if any (\(q', _) => q' == t) (sideReadsOf d q) then Missing else Found []
        checkAtom _ (_, KindLet _) = Found []
        checkAtom _ (_, KindOther) = Found []

    mutual
      pairsInRight : Nat -> List (Nat, Nat) -> Rel {r} [] cv rh -> Lookup (List (List (Nat, Nat)))
      pairsInRight bDepth bKeyCols rg@(Join _ atoms sel _ _ _) =
        if not (readsTarget rg) then Found []
        else let bRow = atomsCount atoms + bDepth
                 kcs = map (\(bCol, o) => ((bRow, bCol), o)) bKeyCols
             in pairsInJoin kcs atoms sel
      pairsInRight bDepth bKeyCols rg@(FacetUnion a b rest _) =
        if not (readsTarget rg) then Found []
        else case (pairsInRight bDepth bKeyCols a, pairsInRight bDepth bKeyCols b, pairsInRightAll bDepth bKeyCols rest) of
          (Found as, Found bs, Found rs) => Found (as ++ bs ++ rs)
          _ => Missing
      pairsInRight bDepth bKeyCols rg@(DJoin DSemi l r SemiOut _) =
        if not (readsTarget rg) then Found []
        else case (pairsInRight bDepth bKeyCols l, pairsInRight (S bDepth) bKeyCols r) of
          (Found ls, Found rs) => Found (ls ++ rs)
          _ => Missing
      pairsInRight bDepth bKeyCols rg@(DJoin DAnti l r AntiOut _) =
        if not (readsTarget rg) then Found []
        else case (pairsInRight bDepth bKeyCols l, pairsInRight (S bDepth) bKeyCols r) of
          (Found ls, Found rs) => Found (ls ++ rs)
          _ => Missing
      pairsInRight _ _ rg = if not (readsTarget rg) then Found [] else Missing

      pairsInRightAll : Nat -> List (Nat, Nat) -> List (Rel {r} [] cv rh) -> Lookup (List (List (Nat, Nat)))
      pairsInRightAll _ _ [] = Found []
      pairsInRightAll bDepth bKeyCols (x :: xs) = case (pairsInRight bDepth bKeyCols x, pairsInRightAll bDepth bKeyCols xs) of
        (Found y, Found ys) => Found (y ++ ys)
        _ => Missing

    mutual
      termTargetKeyPairs : (lh : Heading r) -> List (Nat, Nat) -> Rel {r} [] [] lh -> Lookup (List (List (Nat, Nat)))
      termTargetKeyPairs lh keyCols term@(Join _ atoms sel proj _ _) =
        if not (readsTarget term) then Found []
        else let kcs = filterMapLookup (\(lCol, o) => case lookupColAt lh lCol of
                         ColFound _ (MkColIx pos _ prf) => case plainCols (projAt proj pos prf) of
                           [cell] => Found (cell, o)
                           _ => Missing
                         ColMissing => Missing) keyCols
             in pairsInJoin kcs atoms sel
      termTargetKeyPairs lh keyCols term@(DJoin DSemi l rg SemiOut _) =
        if not (readsTarget term) then Found []
        else case (termTargetKeyPairs lh keyCols l, pairsInRight 0 keyCols rg) of
          (Found ls, Found rs) => Found (ls ++ rs)
          _ => Missing
      termTargetKeyPairs lh keyCols term@(DJoin DAnti l rg AntiOut _) =
        if not (readsTarget term) then Found []
        else case (termTargetKeyPairs lh keyCols l, pairsInRight 0 keyCols rg) of
          (Found ls, Found rs) => Found (ls ++ rs)
          _ => Missing
      termTargetKeyPairs lh keyCols term@(Let bound (Join _ (AtomsSnoc AtomsNil (AtomLet b (MkLetIx Z Refl))) _ proj _ _) _) =
        if not (readsTarget term) then Found []
        else let bKeyCols = filterMapLookup (\(lCol, o) => mapLookup (\bCol => (bCol, o)) (plainColumn lh proj lCol)) keyCols in
             termTargetKeyPairs b bKeyCols bound
      termTargetKeyPairs lh keyCols term@(FacetUnion a b rest _) =
        if not (readsTarget term) then Found []
        else case (termTargetKeyPairs lh keyCols a, termTargetKeyPairs lh keyCols b, termTargetKeyPairsAll lh keyCols rest) of
          (Found as, Found bs, Found rs) => Found (as ++ bs ++ rs)
          _ => Missing
      termTargetKeyPairs _ _ term = if not (readsTarget term) then Found [] else Missing

      termTargetKeyPairsAll : (lh : Heading r) -> List (Nat, Nat) -> List (Rel {r} [] [] lh) -> Lookup (List (List (Nat, Nat)))
      termTargetKeyPairsAll _ _ [] = Found []
      termTargetKeyPairsAll lh keyCols (x :: xs) = case (termTargetKeyPairs lh keyCols x, termTargetKeyPairsAll lh keyCols xs) of
        (Found y, Found ys) => Found (y ++ ys)
        _ => Missing

    checkAggAtom : ClosedLets {r} aggEnv -> List (List (Nat, Nat), Nat) -> (Nat, ProbeAtomKind) -> Lookup (List (List (Nat, Nat)))
    checkAggAtom _ kcs (rw, KindTable q) =
      if q /= t then Found []
      else case nub (filterMapLookup (\(cls, o) => mapLookup (\(_, tc) => (tc, o)) (findFirst (\(r', _) => r' == rw) cls)) kcs) of
        [] => Missing
        ps => Found [ps]
    checkAggAtom _ _ (_, KindDerived q) = if any (\(q', _) => q' == t) (sideReadsOf d q) then Missing else Found []
    checkAggAtom lets kcs (rw, KindLet j) = case lookupClosedLet j lets of
      Found (lh ** lb) =>
        if not (readsTarget lb) then Found []
        else let letKeyCols = nub (filterMapLookup (\(cls, o) => mapLookup (\(_, lCol) => (lCol, o)) (findFirst (\(r', _) => r' == rw) cls)) kcs) in
             termTargetKeyPairs lh letKeyCols lb
      Missing => Missing
    checkAggAtom _ _ (_, KindOther) = Found []

-- A core region's indexed atoms and column equalities (directly, under semijoins/antijoins, or under a correlated rule's let).
coreRegionInfo : Rel {r} renv [] h -> Lookup (List (Nat, ProbeAtomKind), List ((Nat, Nat), (Nat, Nat)))
coreRegionInfo (Join _ atoms sel _ _ _) = Found (atomsIndexed atoms, filterMapLookup columnEquality (concatMap conjuncts sel))
coreRegionInfo (DJoin DSemi left _ SemiOut _) = coreRegionInfo left
coreRegionInfo (DJoin DAnti left _ AntiOut _) = coreRegionInfo left
coreRegionInfo (Let bound (Join _ (AtomsSnoc AtomsNil (AtomLet _ (MkLetIx Z Refl))) _ _ _ _) _) = coreRegionInfo bound
coreRegionInfo _ = Missing

-- Apply a tuple check's negated predicate and key projection to a restricted arm without stripping `SetHead` from
-- enclosing `Let` bindings (in particular `keyedGroupsOn`'s distinct key sets `k`).
applyTupleRejects : {0 renv : List (Heading r)} -> (qh : Heading r) -> (kh : Heading r) -> Proj {r} [qh] (attributes kh) -> List (Expr {r} [qh] TyBool)
                 -> Rel {r} renv [] qh -> Rel {r} renv [] kh
applyTupleRejects qh kh proj rejects (Join _ atoms sel p _ _) =
  probeOn (mkJoin qh atoms sel p BagHead)
          (mkJoin kh (AtomsSnoc AtomsNil (AtomLet qh (MkLetIx 0 Refl))) rejects proj BagHead)
applyTupleRejects qh kh proj rejects (Let bound body _) =
  mkLet bound (applyTupleRejects qh kh proj rejects body)
applyTupleRejects qh kh proj rejects term =
  probeOn term (mkJoin kh (AtomsSnoc AtomsNil (AtomLet qh (MkLetIx 0 Refl))) rejects proj BagHead)

-- Non-primary-key column positions modified by a change's assignment (mirrors Analysis.Catalogue.setPositions).
modifiedPositions : Change r [] -> List Nat
modifiedPositions ch = go Z ch.assignment
  where
    key : List Nat
    key = let MkNonEmpty pk _ = relRefKeys ch.target in neToList pk
    go : Nat -> Assignment {r} ctx fs -> List Nat
    go _ AssignNil = []
    go i (AssignFrom _ rest) = (if elem i key then [] else [i]) ++ go (S i) rest
    go i (AssignFilled rest) = (if elem i key then [] else [i]) ++ go (S i) rest
    go i (AssignStamped _ rest) = (if elem i key then [] else [i]) ++ go (S i) rest
    go i (AssignChecked _ rest) = (if elem i key then [] else [i]) ++ go (S i) rest
    go i (AssignNow _ rest) = (if elem i key then [] else [i]) ++ go (S i) rest
    go i (AssignKept rest) = go (S i) rest

-- Exact modified non-key column positions of a change: for `UpdateOp`, only directly written non-key columns plus
-- `Computed` columns reading them (`AC.effectiveUpdatePositions`, falling back to `modifiedPositions` on missing
-- relation); for other operations, `modifiedPositions`.
effectiveModifiedPositions : (s : CheckedSchema) -> Change (rosterOf (envOf s)) [] -> List Nat
effectiveModifiedPositions s ch = case ch.op of
  UpdateOp => case relationNamed s (relRefName ch.target) of
    Found trg => AC.effectiveUpdatePositions s trg ch
    Missing => modifiedPositions ch
  _ => modifiedPositions ch

-- Whether an `UpdateOp` modifies columns provably disjoint from every column demanded by a predicate `touches`
-- (fail-closed: `False` for non-`UpdateOp`, missing relation, or `Missing` demands).
isDisjointUpdateWith : (s : CheckedSchema) -> (QualName -> List Nat -> Bool) -> Change (rosterOf (envOf s)) [] -> Bool
isDisjointUpdateWith s touches ch = case ch.op of
  UpdateOp => case relationNamed s (relRefName ch.target) of
    Found trg => not (touches (relRefName ch.target) (AC.effectiveUpdatePositions s trg ch))
    Missing => False
  _ => False

isDisjointUpdate : (s : CheckedSchema) -> Lookup (TotalMap QualName ColDemand) -> Change (rosterOf (envOf s)) [] -> Bool
isDisjointUpdate s bodyDemands = isDisjointUpdateWith s (demandsTouchColumns bodyDemands)

-- Map an unchanged column position `tc` of target heading `th` to its position in input heading `ih`, by attribute name.
inputColMap : Heading r -> Heading r -> List Nat -> Nat -> Lookup Nat
inputColMap th ih mods tc =
  if elem tc mods then Missing
  else case indexList tc (attributes th) of
    Found a => indexWhere (\b => b.attributeName == a.attributeName) (attributes ih)
    Missing => Missing

-- Whether an expression, projection, or builtin reads any column in `mods` of row `rw`.
mutual
  exprReadsCol : Nat -> List Nat -> Expr {r} ctx tp -> Bool
  exprReadsCol rw mods (ECol row col) = andB (rowPos row == rw) (elem (colPos col) mods)
  exprReadsCol _ _ (EParam _ _) = False
  exprReadsCol _ _ (EClaim _) = False
  exprReadsCol _ _ (ELit _ _) = False
  exprReadsCol _ _ ETransactionTime = False
  exprReadsCol rw mods (EStamp _ _ as) = argsReadsCol rw mods as
  exprReadsCol rw mods (EApply _ as) = argsReadsCol rw mods as
  exprReadsCol rw mods (ECall _ _ as) = namedReadsCol rw mods as
  exprReadsCol rw mods (EAnd x y ys) = exprReadsCol rw mods x || exprReadsCol rw mods y || listReadsCol rw mods ys
  exprReadsCol rw mods (EOr x y ys) = exprReadsCol rw mods x || exprReadsCol rw mods y || listReadsCol rw mods ys
  exprReadsCol rw mods (ENot x) = exprReadsCol rw mods x
  exprReadsCol rw mods (ECond c a b) = exprReadsCol rw mods c || exprReadsCol rw mods a || exprReadsCol rw mods b
  exprReadsCol rw mods (EIn x _ _) = exprReadsCol rw mods x
  exprReadsCol rw mods (ESumTag _ x) = exprReadsCol rw mods x
  exprReadsCol rw mods (ESumField x _ _ _) = exprReadsCol rw mods x
  exprReadsCol rw mods (ESumMake _ _ as) = namedReadsCol rw mods as
  exprReadsCol rw mods (ECases x a as) = exprReadsCol rw mods x || armReadsCol rw mods a || armsReadsCol rw mods as

  argsReadsCol : Nat -> List Nat -> Args {r} ctx ts -> Bool
  argsReadsCol _ _ ArgNil = False
  argsReadsCol rw mods (ArgCons x xs) = exprReadsCol rw mods x || argsReadsCol rw mods xs

  namedReadsCol : Nat -> List Nat -> NamedArgs {r} ctx -> Bool
  namedReadsCol _ _ NamedNil = False
  namedReadsCol rw mods (NamedCons _ _ x xs) = exprReadsCol rw mods x || namedReadsCol rw mods xs

  listReadsCol : Nat -> List Nat -> List (Expr {r} ctx tp) -> Bool
  listReadsCol _ _ [] = False
  listReadsCol rw mods (x :: xs) = exprReadsCol rw mods x || listReadsCol rw mods xs

  armReadsCol : Nat -> List Nat -> CaseArm {r} ctx tp -> Bool
  armReadsCol rw mods (MkCaseArm _ x) = exprReadsCol rw mods x

  armsReadsCol : Nat -> List Nat -> List (CaseArm {r} ctx tp) -> Bool
  armsReadsCol _ _ [] = False
  armsReadsCol rw mods (a :: as) = armReadsCol rw mods a || armsReadsCol rw mods as

projReadsCol : Nat -> List Nat -> Proj {r} ctx fs -> Bool
projReadsCol _ _ ProjNil = False
projReadsCol rw mods (ProjCons e rest) = exprReadsCol rw mods e || projReadsCol rw mods rest

builtinReadsCol : Nat -> List Nat -> Builtin {r} ctx f -> Bool
builtinReadsCol rw mods (BRest a b) = exprReadsCol rw mods a || exprReadsCol rw mods b
builtinReadsCol rw mods (BSplit a _) = exprReadsCol rw mods a
builtinReadsCol rw mods (BSplitLast a _) = exprReadsCol rw mods a
builtinReadsCol rw mods (BTokens a) = exprReadsCol rw mods a
builtinReadsCol rw mods (BSeries a b) = exprReadsCol rw mods a || exprReadsCol rw mods b
builtinReadsCol rw mods (BSumArm _ c _ _ _ _) = exprReadsCol rw mods c

-- Whether a term reads any column in `mods` of base table `t` (conservatively True when out of fuel or under opaque
-- operators). When `ignoreProj` is True (at the top of an existence test `DJoin DAnti _ right`), a `Join`'s projection
-- is unobserved unless an inner `DJoin` or `Let` reads it.
readsModifiedCol : Definitions r -> QualName -> List Nat -> Bool -> Rel {r} renv c h -> Bool
readsModifiedCol d t mods ignoreProj term = go (S (mapSize d)) ignoreProj term
  where
    mutual
      go : {0 rv, cv : List (Heading r)} -> {0 hd : Heading r} -> Nat -> Bool -> Rel {r} rv cv hd -> Bool
      go Z _ _ = True
      go (S f) ign (Join _ atoms sel proj _ _) =
        let (ts, atomBad) = checkAtoms f atoms
            selBad = any (\rw => any (exprReadsCol rw mods) sel) ts
            projBad = if ign then False else any (\rw => projReadsCol rw mods proj) ts
        in atomBad || selBad || projBad
      go (S f) ign (FacetUnion a b rest _) =
        go (S f) ign a || go (S f) ign b || goArms (S f) ign rest
      go (S f) ign (Let bound body _) = case (ign, body) of
        (True, Join _ (AtomsSnoc AtomsNil (AtomLet _ (MkLetIx Z Refl))) [] _ _ _) => go (S f) True bound
        _ => go (S f) False bound || go (S f) ign body
      go (S f) _ (DJoin DAnti l rg AntiOut _) = go (S f) False l || go (S f) True rg
      go (S f) _ (DJoin DSemi l rg SemiOut _) = go (S f) False l || go (S f) True rg
      go (S f) _ (DJoin _ l rg _ _) = go (S f) False l || go (S f) False rg
      go (S f) _ (GroupBy _ inp _ _) = go (S f) False inp
      go (S f) _ (OrderLimit inp _ _) = go (S f) False inp
      go (S f) _ (Fix b a _) = go (S f) False b || go (S f) False a

      goArms : {0 rv, cv : List (Heading r)} -> {0 hd : Heading r} -> Nat -> Bool -> List (Rel {r} rv cv hd) -> Bool
      goArms _ _ [] = False
      goArms f ign (a :: as) = go f ign a || goArms f ign as

      checkAtoms : {0 rv, cv, out : List (Heading r)} -> Nat -> Atoms {r} rv cv out -> (List Nat, Bool)
      checkAtoms _ AtomsNil = ([], False)
      checkAtoms f (AtomsSnoc rest a) =
        let (ts, bad) = checkAtoms f rest
            ts' = map S ts
        in case a of
          AtomRel (MkRelRef q _ _ _) => if q == t then (0 :: ts', bad) else (ts', bad)
          AtomDerived (MkDerivedRef q _ _) =>
            if any (\(q', _) => q' == t) (sideReadsOf d q)
              then case lookupMap q d of
                Found def => (ts', bad || go f False def.defBody)
                Missing => (ts', True)
              else (ts', bad)
          _ => (ts', bad)
      checkAtoms f (AtomsBuiltin rest b _) =
        let (ts, bad) = checkAtoms f rest
            bBad = any (\rw => builtinReadsCol rw mods b) ts
        in (map S ts, bad || bBad)

-- Leaver sources for a derived relation `body` (heading `ph`, paired columns `paired`) reading base table `t`
-- positively when `t` loses or overwrites rows (`delta` at heading `xh`, `tColToX` mapping unchanged/available columns
-- of `t` onto `xh`). Requires at least one paired column to be pinned per losing arm; otherwise returns `Missing`.
positiveLeaverSources : {0 r : Roster} -> Definitions r -> (ph : Heading r) -> List Nat -> (t : QualName)
                     -> (xh : Heading r) -> Rel {r} [] [] xh -> (Nat -> Lookup Nat)
                     -> Rel {r} [] [] ph -> Lookup (List (LeaverSource {r}))
positiveLeaverSources d ph paired t xh delta tColToX body = mapLookup (dedupSameDelta xh . concat) (everyFound (arm False) (unionArms body))
  where
    mentionsT : Rel {r} rv cv hd -> Bool
    mentionsT term = any (\(q, _) => q == t) (readsOf d term)

    hasPosT : Rel {r} rv cv hd -> Bool
    hasPosT term = any (\(q, how) => andB (q == t) (how == ReadsPositively)) (readsOf d term)

    hasOpqT : Rel {r} rv cv hd -> Bool
    hasOpqT term = any (\(q, how) => andB (q == t) (how == ReadsOpaquely)) (readsOf d term)

    -- Pin `paired` through a base region `Join` where `cells` maps each paired output position to a column of `b` (or a literal).
    fromBase : {0 rv : List (Heading r)} -> (b : Heading r) -> List (Nat, BindingCell r) -> Rel {r} rv [] b
            -> Lookup (List (LeaverSource {r}))
    fromBase b cells (DJoin DAnti l _ AntiOut _) = fromBase b cells l
    fromBase b cells (DJoin DSemi l rg SemiOut _) =
      if mentionsT rg then Missing else fromBase b cells l
    fromBase b cells (Join _ atoms sel pBase _ _) =
      let eqs = filterMapLookup columnEquality (concatMap conjuncts sel)
          tRows = map fst (filter (\(_, k) => case k of { KindTable q => q == t; _ => False }) (atomsIndexed atoms))
          derReadsT = any (\(_, k) => case k of
                            KindDerived q => any (\(q', _) => q' == t) (sideReadsOf d q)
                            _ => False) (atomsIndexed atoms)
      in if derReadsT then Missing
         else case tRows of
           [] => Found []
           _ => everyFound (forRow eqs pBase) tRows
      where
        cellPins : List ((Nat, Nat), (Nat, Nat)) -> Proj {r} out (attributes b) -> Nat -> (Nat, BindingCell r)
                -> Lookup (Nat, LeaverPin r)
        cellPins _ _ _ (c, OfLiteral tl lit) = Found (c, PinLiteral tl lit)
        cellPins eqs pBase rw (c, OfBinding j) = case lookupColAt b j of
          ColFound _ (MkColIx pos _ prf) => case projAt pBase pos prf of
            ELit tl lit => Found (c, PinLiteral tl lit)
            e => case plainCols e of
              [rc] => firstFound (\(r', tc) => if r' == rw then mapLookup (\xc => (c, PinColumn xc)) (tColToX tc) else Missing)
                                 (equalClass eqs rc)
              _ => Missing
          ColMissing => Missing

        forRow : List ((Nat, Nat), (Nat, Nat)) -> Proj {r} out (attributes b) -> Nat -> Lookup (LeaverSource {r})
        forRow eqs pBase rw = case filterMapLookup (cellPins eqs pBase rw) cells of
          [] => Missing
          ps@(_ :: _) => Found (MkLeaverSource xh delta ps)
    fromBase _ _ _ = Missing

    ruleCell : (b : Heading r) -> Proj {r} [b] (attributes ph) -> Nat -> Lookup (Nat, BindingCell r)
    ruleCell b p c = case lookupColAt ph c of
      ColFound _ (MkColIx pos _ prf) => case projAt p pos prf of
        ELit tl lit => Found (c, OfLiteral tl lit)
        _ => mapLookup (\j => (c, OfBinding j)) (plainColumn ph p c)
      ColMissing => Missing

    arm : {0 rv : List (Heading r)} -> Bool -> Rel {r} rv [] ph -> Lookup (List (LeaverSource {r}))
    arm _ a =
      if hasOpqT a then Missing
      else if not (hasPosT a) then Found []
      else case a of
        Let bound body' _ => case body' of
          Join _ (AtomsSnoc AtomsNil (AtomLet b (MkLetIx Z Refl))) _ p _ _ =>
            case filterMapLookup (ruleCell b p) paired of
              cells@(_ :: _) => fromBase b cells bound
              [] => Missing
          _ => if not (mentionsT bound) then arm True body' else Missing
        _ => fromBase ph (map (\c => (c, OfBinding c)) paired) a

-- For one arm `arm` of a derived relation (heading `qh`) reading base table `t` under one or two nested antijoins,
-- produce closed terms of `qh` pinned to each source's delta (`delta` at `xh`, with `tColToX` mapping available columns
-- of `t` onto `xh`, or a derived relation's arrivals when `allowDerived`) for every antijoin that can unblock rows of
-- `arm` under direction `dir`:
-- - `DeltaLeaves` (`DeleteOp`/`DeleteUnderOp`): depth-one reads of `t` unblock `arm`; depth-two reads gain rows only
--   and unblock nothing (`Found []`).
-- - `DeltaChanges ms` (`PutOp`/`UpdateOp`): depth-one reads of `t` reading a column in `ms` unblock `arm`; depth-two
--   reads stay refused (`Missing`).
-- - `DeltaArrives` (`InsertOp`): depth-two reads of `t` (both named derived relations via `leaverSourcesWith` and
--   inline `DJoin DAnti` chains) lose rows from the outer antijoin's right side and therefore unblock `arm`, pinned on
--   every column the antijoin chain equates end to end; depth-one reads gain rows only and unblock nothing (`Found []`).
-- Any opaque read of `t` not accounted for (depth >= 3, aggregation, order, recursion, unpinned chain) returns `Missing`.
--
-- An arm reading a derived relation by name means that relation's definition there, so the rows the arm gains are the
-- rows its own antijoins unblock and, for each derived relation its head region reads, the rows that relation gains
-- (each arm of its definition, the same way) arriving at that read (Logical.Definitions.arrivalsAt).
unblockArmTerms : {0 r : Roster} -> Definitions r -> (qh : Heading r) -> (t : QualName) -> (xh : Heading r)
               -> Rel {r} [] [] xh -> (Nat -> Lookup Nat) -> DeltaDirection -> Rel {r} [] [] qh
               -> Lookup (List (Rel {r} [] [] qh))
unblockArmTerms d qh t xh delta tColToX dir arm0 = unblock (S (mapSize d)) qh arm0
  where
    isPinColumn : (Nat, LeaverPin r) -> Bool
    isPinColumn (_, PinColumn _) = True
    isPinColumn _ = False

    dedupSources : List (Bool, LeaverSource {r}) -> List (LeaverSource {r})
    dedupSources = go []
      where
        go : List (List (Nat, LeaverPin r)) -> List (Bool, LeaverSource {r}) -> List (LeaverSource {r})
        go _ [] = []
        go seen ((True, s) :: rest) =
          if any (samePinList s.pins) seen then go seen rest
          else s :: go (s.pins :: seen) rest
        go seen ((False, s) :: rest) = s :: go seen rest

    mentionsT : Rel {r} rv cv hd -> Bool
    mentionsT term = any (\(q', _) => q' == t) (readsOf d term)

    onlyPositively : List (QualName, ReadHow) -> Bool
    onlyPositively = all (\(q', how) => orB (q' /= t) (how == ReadsPositively))

    -- Every derived atom of a head `Join` must appear in `d` at its declared heading so `derivedReadsPositively`
    -- carries it to `through` without skipping any read of `t`.
    headAtomsCarried : Atoms {r} rv cv out -> Bool
    headAtomsCarried AtomsNil = True
    headAtomsCarried (AtomsSnoc rest (AtomDerived (MkDerivedRef q' dh _))) =
      andB (headAtomsCarried rest) (case lookupMap q' d of
        Found def => case decEq def.defHeading dh of { Yes _ => True; No _ => False }
        Missing => False)
    headAtomsCarried (AtomsSnoc rest _) = headAtomsCarried rest
    headAtomsCarried (AtomsBuiltin rest _ _) = headAtomsCarried rest

    -- Whether every row a chain's head gains is carried to it (`unblock`): a region of atoms gains rows only as a
    -- derived relation it reads by name does (recursively verified by `through`, which returns `Missing` for any
    -- unstated read of `t`); any other head must read `t` only positively, and so gain none here.
    headCarried : Rel {r} rv cv hd -> Bool
    headCarried (Join _ atoms _ _ _ _) = headAtomsCarried atoms
    headCarried base = onlyPositively (readsOf d base)

    -- Pairs `(j, lCol)` where outer binding row `b`'s column `j` (at `bDepth` in `l`'s correlation env) is equated
    -- to output column `lCol` of `l` (heading `lh`), through `l`'s projection and selection equalities.
    leftEquatesToB : {0 rv, cv : List (Heading r)} -> (b : Heading r) -> Nat -> (lh : Heading r) -> Rel {r} rv cv lh -> List (Nat, Nat)
    leftEquatesToB b bDepth lh (Join _ lAtoms lSel lProj _ _) =
      let lEqs = filterMapLookup columnEquality (concatMap conjuncts lSel)
          bRowL = atomsCount lAtoms + bDepth
      in concatMap (\lCol => case lookupColAt lh lCol of
           ColFound _ (MkColIx pos _ prf) => case plainCols (projAt lProj pos prf) of
             [cell] => filterMapLookup (\(r', j) => if r' == bRowL then Found (j, lCol) else Missing) (equalClass lEqs cell)
             _ => []
           ColMissing => []) (positionsOf lh)
    leftEquatesToB b bDepth lh (DJoin DAnti l' _ AntiOut _) = leftEquatesToB b bDepth lh l'
    leftEquatesToB b bDepth lh (DJoin DSemi l' _ SemiOut _) = leftEquatesToB b bDepth lh l'
    leftEquatesToB b bDepth lh (Let bound (Join _ (AtomsSnoc AtomsNil (AtomLet lb (MkLetIx Z Refl))) lSel lProj _ _) _) =
      let lEqs = filterMapLookup columnEquality (concatMap conjuncts lSel)
          bRowL = 1 + bDepth
          boundPairs = leftEquatesToB b bDepth lb bound
      in concatMap (\lCol => case lookupColAt lh lCol of
           ColFound _ (MkColIx pos _ prf) => case plainCols (projAt lProj pos prf) of
             [cell] =>
               let cls = equalClass lEqs cell
                   direct = filterMapLookup (\(r', j) => if r' == bRowL then Found (j, lCol) else Missing) cls
                   viaBound = concatMap (\(r', lbCol) =>
                                if r' == 0
                                  then map (\(j, _) => (j, lCol)) (filter (\(_, lc) => lc == lbCol) boundPairs)
                                  else []) cls
               in nub (direct ++ viaBound)
             _ => []
           ColMissing => []) (positionsOf lh)
    leftEquatesToB b bDepth lh (Let _ body' _) = leftEquatesToB b bDepth lh body'
    leftEquatesToB _ _ _ _ = []

    -- Collect non-empty pin sources on binding row `b` (at depth `bDepth` in `cenv`) from an antijoin's right side
    -- losing rows when `t` leaves or changes (`DeltaLeaves` / `DeltaChanges`).
    mutual
      rightPins : {0 rv, cv : List (Heading r)} -> (b : Heading r) -> Nat -> Rel {r} rv cv rh
               -> Lookup (List (Bool, LeaverSource {r}))
      rightPins b bDepth right =
        let rr = readsOf d right in
        if not (any (\(q', _) => q' == t) rr) then Found []
        else if any (\(q', how) => andB (q' == t) (how == ReadsOpaquely)) rr then Missing
        else if all (\(q', how) => orB (q' /= t) (how == ReadsNegatively)) rr then
          (case dir of { DeltaLeaves => Found []; _ => Missing })
        else case right of
          Join _ atoms sel _ _ _ =>
            let eqs = filterMapLookup columnEquality (concatMap conjuncts sel)
                bRow = atomsCount atoms + bDepth
                atomPins : (Nat, ProbeAtomKind) -> Lookup (List (Bool, LeaverSource {r}))
                atomPins (rw, KindTable q') =
                  if q' /= t then Found []
                  else
                    let ps = filterMapLookup (\j =>
                               firstFound (\(r', tc) => if r' == rw then mapLookup (\xc => (j, PinColumn xc)) (tColToX tc) else Missing)
                                          (equalClass eqs (bRow, j))) (positionsOf b)
                    in case ps of
                         [] => Missing
                         (_ :: _) => Found [(True, MkLeaverSource xh delta ps)]
                atomPins (_, KindDerived q') =
                  if any (\(q'', _) => q'' == t) (sideReadsOf d q') then Missing else Found []
                atomPins (_, KindLet _) = Found []
                atomPins (_, KindOther) = Found []
            in mapLookup concat (everyFound atomPins (atomsIndexed atoms))
          FacetUnion a b' rest _ =>
            case (rightPins b bDepth a, rightPins b bDepth b', rightPinsAll b bDepth rest) of
              (Found as, Found bs, Found rs) => Found (as ++ bs ++ rs)
              _ => Missing
          Let bound body' _ =>
            if not (mentionsT bound) then rightPins b bDepth body'
            else case body' of
              Join _ (AtomsSnoc AtomsNil (AtomLet _ (MkLetIx Z Refl))) _ _ _ _ => rightPins b bDepth bound
              _ => Missing
          DJoin DAnti l rg AntiOut _ =>
            let rgSafe = case dir of
                  DeltaLeaves => onlyPositively (readsOf d rg)
                  _ => not (mentionsT rg)
            in if rgSafe then rightPins b bDepth l else Missing
          DJoin DSemi l rg SemiOut _ =>
            case (rightPins b bDepth l, rightPins b (S bDepth) rg) of
              (Found ls, Found rs) => Found (ls ++ rs)
              _ => Missing
          _ => Missing

      rightPinsAll : {0 rv, cv : List (Heading r)} -> (b : Heading r) -> Nat -> List (Rel {r} rv cv rh)
                  -> Lookup (List (Bool, LeaverSource {r}))
      rightPinsAll _ _ [] = Found []
      rightPinsAll b bDepth (x :: xs) = case (rightPins b bDepth x, rightPinsAll b bDepth xs) of
        (Found y, Found ys) => Found (y ++ ys)
        _ => Missing

    -- Collect pin sources on outer binding row `b` from the inner antijoin right side `rg` (reading `t` positively)
    -- of an inline `DJoin DAnti l rg AntiOut` inside an outer antijoin's right side, when rows arrive in `t`.
    mutual
      inlinePosPins : {0 rv, cv : List (Heading r)} -> (b : Heading r) -> Nat -> Nat -> List (Nat, Nat) -> Rel {r} rv cv rgh
                   -> Lookup (List (Bool, LeaverSource {r}))
      inlinePosPins b bDepthInRg lDepthInRg bFromL rg =
        let rr = readsOf d rg in
        if not (any (\(q', _) => q' == t) rr) then Found []
        else if any (\(q', how) => andB (q' == t) (how /= ReadsPositively)) rr then Missing
        else case rg of
          Join _ atoms sel _ _ _ =>
            let eqs = filterMapLookup columnEquality (concatMap conjuncts sel)
                bRow = atomsCount atoms + bDepthInRg
                lRow = atomsCount atoms + lDepthInRg
                classForB : Nat -> List (Nat, Nat)
                classForB j =
                  let starts = (bRow, j) :: map (\(_, lCol) => (lRow, lCol)) (filter (\(j', _) => j' == j) bFromL) in
                  nub (concatMap (equalClass eqs) starts)
                atomSrcs : (Nat, ProbeAtomKind) -> Lookup (List (Bool, LeaverSource {r}))
                atomSrcs (rw, KindTable q') =
                  if q' /= t then Found []
                  else
                    let ps = filterMapLookup (\j =>
                               firstFound (\(r', tc) => if r' == rw then mapLookup (\xc => (j, PinColumn xc)) (tColToX tc) else Missing)
                                          (classForB j)) (positionsOf b)
                    in case ps of
                         [] => Missing
                         (_ :: _) => Found [(True, MkLeaverSource xh delta ps)]
                atomSrcs (rw, KindDerived q') =
                  let qr = sideReadsOf d q' in
                  if not (any (\(q'', _) => q'' == t) qr) then Found []
                  else if any (\(q'', how) => andB (q'' == t) (how /= ReadsPositively)) qr then Missing
                  else case lookupMap q' d of
                    Missing => Missing
                    Found def =>
                      let ps = filterMapLookup (\j =>
                                 firstFound (\(r', dc) => if r' == rw then Found (j, PinColumn dc) else Missing)
                                            (classForB j)) (positionsOf b)
                      in case (ps, arrivalsThrough d t xh delta def.defBody) of
                           (_ :: _, ds@(_ :: _)) => Found (map (\dx => (False, MkLeaverSource def.defHeading dx ps)) ds)
                           _ => Missing
                atomSrcs (_, KindLet _) = Found []
                atomSrcs (_, KindOther) = Found []
            in mapLookup concat (everyFound atomSrcs (atomsIndexed atoms))
          FacetUnion a b' rest _ =>
            case (inlinePosPins b bDepthInRg lDepthInRg bFromL a, inlinePosPins b bDepthInRg lDepthInRg bFromL b', inlinePosPinsAll b bDepthInRg lDepthInRg bFromL rest) of
              (Found as, Found bs, Found rs) => Found (as ++ bs ++ rs)
              _ => Missing
          Let bound body' _ =>
            if not (mentionsT bound) then inlinePosPins b bDepthInRg lDepthInRg bFromL body'
            else case body' of
              Join _ (AtomsSnoc AtomsNil (AtomLet _ (MkLetIx Z Refl))) _ _ _ _ => inlinePosPins b bDepthInRg lDepthInRg bFromL bound
              _ => Missing
          DJoin DAnti l2 rg2 AntiOut _ =>
            if not (mentionsT rg2) then inlinePosPins b bDepthInRg lDepthInRg bFromL l2 else Missing
          DJoin DSemi l2 rg2 SemiOut _ =>
            case (inlinePosPins b bDepthInRg lDepthInRg bFromL l2, inlinePosPins b (S bDepthInRg) (S lDepthInRg) bFromL rg2) of
              (Found ls, Found rs) => Found (ls ++ rs)
              _ => Missing
          _ => Missing

      inlinePosPinsAll : {0 rv, cv : List (Heading r)} -> (b : Heading r) -> Nat -> Nat -> List (Nat, Nat) -> List (Rel {r} rv cv rgh)
                      -> Lookup (List (Bool, LeaverSource {r}))
      inlinePosPinsAll _ _ _ _ [] = Found []
      inlinePosPinsAll b bDepthInRg lDepthInRg bFromL (x :: xs) =
        case (inlinePosPins b bDepthInRg lDepthInRg bFromL x, inlinePosPinsAll b bDepthInRg lDepthInRg bFromL xs) of
          (Found y, Found ys) => Found (y ++ ys)
          _ => Missing

    -- Collect pin sources on binding row `b` (at depth `bDepth` in `cenv`) from an antijoin's right side losing rows
    -- when rows arrive in `t` (`DeltaArrives`, depth-two antijoins: named `KindDerived` or inline `DJoin DAnti`).
    mutual
      rightArrivalPins : {0 rv, cv : List (Heading r)} -> (b : Heading r) -> Nat -> Rel {r} rv cv rh
                      -> Lookup (List (Bool, LeaverSource {r}))
      rightArrivalPins b bDepth right =
        let rr = readsOf d right
            hasNeg = any (\(q', how) => andB (q' == t) (how == ReadsNegatively)) rr
            hasOpq = any (\(q', how) => andB (q' == t) (how == ReadsOpaquely)) rr
        in if hasOpq then Missing
           else if not hasNeg then Found []
           else case right of
             Join _ atoms sel _ _ _ =>
               let eqs = filterMapLookup columnEquality (concatMap conjuncts sel)
                   bRow = atomsCount atoms + bDepth
                   atomSrcs : (Nat, ProbeAtomKind) -> Lookup (List (Bool, LeaverSource {r}))
                   atomSrcs (_, KindTable _) = Found []
                   atomSrcs (rw, KindDerived q') =
                     let qr = sideReadsOf d q'
                         qHasNeg = any (\(q'', how) => andB (q'' == t) (how == ReadsNegatively)) qr
                         qHasOpq = any (\(q'', how) => andB (q'' == t) (how == ReadsOpaquely)) qr
                     in if qHasOpq then Missing
                        else if not qHasNeg then Found []
                        else case lookupMap q' d of
                          Missing => Missing
                          Found def =>
                            let bToQ : List (Nat, Nat)
                                bToQ = concatMap (\j =>
                                         filterMapLookup (\(r', qc) => if r' == rw then Found (j, qc) else Missing)
                                                         (equalClass eqs (bRow, j))) (positionsOf b)
                                pairedQ = nub (map snd bToQ)
                            in case leaverSourcesWith d def.defHeading pairedQ t xh delta tColToX True DeltaArrives def.defBody of
                                 Missing => Missing
                                 Found [] => Missing
                                 Found srcs@(_ :: _) =>
                                   everyFound (\src =>
                                     let renamed = concatMap (\j =>
                                                     case firstFound (\(_, qc) =>
                                                            case findFirst (\(qc', _) => qc' == qc) src.pins of
                                                              Found (_, pin) => Found (j, pin)
                                                              Missing => Missing) (filter (\(j', _) => j' == j) bToQ) of
                                                       Found p => [p]
                                                       Missing => []) (positionsOf b)
                                     in if any isPinColumn renamed
                                          then Found (False, MkLeaverSource src.xh src.delta renamed)
                                          else Missing) srcs
                   atomSrcs (_, KindLet _) = Found []
                   atomSrcs (_, KindOther) = Found []
               in mapLookup concat (everyFound atomSrcs (atomsIndexed atoms))
             FacetUnion a b' rest _ =>
               case (rightArrivalPins b bDepth a, rightArrivalPins b bDepth b', rightArrivalPinsAll b bDepth rest) of
                 (Found as, Found bs, Found rs) => Found (as ++ bs ++ rs)
                 _ => Missing
             Let bound body' _ =>
               if not (mentionsT bound) then rightArrivalPins b bDepth body'
               else case body' of
                 Join _ (AtomsSnoc AtomsNil (AtomLet _ (MkLetIx Z Refl))) _ _ _ _ => rightArrivalPins b bDepth bound
                 _ => Missing
             DJoin DAnti l rg AntiOut _ =>
               case headingOfRel l of
                 MkHeadingOf lh =>
                   let bFromL = leftEquatesToB b bDepth lh l in
                   case (rightArrivalPins b bDepth l, inlinePosPins b (S bDepth) 0 bFromL rg) of
                     (Found ls, Found rs) => Found (ls ++ rs)
                     _ => Missing
             DJoin DSemi l rg SemiOut _ =>
               case (rightArrivalPins b bDepth l, rightArrivalPins b (S bDepth) rg) of
                 (Found ls, Found rs) => Found (ls ++ rs)
                 _ => Missing
             _ => Missing

      rightArrivalPinsAll : {0 rv, cv : List (Heading r)} -> (b : Heading r) -> Nat -> List (Rel {r} rv cv rh)
                         -> Lookup (List (Bool, LeaverSource {r}))
      rightArrivalPinsAll _ _ [] = Found []
      rightArrivalPinsAll b bDepth (x :: xs) = case (rightArrivalPins b bDepth x, rightArrivalPinsAll b bDepth xs) of
        (Found y, Found ys) => Found (y ++ ys)
        _ => Missing

    -- Walk a `DJoin DAnti` chain over binding row `b` under lets `renv`, collecting pin sources for each antijoin
    -- that can unblock rows of `b` under `dir`.
    chainPins : {0 rv : List (Heading r)} -> (b : Heading r) -> Rel {r} rv [] b
             -> Lookup (List (Bool, LeaverSource {r}))
    chainPins b (DJoin DAnti left right AntiOut _) =
      let rr = readsOf d right
          hasPos = any (\(q', how) => andB (q' == t) (how == ReadsPositively)) rr
          hasNeg = any (\(q', how) => andB (q' == t) (how == ReadsNegatively)) rr
          hasOpq = any (\(q', how) => andB (q' == t) (how == ReadsOpaquely)) rr
          rightUnblocks : Lookup (List (Bool, LeaverSource {r}))
          rightUnblocks =
            if not (orB hasPos (orB hasNeg hasOpq)) then Found []
            else if hasOpq then Missing
            else case dir of
              DeltaLeaves =>
                if not hasPos then Found []
                else rightPins b 0 right
              DeltaChanges ms =>
                if hasNeg then Missing
                else if not (readsModifiedCol d t ms True right) then Found []
                else rightPins b 0 right
              DeltaArrives =>
                if not hasNeg then Found []
                else rightArrivalPins b 0 right
      in case (chainPins b left, rightUnblocks) of
           (Found ls, Found rs) => Found (ls ++ rs)
           _ => Missing
    chainPins b (DJoin DSemi left right SemiOut _) =
      if onlyPositively (readsOf d right) then chainPins b left else Missing
    chainPins _ base = if headCarried base then Found [] else Missing

    -- The rows an arm's own antijoins unblock: the arm (heading `ah`) under the lets `renv`, none of which reads `t`.
    peel : (ah : Heading r) -> (renv : List (Heading r)) -> (forall g . Rel {r} renv [] g -> Rel {r} [] [] g)
        -> Rel {r} renv [] ah -> Lookup (List (Rel {r} [] [] ah))
    peel ah renv wrap a@(DJoin DAnti _ _ AntiOut _) =
      case chainPins ah a of
        Missing => Missing
        Found srcs =>
          everyFound (\src =>
            let targets = map (\(j, pin) => (AtOutput j, pin)) src.pins in
            mapLookup (\pinned => wrap (mkLet (thinLets (thinFromNil renv) src.delta) pinned))
                      (pinRelAt src.xh (MkLetIx 0 Refl) targets (thinLets (Drop ThinId) a))) (dedupSources srcs)
    peel ah renv wrap a@(DJoin DSemi _ _ SemiOut _) =
      case chainPins ah a of
        Missing => Missing
        Found srcs =>
          everyFound (\src =>
            let targets = map (\(j, pin) => (AtOutput j, pin)) src.pins in
            mapLookup (\pinned => wrap (mkLet (thinLets (thinFromNil renv) src.delta) pinned))
                      (pinRelAt src.xh (MkLetIx 0 Refl) targets (thinLets (Drop ThinId) a))) (dedupSources srcs)
    peel ah renv wrap (Let bound body _) = case body of
      Join _ (AtomsSnoc AtomsNil (AtomLet b (MkLetIx Z Refl))) _ _ _ _ =>
        case chainPins b bound of
          Missing => Missing
          Found srcs =>
            everyFound (\src =>
              let targets = map (\(j, pin) => (AtOutput j, pin)) src.pins in
              mapLookup (\pinned => wrap (mkLet (thinLets (thinFromNil renv) src.delta)
                                                (mkLet pinned (thinLets (Keep (Drop ThinId)) body))))
                        (pinRelAt src.xh (MkLetIx 0 Refl) targets (thinLets (Drop ThinId) bound))) (dedupSources srcs)
      _ => if not (mentionsT bound)
             then case headingOfRel bound of
               MkHeadingOf l => peel ah (l :: renv) (\x => wrap (mkLet bound x)) body
             else Missing
    peel _ _ _ a = if headCarried a then Found [] else Missing

    -- The rows an arm (heading `ah`) gains: those its own antijoins unblock (`peel`) and, for each derived relation it
    -- reads positively by name, the rows each arm of that relation's definition gains, arriving at that read. `peel`
    -- finds the arm's own only where every read of `t` it does not pin is one of those (`headCarried`), so no gain is
    -- left out; each term is the arm with one read narrowed, so each of its rows is a row of the arm after the write.
    -- The fuel is one more than the definitions there are: a stratified set reads none of its own through itself.
    unblock : Nat -> (ah : Heading r) -> Rel {r} [] [] ah -> Lookup (List (Rel {r} [] [] ah))
    unblock fuel ah arm =
      if onlyPositively (readsOf d arm)
        then Found []
        else case fuel of
          Z => Missing
          S k =>
            let a = inlineDerivedJoins d arm
                through : (QualName, DefinitionOf r) -> Lookup (List (Rel {r} [] [] ah))
                through (n, def) = mapLookup (concatMap (\gained => arrivalsAt n def.defHeading gained a) . concat)
                                             (everyFound (unblock k def.defHeading) (unionArms def.defBody))
            in case (peel ah [] id a, everyFound through (derivedReadsPositively d a)) of
                 (Found own, Found carried) => Found (own ++ concat carried)
                 _ => Missing

movesMembersOp : Grizzle.Logical.Write.ChangeOp -> Bool
movesMembersOp (InsertOp _) = True
movesMembersOp PutOp = True
movesMembersOp DeleteOp = True
movesMembersOp (DeleteUnderOp _) = True
movesMembersOp UpdateOp = False

||| Keyed probes for a derived tuple constraint gaining rows otherwise than by a plain positive insert
||| (`DerivedTupleProbe c RowsGainedOtherwise _`):
||| - Opaque reads (aggregations): for `InsertOp` (and `PutOp` modifying no group-key column), restricts aggregations to
|||   affected group keys via `keyedGroupsOn` and propagates equalities across joined aggregations. `UpdateOp`/`DeleteOp`
|||   on an opaque read remains refused `ProbeDerivedGainsOtherwise`.
||| - Positive reads: `PutOp` is already probed over full post-put rows by `RowsArrive` (`tupleArrivals`); `UpdateOp`
|||   probes post-update rows (`updateArrivals`) through `arrivalsThrough`.
||| - Negative reads (antijoins): for `PutOp`/`UpdateOp`, antijoins reading no modified column provably gain 0 rows;
|||   antijoins reading a modified column (or `DeleteOp`/`DeleteUnderOp`) pin the outer arm to `delta` via unchanged/key
|||   columns (`unblockArmTerms`). Unpinnable modified-column antijoins fail closed.
||| - Family inserts: probe positive reads at the advanced owners' keys in their post-write state.
-- Shared core for keyed commit-time probes over a derived tuple constraint (`rejects = [¬pred]`) or a denial
-- constraint (`rejects = []`, every gained violation row reported directly by its heading).
tupleGainsBody : ProbeSchemaCache -> Dependencies -> (ls : LogicalSet) -> OptFacts (SetRoster ls) -> WriteIR (SetRoster ls)
              -> List (InsertReady {r = SetRoster ls} (schemaOf ls))
              -> List (Change (rosterOf (envOf (schemaOf ls))) [], Change (rosterOf (envOf (schemaOf ls))) [])
              -> ConstraintRef -> QualName -> (qh : Heading (SetRoster ls)) -> (kh : Heading (SetRoster ls))
              -> Proj {r = SetRoster ls} [qh] (attributes kh) -> List (Expr {r = SetRoster ls} [qh] TyBool)
              -> List (QualName, ReadHow) -> Rel {r = SetRoster ls} [] [] qh
              -> Outcome (List (ProbeReady {r = SetRoster ls} (schemaOf ls)))
tupleGainsBody pcache deps ls facts w irs paired ref owner qh kh proj rejects reads body =
  let d = definitionsOf ls
      activePaired = filter (\(_, ch) => not (memberMap (relRefName ch.target) pcache.emptyRelSet)) paired
      bodyDemands = cachedBodyDemand pcache d owner body
  in if any (refusedGain bodyDemands reads) activePaired
       then refuseAt w.at (NotImplemented ProbeDerivedGainsOtherwise)
       else
         let hasOpaqueChanges = any (\(_, ch) =>
               not (isDisjointUpdate (schemaOf ls) bodyDemands ch)
               && any (\(r', how) => andB (r' == relRefName ch.target) (how == ReadsOpaquely)) reads) activePaired in
         andThen (if hasOpaqueChanges
                    then mapOutcome flatten (gatherAll (armProbes d qh kh proj rejects) (unionArms body))
                    else Done []) $ \opaqueTerms =>
         if andB hasOpaqueChanges (isNil opaqueTerms)
           then refuseAt w.at (NotImplemented ProbeDerivedGainsOtherwise)
           else
             andThen (mapOutcome concat (gatherAll (nonOpaqueFor d bodyDemands qh kh proj rejects reads body) activePaired)) $ \nonOpqResults =>
             andThen (gatherAll (ownerGains d qh body bodyDemands reads) activePaired) $ \ownerResults =>
             let handledOwner = any fst ownerResults
                 postRows = concatMap snd ownerResults in
             andThen (mapOutcome concat (gatherAll (probeOfGained d qh kh proj rejects) postRows)) $ \advanced =>
             let handledNonOpq = any fst nonOpqResults
                 nonOpqTerms = concatMap snd nonOpqResults
                 allTerms = opaqueTerms ++ nonOpqTerms ++ advanced
             in case (allTerms, orB handledNonOpq handledOwner) of
                  ([], False) => refuseAt w.at (NotImplemented ProbeDerivedGainsOtherwise)
                  _ => gatherAll (\term => mapOutcome (\query => MkProbeReady ref owner kh query ReadsPlainly)
                                                      (writeTerm (schemaOf ls) facts deps noScans w.path w.at term)) allTerms
  where
    0 R : Roster
    R = SetRoster ls

    flatten : List (List a) -> List a
    flatten [] = []
    flatten (xs :: xss) = xs ++ flatten xss

    refusedGain : Lookup (TotalMap QualName ColDemand) -> List (QualName, ReadHow) -> (Change R [], Change R []) -> Bool
    refusedGain bodyDemands reads (_, ch) = case ch.op of
      InsertOp _ => False
      _ => if isDisjointUpdate (schemaOf ls) bodyDemands ch then False
           else any (\(r', how) => andB (r' == relRefName ch.target) (how == ReadsOpaquely)) reads

    -- A family insert advances its owner before the probes run. Seek each new owner by all
    -- columns of the group's key, retaining the owner row after every change of this write.
    -- A positive occurrence of that row can give the derived relation a new tuple.
    -- Its member keys must come from the same immutable input at the commit probe.
    -- Re-reading a relation changed by this write could silently omit just those keys.
    fixedInput : {0 hs : List (Heading R)} -> Atoms {r = R} [] [] hs -> Bool
    fixedInput (AtomsSnoc AtomsNil (AtomRows (RowsOfParam _) _)) = True
    fixedInput (AtomsSnoc AtomsNil (AtomValues _ _)) = True
    fixedInput _ = False

    ownerRows : (d : Definitions R) -> (qh : Heading R) -> Rel {r = R} [] [] qh
             -> (owner : Decl (envOf (schemaOf ls)) KRelation) -> QualName
             -> (InsertReady {r = R} (schemaOf ls), List (Nat, Nat))
             -> Outcome (List (Rel {r = R} [] [] qh))
    ownerRows d qh body owner name (ir, pairs) =
      case (ir.arrivals, pairedWith CmpEq (heading (envOf (schemaOf ls)) owner) ir.head pairs) of
        (Join _ atoms sel proj _ _, Found eqs) =>
          if not (fixedInput atoms) then refuseAt w.at (NotImplemented ProbeDerivedGainsOtherwise) else
          let postRows = mkJoin (heading (envOf (schemaOf ls)) owner) (AtomsSnoc atoms (AtomRel (relRef (schemaOf ls) owner)))
                            (map (thinExpr (Drop ThinId)) sel ++ map (substExpr (SubstKeep (throughHead atoms proj))) eqs)
                            (identityProj (heading (envOf (schemaOf ls)) owner)) BagHead in
          case arrivalsThrough d name (heading (envOf (schemaOf ls)) owner) postRows body of
            [] => refuseAt w.at (NotImplemented ProbeDerivedGainsOtherwise)
            rows => Done rows
        _ => refuseAt w.at (NotImplemented ProbeDerivedGainsOtherwise)

    -- Only plain inserts can use this path when the body actually reads an advanced column of the owner.
    -- Owners whose advanced accumulator columns (and computed columns reading them) are disjoint from the
    -- columns read by `body` (transitively through derived relations) provably gain 0 rows and are skipped.
    ownerGains : (d : Definitions R) -> (qh : Heading R) -> Rel {r = R} [] [] qh
              -> Lookup (TotalMap QualName ColDemand) -> List (QualName, ReadHow) -> (Change R [], Change R [])
              -> Outcome (Bool, List (Rel {r = R} [] [] qh))
    ownerGains d qh body bodyDemands reads (orig, ch) =
      let t = relRefName ch.target
          readNames = map fst reads
          touched = filter (\(o, _) => orB (elem o readNames) (demandsReadRel bodyDemands o)) (advancedOwnersFor pcache ch)
          (relevant, skipped) = partition (\(o, cols) => demandsTouchColumns bodyDemands o (neToList cols)) touched in
      mapOutcome (\rss => (not (isNil skipped), concat rss)) $
        gatherAll (\(o, _) => case (ch.op, orig.guards, relationNamed (schemaOf ls) o) of
          (InsertOp RefuseConflict, [], Found owner) =>
            if o == t || any (\(name, how) => name == o && how /= ReadsPositively) reads
              then refuseAt w.at (NotImplemented ProbeDerivedGainsOtherwise)
              else let groups = filter (\(m, _) => m == t) (familiesOwnedBy (schemaOf ls) owner)
                       parts = concatMap (\ir => map (\(_, ps) => (ir, ps)) groups) (filter (\ir => ir.target == t) irs) in
                   case parts of
                     [] => refuseAt w.at (NotImplemented ProbeDerivedGainsOtherwise)
                     _ => mapOutcome concat $ gatherAll (ownerRows d qh body owner o) parts
          _ => refuseAt w.at (NotImplemented ProbeDerivedGainsOtherwise)) relevant

    -- Turn a closed gained-row term of `qh` into a tuple-check probe term ready for `writeTerm`.
    probeOfGained : Definitions R -> (qh : Heading R) -> (kh : Heading R) -> Proj {r = R} [qh] (attributes kh)
                 -> List (Expr {r = R} [qh] TyBool) -> Rel {r = R} [] [] qh -> Outcome (List (Rel {r = R} [] [] kh))
    probeOfGained d qh kh proj rejects gained = case arrivalLetsOf gained of
      Found als => Done (map (\a => readyTerm d $ a.wrap (probeOn a.core (mkJoin kh (AtomsSnoc AtomsNil (AtomLet qh (MkLetIx 0 Refl))) rejects proj BagHead))) als)
      Missing => refuseAt w.at (NotImplemented ProbeUnfusedDerivedArrivals)

    -- Handle non-opaque positive/negative gains from one change `(orig, ch)`. Returns `(handled, probeTerms)`.
    nonOpaqueFor : Definitions R -> Lookup (TotalMap QualName ColDemand) -> (qh : Heading R) -> (kh : Heading R) -> Proj {r = R} [qh] (attributes kh)
                -> List (Expr {r = R} [qh] TyBool) -> List (QualName, ReadHow) -> Rel {r = R} [] [] qh
                -> (Change R [], Change R []) -> Outcome (List (Bool, List (Rel {r = R} [] [] kh)))
    nonOpaqueFor d bodyDemands qh kh proj rejects reads body (orig, ch) =
      let t = relRefName ch.target
          hasPos = any (\(r', how) => andB (r' == t) (how == ReadsPositively)) reads
          hasNeg = any (\(r', how) => andB (r' == t) (how == ReadsNegatively)) reads
      in if isDisjointUpdate (schemaOf ls) bodyDemands ch
           then Done (if orB hasPos hasNeg then [(True, [])] else [])
           else
             let posOut : Outcome (List (Bool, List (Rel {r = R} [] [] kh)))
                 posOut = if not hasPos then Done [] else case ch.op of
                   InsertOp _ => Done []
                   PutOp => Done [(True, [])]
                   UpdateOp => case relationNamed (schemaOf ls) t of
                     Missing => Internal (MkIce InPlanCatalogue (Missed (LookupDecl (MkDeclPath DeclRelation t))))
                     Found trg =>
                       andThen (updateArrivals (schemaOf ls) trg w.at w.path orig ch) $ \postRows =>
                       let arrTerms = arrivalsThrough d t (heading (envOf (schemaOf ls)) trg) postRows body in
                       mapOutcome (\tss => [(True, concat tss)]) (gatherAll (probeOfGained d qh kh proj rejects) arrTerms)
                   DeleteOp => Done []
                   DeleteUnderOp _ => Done []
                 negOut : Outcome (List (Bool, List (Rel {r = R} [] [] kh)))
                 negOut = if not hasNeg then Done [] else case ch.op of
                   InsertOp _ => Done []
                   PutOp => case orig.guards of
                     (_ :: _) => refuseAt w.at (NotImplemented ProbeDerivedGainsOtherwise)
                     [] =>
                       let mods = modifiedPositions ch
                           tColToX = \tc => if elem tc mods then Missing else Found tc
                           matching = filter (\ir => ir.target == t) irs in
                       andThen (mapOutcome concat $
                                gatherAll (\ir => case mapLookup concat (everyFound (unblockArmTerms d qh t ir.head ir.arrivals tColToX (DeltaChanges mods)) (unionArms body)) of
                                                    Found ts => Done ts
                                                    Missing => refuseAt w.at (NotImplemented ProbeDerivedGainsOtherwise)) matching) $ \gained =>
                       mapOutcome (\tss => [(True, concat tss)]) (gatherAll (probeOfGained d qh kh proj rejects) gained)
                   UpdateOp => case orig.guards of
                     (_ :: _) => refuseAt w.at (NotImplemented ProbeDerivedGainsOtherwise)
                     [] =>
                       let mods = effectiveModifiedPositions (schemaOf ls) ch
                           tColToX = inputColMap ch.targetHeading ch.inputHeading mods in
                       case mapLookup concat (everyFound (unblockArmTerms d qh t ch.inputHeading ch.input tColToX (DeltaChanges mods)) (unionArms body)) of
                         Missing => refuseAt w.at (NotImplemented ProbeDerivedGainsOtherwise)
                         Found gained => mapOutcome (\tss => [(True, concat tss)]) (gatherAll (probeOfGained d qh kh proj rejects) gained)
                   DeleteOp => case orig.guards of
                     (_ :: _) => refuseAt w.at (NotImplemented ProbeDerivedGainsOtherwise)
                     [] =>
                       let tColToX = inputColMap ch.targetHeading ch.inputHeading [] in
                       case mapLookup concat (everyFound (unblockArmTerms d qh t ch.inputHeading ch.input tColToX DeltaLeaves) (unionArms body)) of
                         Missing => refuseAt w.at (NotImplemented ProbeDerivedGainsOtherwise)
                         Found gained => mapOutcome (\tss => [(True, concat tss)]) (gatherAll (probeOfGained d qh kh proj rejects) gained)
                   DeleteUnderOp _ => case orig.guards of
                     (_ :: _) => refuseAt w.at (NotImplemented ProbeDerivedGainsOtherwise)
                     [] =>
                       let tColToX = inputColMap ch.targetHeading ch.inputHeading [] in
                       case mapLookup concat (everyFound (unblockArmTerms d qh t ch.inputHeading ch.input tColToX DeltaLeaves) (unionArms body)) of
                         Missing => refuseAt w.at (NotImplemented ProbeDerivedGainsOtherwise)
                         Found gained => mapOutcome (\tss => [(True, concat tss)]) (gatherAll (probeOfGained d qh kh proj rejects) gained)
             in andThen posOut (\ps => mapOutcome (ps ++) negOut)

    -- Whether every `KindLet j` row in `coreAtoms` is mutually equated on every `outCol` in `sourcePairs`.
    selfJoinEquated : Nat -> List (Nat, Nat) -> List (Nat, ProbeAtomKind) -> List ((Nat, Nat), (Nat, Nat)) -> Bool
    selfJoinEquated j sourcePairs coreAtoms coreEqs =
      let rows = map fst (filter (\(_, k) => case k of { KindLet i => i == j; _ => False }) coreAtoms) in
      case rows of
        [] => False
        (r0 :: rs) => all (\(_, o) => let cls = equalClass coreEqs (r0, o) in all (\rj => elem (rj, o) cls) rs) sourcePairs

    -- Restrict the let bindings of an outer arm around source binding `srcIdx` (at `sourcePairs`) and propagate key
    -- equalities through `coreRegionInfo` to other singly-read positive aggregation bindings in the arm, returning
    -- both the per-binding key restriction specs (for subsumption pruning) and the restricted bindings.
    restrictArmLets : {0 env : List (Heading R)} -> {0 armH : Heading R} -> InsertReady {r = R} (schemaOf ls) -> Nat -> List (Nat, Nat)
                   -> Rel {r = R} env [] armH -> Lookup (List (Nat, ProbeAtomKind), List ((Nat, Nat), (Nat, Nat)))
                   -> ClosedLets {r = R} env -> Lookup (List (Nat, List (Nat, Nat)), ClosedLets {r = R} env)
    restrictArmLets ir srcIdx sourcePairs armCore coreInfo lets = go 0 lets
      where
        srcRow : Lookup Nat
        srcRow = case coreInfo of
          Found (coreAtoms, _) => case map fst (filter (\(_, k) => case k of { KindLet i => i == srcIdx; _ => False }) coreAtoms) of
            [rw] => Found rw
            _ => Missing
          Missing => Missing

        propagated : Nat -> (lh : Heading R) -> Rel {r = R} [] [] lh -> List (Nat, Nat)
        propagated k lh lb = case (srcRow, coreInfo, aggKeyPositions lh lb, letUses k ReadsPositively armCore) of
          (Found sr, Found (coreAtoms, coreEqs), Found aggKeys, [ReadsPositively]) =>
            case map fst (filter (\(_, ak) => case ak of { KindLet i => i == k; _ => False }) coreAtoms) of
              [kr] => nub (concatMap (\(tCol, sOut) =>
                             let cls = equalClass coreEqs (sr, sOut) in
                             filterMapLookup (\(rw, kCol) => if andB (rw == kr) (elem kCol aggKeys) then Found (tCol, kCol) else Missing) cls)
                           sourcePairs)
              _ => []
          _ => []

        go : {0 sub : List (Heading R)} -> Nat -> ClosedLets {r = R} sub -> Lookup (List (Nat, List (Nat, Nat)), ClosedLets {r = R} sub)
        go _ NoClosedLets = Found ([], NoClosedLets)
        go k (ConsClosedLet rest lh lb) = case go (S k) rest of
          Missing => Missing
          Found (specs, rest') =>
            if k == srcIdx
              then mapLookup (\lb' => ((k, sourcePairs) :: specs, ConsClosedLet rest' lh lb'))
                             (keyedGroupsOn ir.head lh sourcePairs ir.arrivals lb)
              else case propagated k lh lb of
                [] => Found (specs, ConsClosedLet rest' lh lb)
                propPairs => case keyedGroupsOn ir.head lh propPairs ir.arrivals lb of
                  Found lb' => Found ((k, propPairs) :: specs, ConsClosedLet rest' lh lb')
                  Missing => Found (specs, ConsClosedLet rest' lh lb)

    -- Candidate A's per-binding key restrictions subsume B's when they restrict the exact same bindings and A's
    -- key pairs on each binding are a subset of B's (so A's rows ⊇ B's rows while still restricting every binding).
    subsumesSpecs : List (Nat, List (Nat, Nat)) -> List (Nat, List (Nat, Nat)) -> Bool
    subsumesSpecs a b =
      andB (length a == length b)
           (all (\(idx, pa) => case findFirst (\(j, _) => j == idx) b of
                                 Found (_, pb) => all (\pr => elem pr pb) pa
                                 Missing => False) a)

    pruneSubsumed : List (List (Nat, List (Nat, Nat)), a) -> List a
    pruneSubsumed xs = go [] xs
      where
        go : List (List (Nat, List (Nat, Nat))) -> List (List (Nat, List (Nat, Nat)), a) -> List a
        go _ [] = []
        go kept ((sp, val) :: rest) =
          let droppedByKept = any (\k => subsumesSpecs k sp) kept
              droppedByLater = any (\(sp', _) => andB (subsumesSpecs sp' sp) (not (subsumesSpecs sp sp'))) rest
          in if orB droppedByKept droppedByLater
               then go kept rest
               else val :: go (sp :: kept) rest

    -- Collect all (letIndex, pairsLists) for bindings in `armLets` that read `t` opaquely inside `arm`.
    opaqueLetSources : {0 env : List (Heading R)} -> {0 armH : Heading R} -> Definitions R -> QualName -> Rel {r = R} env [] armH
                    -> Lookup (List (Nat, ProbeAtomKind), List ((Nat, Nat), (Nat, Nat)))
                    -> ClosedLets {r = R} env -> Lookup (List (Nat, List (List (Nat, Nat))))
    opaqueLetSources d t armCore coreInfo lets = go 0 lets
      where
        go : {0 sub : List (Heading R)} -> Nat -> ClosedLets {r = R} sub -> Lookup (List (Nat, List (List (Nat, Nat))))
        go _ NoClosedLets = Found []
        go k (ConsClosedLet rest lh lb) = case go (S k) rest of
          Missing => Missing
          Found more =>
            let uses = letUses k ReadsPositively armCore
                bHow = boundSign ReadsPositively uses
                bReads = readsOf d lb
                isOpaque = orB (any (\(q', how) => andB (q' == t) (how == ReadsOpaquely)) bReads)
                               (andB (bHow == ReadsOpaquely) (any (\(q', _) => q' == t) bReads))
            in if not isOpaque then Found more
               else if orB (isNil uses) (not (all (== ReadsPositively) uses)) then Missing
               else case aggTargetKeyPairs d t lh lb of
                 Missing => Missing
                 Found [] => Missing
                 Found pairLists =>
                   let selfOk = case uses of
                         [_] => True
                         _ => case coreInfo of
                           Found (coreAtoms, coreEqs) => all (\ps => selfJoinEquated k ps coreAtoms coreEqs) pairLists
                           Missing => False
                   in if selfOk then Found ((k, pairLists) :: more) else Missing

    armForInsert : Definitions R -> (qh : Heading R) -> (kh : Heading R) -> Proj {r = R} [qh] (attributes kh) -> List (Expr {r = R} [qh] TyBool)
                -> Rel {r = R} [] [] qh -> InsertReady {r = R} (schemaOf ls) -> Outcome (List (Rel {r = R} [] [] kh))
    armForInsert d qh kh proj rejects arm ir =
      case peelClosedLets NoClosedLets arm of
        MkPeeledClosed _ (GroupBy _ _ _ _) =>
          case aggTargetKeyPairs d ir.target qh arm of
            Found pairLists@(_ :: _) =>
              case everyFound (\ps => mapLookup (applyTupleRejects qh kh proj rejects) (keyedGroupsOn ir.head qh ps ir.arrivals arm)) pairLists of
                Found ts => Done ts
                Missing => refuseAt w.at (NotImplemented ProbeDerivedGainsOtherwise)
            _ => refuseAt w.at (NotImplemented ProbeDerivedGainsOtherwise)
        MkPeeledClosed armLets armCore =>
          if any (\(q', how) => andB (q' == ir.target) (how == ReadsOpaquely)) (readsOf d armCore)
            then refuseAt w.at (NotImplemented ProbeDerivedGainsOtherwise)
            else let coreInfo = coreRegionInfo armCore in
                 case opaqueLetSources d ir.target armCore coreInfo armLets of
                   Found sources@(_ :: _) =>
                     let built = concatMap (\(srcIdx, pairLists) => map (\ps => (srcIdx, ps)) pairLists) sources in
                     case everyFound (\(srcIdx, ps) =>
                            mapLookup (\(specs, lets') => (specs, wrapClosedLets lets' (applyTupleRejects qh kh proj rejects armCore)))
                                      (restrictArmLets ir srcIdx ps armCore coreInfo armLets)) built of
                       Found ts@(_ :: _) => Done (pruneSubsumed ts)
                       _ => refuseAt w.at (NotImplemented ProbeDerivedGainsOtherwise)
                   _ => refuseAt w.at (NotImplemented ProbeDerivedGainsOtherwise)

    armProbes : Definitions R -> (qh : Heading R) -> (kh : Heading R) -> Proj {r = R} [qh] (attributes kh) -> List (Expr {r = R} [qh] TyBool)
             -> Rel {r = R} [] [] qh -> Outcome (List (Rel {r = R} [] [] kh))
    armProbes d qh kh proj rejects arm =
      let armReads = readsOf d arm
          armOpaque = filter (\ir => any (\(q', how) => andB (q' == ir.target) (how == ReadsOpaquely)) armReads) irs
          forOne : InsertReady {r = R} (schemaOf ls) -> Outcome (List (Rel {r = R} [] [] kh))
          forOne ir = case unblockArmTerms d qh ir.target ir.head ir.arrivals Found DeltaArrives arm of
            Found gained@(_ :: _) => mapOutcome concat (gatherAll (probeOfGained d qh kh proj rejects) gained)
            _ => armForInsert d qh kh proj rejects (bindDerivedReads d arm) ir
      in mapOutcome concat (gatherAll forOne armOpaque)

tupleGainsAtKeys : ProbeSchemaCache -> Dependencies -> (ls : LogicalSet) -> OptFacts (SetRoster ls) -> WriteIR (SetRoster ls)
                -> List (InsertReady {r = SetRoster ls} (schemaOf ls))
                -> List (Change (rosterOf (envOf (schemaOf ls))) [], Change (rosterOf (envOf (schemaOf ls))) [])
                -> DerivedTupleCheck (schemaOf ls) -> Outcome (List (ProbeReady {r = SetRoster ls} (schemaOf ls)))
tupleGainsAtKeys pcache deps ls facts w irs paired c =
  let d = definitionsOf ls
      q = declName (envOf (schemaOf ls)) (tupleCheckRelation c)
      MkNonEmpty key _ = keyPositions (schemaOf ls) (tupleCheckRelation c)
      ref = ConstraintDecl (declName (envOf (schemaOf ls)) (tupleCheckPath c))
      rejects = [exprNot (tupleCheckPred (tupleCheckOf c))]
      reads = sideReadsOf d q in
  andThen (definitionAt d q (heading (envOf (schemaOf ls)) (tupleCheckRelation c))) $ \body =>
  case keyHeadOf (heading (envOf (schemaOf ls)) (tupleCheckRelation c)) (neToList key) of
    Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn (SubjectRelation q)))
    Found (kh ** proj) =>
      tupleGainsBody pcache deps ls facts w irs paired ref q (heading (envOf (schemaOf ls)) (tupleCheckRelation c)) kh proj rejects reads body

||| Commit-time arrival probes for a denial constraint (`DenialProbe dc RowsArrive _`): every arriving violation tuple
||| from inserts into relations read positively by the denial's body is reported by its violation heading.
denialArrivals : Dependencies -> (ls : LogicalSet) -> OptFacts (SetRoster ls) -> WriteIR (SetRoster ls)
              -> List (InsertReady {r = SetRoster ls} (schemaOf ls)) -> DenialIR (schemaOf ls)
              -> Outcome (List (ProbeReady {r = SetRoster ls} (schemaOf ls)))
denialArrivals deps ls facts w irs dc =
  let d = definitionsOf ls
      cq = declName (envOf (schemaOf ls)) dc.denialDecl
      ref = ConstraintDecl cq
      reads = readsOf d dc.denialBody
      bodyDemands = transitiveTableDemands d allSetDemand dc.denialBody
      positive = \t => any (\(x, how) => andB (x == t) (how == ReadsPositively)) reads in
  andThen (mapOutcome concat $
           gatherAll (\ir => mapOutcome concat $
             gatherAll (\t => case arrivalLetsOf t of
               Found als => Done als
               Missing => refuseAt w.at (NotImplemented ProbeUnfusedDerivedArrivals))
               (arrivalsThrough d ir.target ir.head (liveInsertArrivals (schemaOf ls) bodyDemands ir) dc.denialBody))
             (filter (\ir => positive ir.target) irs)) $ \arrivals =>
  gatherAll (\a =>
    let term = readyTerm d $ a.wrap (asBag a.core) in
    mapOutcome (\query => MkProbeReady ref cq dc.denialHeading query ReadsPlainly)
      (writeTerm (schemaOf ls) facts deps noScans w.path w.at term)) arrivals

||| Keyed commit-time probes for a denial constraint gaining violation rows otherwise than by a plain positive insert
||| (`DenialProbe dc RowsGainedOtherwise _`): reuses `tupleGainsBody` with no extra predicate filter.
denialGainsAtKeys : ProbeSchemaCache -> Dependencies -> (ls : LogicalSet) -> OptFacts (SetRoster ls) -> WriteIR (SetRoster ls)
                 -> List (InsertReady {r = SetRoster ls} (schemaOf ls))
                 -> List (Change (rosterOf (envOf (schemaOf ls))) [], Change (rosterOf (envOf (schemaOf ls))) [])
                 -> DenialIR (schemaOf ls) -> Outcome (List (ProbeReady {r = SetRoster ls} (schemaOf ls)))
denialGainsAtKeys pcache deps ls facts w irs paired dc =
  let d = definitionsOf ls
      cq = declName (envOf (schemaOf ls)) dc.denialDecl
      ref = ConstraintDecl cq
      reads = readsOf d dc.denialBody in
  tupleGainsBody pcache deps ls facts w irs paired ref cq dc.denialHeading dc.denialHeading
    (identityProj {ctx = []} dc.denialHeading) [] reads dc.denialBody

||| Commit-time probes for a derived relation's key gaining rows otherwise than by a plain positive insert
||| (`DerivedKeyProbe c RowsGainedOtherwise _`): handles `PutOp` on positive reads (already covered by `RowsArrive`),
||| `UpdateOp` on positive reads (`updateArrivals` -> `arrivalsThrough`), and `PutOp`/`UpdateOp`/`DeleteOp` on negative
||| reads (`unblockArmTerms`), pairing every gained row against every arm of the relation's definition (`planKeyPairs`).
keyGainsOtherwise : ProbeSchemaCache -> Dependencies -> (ls : LogicalSet) -> OptFacts (SetRoster ls) -> WriteIR (SetRoster ls)
                 -> List (InsertReady {r = SetRoster ls} (schemaOf ls))
                 -> List (Change (rosterOf (envOf (schemaOf ls))) [], Change (rosterOf (envOf (schemaOf ls))) [])
                 -> DerivedKeyCheck (schemaOf ls) -> Outcome (List (ProbeReady {r = SetRoster ls} (schemaOf ls)))
keyGainsOtherwise pcache deps ls facts w irs paired c =
  let d = definitionsOf ls
      h = heading (envOf (schemaOf ls)) (keyCheckRelation c)
      q = declName (envOf (schemaOf ls)) (keyCheckRelation c)
      reads = sideReadsOf d q
      activePaired = filter (\(_, ch) => not (memberMap (relRefName ch.target) pcache.emptyRelSet)) paired
  in andThen (definitionAt d q h) $ \body =>
     let bodyDemands = cachedBodyDemand pcache d q body in
     if any (refusedGain bodyDemands reads) activePaired
       then refuseAt w.at (NotImplemented ProbeDerivedGainsOtherwise)
       else andThen (mapOutcome concat (gatherAll (gainedFor d bodyDemands h reads body) activePaired)) $ \gainedTerms =>
            andThen (mapOutcome concat $
                     gatherAll (\t => case arrivalSidesOf h t of
                                        Found ss => Done ss
                                        Missing => refuseAt w.at (NotImplemented ProbeUnfusedDerivedArrivals)) gainedTerms) $ \sides =>
            case sides of
              [] => Done []
              (_ :: _) => planKeyPairs deps ls facts w c h body sides
  where
    0 R : Roster
    R = SetRoster ls

    refusedGain : Lookup (TotalMap QualName ColDemand) -> List (QualName, ReadHow) -> (Change R [], Change R []) -> Bool
    refusedGain bodyDemands reads (_, ch) =
      let t = relRefName ch.target
          advancesRead = any (\(o, cols) => demandsTouchColumns bodyDemands o (neToList cols)) (advancedOwnersFor pcache ch)
          opaque = case ch.op of
            InsertOp _ => False
            _ => if isDisjointUpdate (schemaOf ls) bodyDemands ch then False
                 else any (\(r', how) => andB (r' == t) (how == ReadsOpaquely)) reads
      in orB advancesRead opaque

    gainedFor : Definitions R -> Lookup (TotalMap QualName ColDemand) -> (h : Heading R) -> List (QualName, ReadHow) -> Rel {r = R} [] [] h
             -> (Change R [], Change R []) -> Outcome (List (Rel {r = R} [] [] h))
    gainedFor d bodyDemands h reads body (orig, ch) =
      if isDisjointUpdate (schemaOf ls) bodyDemands ch then Done [] else
      let t = relRefName ch.target
          hasPos = any (\(r', how) => andB (r' == t) (how == ReadsPositively)) reads
          hasNeg = any (\(r', how) => andB (r' == t) (how == ReadsNegatively)) reads
          hasOpq = any (\(r', how) => andB (r' == t) (how == ReadsOpaquely)) reads
          posOut : Outcome (List (Rel {r = R} [] [] h))
          posOut = if not hasPos then Done [] else case ch.op of
            InsertOp _ => Done []
            PutOp => Done []
            UpdateOp => case relationNamed (schemaOf ls) t of
              Missing => Internal (MkIce InPlanCatalogue (Missed (LookupDecl (MkDeclPath DeclRelation t))))
              Found trg => mapOutcome (\postRows => arrivalsThrough d t (heading (envOf (schemaOf ls)) trg) postRows body)
                                      (updateArrivals (schemaOf ls) trg w.at w.path orig ch)
            DeleteOp => Done []
            DeleteUnderOp _ => Done []
          negOut : Outcome (List (Rel {r = R} [] [] h))
          negOut = if not (orB hasNeg hasOpq) then Done [] else case ch.op of
            InsertOp _ =>
              let matching = filter (\ir => ir.target == t) irs in
              case (matching, hasOpq) of
                ([], True) => refuseAt w.at (NotImplemented ProbeDerivedGainsOtherwise)
                _ => mapOutcome concat $
                       gatherAll (\ir => case mapLookup concat (everyFound (unblockArmTerms d h t ir.head ir.arrivals Found DeltaArrives) (unionArms body)) of
                                           Found ts => if andB hasOpq (isNil ts) then refuseAt w.at (NotImplemented ProbeDerivedGainsOtherwise) else Done ts
                                           Missing => refuseAt w.at (NotImplemented ProbeDerivedGainsOtherwise)) matching
            PutOp => case orig.guards of
              (_ :: _) => refuseAt w.at (NotImplemented ProbeDerivedGainsOtherwise)
              [] =>
                let mods = modifiedPositions ch
                    tColToX = \tc => if elem tc mods then Missing else Found tc
                    matching = filter (\ir => ir.target == t) irs in
                mapOutcome concat $
                  gatherAll (\ir => case mapLookup concat (everyFound (unblockArmTerms d h t ir.head ir.arrivals tColToX (DeltaChanges mods)) (unionArms body)) of
                                      Found ts => Done ts
                                      Missing => refuseAt w.at (NotImplemented ProbeDerivedGainsOtherwise)) matching
            UpdateOp => case orig.guards of
              (_ :: _) => refuseAt w.at (NotImplemented ProbeDerivedGainsOtherwise)
              [] =>
                let mods = effectiveModifiedPositions (schemaOf ls) ch
                    tColToX = inputColMap ch.targetHeading ch.inputHeading mods in
                case mapLookup concat (everyFound (unblockArmTerms d h t ch.inputHeading ch.input tColToX (DeltaChanges mods)) (unionArms body)) of
                  Missing => refuseAt w.at (NotImplemented ProbeDerivedGainsOtherwise)
                  Found ts => Done ts
            DeleteOp => case orig.guards of
              (_ :: _) => refuseAt w.at (NotImplemented ProbeDerivedGainsOtherwise)
              [] =>
                let tColToX = inputColMap ch.targetHeading ch.inputHeading [] in
                case mapLookup concat (everyFound (unblockArmTerms d h t ch.inputHeading ch.input tColToX DeltaLeaves) (unionArms body)) of
                  Missing => refuseAt w.at (NotImplemented ProbeDerivedGainsOtherwise)
                  Found ts => Done ts
            DeleteUnderOp _ => case orig.guards of
              (_ :: _) => refuseAt w.at (NotImplemented ProbeDerivedGainsOtherwise)
              [] =>
                let tColToX = inputColMap ch.targetHeading ch.inputHeading [] in
                case mapLookup concat (everyFound (unblockArmTerms d h t ch.inputHeading ch.input tColToX DeltaLeaves) (unionArms body)) of
                  Missing => refuseAt w.at (NotImplemented ProbeDerivedGainsOtherwise)
                  Found ts => Done ts
      in andThen posOut (\ps => mapOutcome (ps ++) negOut)

||| Commit-time probes for a set-wise inclusion over a derived side (`ProbeThroughDefinitions`) when a write either adds
||| rows to the child otherwise than by a plain insert (`UpdateOp`, `PutOp`, delete under child antijoin) or removes
||| rows from the parent (`PutOp`/`UpdateOp`/`DeleteOp` on parent's positive reads, or `InsertOp`/`PutOp`/`UpdateOp`
||| under parent's antijoins folded into `SeekChildrenOfLeavers`).
derivedRowsOtherwise : ProbeSchemaCache -> Dependencies -> (ls : LogicalSet) -> OptFacts (SetRoster ls) -> WriteIR (SetRoster ls)
                    -> List (InsertReady {r = SetRoster ls} (schemaOf ls))
                    -> List (Change (rosterOf (envOf (schemaOf ls))) [], Change (rosterOf (envOf (schemaOf ls))) [])
                    -> SetWiseCheck (schemaOf ls) -> Outcome (List (ProbeReady {r = SetRoster ls} (schemaOf ls)))
derivedRowsOtherwise pcache deps ls facts w irs paired k =
  let d = definitionsOf ls
      child = declName (envOf (schemaOf ls)) (checkChild k)
      parent = declName (envOf (schemaOf ls)) (checkParent k)
      ch = heading (envOf (schemaOf ls)) (checkChild k)
      ph = heading (envOf (schemaOf ls)) (checkParent k)
      pairs = neToList (pairedPositions k)
      childReads = sideReadsOf d child
      parentReads = sideReadsOf d parent
      activePaired = filter (\(_, c) => not (memberMap (relRefName c.target) pcache.emptyRelSet)) paired
      anyAdvances = any (\(_, c) => not (isNil (advancedOwnersFor pcache c))) activePaired
      anyUpdate = any (\(_, c) => case c.op of { UpdateOp => True; _ => False }) activePaired
      sideTouches : QualName -> List Nat -> QualName -> List Nat -> Bool
      sideTouches side baseCols =
        if not (orB anyAdvances anyUpdate) then \_, _ => False
        else case lookupMap side d of
          Found def =>
            let dem = cachedBodyDemand pcache d side def.defBody
            in demandsTouchColumns dem
          Missing => \o, cols => andB (o == side) (any (\p => elem p baseCols) cols)
      childTouches = sideTouches child (nub (map fst pairs ++ sideReads (checkChildRows k)))
      parentTouches = sideTouches parent (nub (map snd pairs ++ sideReads (checkParentRows k)))
  in if any (advancesAny childTouches parentTouches) activePaired
       then refuseAt w.at (NotImplemented ProbeDerivedRowsOtherwise)
       else andThen (childArmsOf d child) $ \cArms =>
            andThen (mapOutcome concat (gatherAll (childGainsOf d childTouches child childReads) activePaired)) $ \gainedChildren =>
            andThen (mapOutcome concat (gatherAll (parentLeaversOf d parentTouches parent ph pairs parentReads) activePaired)) $ \leaverSrcs =>
            andThen (mapOutcome concat $
                     gatherAll (\(src, a) => case childAtPins src.xh (childPins pairs src.pins) a of
                                               Found at => case arrivalLetsOf (mkLet src.delta at) of
                                                 Found als => Done als
                                                 Missing => refuseAt w.at (NotImplemented ProbeUnfusedDerivedArrivals)
                                               Missing => refuseAt w.at (NotImplemented ProbeDerivedRowsOtherwise))
                               [(src, a) | src <- leaverSrcs, a <- cArms]) $ \leftChildren =>
            case gainedChildren ++ leftChildren of
              [] => Done []
              allChildren@(_ :: _) => childProbes deps ls facts w k allChildren
  where
    0 R : Roster
    R = SetRoster ls

    CH : Heading R
    CH = heading (envOf (schemaOf ls)) (checkChild k)

    advancesAny : (QualName -> List Nat -> Bool) -> (QualName -> List Nat -> Bool) -> (Change R [], Change R []) -> Bool
    advancesAny childTouches parentTouches (_, c) =
      any (\(o, cols) => let cs = neToList cols in orB (childTouches o cs) (parentTouches o cs))
          (advancedOwnersFor pcache c)

    childArmsOf : Definitions R -> QualName -> Outcome (List (Rel {r = R} [] [] CH))
    childArmsOf d child = case lookupMap child d of
      Found _ => mapOutcome unionArms (definitionAt d child CH)
      Missing => Done [mkJoin CH (AtomsSnoc AtomsNil (AtomRel (relRef (schemaOf ls) (checkChild k)))) []
                              (identityProj {ctx = []} CH) BagHead]

    childPins : List (Nat, Nat) -> List (Nat, LeaverPin R) -> List (PinTarget R, LeaverPin R)
    childPins prs ps = concatMap (\(c, p) => map (\(_, pin) => (AtOutput c, pin)) (filter (\(p', _) => p' == p) ps)) prs

    toArrivalLets : (ch : Heading R) -> Rel {r = R} [] [] ch -> Outcome (List (ArrivalLets {r = R} ch))
    toArrivalLets _ t = case arrivalLetsOf t of
      Found als => Done als
      Missing => refuseAt w.at (NotImplemented ProbeUnfusedDerivedArrivals)

    childGainsOf : Definitions R -> (QualName -> List Nat -> Bool) -> QualName -> List (QualName, ReadHow)
                -> (Change R [], Change R []) -> Outcome (List (ArrivalLets {r = R} CH))
    childGainsOf d childTouches child cReads (orig, c) =
      if isDisjointUpdateWith (schemaOf ls) childTouches c then Done [] else
      let t = relRefName c.target in
      case lookupMap child d of
        Missing =>
          if t /= child then Done [] else case c.op of
            InsertOp _ => Done []
            PutOp => Done []
            UpdateOp => mapOutcome (\r => [ownArrivals r]) (updateArrivals (schemaOf ls) (checkChild k) w.at w.path orig c)
            DeleteOp => Done []
            DeleteUnderOp _ => Done []
        Found _ =>
          let hasPos = any (\(r', how) => andB (r' == t) (how == ReadsPositively)) cReads
              hasNeg = any (\(r', how) => andB (r' == t) (how == ReadsNegatively)) cReads
              hasOpq = any (\(r', how) => andB (r' == t) (how == ReadsOpaquely)) cReads in
          andThen (definitionAt d child CH) $ \cBody =>
               let posOut : Outcome (List (ArrivalLets {r = R} CH))
                   posOut = if not hasPos then Done [] else case c.op of
                     InsertOp _ => Done []
                     PutOp => Done []
                     UpdateOp => case relationNamed (schemaOf ls) t of
                       Missing => Internal (MkIce InPlanCatalogue (Missed (LookupDecl (MkDeclPath DeclRelation t))))
                       Found trg =>
                         andThen (updateArrivals (schemaOf ls) trg w.at w.path orig c) $ \postRows =>
                         mapOutcome concat (gatherAll (toArrivalLets CH) (arrivalsThrough d t (heading (envOf (schemaOf ls)) trg) postRows cBody))
                     DeleteOp => Done []
                     DeleteUnderOp _ => Done []
                   negOut : Outcome (List (ArrivalLets {r = R} CH))
                   negOut = if not (orB hasNeg hasOpq) then Done [] else case c.op of
                     InsertOp _ =>
                       let matching = filter (\ir => ir.target == t) irs in
                       case (matching, hasOpq) of
                         ([], True) => refuseAt w.at (NotImplemented ProbeDerivedRowsOtherwise)
                         _ => andThen (mapOutcome concat $
                                       gatherAll (\ir => case mapLookup concat (everyFound (unblockArmTerms d CH t ir.head ir.arrivals Found DeltaArrives) (unionArms cBody)) of
                                                           Found ts => if andB hasOpq (isNil ts) then refuseAt w.at (NotImplemented ProbeDerivedRowsOtherwise) else Done ts
                                                           Missing => refuseAt w.at (NotImplemented ProbeDerivedRowsOtherwise)) matching) $ \ts =>
                              mapOutcome concat (gatherAll (toArrivalLets CH) ts)
                     PutOp => case orig.guards of
                       (_ :: _) => refuseAt w.at (NotImplemented ProbeDerivedRowsOtherwise)
                       [] =>
                         let mods = modifiedPositions c
                             tColToX = \tc => if elem tc mods then Missing else Found tc
                             matching = filter (\ir => ir.target == t) irs in
                         andThen (mapOutcome concat $
                                  gatherAll (\ir => case mapLookup concat (everyFound (unblockArmTerms d CH t ir.head ir.arrivals tColToX (DeltaChanges mods)) (unionArms cBody)) of
                                                      Found ts => Done ts
                                                      Missing => refuseAt w.at (NotImplemented ProbeDerivedRowsOtherwise)) matching) $ \ts =>
                         mapOutcome concat (gatherAll (toArrivalLets CH) ts)
                     UpdateOp => case orig.guards of
                       (_ :: _) => refuseAt w.at (NotImplemented ProbeDerivedRowsOtherwise)
                       [] =>
                         let mods = effectiveModifiedPositions (schemaOf ls) c
                             tColToX = inputColMap c.targetHeading c.inputHeading mods in
                         case mapLookup concat (everyFound (unblockArmTerms d CH t c.inputHeading c.input tColToX (DeltaChanges mods)) (unionArms cBody)) of
                           Missing => refuseAt w.at (NotImplemented ProbeDerivedRowsOtherwise)
                           Found ts => mapOutcome concat (gatherAll (toArrivalLets CH) ts)
                     DeleteOp => case orig.guards of
                       (_ :: _) => refuseAt w.at (NotImplemented ProbeDerivedRowsOtherwise)
                       [] =>
                         let tColToX = inputColMap c.targetHeading c.inputHeading [] in
                         case mapLookup concat (everyFound (unblockArmTerms d CH t c.inputHeading c.input tColToX DeltaLeaves) (unionArms cBody)) of
                           Missing => refuseAt w.at (NotImplemented ProbeDerivedRowsOtherwise)
                           Found ts => mapOutcome concat (gatherAll (toArrivalLets CH) ts)
                     DeleteUnderOp _ => case orig.guards of
                       (_ :: _) => refuseAt w.at (NotImplemented ProbeDerivedRowsOtherwise)
                       [] =>
                         let tColToX = inputColMap c.targetHeading c.inputHeading [] in
                         case mapLookup concat (everyFound (unblockArmTerms d CH t c.inputHeading c.input tColToX DeltaLeaves) (unionArms cBody)) of
                           Missing => refuseAt w.at (NotImplemented ProbeDerivedRowsOtherwise)
                           Found ts => mapOutcome concat (gatherAll (toArrivalLets CH) ts)
               in andThen posOut (\ps => mapOutcome (ps ++) negOut)

    parentLeaversOf : Definitions R -> (QualName -> List Nat -> Bool) -> QualName -> (ph : Heading R) -> List (Nat, Nat) -> List (QualName, ReadHow)
                   -> (Change R [], Change R []) -> Outcome (List (LeaverSource {r = R}))
    parentLeaversOf d parentTouches parent ph pairs pReads (orig, c) =
      if isDisjointUpdateWith (schemaOf ls) parentTouches c then Done [] else
      let t = relRefName c.target
          pCols = map snd pairs in
      case lookupMap parent d of
        Missing =>
          if t /= parent then Done [] else case c.op of
            InsertOp _ => Done []
            PutOp => case orig.guards of
              (_ :: _) => refuseAt w.at (NotImplemented ProbeDerivedRowsOtherwise)
              [] =>
                let mods = modifiedPositions c
                    pins = filterMapLookup (\p => if elem p mods then Missing else Found (p, PinColumn p)) pCols in
                case pins of
                  [] => refuseAt w.at (NotImplemented ProbeDerivedRowsOtherwise)
                  (_ :: _) => Done (map (\ir => MkLeaverSource ir.head ir.arrivals pins) (filter (\ir => ir.target == t) irs))
            UpdateOp => case orig.guards of
              (_ :: _) => refuseAt w.at (NotImplemented ProbeDerivedRowsOtherwise)
              [] =>
                let mods = effectiveModifiedPositions (schemaOf ls) c
                    tColToX = inputColMap c.targetHeading c.inputHeading mods
                    pins = filterMapLookup (\p => mapLookup (\xc => (p, PinColumn xc)) (tColToX p)) pCols in
                case pins of
                  [] => refuseAt w.at (NotImplemented ProbeDerivedRowsOtherwise)
                  (_ :: _) => Done [MkLeaverSource c.inputHeading c.input pins]
            DeleteOp => case orig.guards of
              (_ :: _) => refuseAt w.at (NotImplemented ProbeDerivedRowsOtherwise)
              [] =>
                let tColToX = inputColMap c.targetHeading c.inputHeading []
                    pins = filterMapLookup (\p => mapLookup (\xc => (p, PinColumn xc)) (tColToX p)) pCols in
                case pins of
                  [] => refuseAt w.at (NotImplemented ProbeDerivedRowsOtherwise)
                  (_ :: _) => Done [MkLeaverSource c.inputHeading c.input pins]
            DeleteUnderOp _ => case orig.guards of
              (_ :: _) => refuseAt w.at (NotImplemented ProbeDerivedRowsOtherwise)
              [] =>
                let tColToX = inputColMap c.targetHeading c.inputHeading []
                    pins = filterMapLookup (\p => mapLookup (\xc => (p, PinColumn xc)) (tColToX p)) pCols in
                case pins of
                  [] => refuseAt w.at (NotImplemented ProbeDerivedRowsOtherwise)
                  (_ :: _) => Done [MkLeaverSource c.inputHeading c.input pins]
        Found _ =>
          let hasPos = any (\(r', how) => andB (r' == t) (how == ReadsPositively)) pReads
              hasNeg = any (\(r', how) => andB (r' == t) (how == ReadsNegatively)) pReads
              hasOpq = any (\(r', how) => andB (r' == t) (how == ReadsOpaquely)) pReads in
          andThen (definitionAt d parent ph) $ \pBody =>
               let posOut : Outcome (List (LeaverSource {r = R}))
                   posOut = if not hasPos then Done [] else case c.op of
                     InsertOp _ => Done []
                     PutOp => case orig.guards of
                       (_ :: _) => refuseAt w.at (NotImplemented ProbeDerivedRowsOtherwise)
                       [] =>
                         let mods = modifiedPositions c
                             tColToX = \tc => if elem tc mods then Missing else Found tc
                             matching = filter (\ir => ir.target == t) irs in
                         mapOutcome concat $
                           gatherAll (\ir => case positiveLeaverSources d ph pCols t ir.head ir.arrivals tColToX pBody of
                                               Found ss => Done ss
                                               Missing => refuseAt w.at (NotImplemented ProbeDerivedRowsOtherwise)) matching
                     UpdateOp => case orig.guards of
                       (_ :: _) => refuseAt w.at (NotImplemented ProbeDerivedRowsOtherwise)
                       [] =>
                         let mods = effectiveModifiedPositions (schemaOf ls) c
                             tColToX = inputColMap c.targetHeading c.inputHeading mods in
                         case positiveLeaverSources d ph pCols t c.inputHeading c.input tColToX pBody of
                           Found ss => Done ss
                           Missing => refuseAt w.at (NotImplemented ProbeDerivedRowsOtherwise)
                     DeleteOp => case orig.guards of
                       (_ :: _) => refuseAt w.at (NotImplemented ProbeDerivedRowsOtherwise)
                       [] =>
                         let tColToX = inputColMap c.targetHeading c.inputHeading [] in
                         case positiveLeaverSources d ph pCols t c.inputHeading c.input tColToX pBody of
                           Found ss => Done ss
                           Missing => refuseAt w.at (NotImplemented ProbeDerivedRowsOtherwise)
                     DeleteUnderOp _ => case orig.guards of
                       (_ :: _) => refuseAt w.at (NotImplemented ProbeDerivedRowsOtherwise)
                       [] =>
                         let tColToX = inputColMap c.targetHeading c.inputHeading [] in
                         case positiveLeaverSources d ph pCols t c.inputHeading c.input tColToX pBody of
                           Found ss => Done ss
                           Missing => refuseAt w.at (NotImplemented ProbeDerivedRowsOtherwise)
                   negOut : Outcome (List (LeaverSource {r = R}))
                   negOut = if not (orB hasNeg hasOpq) then Done [] else case c.op of
                     InsertOp _ =>
                       let matching = filter (\ir => ir.target == t) irs in
                       case (matching, hasOpq) of
                         ([], True) => refuseAt w.at (NotImplemented ProbeDerivedRowsOtherwise)
                         _ => mapOutcome concat $
                                gatherAll (\ir => case leaverSourcesWith d ph pCols ir.target ir.head ir.arrivals Found True DeltaArrives pBody of
                                                    Found ss => Done ss
                                                    Missing => refuseAt w.at (NotImplemented ProbeDerivedRowsOtherwise)) matching
                     PutOp =>
                       let mods = modifiedPositions c
                           matching = filter (\ir => ir.target == t) irs in
                       case (matching, hasOpq) of
                         ([], True) => refuseAt w.at (NotImplemented ProbeDerivedRowsOtherwise)
                         _ => mapOutcome concat $
                                gatherAll (\ir => case leaverSourcesWith d ph pCols ir.target ir.head ir.arrivals Found True (DeltaChanges mods) pBody of
                                                    Found ss => Done ss
                                                    Missing => refuseAt w.at (NotImplemented ProbeDerivedRowsOtherwise)) matching
                     UpdateOp => case relationNamed (schemaOf ls) t of
                       Missing => Internal (MkIce InPlanCatalogue (Missed (LookupDecl (MkDeclPath DeclRelation t))))
                       Found trg =>
                         let mods = effectiveModifiedPositions (schemaOf ls) c in
                         andThen (updateArrivals (schemaOf ls) trg w.at w.path orig c) $ \postRows =>
                         case leaverSourcesWith d ph pCols t (heading (envOf (schemaOf ls)) trg) postRows Found True (DeltaChanges mods) pBody of
                           Found ss => Done ss
                           Missing => refuseAt w.at (NotImplemented ProbeDerivedRowsOtherwise)
                     DeleteOp =>
                       let tColToX = inputColMap c.targetHeading c.inputHeading [] in
                       case leaverSourcesWith d ph pCols t c.inputHeading c.input tColToX False DeltaLeaves pBody of
                         Found ss => Done ss
                         Missing => refuseAt w.at (NotImplemented ProbeDerivedRowsOtherwise)
                     DeleteUnderOp _ =>
                       let tColToX = inputColMap c.targetHeading c.inputHeading [] in
                       case leaverSourcesWith d ph pCols t c.inputHeading c.input tColToX False DeltaLeaves pBody of
                         Found ss => Done ss
                         Missing => refuseAt w.at (NotImplemented ProbeDerivedRowsOtherwise)
               in andThen posOut (\ps => mapOutcome (ps ++) negOut)

||| Commit-time PK-keyed probe for a base-table tuple constraint reading an accumulated column (directly or through a
||| computed column): collects every primary key of the constraint's relation touched by the write (direct inserts/puts,
||| updates of depended-on columns, family member inserts/puts/deletes advancing a depended-on accumulator, and hierarchy
||| parent growth), deduplicates them into one key set, and joins against the live base table by primary key at commit
||| (`WHERE NOT (pred)`), after all INSERTs, UPDATEs, and AppendRun/Growth updates have completed.
accumulatedTupleProbes : Dependencies -> (ls : LogicalSet) -> OptFacts (SetRoster ls) -> WriteIR (SetRoster ls)
                      -> List (InsertReady {r = SetRoster ls} (schemaOf ls))
                      -> List (Change (rosterOf (envOf (schemaOf ls))) [], Change (rosterOf (envOf (schemaOf ls))) [])
                      -> AccumulatedTupleCheck (schemaOf ls)
                      -> Outcome (List (ProbeReady {r = SetRoster ls} (schemaOf ls)))
accumulatedTupleProbes deps ls facts w irs paired c =
  let q = declName (envOf (schemaOf ls)) (accTupleRelation c)
      ownerRel = relRef (schemaOf ls) (accTupleRelation c)
      -- keyHeadOf builds a heading in attribute-name order. RH is already
      -- canonical, so these positions project the same order even when the
      -- declared primary key lists its components in a different order.
      pk = sort (neToList (primaryKeyOf (schemaOf ls) (accTupleRelation c)))
      ref = ConstraintDecl (declName (envOf (schemaOf ls)) (accTuplePath c))
      path = declPath (envOf (schemaOf ls)) (accTuplePath c)
      rejects = exprNot (tupleCheckPred (accTupleCheckOf c))
      depsPos = tupleCheckDeps (schemaOf ls) (accTupleRelation c) (accTupleCheckOf c) in
  case keyHeadOf RH pk of
    Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn (SubjectRelation q)))
    Found (kh ** ownerPkProj) =>
      andThen (gatherAll (directInsert kh RH pk q) irs) $ \insKeys =>
      andThen (gatherAll (directUpdate kh q depsPos) paired) $ \updKeys =>
      andThen (gatherAll (familyKeys kh pk depsPos) (declarations (envOf (schemaOf ls)) KConstraint)) $ \famKeys =>
      andThen (gatherAll (hierarchyKeys kh (accTupleRelation c) RH pk q depsPos) (declarations (envOf (schemaOf ls)) KConstraint)) $ \hierKeys =>
      let allKeys = concat insKeys ++ concat updKeys ++ concat famKeys ++ concat hierKeys in
      case combineKeys kh allKeys of
        [] => Done []
        touched :: _ =>
          case pairedByName CmpEq RH kh of
            Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn (SubjectDecl path)))
            Found eqs =>
              let body = mkJoin kh (AtomsSnoc (AtomsSnoc AtomsNil (AtomLet kh (MkLetIx 0 Refl))) (AtomRel ownerRel))
                           (eqs ++ [underArrival rejects])
                           (substProj (SubstKeep (SubstThin (Drop ThinId))) ownerPkProj) BagHead
                  term = probeOn touched body in
              mapOutcome (\query => [MkProbeReady ref q kh query ReadsPlainly])
                (writeTerm (schemaOf ls) facts deps noScans w.path w.at term)
  where
    0 R : Roster
    R = SetRoster ls

    RH : Heading R
    RH = heading (envOf (schemaOf ls)) (accTupleRelation c)

    -- Project positions `pos` of `src` onto heading `dst` (same types in order).
    projectTo : (src : Heading R) -> (dst : Heading R) -> List Nat -> Lookup (Proj {r = R} [src] (attributes dst))
    projectTo src dst ps = go (attributes dst) ps
      where
        go : (fs : List (Attribute R)) -> List Nat -> Lookup (Proj {r = R} [src] fs)
        go [] [] = Found ProjNil
        go (a :: as) (p :: more) = case lookupColAt src p of
          ColFound tp ix => case decEq tp (attributeTy a) of
            Yes Refl => mapLookup (ProjCons (ECol (MkRowIx 0 Refl) ix)) (go as more)
            No _ => Missing
          ColMissing => Missing
        go _ _ = Missing

    keysFrom : (kh : Heading R) -> (srcH : Heading R) -> Rel {r = R} [] [] srcH -> List Nat -> Outcome (Rel {r = R} [] [] kh)
    keysFrom kh srcH src ps = case projectTo srcH kh ps of
      Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn (SubjectDecl (declPath (envOf (schemaOf ls)) (accTuplePath c)))))
      Found proj => Done (probeOn src (mkJoin kh (AtomsSnoc AtomsNil (AtomLet srcH (MkLetIx 0 Refl))) [] proj SetHead))

    combineKeys : (kh : Heading R) -> List (Rel {r = R} [] [] kh) -> List (Rel {r = R} [] [] kh)
    combineKeys _ [] = []
    combineKeys _ [t] = [t]
    combineKeys kh (a :: b :: rest) =
      [mkLet (mkFacetUnion a b rest) (mkJoin kh (AtomsSnoc AtomsNil (AtomLet kh (MkLetIx 0 Refl))) [] (identityProj {ctx = []} kh) SetHead)]

    directInsert : (kh : Heading R) -> (rh : Heading R) -> List Nat -> QualName -> InsertReady {r = R} (schemaOf ls) -> Outcome (List (Rel {r = R} [] [] kh))
    directInsert kh rh pk q ir = if ir.target /= q then Done [] else
      case decEq ir.head rh of
        No _ => Internal (MkIce InPlanCatalogue (Mistyping (TwoHeadings (SubjectRelation q))))
        Yes eq => mapOutcome (\k => [k]) (keysFrom kh rh (replace {p = \h => Rel {r = R} [] [] h} eq ir.arrivals) pk)

    directUpdate : (kh : Heading R) -> QualName -> List Nat
                -> (Change R [], Change R []) -> Outcome (List (Rel {r = R} [] [] kh))
    directUpdate kh q depsPos (orig, ch) = case ch.op of
      UpdateOp => if relRefName ch.target /= q || not (any (\p => elem p depsPos) (effectiveModifiedPositions (schemaOf ls) ch)) then Done [] else
        case orig.guards of
          (_ :: _) => refuseAt w.at (NotImplemented PlanGuardedUpdateOrDelete)
          [] =>
            let inPos = everyFound (\key => indexWhere (\a => a.attributeName == key.attributeName) (attributes ch.inputHeading))
                                   (attributes kh) in
            case inPos of
              Missing => Internal (MkIce InPlanCatalogue (Missed (LookupMember MColumn (SubjectRelation q))))
              Found ps => mapOutcome (\k => [k]) (keysFrom kh ch.inputHeading ch.input ps)
      _ => Done []

    familyKeys : (kh : Heading R) -> List Nat -> List Nat -> Decl (envOf (schemaOf ls)) KConstraint -> Outcome (List (Rel {r = R} [] [] kh))
    familyKeys kh pk depsPos k = case constraintRole (schemaOf ls) k of
      SequenceOf sq =>
        let advancesDep = elem (columnPos sq.count) depsPos || any (\f => elem (columnPos f.end) depsPos) (foldsOver (schemaOf ls) sq) in
        if declName (envOf (schemaOf ls)) sq.owner /= declName (envOf (schemaOf ls)) (accTupleRelation c) || not advancesDep
          then Done []
          else
            let memberName = declName (envOf (schemaOf ls)) sq.member
                memberHead = heading (envOf (schemaOf ls)) sq.member
                gp = map (\pr => (parentPos pr, childPos pr)) (neToList (nativePairs sq.inclusion)) in
            case everyFound (\o => lookupAssoc o gp) pk of
              Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn (SubjectRelation memberName)))
              Found mPos =>
                andThen (gatherAll (\ir => if ir.target == memberName then mapOutcome (\t => [t]) (keysFrom kh ir.head ir.arrivals mPos) else Done []) irs) $ \insKs =>
                mapOutcome (\delKs => concat insKs ++ concat delKs)
                  (gatherAll (\(orig, ch) => if relRefName ch.target /= memberName then Done [] else case ch.op of
                    DeleteOp => case orig.guards of
                      (_ :: _) => refuseAt w.at (NotImplemented PlanGuardedUpdateOrDelete)
                      [] =>
                        let inPos = everyFound (\mp => case indexList mp (attributes memberHead) of
                                                         Found ma => indexWhere (\a => a.attributeName == ma.attributeName) (attributes ch.inputHeading)
                                                         Missing => Missing) mPos in
                        case inPos of
                          Missing => refuseAt w.at (NotImplemented ChangingValuedFoldMember)
                          Found ps => mapOutcome (\t => [t]) (keysFrom kh ch.inputHeading ch.input ps)
                    UpdateOp =>
                      let setCols = AC.updateDirectPositions ch
                          groupPos = map (columnPos . childColumn) (neToList (nativePairs sq.inclusion))
                          touchedGroup = any (\p => elem p groupPos) setCols
                          touchesDepFold = any (\f => elem (columnPos f.end) depsPos && any (\p => elem p setCols) (AC.foldTouchPositions (schemaOf ls) f))
                                               (foldsOver (schemaOf ls) sq) in
                      if not touchedGroup && not touchesDepFold then Done []
                      else case orig.guards of
                        (_ :: _) => refuseAt w.at (NotImplemented PlanGuardedUpdateOrDelete)
                        [] =>
                          let inPos = everyFound (\mp => case indexList mp (attributes memberHead) of
                                                           Found ma => indexWhere (\a => a.attributeName == ma.attributeName) (attributes ch.inputHeading)
                                                           Missing => Missing) mPos in
                          case inPos of
                            Found ps => mapOutcome (\t => [t]) (keysFrom kh ch.inputHeading ch.input ps)
                            Missing =>
                              andThen (updateArrivals (schemaOf ls) sq.member w.at w.path orig ch) $ \postRows =>
                              mapOutcome (\t => [t]) (keysFrom kh (heading (envOf (schemaOf ls)) sq.member) postRows mPos)
                    DeleteUnderOp _ => refuseAt w.at (NotImplemented ChangingValuedFoldMember)
                    _ => Done []) paired)
      _ => Done []

    hierarchyKeys : (kh : Heading R) -> (rg : Decl (envOf (schemaOf ls)) KRelation) -> (rh : Heading R) -> List Nat -> QualName -> List Nat
                 -> Decl (envOf (schemaOf ls)) KConstraint -> Outcome (List (Rel {r = R} [] [] kh))
    hierarchyKeys kh rg rh pk q depsPos k = case constraintRole (schemaOf ls) k of
      HierarchyOf hy =>
        if declName (envOf (schemaOf ls)) hy.relation /= q || not (elem (columnPos hy.count) depsPos)
          then Done []
          else
            let gp = map (\pr => (parentPos pr, childPos pr)) (neToList hy.group) in
            case everyFound (\o => lookupAssoc o gp) pk of
              Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn (SubjectRelation q)))
              Found mPos =>
                mapOutcome concat $
                gatherAll (\ir => if ir.target /= q then Done [] else
                  case decEq ir.head (heading (envOf (schemaOf ls)) hy.relation) of
                    No _ => Internal (MkIce InPlanCatalogue (Mistyping (TwoHeadings (SubjectRelation q))))
                    Yes eq => case restrictTotal (replace {p = \h => Rel {r = R} [] [] h} eq ir.arrivals) (tupleCheckPred hy.members) of
                      RestrictedToEmpty => Done []
                      RestrictedTerm members => mapOutcome (\t => [t]) (keysFrom kh (heading (envOf (schemaOf ls)) hy.relation) members mPos)) irs
      _ => Done []

probeReady : ProbeSchemaCache -> Dependencies -> (ls : LogicalSet) -> OptFacts (SetRoster ls) ->  (WriteIR (rosterOf (envOf (schemaOf ls)))) -> List (InsertReady {r = rosterOf (envOf (schemaOf ls))} (schemaOf ls))
          -> (paired : List (Change (rosterOf (envOf (schemaOf ls))) [], Change (rosterOf (envOf (schemaOf ls))) [])) -> CommitProbe (schemaOf ls)
          -> Outcome (List (ProbeReady {r = rosterOf (envOf (schemaOf ls))} (schemaOf ls)))
probeReady _ deps ls facts w irs paired (MkCommitProbe k SeekParentOfArrivals) = case checkObligation k of
  ProbeThroughDefinitions => definedArrivals deps ls facts w irs k
  ProbeArrivals => plainArrivals deps ls facts w irs paired k
  -- the parent row an arrival rests on locked FOR SHARE, which blocks the update of every append advancing its
  -- accumulator (FOR NO KEY UPDATE, or FOR UPDATE), so a racing append and the arrival see each other's rows
  ProbeAdvances => lockedArrivals deps ls facts w irs paired k ShareLock
  ProbeBothWays lock => lockedArrivals deps ls facts w irs paired k lock
probeReady pcache deps ls facts w irs paired (MkCommitProbe k SeekChildrenOfLeavers) = case checkObligation k of
  ProbeThroughDefinitions => derivedRowsOtherwise pcache deps ls facts w irs paired k
  ProbeAdvances => advancedChildren pcache deps ls facts w irs paired k
  ProbeBothWays lock => mapOutcome (\p => [p]) (lockedLeavers deps ls facts w irs paired k lock)
  ProbeArrivals => refuseAt w.at (NotImplemented PlanChildrenProbe)
probeReady _ deps ls facts w irs _ (DerivedLeavers k inserted) = derivedLeavers deps ls facts w irs k inserted
probeReady _ deps ls facts w irs _ (DerivedTupleProbe c RowsArrive _) = tupleArrivals deps ls facts w irs c
probeReady pcache deps ls facts w irs paired (DerivedTupleProbe c RowsGainedOtherwise _) = tupleGainsAtKeys pcache deps ls facts w irs paired c
probeReady _ deps ls facts w irs _ (DenialProbe dc RowsArrive _) = denialArrivals deps ls facts w irs dc
probeReady pcache deps ls facts w irs paired (DenialProbe dc RowsGainedOtherwise _) = denialGainsAtKeys pcache deps ls facts w irs paired dc
probeReady _ deps ls facts w irs paired (AccumulatedTupleProbe c) = accumulatedTupleProbes deps ls facts w irs paired c
probeReady _ deps ls facts w irs _ (DerivedKeyProbe c RowsArrive _) = keyArrivals deps ls facts w irs c
probeReady pcache deps ls facts w irs paired (DerivedKeyProbe c RowsGainedOtherwise _) = keyGainsOtherwise pcache deps ls facts w irs paired c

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

||| How one key column of a stored relation's arm is read off a changed relation's row: an attribute of that row, a
||| literal the arm projects (every row of the arm holds it, as each rule of a union states its own constant), or an
||| immutable scalar application over them (such as a refinement cast `g.cast(Stage, number)`).
data KeyCell : (0 r : Roster) -> Type where
  FromColumn : AttrName -> KeyCell r
  FromLiteral : ScalarTy r -> Literal -> KeyCell r
  FromApply : ScalarFn r -> List (KeyCell r) -> KeyCell r

mutual
  eqKeyCell : KeyCell r -> KeyCell r -> Bool
  eqKeyCell (FromColumn a) (FromColumn b) = a == b
  eqKeyCell (FromLiteral t a) (FromLiteral u b) = andB (t == u) (a == b)
  eqKeyCell (FromApply f xs) (FromApply g ys) = andB (f == g) (eqKeyCells xs ys)
  eqKeyCell _ _ = False

  eqKeyCells : List (KeyCell r) -> List (KeyCell r) -> Bool
  eqKeyCells [] [] = True
  eqKeyCells (x :: xs) (y :: ys) = andB (eqKeyCell x y) (eqKeyCells xs ys)
  eqKeyCells _ _ = False

Eq (KeyCell r) where
  a == b = eqKeyCell a b

mutual
  cellCols : KeyCell r -> List AttrName
  cellCols (FromColumn n) = [n]
  cellCols (FromLiteral _ _) = []
  cellCols (FromApply _ cs) = cellColsList cs

  cellColsList : List (KeyCell r) -> List AttrName
  cellColsList [] = []
  cellColsList (c :: cs) = cellCols c ++ cellColsList cs

mutual
  evalKeyCellAt : (ch : Heading r) -> RowIx {r} ctx ch -> KeyCell r -> Lookup (AnyExpr {r} ctx)
  evalKeyCellAt ch ri (FromColumn rn) = case lookupColNamed ch rn of
    ColFound t ix => Found (MkAnyExpr t (ECol ri ix))
    ColMissing => Missing
  evalKeyCellAt _ _ (FromLiteral t l) = Found (MkAnyExpr t (ELit t l))
  evalKeyCellAt ch ri (FromApply f cs) = case evalKeyCellsAt ch ri cs of
    Found es => applyFn f es
    Missing => Missing

  evalKeyCellsAt : (ch : Heading r) -> RowIx {r} ctx ch -> List (KeyCell r) -> Lookup (List (AnyExpr {r} ctx))
  evalKeyCellsAt _ _ [] = Found []
  evalKeyCellsAt ch ri (c :: cs) = case (evalKeyCellAt ch ri c, evalKeyCellsAt ch ri cs) of
    (Found x, Found xs) => Found (x :: xs)
    _ => Missing

||| How an arm reads a relation: its rows add rows to the arm (an atom, a semijoin's inner side) or take rows from it
||| (an antijoin's inner side).
data ReadSign = Positively | Negatively

Eq ReadSign where
  Positively == Positively = True
  Negatively == Negatively = True
  _ == _ = False

||| Where an arm of a stored relation's definition reads a relation, whether that read names the stored relation's key:
||| each key column of the arm's output read off the read relation's row (in key order); some of them (each with its
||| position in the key), the read's sign and arm index kept; none, the read an existence test binding each of its columns
||| it names to a constant (den's pause target), so the rows it reaches are the arm's own (`arm`, its place among the
||| definition's arms) wherever a changed row holds those constants (`held`, each a column of the read relation and its
||| literal); or none (keeping its sign and arm index so positive arrivals can still evaluate the arm against the arriving
||| rows).
data KeyRead : (0 r : Roster) -> Type where
  KeyedBy : List (KeyCell r) -> KeyRead r
  PartlyKeyed : ReadSign -> (arm : Nat) -> List (Nat, KeyCell r) -> KeyRead r
  ArmHeld : ReadSign -> (arm : Nat) -> (held : List1 (AttrName, ScalarTy r, Literal)) -> KeyRead r
  NotKeyed : ReadSign -> (arm : Nat) -> KeyRead r

Eq (KeyRead r) where
  KeyedBy a == KeyedBy b = a == b
  PartlyKeyed s i a == PartlyKeyed t j b = andB (s == t) (andB (i == j) (a == b))
  ArmHeld s i a == ArmHeld t j b = andB (s == t) (andB (i == j) (forget a == forget b))
  NotKeyed s i == NotKeyed t j = andB (s == t) (i == j)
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

-- A read's key cells, each key column's or none: every one named, some, or none.
keyedOf : ReadSign -> Nat -> List (Lookup (KeyCell r)) -> KeyRead r
keyedOf sign arm cells = case (everyFound id cells, concatMap named (indexed cells)) of
  (Found all, _) => KeyedBy all
  (Missing, []) => NotKeyed sign arm
  (Missing, some) => PartlyKeyed sign arm some
  where
    named : (Nat, Lookup (KeyCell r)) -> List (Nat, KeyCell r)
    named (j, Found c) = [(j, c)]
    named (_, Missing) = []

-- Extract a KeyCell from an immutable expression over a region's row context whose columns each equate to a column of
-- atom row `row` (heading `hd`).
mutual
  extractKeyCell : Heading r -> Nat -> List ((Nat, Nat), (Nat, Nat)) -> Expr {r} ctx tp -> Lookup (KeyCell r)
  extractKeyCell hd row eqs (ECol rg c) =
    case findFirst (\(rw, _) => rw == row) (equalClass eqs (rowPos rg, colPos c)) of
      Found (_, col) => mapLookup FromColumn (attrAt hd col)
      Missing => Missing
  extractKeyCell _ _ _ (ELit tp l) = Found (FromLiteral tp l)
  extractKeyCell hd row eqs (EApply f args) =
    case fnStability f of
      IsImmutable => mapLookup (FromApply f) (extractKeyCells hd row eqs args)
      _ => Missing
  extractKeyCell _ _ _ _ = Missing

  extractKeyCells : Heading r -> Nat -> List ((Nat, Nat), (Nat, Nat)) -> Args {r} ctx ts -> Lookup (List (KeyCell r))
  extractKeyCells _ _ _ ArgNil = Found []
  extractKeyCells hd row eqs (ArgCons x xs) = case (extractKeyCell hd row eqs x, extractKeyCells hd row eqs xs) of
    (Found c, Found cs) => Found (c :: cs)
    _ => Missing

-- Extract a KeyCell through an outer single-row projection `p : Expr [b] tp` by resolving each column of `b` against
-- `t`'s own projection into `hd` at row `row`.
mutual
  extractThroughCell : (b : Heading r) -> Tested {r} b -> Heading r -> Nat -> List ((Nat, Nat), (Nat, Nat))
                    -> Expr {r} [b] tp -> Lookup (KeyCell r)
  extractThroughCell b t hd row eqs (ECol (MkRowIx Z Refl) (MkColIx c _ prf)) =
    extractKeyCell hd row eqs (projAt t.proj c prf)
  extractThroughCell _ _ _ _ _ (ELit tp l) = Found (FromLiteral tp l)
  extractThroughCell b t hd row eqs (EApply f args) =
    case fnStability f of
      IsImmutable => mapLookup (FromApply f) (extractThroughCells b t hd row eqs args)
      _ => Missing
  extractThroughCell _ _ _ _ _ _ = Missing

  extractThroughCells : (b : Heading r) -> Tested {r} b -> Heading r -> Nat -> List ((Nat, Nat), (Nat, Nat))
                     -> Args {r} [b] ts -> Lookup (List (KeyCell r))
  extractThroughCells _ _ _ _ _ ArgNil = Found []
  extractThroughCells b t hd row eqs (ArgCons x xs) =
    case (extractThroughCell b t hd row eqs x, extractThroughCells b t hd row eqs xs) of
      (Found c, Found cs) => Found (c :: cs)
      _ => Missing

-- Each place a tested arm (output heading `h`, key columns `keys`) reads the relation `q`: an atom of its region, each
-- key column's projection evaluated off that atom's row (plain column, literal, or immutable scalar expression over
-- equated columns); or an existence test of it, each key column of the tested output row equated with a column of the
-- tested row by the test's conjuncts. A key column the arm projects as a literal is that literal at either.
armKeyReads : (h : Heading r) -> QualName -> List Nat -> Nat -> Tested {r} h -> List (KeyRead r)
armKeyReads h q keys arm t =
  let reads = atomReads t.atoms
      eqs = filterMapLookup columnEquality t.sel in
  concatMap (atomKey (length reads) eqs) (indexed reads) ++ concatMap testKey t.tests
  where
    keyExpr : Nat -> Lookup (AnyExpr {r} t.out)
    keyExpr k = case lookupColAt h k of
      ColFound tp (MkColIx pos _ prf) => Found (MkAnyExpr tp (projAt t.proj pos prf))
      ColMissing => Missing
    keyLiteral : Nat -> Lookup (KeyCell r)
    keyLiteral k = case keyExpr k of
      Found (MkAnyExpr _ (ELit tp l)) => Found (FromLiteral tp l)
      _ => Missing
    orLiteral : Nat -> Lookup (KeyCell r) -> Lookup (KeyCell r)
    orLiteral _ (Found c) = Found c
    orLiteral k Missing = keyLiteral k
    -- atom i (rule order) is row n - 1 - i of the region's row context
    atomKey : Nat -> List ((Nat, Nat), (Nat, Nat)) -> (Nat, AtomRead r) -> List (KeyRead r)
    atomKey n eqs (i, TableRead (MkRelRef q' hd _ _)) =
      if q' == q
        then let row = minus n (S i) in
             [keyedOf Positively arm (map (\k => case keyExpr k of
                      Found (MkAnyExpr _ e) => extractKeyCell hd row eqs e
                      Missing => Missing) keys)]
        else []
    atomKey _ _ _ = []
    -- a test naming no key column whose every conjunct binds a tested column (row 0) to a literal reaches the arm's
    -- rows wherever a changed row holds those literals
    heldOr : ReadSign -> SideTest {r} h -> KeyRead r -> KeyRead r
    heldOr sign st (NotKeyed _ _) =
      case everyFound (\c => case columnLiteral c of
                               Found ((0, col), lt, l) => mapLookup (\n => (n, lt, l)) (attrAt st.th col)
                               _ => Missing) st.conj of
        Found (x :: xs) => ArmHeld sign arm (x ::: xs)
        _ => NotKeyed sign arm
    heldOr _ _ read = read
    -- a test's conjuncts are over [tested row, output row]
    testKey : SideTest {r} h -> List (KeyRead r)
    testKey st =
      if relRefName st.rel == q
        then let eqs = filterMapLookup columnEquality st.conj
                 sign = if st.anti then Negatively else Positively in
             [heldOr sign st (keyedOf sign arm (map (\k => orLiteral k (firstFound (\((r1, c1), (r2, c2)) =>
                      if andB (r1 == 0) (andB (r2 == 1) (c2 == k)) then mapLookup FromColumn (attrAt st.th c1)
                      else if andB (r2 == 0) (andB (r1 == 1) (c1 == k)) then mapLookup FromColumn (attrAt st.th c2)
                      else Missing) eqs)) keys))]
        else []

-- Each place a stored arm reads `q`, as armKeyReads: an ArmThrough's key columns are resolved through its head
-- projection `p` over its binding row `b` (plain columns, literals, or immutable scalar applications over columns of `b`).
storedArmKeyReads : (h : Heading r) -> QualName -> List Nat -> (Nat, StoredArm {r} h) -> List (KeyRead r)
storedArmKeyReads h q keys (i, ArmAsIs t) = armKeyReads h q keys i t
storedArmKeyReads h q keys (i, ArmThrough b t p _) = case everyFound (plainOf h p) keys of
  Found bks => armKeyReads b q bks i t
  Missing =>
    let reads = atomReads t.atoms
        eqs = filterMapLookup columnEquality t.sel
        atomKey : Nat -> (Nat, AtomRead r) -> List (KeyRead r)
        atomKey n (idx, TableRead (MkRelRef q' hd _ _)) =
          if q' == q
            then let row = minus n (S idx) in
                 [keyedOf Positively i (map (\k => case lookupColAt h k of
                          ColFound _ (MkColIx pos _ prf) => extractThroughCell b t hd row eqs (projAt p pos prf)
                          ColMissing => Missing) keys)]
            else []
        atomKey _ _ = []
        testReads : List (KeyRead r)
        testReads = concatMap (\st => if relRefName st.rel == q then [NotKeyed (if st.anti then Negatively else Positively) i] else []) t.tests
     in concatMap (atomKey (length reads)) (indexed reads) ++ testReads

||| What a change does to its relation's rows: they arrive (an insert), leave (a delete), or have some attributes set
||| (an update; its rows hold only their new values, so a key read through one is not its rows').
data RowsGo = Arrive | Leave | SetTo (List1 AttrName)

||| A change's rows as the maintenance reads them: the relation it changes, its rows (an insert's arrivals, an update's
||| or delete's submitted keyed rows, their locking order dropped: the keys are a set), and what they do.
record ChangedRows (0 r : Roster) where
  constructor MkChangedRows
  target : QualName
  head : Heading r
  rows : Rel {r} [] [] head
  go : RowsGo

-- The attributes an update writes.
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
  MkChangedRows kr.target kr.input (unordered (planTerm kr.query)) (case kr.kind of { SetColumns ss => SetTo (map (.attr) ss); _ => Leave })
  where
    unordered : Rel {r} [] [] h -> Rel {r} [] [] h
    unordered (OrderLimit input _ _) = input
    unordered t = t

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
    Found headKeys => let bcols = map fst headKeys in case (everyFound (\bc => indexList bc (attributes b)) bcols, keyHeadOf b bcols) of
      (Missing, _) => Missing
      (_, Missing) => Missing
      -- each key column's binding attribute, read once: the key's columns are the binding row's by `plainOf`
      (Found battrs, Found (kb ** _)) =>
        case projNamed (attributes kb) (\u => case findFirst (\(x, _) => attributeName x == u) (zip battrs (indexed (attributes kh))) of
               Found (_, (j, _)) => case lookupColAt kh j of
                 ColFound tp (MkColIx pos _ prf) => Found (MkAnyExpr tp (projAt a.proj pos prf))
                 ColMissing => Missing
               Missing => Missing) of
          Missing => Missing
          Found pk => case a.tests of
            [] => mapLookup (\core => RowsThrough b core (mkJoin hd (AtomsSnoc AtomsNil (AtomLet b (MkLetIx 0 Refl))) [] p sb) headKeys)
                            (atKeys b kb (MkTested _ a.atoms a.sel pk []) t)
            _ => Missing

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
keyDemand t = MkSeekDemand t.rel (t.k :: t.ks) NoRange [] TargetRow t.origin t.at [] BtreeSeek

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
  ||| InsertAdded: the definition's rows at the reached keys whose key D does not hold, skipping key conflicts for
  ||| `Multiplicity` (Distinct) relations whose arms may project duplicate rows at one key.
  AddedReady : QualName -> (hd : Heading r) -> InsertConflict -> Rel {r} [] [] hd -> List (SeekDemand s) -> KernelReady {r} s

kernelDemands : KernelReady {r} s -> List (SeekDemand s)
kernelDemands (RemovedReady _ t _ _ _ ds) = keyDemand t :: ds
kernelDemands (ChangedReady _ t _ _ _ _ ds) = keyDemand t :: ds
kernelDemands (AddedReady _ _ _ _ ds) = ds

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
  rep : MultiplicityRep
  decl : Decl (envOf (schemaOf ls)) KRelation
  hd : Heading (SetRoster ls)
  table : RelRef {r = SetRoster ls} hd
  keys : List Nat
  keyAttrs : List (Attribute (SetRoster ls))
  kh : Heading (SetRoster ls)
  keyProj : Proj {r = SetRoster ls} [hd] (attributes kh)
  key : List1 AttrName
  others : Lookup (List1 AttrName)
  body : Rel {r = SetRoster ls} [] [] hd
  armRels : List (Rel {r = SetRoster ls} [] [] hd)
  arms : List (StoredArm {r = SetRoster ls} hd)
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

-- A keyed or multiplicity stored relation read off the logical set, at its node.
storedRel : (ls : LogicalSet) -> QualName -> JsonPath -> MultiplicityRep -> Outcome (StoredRel ls)
storedRel ls rel at rep = case relationNamed (schemaOf ls) rel of
    Missing => Internal (MkIce InPlanCatalogue (Missed (LookupDecl (MkDeclPath DeclRelation rel))))
    Found dr => withHeading dr (heading (envOf (schemaOf ls)) dr) (relRef (schemaOf ls) dr)
  where
    withHeading : (dr : Decl (envOf (schemaOf ls)) KRelation) -> (hd : Heading (SetRoster ls)) -> RelRef {r = SetRoster ls} hd
               -> Outcome (StoredRel ls)
    withHeading dr hd table =
      let MkNonEmpty k ks = primaryKey (schemaOf ls) dr
          keys = map columnPos (k :: ks) in
      andThen (definitionAt (definitionsOf ls) rel hd) $ \body =>
      let rawArms = armsOf body in
      andThen (gatherAll (\arm => case storedArmOf arm of
                            Found t => Done t
                            Missing => refuseAt at (NotImplemented MaintainArmShape)) rawArms) $ \arms =>
      case (keyHeadOf hd keys, everyFound (\p => indexList p (attributes hd)) keys) of
        (Found (kh ** kp), Found keyAttrs) => case list1 (map attributeName keyAttrs) of
          Found key =>
            let others = list1 (filter (\n => not (elem n (map attributeName keyAttrs))) (map attributeName (attributes hd))) in
            Done (MkStoredRel rel at rep dr hd table keys keyAttrs kh kp key others body rawArms arms (groupsOf hd arms) [])
          Missing => Internal (MkIce InPlanCatalogue (WasEmpty (EmptyOf MKey) (SubjectRelation rel)))
        _ => Internal (MkIce InPlanCatalogue (PastItsEnd MKey (SubjectRelation rel)))

||| The keys of a stored relation a change reaches, as terms of its reached keys' heading: one per distinct way the
||| definition reads the changed relation at the key (KeyRead), each the change's own rows projected to the key (a
||| column of its row, a literal, or an immutable scalar application over them), or, where the read names only some key
||| columns and the change can only take rows from the arm (an insert into an antijoin's inner side, a delete from a
||| positive read), the stored rows equal to the change's at those columns; where a positive read names only some or no
||| key columns on an arrival (or an update preserving the named columns), the arm evaluated with the arriving rows
||| plugged in (`arrivalsThrough`) projected to the key; where an existence test binds the changed relation's columns to
||| constants (ArmHeld), the arm's rows wherever the changed rows hold them (its stored rows by its constant columns
||| when the change only takes rows, else the arm read again); none where the definition does not read the changed
||| relation.
reachedKeys : (ls : LogicalSet) -> (st : StoredRel ls) -> ChangedRows (SetRoster ls) -> Outcome (List (Reach {r = SetRoster ls} st.kh))
reachedKeys ls st ch =
    if not (any (\(q, _) => q == ch.target) (sideReadsOf (definitionsOf ls) st.rel)) then Done []
    else if disjointUpdate ch then Done []
    else case nub (concatMap (storedArmKeyReads st.hd ch.target st.keys) (indexed st.arms)) of
      [] => refuseAt st.at (NotImplemented MaintainKeyUnread)
      reads => mapOutcome flatten (gatherAll (byKey ch) reads)
  where
    -- True when `ch` is an UpdateOp whose updated columns (plus computed columns reading them) are provably disjoint
    -- from every attribute of `ch.target` read anywhere by `st.body` (expanded through computed derived definitions).
    disjointUpdate : ChangedRows (SetRoster ls) -> Bool
    disjointUpdate (MkChangedRows tgt _ _ (SetTo updatedAttrs)) =
      case (AC.relReadAttrs (definitionsOf ls) st.body, relationNamed (schemaOf ls) tgt) of
        (Found readMap, Found r) => case lookupMap tgt readMap of
          Missing => True
          Found readAttrs =>
            let th = heading (envOf (schemaOf ls)) r
                updList = forget updatedAttrs
                directPos = concatMap (\(pos, attr) => if elem (attributeName attr) updList then [pos] else [])
                                      (indexed (attributes th))
                compPos = concatMap (\col => case columnRole (schemaOf ls) col of
                            Computed _ => if any (\p => elem p directPos) (colTouchPositions (schemaOf ls) r col) then [columnPos col] else []
                            _ => []) (neToList (columns (schemaOf ls) r))
                effAttrs = AC.attrsAt th (nub (directPos ++ compPos))
             in not (AC.attrsMeet effAttrs readAttrs)
        _ => False
    disjointUpdate _ = False
    -- the table's key column `j` (row 0) equal to the change row's cell (row 1)
    heldAt : (ch : ChangedRows (SetRoster ls)) -> (Nat, KeyCell (SetRoster ls)) -> Lookup (Expr {r = SetRoster ls} [st.hd, ch.head] TyBool)
    heldAt ch (j, cell) = case indexList j st.keys of
      Missing => Missing
      Found pos => case lookupColAt st.hd pos of
        ColMissing => Missing
        ColFound t c =>
          case evalKeyCellAt ch.head (MkRowIx 1 Refl) cell of
            Missing => Missing
            Found o => case applyFn (FnCompare CmpEq t) [MkAnyExpr t (ECol (MkRowIx 0 Refl) c), o] of
              Found e => case asTyped TyBool e of
                IsTyped b => Found b
                NotTyped _ => Missing
              Missing => Missing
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
    -- the stored keys an arm gains when `ch.rows` arrive at `ch.target`: each positive occurrence of `ch.target` in the
    -- arm plugged with `ch.rows` (`arrivalsThrough`), projected to the stored key
    armArrivals : Nat -> ChangedRows (SetRoster ls) -> Outcome (List (Reach {r = SetRoster ls} st.kh))
    armArrivals arm ch = case indexList arm st.armRels of
      Missing => refuseAt st.at (NotImplemented MaintainKeyUnread)
      Found armRel =>
        case arrivalsThrough (definitionsOf ls) ch.target ch.head ch.rows armRel of
          [] => refuseAt st.at (NotImplemented MaintainKeyUnread)
          gs => Done (map (\g => KeysReach (mkLet g (mkJoin st.kh (AtomsSnoc AtomsNil (AtomLet st.hd (MkLetIx 0 Refl))) [] st.keyProj SetHead))) gs)
    -- A column of heading `from` matched by attribute name and type in `to` (for PK-only DELETE headings `ch.head`).
    byAttrName : (from : Heading (SetRoster ls)) -> (to : Heading (SetRoster ls))
              -> {0 tp : ScalarTy (SetRoster ls)} -> ColIx from tp -> Lookup (ColIx to tp)
    byAttrName from to (MkColIx p t _) = case indexList p (attributes from) of
      Found a => case lookupColNamed to (attributeName a) of
        ColFound t' c => case decEq t' t of
          Yes Refl => Found c
          No _ => Missing
        ColMissing => Missing
      Missing => Missing
    -- The strong conjuncts of a list under a narrowing: drops conjuncts reading columns absent from a PK-only DELETE
    -- row (yielding a sound superset of the affected rows, which maintenance re-evaluates at every reached key).
    strongConjuncts : Narrowing {r = SetRoster ls} xs ys -> List (Expr {r = SetRoster ls} ys TyBool) -> List (Expr {r = SetRoster ls} xs TyBool)
    strongConjuncts _ [] = []
    strongConjuncts nr (e :: es) = case strengthenExpr nr e of
      Strong e' => e' :: strongConjuncts nr es
      ReadsDropped => strongConjuncts nr es
    thinToAtoms : Atoms {r = SetRoster ls} renv [] out -> Thin [] out
    thinToAtoms AtomsNil = ThinId
    thinToAtoms (AtomsSnoc rest _) = Drop (thinToAtoms rest)
    thinToAtoms (AtomsBuiltin rest _ _) = Drop (thinToAtoms rest)
    -- Replace one `AtomRel` matching `tgt` inside `atoms` with `AtomLet chHead (MkLetIx 0 Refl)` (inside `mkLet chRows`),
    -- producing the new `Atoms` and the `Narrowing` from the old context `out` to the narrowed context `out'`.
    data AtomSwapped : List (Heading (SetRoster ls)) -> List (Heading (SetRoster ls)) -> Type where
      MkSwapped : (0 out' : List (Heading (SetRoster ls)))
               -> Atoms {r = SetRoster ls} [chHead] [] out'
               -> Narrowing {r = SetRoster ls} out' out
               -> AtomSwapped [chHead] out
    swapAtom : (tgt : QualName) -> (chHead : Heading (SetRoster ls)) -> {0 out : List (Heading (SetRoster ls))}
            -> Atoms {r = SetRoster ls} [] [] out -> List (AtomSwapped [chHead] out)
    swapAtom _ _ AtomsNil = []
    swapAtom tgt chHead {out = hd :: mid} (AtomsSnoc rest a@(AtomRel (MkRelRef q hd _ _))) =
      let here : List (AtomSwapped [chHead] (hd :: mid))
          here = if q == tgt
                   then [MkSwapped (chHead :: mid)
                           (AtomsSnoc (letsAtoms (Drop ThinId) rest) (AtomLet chHead (MkLetIx 0 Refl)))
                           (Narrow (byAttrName hd chHead) (Thinned ThinId))]
                   else []
          there = map (\(MkSwapped out' rest' nr) =>
                        MkSwapped (hd :: out') (AtomsSnoc rest' (letsAtom (Drop ThinId) a)) (NKeep nr))
                      (swapAtom tgt chHead rest) in
      here ++ there
    swapAtom tgt chHead {out = hd :: _} (AtomsSnoc rest a) =
      map (\(MkSwapped out' rest' nr) =>
            MkSwapped (hd :: out') (AtomsSnoc rest' (letsAtom (Drop ThinId) a)) (NKeep nr))
          (swapAtom tgt chHead rest)
    swapAtom tgt chHead {out = bh :: _} (AtomsBuiltin rest b prf) =
      concatMap (\(MkSwapped out' rest' nr) =>
        case strengthenBuiltin nr b of
          StrongBuiltin b' => [MkSwapped (bh :: out') (AtomsBuiltin rest' b' prf) (NKeep nr)]
          BuiltinReadsDropped => [])
        (swapAtom tgt chHead rest)
    -- the stored keys an arm's positive read of `ch.target` reaches on a PK-only DELETE whose key columns don't directly
    -- name the stored key: replace the deleted table atom in the arm with `AtomLet ch.head`, keeping all predicates over
    -- the deleted PK columns (a sound superset of the affected keys)
    armLeaveReach : Nat -> ChangedRows (SetRoster ls) -> Outcome (List (Reach {r = SetRoster ls} st.kh))
    armLeaveReach arm (MkChangedRows tgt chHead chRows _) = case indexList arm st.arms of
      Missing => refuseAt st.at (NotImplemented MaintainKeyUnread)
      Found (ArmAsIs t) => case leaveTerms st.hd t of
        [] => refuseAt st.at (NotImplemented MaintainKeyUnread)
        ms => Done (map (\m => KeysReach (mkLet m (mkJoin st.kh (AtomsSnoc AtomsNil (AtomLet st.hd (MkLetIx 0 Refl))) [] st.keyProj SetHead))) ms)
      Found (ArmThrough b t p _) => case leaveTerms b t of
        [] => refuseAt st.at (NotImplemented MaintainKeyUnread)
        ms => Done (map (\m => KeysReach (mkLet m (mkLet (mkJoin st.hd (AtomsSnoc AtomsNil (AtomLet b (MkLetIx 0 Refl))) [] p BagHead)
                                                   (mkJoin st.kh (AtomsSnoc AtomsNil (AtomLet st.hd (MkLetIx 0 Refl))) [] st.keyProj SetHead)))) ms)
      where
        leaveTerms : (h : Heading (SetRoster ls)) -> Tested {r = SetRoster ls} h -> List (Rel {r = SetRoster ls} [] [] h)
        leaveTerms h t = concatMap (\(MkSwapped _ atoms' nr) =>
          case strengthenProj nr t.proj of
            StrongProj p' =>
              let sel' = strongConjuncts nr t.sel
                  base' = foldl (testOn h) (mkJoin h atoms' sel' p' BagHead) t.tests in
              [mkLet chRows base']
            ProjReadsDropped => []) (swapAtom tgt chHead t.atoms)
    -- the stored keys an arm's existence test on `ch.target` reaches when `ch.rows` arrive or leave: fold `AtomLet
    -- ch.head` directly into the arm's own match region under the test's narrowed conjuncts so `ch.rows` seeds the join
    -- and every table in the arm is sought by key (never an unbound whole scan)
    armTestReach : Nat -> ChangedRows (SetRoster ls) -> Outcome (List (Reach {r = SetRoster ls} st.kh))
    armTestReach arm ch = case indexList arm st.arms of
      Missing => refuseAt st.at (NotImplemented MaintainKeyUnread)
      Found (ArmAsIs t) => case testMatches st.hd ch t of
        [] => refuseAt st.at (NotImplemented MaintainKeyUnread)
        ms => Done (map (\m => KeysReach (mkLet m (mkJoin st.kh (AtomsSnoc AtomsNil (AtomLet st.hd (MkLetIx 0 Refl))) [] st.keyProj SetHead))) ms)
      Found (ArmThrough b t p _) => case testMatches b ch t of
        [] => refuseAt st.at (NotImplemented MaintainKeyUnread)
        ms => Done (map (\m => KeysReach (mkLet m (mkLet (mkJoin st.hd (AtomsSnoc AtomsNil (AtomLet b (MkLetIx 0 Refl))) [] p BagHead)
                                                   (mkJoin st.kh (AtomsSnoc AtomsNil (AtomLet st.hd (MkLetIx 0 Refl))) [] st.keyProj SetHead)))) ms)
      where
        matchOne : (h : Heading (SetRoster ls)) -> (ch : ChangedRows (SetRoster ls)) -> Tested {r = SetRoster ls} h
                -> List (SideTest {r = SetRoster ls} h) -> SideTest {r = SetRoster ls} h -> List (Rel {r = SetRoster ls} [] [] h)
        matchOne h (MkChangedRows tgt chHead chRows _) t others (MkSideTest _ testTh testRel testConj _) =
          if relRefName testRel == tgt
            then let narrowed = strongConjuncts (Narrow (byAttrName testTh chHead) (NKeep (Thinned ThinId))) testConj in
                 case narrowed of
                   [] => []
                   (_ :: _) =>
                     let sub = SubstKeep (SubstRow t.proj (SubstThin (thinToAtoms t.atoms)))
                         conj' = map (substExpr sub) narrowed
                         atoms' = AtomsSnoc (letsAtoms (Drop ThinId) t.atoms) (AtomLet chHead (MkLetIx 0 Refl))
                         sel' = map (thinExpr (Drop ThinId)) t.sel ++ conj'
                         proj' = thinProj (Drop ThinId) t.proj
                         base' = foldl (testOn h) (mkJoin h atoms' sel' proj' BagHead) others in
                     [mkLet chRows base']
            else []
        testMatches : (h : Heading (SetRoster ls)) -> (ch : ChangedRows (SetRoster ls)) -> Tested {r = SetRoster ls} h
                   -> List (Rel {r = SetRoster ls} [] [] h)
        testMatches h ch t = go [] t.tests
          where
            go : List (SideTest {r = SetRoster ls} h) -> List (SideTest {r = SetRoster ls} h) -> List (Rel {r = SetRoster ls} [] [] h)
            go _ [] = []
            go prev (x :: xs) = matchOne h ch t (reverse prev ++ xs) x ++ go (x :: prev) xs
    byKey : ChangedRows (SetRoster ls) -> KeyRead (SetRoster ls) -> Outcome (List (Reach {r = SetRoster ls} st.kh))
    byKey ch (NotKeyed Positively arm) = case ch.go of
      Arrive => armArrivals arm ch
      Leave => armLeaveReach arm ch
      _ => refuseAt st.at (NotImplemented MaintainKeyUnread)
    byKey ch (NotKeyed Negatively arm) = case ch.go of
      Arrive => armTestReach arm ch
      Leave => armTestReach arm ch
      _ => refuseAt st.at (NotImplemented MaintainKeyUnread)
    byKey ch (KeyedBy cells) =
      let assoc = zip (map attributeName st.keyAttrs) cells in
      if any (\c => any (\n => elem n (setsOf ch.go)) (cellCols c)) cells
        then refuseAt st.at (NotImplemented MaintainKeyUnread)
      else case projNamed (attributes st.kh) (\u => case lookupAssoc u assoc of
               Found cell => evalKeyCellAt ch.head (MkRowIx 0 Refl) cell
               Missing => Missing) of
        Found proj => Done [KeysReach (probeOn ch.rows (mkJoin st.kh (AtomsSnoc AtomsNil (AtomLet ch.head (MkLetIx 0 Refl))) [] proj SetHead))]
        Missing => case ch.go of
          -- PK-only DELETE where a stored key attribute reads a non-PK column absent from `ch.head`: seek `st.table`
          -- on every key cell that `ch.head` does supply.
          Leave => case filterMapLookup (heldAt ch) (indexed cells) of
            [] => refuseAt st.at (NotImplemented MaintainKeyUnread)
            eqs => Done [KeysReach (probeOn ch.rows (mkJoin st.kh (AtomsSnoc (AtomsSnoc AtomsNil (AtomLet ch.head (MkLetIx 0 Refl))) (AtomRel st.table))
                                    eqs (substProj (SubstThin (Keep (Drop ThinId))) st.keyProj) SetHead))]
          _ => refuseAt st.at (NotImplemented MaintainKeyUnread)
    -- a read naming some key columns: when the change only takes rows from the arm, seek the stored rows equal to the
    -- change's at those columns (falling back to `armLeaveReach` when a PK-only DELETE omits a named non-PK column);
    -- when positive rows arrive, evaluate the arm with `ch.rows` plugged in (`armArrivals`); when a negative read loses
    -- rows, run `armTestReach`; when a positive update preserves the named columns, combine both
    byKey ch (PartlyKeyed sign arm named) =
      if any (\(_, c) => any (\n => elem n (setsOf ch.go)) (cellCols c)) named
        then refuseAt st.at (NotImplemented MaintainKeyUnread)
      else if onlyTakes sign ch.go then
        case filterMapLookup (heldAt ch) named of
          eqs@(_ :: _) =>
            Done [KeysReach (probeOn ch.rows (mkJoin st.kh (AtomsSnoc (AtomsSnoc AtomsNil (AtomLet ch.head (MkLetIx 0 Refl))) (AtomRel st.table))
                                    eqs (substProj (SubstThin (Keep (Drop ThinId))) st.keyProj) SetHead))]
          [] => case (sign, ch.go) of
            (Positively, Leave) => armLeaveReach arm ch
            (Negatively, Arrive) => armTestReach arm ch
            _ => refuseAt st.at (NotImplemented MaintainKeyUnread)
      else case (sign, ch.go) of
        (Positively, Arrive) => armArrivals arm ch
        (Negatively, Leave) => armTestReach arm ch
        (Positively, SetTo _) =>
          case everyFound (heldAt ch) named of
            Missing => refuseAt st.at (NotImplemented MaintainKeyUnread)
            Found eqs =>
              let taken = KeysReach (probeOn ch.rows (mkJoin st.kh (AtomsSnoc (AtomsSnoc AtomsNil (AtomLet ch.head (MkLetIx 0 Refl))) (AtomRel st.table))
                                      eqs (substProj (SubstThin (Keep (Drop ThinId))) st.keyProj) SetHead)) in
              mapOutcome (taken ::) (armArrivals arm ch)
        _ => refuseAt st.at (NotImplemented MaintainKeyUnread)
    -- a test binding its tested columns to constants (den's pause target): it reaches its arm's rows wherever a changed
    -- row holds those constants, the rows of the arm's group (armGroup), which its call locks whole. A change that only
    -- takes rows from the arm (an insert into an antijoin's inner side) reaches the stored rows of the group (a seek of
    -- the table by its constant columns: Ready's (kind, …)); any other (a delete from the inner side) reaches the arm
    -- read again under the changed rows' constants, exactly the rows the definition may now hold. An update writing one
    -- of those columns (its rows hold only its new value) and an arm in no group (its rows no seek bounds) are refused.
    byKey ch (ArmHeld sign arm held) =
      if any (\(n, _, _) => elem n (setsOf ch.go)) (forget held) then refuseAt st.at (NotImplemented MaintainKeyUnread)
      else case indexList arm st.arms of
        Missing => refuseAt st.at (NotImplemented MaintainKeyUnread)
        Found a => case armGroup st.hd a of
          [] => refuseAt st.at (NotImplemented MaintainKeyUnread)
          g@(x :: xs) => case indexWhere (\h => h == (x ::: xs)) st.groups of
            Missing => Internal (MkIce InPlanCatalogue (Missed (LookupMember MKey (SubjectRelation st.rel))))
            Found group => mapOutcome (\r => [GroupReach group r]) (if onlyTakes sign ch.go then takes g else refills a)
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

||| How a call of a stored relation's maintenance locks what it reaches: each key, under a shared lock of each of the
||| relation's groups; or whole groups (their places among the relation's groups), each exclusive, no key locked.
public export
data CallScope = ByKeys | ByGroups (List1 Nat)

||| A write's call of a stored relation's maintenance made ready: the keys one of its changes reaches, how its call locks
||| them, and their term's demands.
public export
record CallReady {0 r : Roster} (0 s : CheckedSchema) where
  constructor MkCallReady
  relation : QualName
  keys : Heading r
  scope : CallScope
  reached : WriteTerm {r} s keys

||| A write's call of a stored relation's maintenance scheduled right after stratum `afterStratum` (so any
||| later stratum reading that stored relation sees the freshly maintained rows before its split fills run).
public export
record StratumCall {0 r : Roster} (0 s : CheckedSchema) where
  constructor MkStratumCall
  afterStratum : Nat
  call : CallReady {r} s

callDemands : List (CallReady {r} cs) -> List (SeekDemand cs) -> List (SeekDemand cs)
callDemands [] ws = ws
callDemands (c :: cs') ws = c.reached.demands ++ callDemands cs' ws

||| A maintenance function's statement parameters: the reached keys' arrays, the groups it reaches whole, then the
||| captured rows' (each captured attribute's removed array, then its added one, in `captured`'s order: the function's
||| locals).
maintenanceParams : (kh : Heading r) -> (captured : List (Attribute r)) -> List (StmtParam r)
maintenanceParams kh captured =
  map (ColumnOf ReachedKeys) (attributes kh)
    ++ map (ColumnOf WholeGroupRows) (attributes wholeHeading)
    ++ concatMap (\a => [ColumnOf RemovedCaptured a, ColumnOf AddedCaptured a]) captured

-- The reached keys of one relation, each once: none, one term, or the union of several read once.
unionReached : (kh : Heading r) -> List (Rel {r} [] [] kh) -> List (Rel {r} [] [] kh)
unionReached _ [] = []
unionReached _ [t] = [t]
unionReached kh (a :: b :: rest) =
  [mkLet (mkFacetUnion a b rest) (mkJoin kh (AtomsSnoc AtomsNil (AtomLet kh (MkLetIx 0 Refl))) [] (identityProj {ctx = []} kh) SetHead)]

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
public export
record MaintenanceReady {0 r : Roster} (0 s : CheckedSchema) where
  constructor MkMaintenanceReady
  relation : QualName
  at : JsonPath
  keys : Heading r
  kernels : List (KernelReady {r} s)
  cascades : List (CallReady {r} s)
  groups : List (List1 (Nat, ScalarTy r, Literal))
  stored : Heading r
  hooks : List RowHook

||| A stored relation's maintenance (Analysis.Storage.Decide's keyed kernel) over any reached keys, the rows of its
||| parameter `reached`: DeleteRemoved (the reached keys whose definition rows are none: the reached keys antijoined
||| with the definition bound by each, Logical.Definitions.restrictTo pushing the key's equality into every region
||| projecting it), and each arm's rows at the reached keys (storedAtKeys, its relations sought by them) for
||| UpdateChanged (each arm's rows over the stored row of their key, where they differ; none where the key is the whole
||| heading) and InsertAdded (each arm's rows whose key the table does not hold). Whatever keys it is given it sets the
||| table's rows at them to the definition's there, so it is idempotent: a direct caller can make it write nothing the
||| definition does not say.
maintenanceReady : Dependencies -> (ls : LogicalSet) -> List (CallReady {r = SetRoster ls} (schemaOf ls)) -> StoredRel ls
                -> Outcome (MaintenanceReady {r = SetRoster ls} (schemaOf ls))
maintenanceReady deps ls cascades st =
  let path = MkDeclPath DeclRelation st.rel
      MkNonEmpty k ks = primaryKey (schemaOf ls) st.decl
      target = MkKeyTarget st.decl k ks path st.at
      reached = mkJoin st.kh (AtomsSnoc AtomsNil (AtomRows (RowsOfParam reachedParam.text) st.kh)) [] (identityProj {ctx = []} st.kh) BagHead in
  case testedOf reached of
    Found a =>
      andThen (gatherAll (\arm => case storedAtKeys st.hd st.kh a arm of
                                    Found n => Done n
                                    Missing => refuseAt st.at (NotImplemented MaintainArmShape)) st.arms) $ \rows =>
      andThen (case restrictToByName {h = st.hd} st.kh (MkRowIx 0 Refl) (thinRel (Drop ThinId) st.body) of
                 Found bound => let t = asRows st.kh (mkDJoin DAnti reached bound AntiOut) in
                                mapOutcome (\ds => [RemovedReady st.rel target st.kh st.key t ds]) (demands path t)
                 Missing => refuseAt st.at (NotImplemented MaintainArmShape)) $ \removes =>
      andThen (case st.others of
                 Found os => gatherAll (\n => let t = asRows st.hd (rowsOf n) in mapOutcome (ChangedReady st.rel target st.hd st.key os t) (demands path t)) rows
                 Missing => Done []) $ \changes =>
      andThen (gatherAll (\n => case unheldRows st.hd st.table st.keys n of
                                Found t => mapOutcome (AddedReady st.rel st.hd (case st.rep of { Multiplicity => SkipConflict; _ => RefuseConflict }) t) (demands path t)
                                Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MKey (SubjectRelation st.rel)))) rows) $ \adds =>
      Done (MkMaintenanceReady st.rel st.at st.kh (removes ++ changes ++ adds) cascades st.groups st.hd st.hooks)
    _ => Internal (MkIce InPlanCatalogue (PastItsEnd MKey (SubjectRelation st.rel)))
  where
    demands : DeclPath -> Rel {r = SetRoster ls} [] [] h -> Outcome (List (SeekDemand (schemaOf ls)))
    demands path t = demandsOfRel (schemaOf ls) deps noScans path st.at t

||| The keyed or multiplicity stored relations some write maintains (Analysis.Storage.StoragePlan's maintenance), each
||| once, at its node.
maintainedRelations : StoragePlan -> List (QualName, JsonPath, MultiplicityRep)
maintainedRelations sp = nubBy (\a, b => fst a == fst b) (concatMap (\(_, plan) => concatMap keyed plan) sp.maintenance)
  where
    keyed : MaintenanceAction -> List (QualName, JsonPath, MultiplicityRep)
    keyed (Maintain rel at Keyed _) = [(rel, at, Keyed)]
    keyed (Maintain rel at Multiplicity _) = [(rel, at, Multiplicity)]
    keyed _ = []

||| A write's maintenance made ready (Analysis.Storage.maintenanceOf, in its order, dependencies first): for each keyed
||| or multiplicity stored relation it changes, a call of the relation's maintenance with the keys each stratum segment's
||| changes reach, scheduled after stratum `k` whenever stratum `k + 1` reads the stored relation (or its dependents)
||| and after the final stratum for any remaining changes. A group-counted aggregate's kernel and a denial constraint's
||| delta check are refused at their node.
callsReady : Dependencies -> (ls : LogicalSet) -> OptFacts (SetRoster ls) -> StoragePlan -> (WriteIR (SetRoster ls))
          -> List (ChangeReady {r = SetRoster ls} (schemaOf ls)) -> Outcome (List (StratumCall {r = SetRoster ls} (schemaOf ls)))
callsReady deps ls facts sp w changes =
  mapOutcome orderByStratum (mapOutcome flatten (gatherAll action (maintenanceOf sp w.path)))
  where
    splitByStrata : Nat -> List (Stratum (SetRoster ls) w.letEnv) -> List (ChangeReady {r = SetRoster ls} (schemaOf ls))
                 -> List (Nat, List (ChangeReady {r = SetRoster ls} (schemaOf ls)))
    splitByStrata _ [] _ = []
    splitByStrata k (st :: rest) xs =
      let n = length (stratumChanges st) in
      (k, take n xs) :: splitByStrata (S k) rest (drop n xs)

    strataNums : Nat -> List (Stratum (SetRoster ls) w.letEnv) -> List Nat
    strataNums _ [] = []
    strataNums k (_ :: rest) = k :: strataNums (S k) rest

    readsPerStratum : List (List QualName)
    readsPerStratum = stratumReads (definitionsOf ls) w

    byStratum : List (Nat, List (ChangeReady {r = SetRoster ls} (schemaOf ls)))
    byStratum = splitByStrata Z w.strata changes

    orderByStratum : List (StratumCall {r = SetRoster ls} (schemaOf ls)) -> List (StratumCall {r = SetRoster ls} (schemaOf ls))
    orderByStratum xs = concatMap (\k => filter (\sc => sc.afterStratum == k) xs) (strataNums Z w.strata)

    segmentCalls : StoredRel ls -> (Nat, List (ChangeReady {r = SetRoster ls} (schemaOf ls))) -> Outcome (List (StratumCall {r = SetRoster ls} (schemaOf ls)))
    segmentCalls st (afterK, segChanges) =
      andThen (mapOutcome flatten (gatherAll (\c => reachedKeys ls st (changedRows c)) segChanges)) $ \reached =>
      mapOutcome (map (MkStratumCall afterK)) (callsOf st reached (writeTerm (schemaOf ls) facts deps noScans w.path w.at))

    calls : StoredRel ls -> Outcome (List (StratumCall {r = SetRoster ls} (schemaOf ls)))
    -- one call a relation per flush segment, over every key that segment's changes reach, each once
    calls st = mapOutcome flatten (gatherAll (segmentCalls st) (maintenanceSegments readsPerStratum st.rel byStratum))

    action : MaintenanceAction -> Outcome (List (StratumCall {r = SetRoster ls} (schemaOf ls)))
    action (Maintain rel at Keyed _) = andThen (storedRel ls rel at Keyed) calls
    action (Maintain rel at Multiplicity _) = andThen (storedRel ls rel at Multiplicity) calls
    action (Maintain _ at GroupCount _) = refuseAt at (NotImplemented MaintainCountedRelation)
    action (CheckDenial _ at _ _) = refuseAt at (NotImplemented MaintainDenialCheck)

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
      callsOf d reached (writeTerm (schemaOf ls) facts deps noScans (MkDeclPath DeclRelation st.rel) st.at)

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


-- ---------------------------------------------------------------------------------------------------------------
-- A load's commit-time probes, as Lower.LoadLaws judges them over its stages

||| A sequence of base-table atoms over correlation context `cenv`, producing row context `out` (most-recently added
||| atom at row 0, matching `Logical.Rel.Atoms`).
public export
data BaseAtoms : (0 r : Roster) -> (cenv : List (Heading r)) -> (out : List (Heading r)) -> Type where
  BaseNil : BaseAtoms r cenv cenv
  BaseSnoc : BaseAtoms r cenv mid -> (base : QualName) -> (hd : Heading r) -> BaseAtoms r cenv (hd :: mid)

export
baseAtomsThin : BaseAtoms r cenv out -> Thin {r} cenv out
baseAtomsThin BaseNil = ThinId
baseAtomsThin (BaseSnoc rest _ _) = Drop (baseAtomsThin rest)

export
baseAtomsCount : BaseAtoms r cenv out -> Nat
baseAtomsCount BaseNil = Z
baseAtomsCount (BaseSnoc rest _ _) = S (baseAtomsCount rest)

||| One negative existence test (antijoin `NOT EXISTS (...)`) attached to a `LoadArm` whose row context is `outer`:
||| one or more base-table atoms (`atoms`, at least one) correlated with `outer`, filtered by `sel`.
public export
data LoadAnti : (0 r : Roster) -> (outer : List (Heading r)) -> Type where
  MkLoadAnti : {0 inner : List (Heading r)}
            -> (atoms : BaseAtoms r outer inner)
            -> (sel : List (Expr {r} inner TyBool))
            -> LoadAnti r outer

||| One conjunctive arm of a relation's rows (heading `h`) as `Lower.LoadLaws` judges it over a load's stages:
||| - `SingleArm`: one base table `base` filtered by `keep` and projected by `cols` (a table's own rows, or a
|||   single-table derived arm without antijoins — preserves the single-table fast path);
||| - `MultiArm`: one or more base tables (`atoms`, at least one: either 2+ base tables or 1+ base tables under
|||   antijoin tests `antis`) filtered by `keep` and projected by `cols`.
public export
data LoadArm : {0 r : Roster} -> (h : Heading r) -> Type where
  SingleArm : (base : QualName) -> (baseHeading : Heading r)
           -> (keep : List (Expr {r} [baseHeading] TyBool))
           -> (cols : Proj {r} [baseHeading] (attributes h))
           -> LoadArm {r} h
  MultiArm : {0 out : List (Heading r)}
          -> (atoms : BaseAtoms r [] out)
          -> (keep : List (Expr {r} out TyBool))
          -> (antis : List (LoadAnti r out))
          -> (cols : Proj {r} out (attributes h))
          -> LoadArm {r} h

record ThinnedBase (0 r : Roster) (c' : List (Heading r)) (out : List (Heading r)) where
  constructor MkThinnedBase
  {0 out' : List (Heading r)}
  atoms : BaseAtoms r c' out'
  thin : Thin {r} out out'

thinBaseAtoms : Thin {r} c c' -> BaseAtoms r c out -> ThinnedBase r c' out
thinBaseAtoms t BaseNil = MkThinnedBase BaseNil t
thinBaseAtoms t (BaseSnoc rest q hd) = case thinBaseAtoms t rest of
  MkThinnedBase rest' tl => MkThinnedBase (BaseSnoc rest' q hd) (Keep tl)

record SubstBase (0 r : Roster) (c' : List (Heading r)) (out : List (Heading r)) where
  constructor MkSubstBase
  {0 out' : List (Heading r)}
  atoms : BaseAtoms r c' out'
  sub : Subst {r} out out'

substBaseAtoms : Subst {r} c c' -> BaseAtoms r c out -> SubstBase r c' out
substBaseAtoms s BaseNil = MkSubstBase BaseNil s
substBaseAtoms s (BaseSnoc rest q hd) = case substBaseAtoms s rest of
  MkSubstBase rest' sl => MkSubstBase (BaseSnoc rest' q hd) (SubstKeep sl)

appendBaseAtoms : BaseAtoms r cenv mid -> BaseAtoms r mid out -> BaseAtoms r cenv out
appendBaseAtoms xs BaseNil = xs
appendBaseAtoms xs (BaseSnoc ys q hd) = BaseSnoc (appendBaseAtoms xs ys) q hd

thinLoadAnti : Thin {r} outer outer' -> LoadAnti r outer -> LoadAnti r outer'
thinLoadAnti t (MkLoadAnti atoms sel) = case thinBaseAtoms t atoms of
  MkThinnedBase atoms' tl => MkLoadAnti atoms' (map (thinExpr tl) sel)

substLoadAnti : Subst {r} outer outer' -> LoadAnti r outer -> LoadAnti r outer'
substLoadAnti s (MkLoadAnti atoms sel) = case substBaseAtoms s atoms of
  MkSubstBase atoms' sl => MkLoadAnti atoms' (map (substExpr sl) sel)

record ConjArm (0 r : Roster) (cenv : List (Heading r)) (h : Heading r) where
  constructor MkConjArm
  {0 out : List (Heading r)}
  atoms : BaseAtoms r cenv out
  sel : List (Expr {r} out TyBool)
  antis : List (LoadAnti r out)
  cols : Proj {r} out (attributes h)

thinConjArm : Thin {r} c c' -> ConjArm r c h -> ConjArm r c' h
thinConjArm t (MkConjArm atoms sel antis cols) = case thinBaseAtoms t atoms of
  MkThinnedBase atoms' tl => MkConjArm atoms' (map (thinExpr tl) sel) (map (thinLoadAnti tl) antis) (thinProj tl cols)

data LetArms : (0 r : Roster) -> (renv : List (Heading r)) -> (cenv : List (Heading r)) -> Type where
  LetArmsNil : LetArms r [] cenv
  LetArmsCons : List (ConjArm r cenv l) -> LetArms r renv cenv -> LetArms r (l :: renv) cenv

lookupLetArms : LetArms r renv cenv -> LetIx {r} renv h -> List (ConjArm r cenv h)
lookupLetArms (LetArmsCons xs _) (MkLetIx Z Refl) = xs
lookupLetArms (LetArmsCons _ rest) (MkLetIx (S k) prf) = lookupLetArms rest (MkLetIx k prf)
lookupLetArms LetArmsNil (MkLetIx Z prf) impossible
lookupLetArms LetArmsNil (MkLetIx (S _) prf) impossible

thinLetArms : Thin {r} c c' -> LetArms r renv c -> LetArms r renv c'
thinLetArms _ LetArmsNil = LetArmsNil
thinLetArms t (LetArmsCons xs rest) = LetArmsCons (map (thinConjArm t) xs) (thinLetArms t rest)

record ExpandedAtoms (0 r : Roster) (cenv : List (Heading r)) (out : List (Heading r)) where
  constructor MkExpandedAtoms
  {0 newOut : List (Heading r)}
  atoms : BaseAtoms r cenv newOut
  sel : List (Expr {r} newOut TyBool)
  antis : List (LoadAnti r newOut)
  sub : InlineSub {r} out newOut

nilThinOf : (xs : List (Heading r)) -> Thin {r} [] xs
nilThinOf [] = ThinId
nilThinOf (_ :: xs) = Drop (nilThinOf xs)

graftConjArm : {0 cenv, mid : List (Heading r)} -> {0 hd : Heading r}
            -> ExpandedAtoms r cenv mid -> ConjArm r cenv hd -> ExpandedAtoms r cenv (hd :: mid)
graftConjArm (MkExpandedAtoms ra rsel rantis rsub) (MkConjArm ba bsel bantis bcols) =
  let MkThinnedBase ba' thB = thinBaseAtoms (baseAtomsThin ra) ba
      newAtoms = appendBaseAtoms ra ba'
      fromR = baseAtomsThin ba' in
  MkExpandedAtoms newAtoms
    (map (thinExpr fromR) rsel ++ map (thinExpr thB) bsel)
    (map (thinLoadAnti fromR) rantis ++ map (thinLoadAnti thB) bantis)
    (ISRow (thinProj thB bcols) (thinInlineSub fromR rsub))

mutual
  extractArms : {0 r : Roster} -> {renv, cenv : List (Heading r)} -> {0 h : Heading r} -> Nat -> Definitions r -> LetArms r renv cenv -> Rel {r} renv cenv h
             -> Lookup (List (ConjArm r cenv h))
  extractArms fuel d lenv (Join {out} hd atoms sel proj _ _) =
    mapLookup (map finish) (extractJoinAtoms fuel d lenv atoms)
    where
      finish : ExpandedAtoms r cenv out -> ConjArm r cenv hd
      finish (MkExpandedAtoms ba extraSel extraAntis isub) =
        let s = inlineToSubst isub in
        MkConjArm ba (extraSel ++ map (substExpr s) sel) extraAntis (substProj s proj)
  extractArms fuel d lenv (FacetUnion a b rest _) =
    case (extractArms fuel d lenv a, extractArms fuel d lenv b, extractArmsList fuel d lenv rest) of
      (Found as, Found bs, Found rs) => Found (as ++ bs ++ rs)
      _ => Missing
  extractArms fuel d lenv (Let bound body _) = case headingOfRel bound of
    MkHeadingOf _ => case extractArms fuel d lenv bound of
      Found boundArms => extractArms fuel d (LetArmsCons boundArms lenv) body
      Missing => Missing
  extractArms fuel d lenv (DJoin {l} {rh} DSemi left right SemiOut _) = case headingOfRel left of
    MkHeadingOf _ => case (extractArms fuel d lenv left, extractArms fuel d (thinLetArms (Drop ThinId) lenv) right) of
      (Found lArms, Found rArms) => Found (concatMap (\la => map (joinSemi la) rArms) lArms)
      _ => Missing
    where
      joinSemi : ConjArm r cenv l -> ConjArm r (l :: cenv) rh -> ConjArm r cenv l
      joinSemi (MkConjArm la ls lantis lcols) (MkConjArm ra rs rantis _) =
        let s0 = SubstRow lcols (SubstThin (baseAtomsThin la))
            MkSubstBase ra' sl = substBaseAtoms s0 ra
            fromL = baseAtomsThin ra' in
        MkConjArm (appendBaseAtoms la ra')
          (map (thinExpr fromL) ls ++ map (substExpr sl) rs)
          (map (thinLoadAnti fromL) lantis ++ map (substLoadAnti sl) rantis)
          (thinProj fromL lcols)
  extractArms fuel d lenv (DJoin {l} {rh} DAnti left right AntiOut _) = case headingOfRel left of
    MkHeadingOf _ => case (extractArms fuel d lenv left, extractArms fuel d (thinLetArms (Drop ThinId) lenv) right) of
      (Found lArms, Found rArms) =>
        if all positiveNonEmpty rArms
          then Found (map (\la => addAntis la rArms) lArms)
          else Missing
      _ => Missing
    where
      positiveNonEmpty : ConjArm r (l :: cenv) rh -> Bool
      positiveNonEmpty (MkConjArm (BaseSnoc _ _ _) _ [] _) = True
      positiveNonEmpty _ = False
      toAnti : {0 lOut : List (Heading r)} -> BaseAtoms r cenv lOut -> Proj {r} lOut (attributes l) -> ConjArm r (l :: cenv) rh -> LoadAnti r lOut
      toAnti la lcols (MkConjArm ra rs _ _) =
        let s0 = SubstRow lcols (SubstThin (baseAtomsThin la))
            MkSubstBase ra' sl = substBaseAtoms s0 ra in
        MkLoadAnti ra' (map (substExpr sl) rs)
      addAntis : ConjArm r cenv l -> List (ConjArm r (l :: cenv) rh) -> ConjArm r cenv l
      addAntis (MkConjArm la ls lantis lcols) rArms =
        MkConjArm la ls (lantis ++ map (toAnti la lcols) rArms) lcols
  extractArms _ _ _ _ = Missing

  extractArmsList : {0 r : Roster} -> {renv, cenv : List (Heading r)} -> {0 h : Heading r} -> Nat -> Definitions r -> LetArms r renv cenv -> List (Rel {r} renv cenv h)
                 -> Lookup (List (ConjArm r cenv h))
  extractArmsList _ _ _ [] = Found []
  extractArmsList fuel d lenv (x :: xs) = case (extractArms fuel d lenv x, extractArmsList fuel d lenv xs) of
    (Found a, Found as) => Found (a ++ as)
    _ => Missing

  extractJoinAtoms : {0 r : Roster} -> {renv, cenv : List (Heading r)} -> {0 out : List (Heading r)} -> Nat -> Definitions r -> LetArms r renv cenv -> Atoms {r} renv cenv out
                  -> Lookup (List (ExpandedAtoms r cenv out))
  extractJoinAtoms _ _ _ AtomsNil = Found [MkExpandedAtoms BaseNil [] [] (ISThin ThinId)]
  extractJoinAtoms fuel d lenv (AtomsSnoc rest a) = case extractJoinAtoms fuel d lenv rest of
    Missing => Missing
    Found prefixes => case a of
      AtomRel (MkRelRef q th _ _) => Found (map (addRel q th) prefixes)
      AtomLet _ ix =>
        let arms = lookupLetArms lenv ix in
        Found (concatMap (\pre => map (graftConjArm pre) arms) prefixes)
      AtomDerived (MkDerivedRef q dh _) => case fuel of
        Z => Missing
        S f => case lookupMap q d of
          Found def => case decEq def.defHeading dh of
            Yes Refl => case extractArms f d LetArmsNil def.defBody of
              Found arms =>
                let lifted = map (thinConjArm (nilThinOf cenv)) arms in
                Found (concatMap (\pre => map (graftConjArm pre) lifted) prefixes)
              Missing => Missing
            No _ => Missing
          Missing => Missing
      _ => Missing
    where
      addRel : {0 mid : List (Heading r)} -> QualName -> (th : Heading r) -> ExpandedAtoms r cenv mid -> ExpandedAtoms r cenv (th :: mid)
      addRel q th (MkExpandedAtoms ba sel antis isub) =
        MkExpandedAtoms (BaseSnoc ba q th)
          (map (thinExpr (Drop ThinId)) sel)
          (map (thinLoadAnti (Drop ThinId)) antis)
          (ISRow (identityProj th) (thinInlineSub (Drop ThinId) isub))
  extractJoinAtoms _ _ _ (AtomsBuiltin _ _ _) = Missing

loadArmsOf : {0 r : Roster} -> Definitions r -> (h : Heading r) -> Rel {r} [] [] h -> Lookup (List (LoadArm {r} h))
loadArmsOf d h body =
  let inlined = inlineDerivedJoins d body in
  case extractArms (S (mapSize d)) d LetArmsNil inlined of
    Missing => Missing
    Found arms => everyFound toLoadArm arms
  where
    toLoadArm : ConjArm r [] h -> Lookup (LoadArm {r} h)
    toLoadArm (MkConjArm (BaseSnoc BaseNil q bh) sel [] cols) = Found (SingleArm q bh sel cols)
    toLoadArm (MkConjArm atoms@(BaseSnoc _ _ _) sel antis cols) = Found (MultiArm atoms sel antis cols)
    toLoadArm (MkConjArm BaseNil _ _ _) = Missing

||| One commit-time probe of a load, read off the per-call write's own (commitProbesOf, in its order), over arms:
||| - an inclusion `child ⊆ parent` at its pairs: each arriving child row (an arm of the child over a relation the load
|||   inserts into) no parent row holds (an arm of the parent: a table's rows, or a staged row), named by the child's
|||   key;
||| - a probed tuple constraint over a derived relation (or a denial constraint): each arriving row it rejects, named by
|||   the relation's key (or the denial's violation heading);
||| - a derived relation's probed key: each arriving row another row of the relation agrees with on the key and differs
|||   from at `others`, named by the key.
||| Which touched rows trigger an accumulator-aware commit-time load probe (`ProbeAccRejects`):
||| - `TriggerDirectOnly`: rows of a directly-inserted base relation (`DenialProbe`/`DerivedTupleProbe RowsArrive`),
|||   evaluated with exact post-advance accumulator values;
||| - `TriggerAdvancedOnly`: owner rows advanced by staged family member inserts (`DenialProbe`/`DerivedTupleProbe
|||   RowsGainedOtherwise` from accumulator advances);
||| - `TriggerBoth`: both directly-inserted owners and member-advanced owners (`AccumulatedTupleProbe`).
public export
data AccTrigger = TriggerDirectOnly | TriggerAdvancedOnly | TriggerBoth

public export
Eq AccTrigger where
  TriggerDirectOnly == TriggerDirectOnly = True
  TriggerAdvancedOnly == TriggerAdvancedOnly = True
  TriggerBoth == TriggerBoth = True
  _ == _ = False

public export
data LoadProbe : (0 r : Roster) -> Type where
  ProbeIncludes : (ref : ConstraintRef) -> (ch : Heading r) -> (child : List1 (LoadArm {r} ch)) -> (childKey : NonEmpty Nat)
               -> (ph : Heading r) -> (parent : List1 (LoadArm {r} ph)) -> (pairs : NonEmpty ProbePair) -> LoadProbe r
  ProbeRejects : (ref : ConstraintRef) -> (dh : Heading r) -> (arms : List1 (LoadArm {r} dh)) -> (key : NonEmpty Nat)
              -> (rejects : Expr {r} [dh] TyBool) -> LoadProbe r
  ProbeAccRejects : (ref : ConstraintRef) -> (dh : Heading r) -> (arms : List1 (LoadArm {r} dh)) -> (key : NonEmpty Nat)
                 -> (rejects : Expr {r} [dh] TyBool) -> (trigger : AccTrigger) -> LoadProbe r
  ProbeKeyHeld : (ref : ConstraintRef) -> (dh : Heading r) -> (arms : List1 (LoadArm {r} dh)) -> (key : NonEmpty Nat)
              -> (others : List Nat) -> LoadProbe r

||| A load's commit-time probes, in the order the per-call write runs them (commitProbesOf over the same checks; a load
||| founds no write-once key, so none is proved empty by a founding), each
||| over the arms the per-call probe tests: a table side its own rows (its selection kept), a derived side or denial
||| constraint its conjunctive base-table arms (with joins, semijoins and non-nested antijoins, `loadArmsOf`), and
||| accumulator-aware probes (`ProbeAccRejects`) for `AccumulatedTupleProbe` and `DenialProbe`/`DerivedTupleProbe` over
||| counted/folded owner accumulators. What a load does not judge here (a selected derived side, an aggregating/recursive
||| arm, a probe of leavers or of non-accumulator rows gained otherwise) is refused NotImplemented (LoadWrite) at the
||| program's node. A probe of relations no insert over a relation input touches (`staged`, those inserts' relations; a
||| derived relation touched through any relation its definition reads; an owner touched through any member relation of
||| a family it owns) is the write function's alone, which runs it at commit as a call's: a load writes those relations
||| once (Plan.Catalogue's OnceALoad), and a violation fails the whole load as it fails a call.
export
loadProbesOf : (ls : LogicalSet) -> (staged : List QualName) -> List (SetWiseCheck (schemaOf ls)) -> WriteIR (SetRoster ls) -> Outcome (List (LoadProbe (SetRoster ls)))
loadProbesOf ls staged checks w = mapOutcome concat (gatherAll oneOf (commitProbesOf (definitionsOf ls) checks (denialsIR ls) [] w))
  where
    0 R : Roster
    R = SetRoster ls

    refused : Outcome a
    refused = refuseAt w.at (NotImplemented LoadWrite)

    -- a side's arms: a table's own rows under its selection, or a derived relation's definition's arms (a selection on
    -- a derived side is refused, as the per-call probe refuses it)
    sideArms : QualName -> (h : Heading R) -> List (Expr {r = R} [h] TyBool) -> Outcome (List1 (LoadArm {r = R} h))
    sideArms q h sel = case lookupMap q (definitionsOf ls) of
      Missing => Done (SingleArm q h sel (identityProj {ctx = []} h) ::: [])
      Found _ => case sel of
        (_ :: _) => refused
        [] => andThen (definitionAt (definitionsOf ls) q h) $ \body => case loadArmsOf (definitionsOf ls) h body of
          Found (a :: as) => Done (a ::: as)
          _ => refused

    -- Whether `body` reads at least one accumulated column (or computed column reading one) of any base relation.
    bodyReadsAccumulated : {0 h : Heading R} -> Rel {r = R} [] [] h -> Bool
    bodyReadsAccumulated body =
      let dem = transitiveTableDemands (definitionsOf ls) allSetDemand body
          rels = nub (map fst (readsOf (definitionsOf ls) body)) in
      any (\q => case relationNamed (schemaOf ls) q of
            Found rg =>
              let accs = accumulatedColumnsOf (schemaOf ls) rg in
              not (isNil accs) && demandsTouchColumns dem q accs
            Missing => False) rels

    -- Whether a `RowsGainedOtherwise` probe over `body` is strictly due to accumulator advances on positively-read
    -- owners (every change in `w` is an insert refusing conflicts, `body` has no opaque reads, and no negatively-read
    -- relation has an advanced column read by `body`).
    onlyAccumulatorAdvanceGain : {0 h : Heading R} -> Rel {r = R} [] [] h -> Bool
    onlyAccumulatorAdvanceGain body =
      let d = definitionsOf ls
          reads = readsOf d body
          dem = transitiveTableDemands d allSetDemand body
          advMap = advancedOwnerColumns (schemaOf ls)
          allInsertOnly = all (\ch => case ch.op of { InsertOp _ => True; _ => False }) (writeChanges w)
          advancedOwners = nub (concatMap (\ch =>
            if movesMembersOp ch.op
              then concatMap (\(o, cols) => if demandsTouchColumns dem o (neToList cols) then [o] else [])
                             (entriesAt (relRefName ch.target) advMap)
              else []) (writeChanges w))
          noOpaqueOrNegAdv = all (\(q, how) => case how of
            ReadsPositively => True
            ReadsNegatively => not (elem q advancedOwners)
            ReadsOpaquely => False) reads
      in allInsertOnly && not (isNil advancedOwners) && noOpaqueOrNegAdv

    -- Deduplicated implicit read guards for non-plain inclusion projections (`AsPredecessor` > 0, `AsSumField` arm-tag
    -- equality), omitting any guard already present in the explicit side selection.
    sideReadGuards : (h : Heading R) -> List (Nat, SideRead) -> List (Expr {r = R} [h] TyBool)
                  -> Outcome (List (Expr {r = R} [h] TyBool))
    sideReadGuards h reads existing =
      case everyFound mkGuard (dedupReads [] reads) of
        Found gs => Done (filter (\g => not (any (exprEq g) existing)) gs)
        Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn WholeInstallation))
      where
        baseOf : BaseOf R
        baseOf = refinementBase (schemaOf ls)

        sameRead : (Nat, SideRead) -> (Nat, SideRead) -> Bool
        sameRead (p1, AsPredecessor) (p2, AsPredecessor) = p1 == p2
        sameRead (p1, AsSumField t1 _) (p2, AsSumField t2 _) = andB (p1 == p2) (t1 == t2)
        sameRead _ _ = False

        dedupReads : List (Nat, SideRead) -> List (Nat, SideRead) -> List (Nat, SideRead)
        dedupReads acc [] = reverse acc
        dedupReads acc ((_, AsValue) :: rs) = dedupReads acc rs
        dedupReads acc (r :: rs) =
          if any (sameRead r) acc then dedupReads acc rs else dedupReads (r :: acc) rs

        mkGuard : (Nat, SideRead) -> Lookup (Expr {r = R} [h] TyBool)
        mkGuard (pos, sr) = case (sr, lookupColAt h pos) of
          (AsPredecessor, ColFound t cc) => case predBase baseOf (MkAnyExpr t (ECol (MkRowIx 0 Refl) cc)) of
            Found (bt ** c) => case applyFn (FnCompare CmpGt bt) [MkAnyExpr bt c, MkAnyExpr bt (ELit bt (LitInteger 0))] of
              Found gt => case asTyped TyBool gt of
                IsTyped b => Found b
                NotTyped _ => Missing
              Missing => Missing
            Missing => Missing
          (AsSumField tg _, ColFound _ cc) => sumTagGuard (schemaOf ls) (ECol (MkRowIx 0 Refl) cc) tg
          _ => Missing

    -- an inclusion of child into parent: the arriving child rows sought in the parent's arms
    includes : SetWiseCheck (schemaOf ls) -> (ch : Heading R) -> (ph : Heading R) -> Outcome (LoadProbe R)
    includes k ch ph =
      let pps = probePairs k
          childReads = map (\pp => (pp.childAt, pp.childRead)) (neToList pps)
          parentReads = map (\pp => (pp.parentAt, pp.parentRead)) (neToList pps) in
      andThen (selectionsOf ls ch ph (declPath (envOf (schemaOf ls)) (checkPath k)) (checkLaw k) (sideReads (checkChildRows k)) (sideReads (checkParentRows k))) $ \(cs, ps) =>
      andThen (sideReadGuards ch childReads cs) $ \cgs =>
      andThen (sideReadGuards ph parentReads ps) $ \pgs =>
      andThen (sideArms (declName (envOf (schemaOf ls)) (checkChild k)) ch (cs ++ cgs)) $ \carms =>
      mapOutcome (\parms => ProbeIncludes (declaredRef (schemaOf ls) (checkPath k)) ch carms (keyPositions (schemaOf ls) (checkChild k)).neHead ph parms pps)
        (sideArms (declName (envOf (schemaOf ls)) (checkParent k)) ph (ps ++ pgs))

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
    one (DerivedLeavers _ _) = refused
    one (DerivedTupleProbe c RowsArrive _) =
      let q = declName (envOf (schemaOf ls)) (tupleCheckRelation c)
          ref = ConstraintDecl (declName (envOf (schemaOf ls)) (tupleCheckPath c)) in
      case lookupMap q (definitionsOf ls) of
        Found _ =>
          andThen (definitionAt (definitionsOf ls) q (heading (envOf (schemaOf ls)) (tupleCheckRelation c))) $ \body =>
          if bodyReadsAccumulated body
            then mapOutcome (\arms => ProbeAccRejects ref (heading (envOf (schemaOf ls)) (tupleCheckRelation c)) arms (keyPositions (schemaOf ls) (tupleCheckRelation c)).neHead (exprNot (tupleCheckPred (tupleCheckOf c))) TriggerDirectOnly)
                   (sideArms q (heading (envOf (schemaOf ls)) (tupleCheckRelation c)) [])
            else rejecting (tupleCheckRelation c) ref (tupleCheckOf c)
        Missing => rejecting (tupleCheckRelation c) ref (tupleCheckOf c)
    one (DerivedTupleProbe c RowsGainedOtherwise _) =
      let q = declName (envOf (schemaOf ls)) (tupleCheckRelation c)
          ref = ConstraintDecl (declName (envOf (schemaOf ls)) (tupleCheckPath c)) in
      case lookupMap q (definitionsOf ls) of
        Found _ =>
          andThen (definitionAt (definitionsOf ls) q (heading (envOf (schemaOf ls)) (tupleCheckRelation c))) $ \body =>
          if onlyAccumulatorAdvanceGain body
            then mapOutcome (\arms => ProbeAccRejects ref (heading (envOf (schemaOf ls)) (tupleCheckRelation c)) arms (keyPositions (schemaOf ls) (tupleCheckRelation c)).neHead (exprNot (tupleCheckPred (tupleCheckOf c))) TriggerAdvancedOnly)
                   (sideArms q (heading (envOf (schemaOf ls)) (tupleCheckRelation c)) [])
            else refused
        Missing => refused
    one (DenialProbe dc RowsArrive _) = case (loadArmsOf (definitionsOf ls) dc.denialHeading dc.denialBody, positionsOf dc.denialHeading) of
      (Found (a :: as), p0 :: ps) =>
        let ref = ConstraintDecl (declName (envOf (schemaOf ls)) dc.denialDecl) in
        if bodyReadsAccumulated dc.denialBody
          then Done (ProbeAccRejects ref dc.denialHeading (a ::: as) (MkNonEmpty p0 ps) (ELit TyBool (LitBool True)) TriggerDirectOnly)
          else Done (ProbeRejects ref dc.denialHeading (a ::: as) (MkNonEmpty p0 ps) (ELit TyBool (LitBool True)))
      _ => refused
    one (DenialProbe dc RowsGainedOtherwise _) =
      if onlyAccumulatorAdvanceGain dc.denialBody
        then case (loadArmsOf (definitionsOf ls) dc.denialHeading dc.denialBody, positionsOf dc.denialHeading) of
          (Found (a :: as), p0 :: ps) =>
            Done (ProbeAccRejects (ConstraintDecl (declName (envOf (schemaOf ls)) dc.denialDecl)) dc.denialHeading (a ::: as) (MkNonEmpty p0 ps) (ELit TyBool (LitBool True)) TriggerAdvancedOnly)
          _ => refused
        else refused
    one (AccumulatedTupleProbe c) =
      let ownerName = declName (envOf (schemaOf ls)) (accTupleRelation c)
          members = map fst (familiesOwnedBy (schemaOf ls) (accTupleRelation c))
          touched = ownerName :: members
          allInsertOnly = all (\ch => not (elem (relRefName ch.target) touched)
                                   || (case ch.op of { InsertOp _ => True; _ => False })) (writeChanges w) in
      if allInsertOnly
        then Done (ProbeAccRejects (ConstraintDecl (declName (envOf (schemaOf ls)) (accTuplePath c)))
                     (heading (envOf (schemaOf ls)) (accTupleRelation c))
                     (SingleArm ownerName (heading (envOf (schemaOf ls)) (accTupleRelation c)) [] (identityProj {ctx = []} (heading (envOf (schemaOf ls)) (accTupleRelation c))) ::: [])
                     (keyPositions (schemaOf ls) (accTupleRelation c)).neHead
                     (exprNot (tupleCheckPred (accTupleCheckOf c)))
                     TriggerBoth)
        else refused
    one (DerivedKeyProbe c RowsArrive _) = keyHeld c
    one (DerivedKeyProbe _ RowsGainedOtherwise _) = refused

    -- the relations a probed relation's rows come from: itself, and every base relation its definition reads
    involved : Decl (envOf (schemaOf ls)) KRelation -> List QualName
    involved rg =
      let q = declName (envOf (schemaOf ls)) rg in
      case lookupMap q (definitionsOf ls) of
        Missing => [q]
        Found _ => case definitionAt (definitionsOf ls) q (heading (envOf (schemaOf ls)) rg) of
          Done body => q :: map fst (readsOf (definitionsOf ls) body)
          _ => [q]

    withOwnedMembers : List QualName -> List QualName
    withOwnedMembers qs =
      nub (qs ++ concatMap (\q => case relationNamed (schemaOf ls) q of
        Found rg => map fst (familiesOwnedBy (schemaOf ls) rg)
        Missing => []) qs)

    probed : CommitProbe (schemaOf ls) -> List QualName
    probed (MkCommitProbe k _) = involved (checkChild k) ++ involved (checkParent k)
    probed (DerivedLeavers k _) = involved (checkChild k) ++ involved (checkParent k)
    probed (DerivedTupleProbe c _ _) = withOwnedMembers (involved (tupleCheckRelation c))
    probed (DenialProbe dc _ _) = withOwnedMembers (map fst (readsOf (definitionsOf ls) dc.denialBody))
    probed (AccumulatedTupleProbe c) =
      let rg = accTupleRelation c in
      declName (envOf (schemaOf ls)) rg :: map fst (familiesOwnedBy (schemaOf ls) rg)
    probed (DerivedKeyProbe c _ _) = involved (keyCheckRelation c)

    isImported : QualName -> Bool
    isImported q = case relationNamed (schemaOf ls) q of
      Found r => case definition (schemaOf ls) r of { ImportedFrom _ => True; _ => False }
      Missing => False

    oneOf : CommitProbe (schemaOf ls) -> Outcome (List (LoadProbe R))
    oneOf p =
      let ps = probed p in
      if any (\q => elem q staged) ps
        then if any isImported ps then refused else mapOutcome (\x => [x]) (one p)
        else Done []

-- A semijoin required of every submitted row holds exactly when its antijoin is empty.
-- Substitute away the predicate's one-row term, retaining every typed equality.
data GuardReady : {0 r : Roster} -> (0 s : CheckedSchema) -> Type where
  Unguarded : GuardReady {r} s
  MatchRequired : AC.RelRef -> Violation -> ProbeTerm {r} s -> GuardReady {r} s

decisionOf : Dependencies -> (cs : CheckedSchema) -> OptFacts (rosterOf (envOf cs)) -> (WriteIR (rosterOf (envOf cs))) -> Nat -> List (Change (rosterOf (envOf cs)) []) -> Outcome ((GuardReady {r = rosterOf (envOf cs)} cs), List (Change (rosterOf (envOf cs)) []))
decisionOf _ _ _ _ Z changes = Done (Unguarded, changes)
decisionOf deps cs facts w 1 [MkChange op th target ih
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
            mapOutcome (\query => (MatchRequired (AC.MkRelRef (relRefName ref)) v (MkProbeTerm kh query),
                                 [MkChange op th target ih input [] asg]))
                       (writeTerm cs facts deps noScans w.path w.at term)
decisionOf _ _ _ w _ _ = refuseAt w.at (NotImplemented SplitReadBeyondSemijoin)

-- A split change made ready: its index, its input's heading and the read of its stored rows.
record SplitReady {0 r : Roster} (0 s : CheckedSchema) where
  constructor MkSplitReady
  feeds : SplitFeeds
  read : (ProbeTerm {r} s)

-- A change written from stored rows (Analysis.Catalogue's split read, `split` each such change's split read's number):
-- its input read by its own statement, and the change itself fed by that read's rows, as a parameter-fed change is by its parameter's. Only an unguarded change is
-- split this way; a guarded parameter-fed one is the guard decision's (decisionOf).
splitChanges : Dependencies -> (cs : CheckedSchema) -> OptFacts (rosterOf (envOf cs)) -> (WriteIR (rosterOf (envOf cs))) -> (split : List (Nat, Nat)) -> List (Change (rosterOf (envOf cs)) [])
            -> Outcome (List (SplitReady {r = rosterOf (envOf cs)} cs), List (Change (rosterOf (envOf cs)) []))
splitChanges deps cs facts w split changes = go 0 changes
  where
    go : Nat -> List (Change (rosterOf (envOf cs)) []) -> Outcome (List (SplitReady {r = rosterOf (envOf cs)} cs), List (Change (rosterOf (envOf cs)) []))
    go _ [] = Done ([], [])
    go i (c@(MkChange op th target ih input guards asg) :: rest) = case lookupAssoc i split of
      Missing => mapOutcome (\(ss, cs') => (ss, c :: cs')) (go (S i) rest)
      Found n => case guards of
        (_ :: _) => refuseAt w.at (NotImplemented GuardedChangeFromStoredRows)
        [] =>
          let fed = mkJoin ih (AtomsSnoc AtomsNil (AtomRows (RowsOfParam (show (MkSplitRows n))) ih)) [] (identityProj {ctx = []} ih) BagHead in
          andThen (writeTerm cs facts deps noScans w.path w.at input) $ \query =>
          mapOutcome (\(ss, cs') => (MkSplitReady (FeedsChange i) (MkProbeTerm ih query) :: ss, MkChange op th target ih fed [] asg :: cs'))
            (go (S i) rest)

||| A write's read-back made ready: optimized as a read is (Opt.Passes.optimizeRead), its root, its demands read off
||| the term that runs, and its children, each read keyed by its parent's rows as a read's are (readyChildren).
record ReadBackReady {0 r : Roster} (0 s : CheckedSchema) where
  constructor MkReadBackReady
  name : IdentName
  sizes : SizeEnv
  head : (Heading r)
  term : Rel {r} [] [] head
  demands : List (SeekDemand s)
  children : List (ReadyChild {r} s)

-- A read-back's demands: its root's, then its children's.
backDemands : ReadBackReady {r} s -> List (SeekDemand s)
backDemands rb = rb.demands ++ childDemands rb.children

readBackReady : Dependencies -> (cs : CheckedSchema) -> OptFacts (rosterOf (envOf cs)) -> (w : WriteIR (rosterOf (envOf cs))) -> Vect (length w.letEnv) Nat -> (ReadBack (rosterOf (envOf cs)) w.letEnv) -> Outcome (ReadBackReady {r = rosterOf (envOf cs)} cs)
readBackReady deps cs facts w ns (MkReadBack n ty plan) =
  andThen (optimizeRead (declaredCallBounds cs) facts (MkReadIR w.path w.at Many w.params ty (closePlan w.letEnv ns plan) Unpaged [] noScans NoPremise UnfoldedView)) $ \o =>
  case optimizedRead o of
    MkReadIR path at _ _ _ (MkNestedPlan {h} root0 _ kids) _ _ _ _ _ =>
      andThen (case pushGroupBindingsIn ReadPush deps root0 of
                 Unchanged => Done root0
                 Pushed t1 => mapOutcome optimizedTerm (optimizeRel facts t1)) $ \root =>
      andThen (demandsOfRel cs deps noScans path at root) $ \ds =>
      mapOutcome (\(children, _) => MkReadBackReady n (optimizedSizes o) h root ds children)
        (readyChildren cs deps noScans facts path at h [] kids)

||| An update program's pre-state outcome arm made ready for planning (existence/non-existence test before the first
||| change; no at-most-one-row restriction).
preStateReady : Dependencies -> (cs : CheckedSchema) -> OptFacts (rosterOf (envOf cs)) -> (WriteIR (rosterOf (envOf cs))) -> PreStateArm (rosterOf (envOf cs)) wr
             -> Outcome (ReadBackReady {r = rosterOf (envOf cs)} cs)
preStateReady deps cs facts w (MkPreStateArm n _ h t) =
  andThen (optimizeRead (declaredCallBounds cs) facts (MkReadIR w.path w.at Many w.params (OutNode h []) (MkNestedPlan t ByResultKey NoChildren) Unpaged [] noScans NoPremise UnfoldedView)) $ \o =>
  case optimizedRead o of
    MkReadIR path at _ _ _ (MkNestedPlan {h = h'} root0 _ NoChildren) _ _ _ _ _ =>
      andThen (case pushGroupBindingsIn ReadPush deps root0 of
                 Unchanged => Done root0
                 Pushed t1 => mapOutcome optimizedTerm (optimizeRel facts t1)) $ \root =>
      mapOutcome (\ds => MkReadBackReady (armTagName n) (optimizedSizes o) h' root ds []) (demandsOfRel cs deps noScans path at root)
    _ => Internal (MkIce InPlanCatalogue (Rejected PlanFailed (SubjectNode w.at)))

||| An update program's outcome arm (its `j`-th) made ready as a read-back is, its optimized term proved to yield at most
||| one row (Analysis.Cardinality.atMostOneRow), else refused at the arm.
armReady : Dependencies -> (cs : CheckedSchema) -> OptFacts (rosterOf (envOf cs)) -> (WriteIR (rosterOf (envOf cs))) -> (Nat, OutcomeArm (rosterOf (envOf cs)) wr)
        -> Outcome (ReadBackReady {r = rosterOf (envOf cs)} cs)
armReady deps cs facts w (j, MkOutcomeArm n h t) =
  andThen (optimizeRead (declaredCallBounds cs) facts (MkReadIR w.path w.at Many w.params (OutNode h []) (MkNestedPlan t ByResultKey NoChildren) Unpaged [] noScans NoPremise UnfoldedView)) $ \o =>
  case optimizedRead o of
    MkReadIR path at _ _ _ (MkNestedPlan {h = h'} root0 _ NoChildren) _ _ _ _ _ =>
      andThen (atMostOneRow cs root0) $ \one => case one of
        Left f => refuseAt (w.at ++ [AtKey "outcome", AtIndex j]) (OutcomeArmRefused (armTagName n) f)
        Right () =>
          andThen (case pushGroupBindingsIn ReadPush deps root0 of
                     Unchanged => Done root0
                     Pushed t1 => mapOutcome optimizedTerm (optimizeRel facts t1)) $ \root =>
          mapOutcome (\ds => MkReadBackReady (armTagName n) (optimizedSizes o) h' root ds []) (demandsOfRel cs deps noScans path at root)
    _ => Internal (MkIce InPlanCatalogue (Rejected PlanFailed (SubjectNode w.at)))

readBackDemands : List (ReadBackReady {r} cs) -> List (SeekDemand cs) -> List (SeekDemand cs)
readBackDemands [] ws = ws
readBackDemands (rb :: rbs) ws = backDemands rb ++ readBackDemands rbs ws

||| A pre-delete erase guard made ready: its named guard constraint and its optimized violation probe term.
record EraseGuardReady {0 r : Roster} (0 s : CheckedSchema) where
  constructor MkEraseGuardReady
  constraint : QualName
  guardProbe : ProbeTerm {r} s

-- A proved write made ready: the post-lock decision, its erase guards, its changes, then the commit-time probes, and its verified
-- post-Opt logical-IR read touches carried forward to `Access.Privileges` before physical planning or SQL projection.
record WriteReady {0 r : Roster} (0 s : CheckedSchema) (0 views : (PolicyViews r)) where
  constructor MkWriteReady
  proved : ProvedWrite views
  admission : (GuardReady {r} s)
  eraseGuards : List (EraseGuardReady {r} s)
  splits : List (SplitReady {r} s)
  changes : List (ChangeReady {r} s)
  ||| Its calls of its stored relations' maintenance, run after each stratum whose stored outputs a later stratum reads, and after the final stratum before its probes.
  maintenance : List (StratumCall {r} s)
  probes : List (ProbeReady {r} s)
  readBacks : List (ReadBackReady {r} s)
  preState : List (ReadBackReady {r} s)
  arms : List (ReadBackReady {r} s)
  postOptTouches : List ServedTouches

writeReady : ProbeSchemaCache -> Dependencies -> (ls : LogicalSet) -> AC.CatSchemaCache (schemaOf ls) -> (v : PolicyViews (rosterOf (envOf (schemaOf ls)))) -> InstallationFacts (SetRoster ls) -> AC.Catalogue
          -> ProvedWrite {r = rosterOf (envOf (schemaOf ls))} v
          -> Outcome ((WriteReady {r = rosterOf (envOf (schemaOf ls))} (schemaOf ls)) v)
writeReady pcache deps ls catCache v inst cat pw =
  let w = provedWriteIR pw
      lets = letsInOrder w.lets
      principals = map writePrincipal (neToList (provedWriteProofs pw))
      internalFacts = writeFacts inst w
      wFacts0 = factsForPrincipals v principals internalFacts in
  case writePartsOf cat w.path of
    Missing => Internal (MkIce InPlanCatalogue (Missed (LookupDecl w.path)))
    Found st =>
      if length st.changes /= length (writeChanges w)
        then Internal (MkIce InPlanCatalogue (LengthsDiffer PairChanges (SubjectDecl w.path)))
        else
          andThen (letNumbers w.letEnv (letSplitsOf st)) $ \ns =>
          attempt 1 w st ns principals internalFacts wFacts0
  where
    -- each let read once, by its own split read (Lower fills its columns' locals before any statement reading it), its
    -- body reading the lets before it as their split reads' rows
    letReady : OptFacts (SetRoster ls) -> List Nat -> (Nat, SomeLet (rosterOf (envOf (schemaOf ls)))) -> Outcome (SplitReady {r = rosterOf (envOf (schemaOf ls))} (schemaOf ls))
    letReady wf nums (i, l) = andThen (letNumbers l.before (take i nums)) $ \ns =>
      mapOutcome (\query => MkSplitReady (FillsLet i) (MkProbeTerm l.letHeading query))
        (writeTerm (schemaOf ls) wf deps noScans (provedWriteIR pw).path l.letAt (closeLets l.before ns l.letBody))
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
    decided : OptFacts (SetRoster ls) -> List (Nat, Nat) -> List (Change (rosterOf (envOf (schemaOf ls))) []) -> Outcome ((GuardReady {r = rosterOf (envOf (schemaOf ls))} (schemaOf ls)), List (SplitReady {r = rosterOf (envOf (schemaOf ls))} (schemaOf ls)), List (Change (rosterOf (envOf (schemaOf ls))) []))
    decided wf split changes = case changes of
      [MkChange _ _ _ _ _ (_ :: _) _] => mapOutcome (\(g, cs') => (g, [], cs')) (decisionOf deps (schemaOf ls) wf (provedWriteIR pw) (length split) changes)
      _ => mapOutcome (\(ss, cs') => (Unguarded, ss, cs')) (splitChanges deps (schemaOf ls) wf (provedWriteIR pw) split changes)

    verifyWriteFor : TermJudged -> (w : WriteIR (SetRoster ls))
                  -> Vect (length w.letEnv) Nat
                  -> GuardReady {r = SetRoster ls} (schemaOf ls)
                  -> List (SplitReady {r = SetRoster ls} (schemaOf ls))
                  -> List (ChangeReady {r = SetRoster ls} (schemaOf ls))
                  -> List (ReadBackReady {r = SetRoster ls} (schemaOf ls))
                  -> List (ReadBackReady {r = SetRoster ls} (schemaOf ls))
                  -> DeclPath -> Outcome ServedTouches
    verifyWriteFor mode w ns adm ord chs rbs arms p =
      case viewsOf v p of
        NoViews => Internal (MkIce InPlanCatalogue (Disagreed PrincipalViewless (SubjectDecl p)))
        ViewsFound vf =>
          let site = MkSite p w.path w.at
              eq = refinementEqOf (rosterOf (envOf (schemaOf ls)))
              letPairs = zip (toList ns) (letClaimsOf eq vf w.lets)
              baseRows : RowsSource -> List (Nat, Access.Terms.Bound (SetRoster ls))
              baseRows (RowsOfParam nm) = case findFirst (\(n, _) => show (MkSplitRows n) == nm) letPairs of
                Found (_, cs) => cs
                Missing => []
              baseRows _ = []
              admOut : Outcome Reading
              admOut = case adm of
                Unguarded => Done nothingRead
                MatchRequired _ _ pt => fst (termReadingOverRows mode site eq (readGrant vf) (insertGrant vf) baseRows [] [] (planTerm pt.query))
              splitOut : SplitReady {r = SetRoster ls} (schemaOf ls) -> Outcome Reading
              splitOut s = fst (termReadingOverRows mode site eq (readGrant vf) (insertGrant vf) baseRows [] [] (planTerm s.read.query))
              insertRelRead : (QualName, List AttrName) -> Outcome Reading
              insertRelRead (q, cols) = case readGrant vf q of
                NoRead => refuse site (NoReadPolicy q)
                ReadReleased _ => refuse site (NoReadPolicy q)
                _ => Done (MkReading (singletonMap q cols) [] AllLeakproof OrdersDecided)
              changeOut : ChangeReady {r = SetRoster ls} (schemaOf ls) -> Outcome Reading
              changeOut (InsertChange ir) =
                mapOutcome (foldl joinReading nothingRead) (gatherAll insertRelRead (mapToList (relReadColumns (planTerm ir.query))))
              -- a keyed change's rows are read as the admission read them (changedRows), without the key order its plan
              -- adds (keyedReady): that order decides every row of a call, since a key submitted twice refuses it
              changeOut (KeyedChange kr) =
                fst (termReadingOverRows mode site eq (readGrant vf) (insertGrant vf) baseRows [] [] (changedRows (KeyedChange kr)).rows)
              backOut : ReadBackReady {r = SetRoster ls} (schemaOf ls) -> Outcome Reading
              backOut rb = verifyTermWith mode site eq vf baseRows rb.head rb.term rb.children
          in
          andThen (both admOut
                    (both (mapOutcome (foldl joinReading nothingRead) (gatherAll splitOut ord))
                      (both (mapOutcome (foldl joinReading nothingRead) (gatherAll changeOut chs))
                        (both (mapOutcome (foldl joinReading nothingRead) (gatherAll backOut rbs))
                              (mapOutcome (foldl joinReading nothingRead) (gatherAll backOut arms)))))) $
            \(r0, (r1, (r2, (r3, r4)))) =>
            let combined = joinReading r0 (joinReading r1 (joinReading r2 (joinReading r3 r4))) in
            mapOutcome (\rd => MkServedTouches p AsWriter (map (\(q, cols) => TouchRead q cols) (mapToList rd.readColumns)) [])
              (finishReading site combined)

    -- Only when `BeforeOpt` admits the exact emitted write terms for every serving principal is the `AsEmitted` refusal
    -- proved by construction to come solely from an unpinned raising materialized `Let` bound (actionable `GZ0701`);
    -- every other post-Opt disagreement remains an ICE (`Disagreed AdmissionAccess`).
    emittedWritePinOrIce : NonEmpty Refusal -> (w : WriteIR (SetRoster ls)) -> Vect (length w.letEnv) Nat
                        -> GuardReady {r = SetRoster ls} (schemaOf ls)
                        -> List (SplitReady {r = SetRoster ls} (schemaOf ls))
                        -> List (ChangeReady {r = SetRoster ls} (schemaOf ls))
                        -> List (ReadBackReady {r = SetRoster ls} (schemaOf ls))
                        -> List (ReadBackReady {r = SetRoster ls} (schemaOf ls))
                        -> List DeclPath -> Outcome ((WriteReady {r = rosterOf (envOf (schemaOf ls))} (schemaOf ls)) v)
    emittedWritePinOrIce rs w ns adm ord chs rbs arms principals =
      case gatherAll (verifyWriteFor BeforeOpt w ns adm ord chs rbs arms) principals of
        Done _ => Refused (markRaisingBoundRefusal rs)
        _ => Internal (MkIce InPlanCatalogue (Disagreed AdmissionAccess (SubjectDecl w.path)))

    attempt : Nat -> (w : WriteIR (SetRoster ls)) -> WriteParts -> Vect (length w.letEnv) Nat -> List DeclPath
           -> OptFacts (SetRoster ls) -> OptFacts (SetRoster ls)
           -> Outcome ((WriteReady {r = rosterOf (envOf (schemaOf ls))} (schemaOf ls)) v)
    attempt fuel w st ns principals internalFacts wf =
      let lets = letsInOrder w.lets in
      andThen (gatherAll (letReady wf (letSplitsOf st)) (zip [0 .. length lets] lets)) $ \fills =>
      andThen (let closed = map (closeChange w.letEnv ns) (writeChanges w) in mapOutcome (\res => (closed, res)) (decided wf (changeSplitsOf st) closed)) $ \(closed, (admission, splits, changes)) =>
      andThen (inOrder st.splitFeeds fills splits) $ \ordered =>
      andThen (gatherAll (\(i, (f, c)) => changeReady deps noScans (schemaOf ls) wf w.at w.path i f c)
                         (zip [0 .. length st.changes] (zip st.changes changes))) $ \irs =>
      andThen (callsReady deps ls internalFacts (storagePlanOf ls) w irs) $ \calls =>
      andThen (gatherAll (\eg => mapOutcome (\q => MkEraseGuardReady eg.constraint (MkProbeTerm eg.head q))
                                   (writeTerm (schemaOf ls) internalFacts deps noScans w.path w.at (readyTerm (definitionsOf ls) eg.violation)))
                         w.eraseGuards) $ \egs =>
      -- its probes run in InternalsRole judges; its read-backs, pre-state arms, and committed arms run as the writer role under `wf`
      andThen (both (mapOutcome concat (gatherAll (probeReady pcache deps ls internalFacts w (insertsOf irs) (zip closed changes)) (AC.commitProbesWith catCache (definitionsOf ls) (denialsIR ls) (foundedBy (schemaOf ls) w) w)))
                (both (gatherAll (readBackReady deps (schemaOf ls) wf w ns) w.readBacks)
                  (both (gatherAll (preStateReady deps (schemaOf ls) wf w) w.preState)
                        (gatherAll (armReady deps (schemaOf ls) wf w) (indexed (answerArms w.outcome)))))) $ \(prs, (rbs, (pre, arms))) =>
      case gatherAll (verifyWriteFor AsEmitted w ns admission ordered irs rbs (pre ++ arms)) principals of
        Done touches => Done (MkWriteReady pw admission egs ordered irs calls prs rbs pre arms touches)
        Internal ice => Internal ice
        Refused rs => case fuel of
          S next => if not (isNil wf.inclusions)
                      then attempt next w st ns principals internalFacts (withoutInclusions wf)
                      else emittedWritePinOrIce rs w ns admission ordered irs rbs (pre ++ arms) principals
          Z => emittedWritePinOrIce rs w ns admission ordered irs rbs (pre ++ arms) principals

foreignKeyDemands : List (ForeignKeyReady {r} cs) -> List (SeekDemand cs) -> List (SeekDemand cs)
foreignKeyDemands [] ws = ws
foreignKeyDemands (fk :: fks) ws = fk.probe.query.demands ++ foreignKeyDemands fks ws

inputDemands : List (InputCheckReady {r} cs) -> List (SeekDemand cs) -> List (SeekDemand cs)
inputDemands [] ws = ws
inputDemands (cc :: ccs) ws = cc.probe.query.demands ++ inputDemands ccs ws

conflictDemands : (ConflictReady {r} cs) -> List (SeekDemand cs) -> List (SeekDemand cs)
conflictDemands KeepFirst ws = ws
conflictDemands KeyAlone ws = ws
conflictDemands (ReplayProbe p) ws = p.query.demands ++ ws
conflictDemands (ReplaceProbe _ p) ws = p.query.demands ++ ws

-- An insert's demands, in the order its plan splits them: its query's, each foreign key probe's, its conflict probe's, its
-- input checks', its append's.
oneInsertDemands : (InsertReady {r} cs) -> List (SeekDemand cs) -> List (SeekDemand cs)
oneInsertDemands ir ws = ir.query.demands ++ foreignKeyDemands ir.foreignKeys (conflictDemands ir.conflict (inputDemands ir.inputChecks (appendDemands ir.append (growthDemands ir.growth (uniqueDemands ir.uniques ws)))))

keyedKindDemands : KeyedKind {r} cs ih -> List (SeekDemand cs) -> List (SeekDemand cs)
keyedKindDemands (DeleteUnderIndexRows sk) ws = sk :: ws
keyedKindDemands _ ws = ws

oneChangeDemands : (ChangeReady {r} cs) -> List (SeekDemand cs) -> List (SeekDemand cs)
oneChangeDemands (InsertChange ir) ws = oneInsertDemands ir ws
oneChangeDemands (KeyedChange kr) ws = keyedKindDemands kr.kind (kr.query.demands ++ appendDemands kr.remove (uniqueDemands kr.uniques ws))

insertDemands : List (ChangeReady {r} cs) -> List (SeekDemand cs) -> List (SeekDemand cs)
insertDemands [] ws = ws
insertDemands (ir :: irs) ws = oneChangeDemands ir (insertDemands irs ws)

eraseGuardDemands : List (EraseGuardReady {r} cs) -> List (SeekDemand cs) -> List (SeekDemand cs)
eraseGuardDemands [] ws = ws
eraseGuardDemands (eg :: egs) ws = eg.guardProbe.query.demands ++ eraseGuardDemands egs ws

probeDemands : List (ProbeReady {r} cs) -> List (SeekDemand cs) -> List (SeekDemand cs)
probeDemands [] ws = ws
probeDemands (p :: ps) ws = probeReadyDemands p ++ probeDemands ps ws

splitDemands : List (SplitReady {r} cs) -> List (SeekDemand cs) -> List (SeekDemand cs)
splitDemands [] ws = ws
splitDemands (s :: ss) ws = s.read.query.demands ++ splitDemands ss ws

guardDemands : (GuardReady {r} cs) -> List (SeekDemand cs) -> List (SeekDemand cs)
guardDemands Unguarded ws = ws
guardDemands (MatchRequired _ _ p) ws = p.query.demands ++ ws

guardSources : (GuardReady {r} cs) -> List AC.RelRef
guardSources Unguarded = []
guardSources (MatchRequired src _ _) = [src]

preStateSources : AC.Catalogue -> (WriteReady {r} cs) v -> List (DeclPath, List AC.RelRef)
preStateSources cat wr =
  let w = provedWriteIR wr.proved in
  case w.preState of
    [] => []
    (_ :: _) => case findFirst (\pf => pf.path == w.path) cat.programs of
      Found (MkProgramFacts _ (WriteBody (MkNonEmpty st0 _) _)) =>
        [(w.path, map (.rel) (neToList st0.statements.neHead.accesses))]
      _ => []

-- One write's own demands, in its statements' order: its seeks are its own, split off before any of them is planned, so
-- a write the planner refuses leaves every other write its seeks.
ownDemands : (WriteReady {r} cs) v -> List (SeekDemand cs)
ownDemands wr =
  guardDemands wr.admission (eraseGuardDemands wr.eraseGuards (splitDemands wr.splits (insertDemands wr.changes (callDemands (map (.call) wr.maintenance) (probeDemands wr.probes
    (readBackDemands wr.readBacks (readBackDemands wr.preState (readBackDemands wr.arms []))))))))

writesDemands : List ((WriteReady {r} cs) v) -> List (SeekDemand cs) -> List (SeekDemand cs)
writesDemands [] ws = ws
writesDemands (wr :: wrs) ws = ownDemands wr ++ writesDemands wrs ws

-- The plan's own key index of a relation, with its position: a native foreign key's parent seek.
keyIndexIn : (cs : CheckedSchema) -> QualName -> (xs : List (Index cs)) -> Lookup (y ** Elem y xs)
keyIndexIn _ _ [] = Missing
keyIndexIn cs q (y :: ys) = if declName (envOf cs) y.indexRel == q && isKeyIndex y then Found (y ** Here)
                            else mapLookup (\(z ** e) => (z ** There e)) (keyIndexIn cs q ys)

||| Pin enforcement policy for a planned write statement (enforcing the ONE unified `Plan.Node.accessPinLevel` rule
||| via `judgePinReport`):
||| - `CheckLawPin ref`: a commit-time constraint or derived-key check (denial, inclusion, unique, tuple, locking probe,
|||   or derived relation key). Whenever `actualUnpinned` is non-empty: if `structuralUnpinned` is empty (the unfenced
|||   problem HAD a bounded/pinned plan, yet the planner failed to choose one), fail loudly with
|||   `ICE UnpinnedJudgeMaterialization`; otherwise refuse with `GZ0409 ConstraintCheckReadsWhole` naming the
|||   constraint/key, program, and unpinned relation.
||| - `CheckSplitPin`: a write's split read (`planSplits` / `planSplitsPruned`), row-local input check (`SuppliedComputed`),
|||   or row-field admission guard (`planGuard`, proved delta-bound by `Check.Program.guardsOf`). Enforces the exact same
|||   planner ICE backstop whenever `structuralUnpinned` is empty, while admitting author-declared constant-filtered or
|||   whole-table source queries without `GZ0409`.
data ProbePinPolicy
  = CheckLawPin ConstraintRef
  | CheckSplitPin

checkJudgePin : {cs : CheckedSchema} -> {ixp : IndexPlan cs} -> {0 h : Heading (rosterOf (envOf cs))}
             -> ProbePinPolicy -> WriteIR (rosterOf (envOf cs))
             -> PlanEntry {r = rosterOf (envOf cs)} ixp h -> Outcome ()
checkJudgePin policy w entry =
  let rep = judgePinReport entry in
  case rep.actualUnpinned of
    [] => Done ()
    (bad :: _) =>
      if isNil rep.structuralUnpinned
        then Internal (MkIce InPlanCatalogue (Rejected (UnpinnedJudgeMaterialization bad.block) (SubjectDecl w.path)))
        else case policy of
          CheckSplitPin => Done ()
          CheckLawPin ref =>
            let (site, target) = case ref of
                  ConstraintDecl cq =>
                    let st = case constraintNamed cs cq of { Found cd => declAt (envOf cs) cd; Missing => w.at } in
                    (st, WholeConstraint cq)
                  PrimaryKeyOf q =>
                    let st = case relationNamed cs q of { Found rd => declAt (envOf cs) rd; Missing => w.at } in
                    (st, WholeRelationKey q)
                (rel, reason) = case find (\p => fst p == bad.relation) rep.structuralUnpinned of
                  Just hit => hit
                  Nothing => case rep.structuralUnpinned of
                    (firstHit :: _) => firstHit
                    [] => (bad.relation, bad.reason) in
            refuseAt site (ConstraintCheckReadsWhole target w.path rel reason)

-- A probe planned against the installation's index plan with its own seeks: one SELECT of the shape its caller states,
-- binding the write's parameters as its insert does, its facts the plan's occurrences. Any imported relation the probe
-- reads is routed through `imports` (the consumer's closed law barrier views or principal barrier views).
planProbeStmtMemo : {cs : CheckedSchema} -> {ixp : IndexPlan cs} -> ProbePinPolicy -> PlanMemo -> IndexNames ixp.indexes -> (Spelling (rosterOf (envOf cs))) -> TotalMap QualName ImportTarget -> SizeEnv -> (WriteIR (rosterOf (envOf cs))) -> (params : List (StmtParam (rosterOf (envOf cs))))
                 -> SelectShape (length params) -> (p : (ProbeTerm {r = rosterOf (envOf cs)} cs)) -> Seeks ixp p.query.demands -> Outcome (Stmt {r = rosterOf (envOf cs)} ixp (length params), PlanMemo)
planProbeStmtMemo pinPolicy memo names sp imports sz w params shape p seeks =
  let statement = paramSpelling sp WriterClaims params
      inputs = MkPlanInputs (Val cs) w.path noScans p.query.demands seeks (topSizes sz)
                 sp.catalogue (nameAt names) 0 WholeResult imports [] 0 [] KeepDeclaredRows (PinSeeding topPinEnv) in
  andThen (planned w.at (planRelMemo memo inputs (planTerm p.query))) $ \(pr, m1) =>
  andThen (occurrencesOf ixp pr.entry) $ \occs =>
  andThen (projected w.at statement shape pr.entry) $ \pj =>
  andThen (checkJudgePin pinPolicy w pr.entry) $ \() =>
  Done (MkStmt (BodySelect pj.statement) pj.advice pj.advised occs [] (entryCost pr.entry), m1)

planProbeStmtWithScans : {cs : CheckedSchema} -> {ixp : IndexPlan cs} -> ProbePinPolicy -> IndexNames ixp.indexes -> (Spelling (rosterOf (envOf cs))) -> TotalMap QualName ImportTarget -> SizeEnv -> (WriteIR (rosterOf (envOf cs))) -> (params : List (StmtParam (rosterOf (envOf cs))))
                      -> DeclaredScans -> SelectShape (length params) -> (p : (ProbeTerm {r = rosterOf (envOf cs)} cs)) -> Seeks ixp p.query.demands -> Outcome (Stmt {r = rosterOf (envOf cs)} ixp (length params))
planProbeStmtWithScans pinPolicy names sp imports sz w params scans shape p seeks =
  let statement = paramSpelling sp WriterClaims params
      inputs = MkPlanInputs (Val cs) w.path scans p.query.demands seeks (topSizes sz)
                 sp.catalogue (nameAt names) 0 WholeResult imports [] 0 [] KeepDeclaredRows (PinSeeding topPinEnv) in
  andThen (planned w.at (planRel inputs (planTerm p.query))) $ \pr =>
  andThen (occurrencesOf ixp pr.entry) $ \occs =>
  andThen (projected w.at statement shape pr.entry) $ \pj =>
  andThen (checkJudgePin pinPolicy w pr.entry) $ \() =>
  Done (MkStmt (BodySelect pj.statement) pj.advice pj.advised occs [] (entryCost pr.entry))

-- Plan a conflict probe that may prove unsatisfiable (`RegionUnclosed`, e.g. a write assigning a constant value
-- outside a partial unique index's predicate): `Nothing` elides the unreachable probe cleanly.
planOptionalProbeStmtWithScans : {cs : CheckedSchema} -> {ixp : IndexPlan cs} -> ProbePinPolicy -> IndexNames ixp.indexes -> (Spelling (rosterOf (envOf cs))) -> TotalMap QualName ImportTarget -> SizeEnv -> (WriteIR (rosterOf (envOf cs))) -> (params : List (StmtParam (rosterOf (envOf cs))))
                              -> DeclaredScans -> SelectShape (length params) -> (p : (ProbeTerm {r = rosterOf (envOf cs)} cs)) -> Seeks ixp p.query.demands -> Outcome (Maybe (Stmt {r = rosterOf (envOf cs)} ixp (length params)))
planOptionalProbeStmtWithScans pinPolicy names sp imports sz w params scans shape p seeks =
  let statement = paramSpelling sp WriterClaims params
      inputs = MkPlanInputs (Val cs) w.path scans p.query.demands seeks (topSizes sz)
                 sp.catalogue (nameAt names) 0 WholeResult imports [] 0 [] KeepDeclaredRows (PinSeeding topPinEnv) in
  case planRel inputs (planTerm p.query) of
    Left RegionUnclosed => Done Nothing
    res =>
      andThen (planned w.at res) $ \pr =>
      andThen (occurrencesOf ixp pr.entry) $ \occs =>
      andThen (projected w.at statement shape pr.entry) $ \pj =>
      andThen (checkJudgePin pinPolicy w pr.entry) $ \() =>
      Done (Just (MkStmt (BodySelect pj.statement) pj.advice pj.advised occs [] (entryCost pr.entry)))

planProbeStmt : {cs : CheckedSchema} -> {ixp : IndexPlan cs} -> ProbePinPolicy -> IndexNames ixp.indexes -> (Spelling (rosterOf (envOf cs))) -> TotalMap QualName ImportTarget -> SizeEnv -> (WriteIR (rosterOf (envOf cs))) -> (params : List (StmtParam (rosterOf (envOf cs))))
             -> SelectShape (length params) -> (p : (ProbeTerm {r = rosterOf (envOf cs)} cs)) -> Seeks ixp p.query.demands -> Outcome (Stmt {r = rosterOf (envOf cs)} ixp (length params))
planProbeStmt pinPolicy names sp imports sz w params shape p seeks =
  mapOutcome fst (planProbeStmtMemo pinPolicy emptyPlanMemo names sp imports sz w params shape p seeks)

-- A native foreign key's facts: its violation (its DDL name, its relation, its disclosure), the parent's key seek
-- PostgreSQL's ri_FastPathCheck makes, FOR KEY SHARE, and its probe. An imported parent has no local index in `ixp`;
-- its occurrence names the consumer's law barrier view.
nativeCheck : {cs : CheckedSchema} -> {ixp : IndexPlan cs} -> {0 ar : Nat} -> IndexNames ixp.indexes -> (Spelling (rosterOf (envOf cs)))
           -> TotalMap QualName ImportTarget -> (NativeFk (rosterOf (envOf cs))) -> Stmt {r = rosterOf (envOf cs)} ixp ar
           -> Outcome (NativeCheck {r = rosterOf (envOf cs)} ixp ar)
nativeCheck names sp lawImports inc probe =
  andThen (sp.constraintIdent inc.fkConstraint) $ \name =>
  let violation = MkViolation (ViolatesConstraint inc.fkConstraint) name inc.fkChild in
  case lookupMap inc.fkParent lawImports of
    Found target =>
      Done (MkNativeCheck violation
              (MkOccurrence (MkOccId 0) (Imported inc.fkParent target.view) RowsScan KeyShare [])
              (MkNativeProbe violation probe))
    Missing => case keyIndexIn cs inc.fkParent ixp.indexes of
      Missing => Internal (MkIce InPlanCatalogue (Missed (LookupMember MIndex (SubjectRelation inc.fkParent))))
      Found (ix ** member) =>
        Done (MkNativeCheck violation
                (MkOccurrence (MkOccId 0) (OwnRelation inc.fkParent (catTable sp.catalogue inc.fkParent))
                   (IndexSeek ix member (nameAt names ix member) KeySeek) KeyShare [])
                (MkNativeProbe violation probe))

-- Each foreign key's probe planned, in order, then its native check.
planForeignKeys : {cs : CheckedSchema} -> {ixp : IndexPlan cs} -> IndexNames ixp.indexes -> (Spelling (rosterOf (envOf cs)))
               -> TotalMap QualName ImportTarget -> TotalMap QualName ImportTarget -> SizeEnv -> (WriteIR (rosterOf (envOf cs)))
               -> (params : List (StmtParam (rosterOf (envOf cs)))) -> (fks : List (ForeignKeyReady {r = rosterOf (envOf cs)} cs)) -> {ws : List (SeekDemand cs)}
               -> Seeks ixp (foreignKeyDemands fks ws) -> Outcome (List (NativeCheck {r = rosterOf (envOf cs)} ixp (length params)), Seeks ixp ws)
planForeignKeys _ _ _ _ _ _ _ [] ss = Done ([], ss)
planForeignKeys names sp probeImports lawImports sz w params (fk :: fks) ss =
  let (mine, rest) = splitSeeks {xs = fk.probe.query.demands} ss in
  andThen (planProbeStmt (CheckLawPin fk.inclusion.fkConstraint) names sp probeImports sz w params AsPlanned fk.probe mine) $ \st =>
  andThen (nativeCheck names sp lawImports fk.inclusion st) $ \nc =>
  mapOutcome (\(ncs, left) => (nc :: ncs, left)) (planForeignKeys names sp probeImports lawImports sz w params fks rest)

-- The insert's replay probe runs after it. A put's duplicate probe runs before it.
planConflict : {cs : CheckedSchema} -> {ixp : IndexPlan cs} -> IndexNames ixp.indexes -> (Spelling (rosterOf (envOf cs))) -> TotalMap QualName ImportTarget -> SizeEnv -> (WriteIR (rosterOf (envOf cs)))
            -> (params : List (StmtParam (rosterOf (envOf cs)))) -> QualName -> (c : (ConflictReady {r = rosterOf (envOf cs)} cs)) -> {ws : List (SeekDemand cs)}
            -> Seeks ixp (conflictDemands c ws) -> Outcome (ConflictRead {r = rosterOf (envOf cs)} ixp (length params), Seeks ixp ws)
planConflict _ _ _ _ _ _ _ KeepFirst ss = Done (FirstWriterWins, ss)
planConflict _ _ _ _ _ _ _ KeyAlone ss = Done (IdenticalByKey, ss)
planConflict names sp imports sz w params target (ReplayProbe p) ss =
  let (mine, rest) = splitSeeks {xs = p.query.demands} ss
      key = PrimaryKeyOf target in
  andThen (sp.constraintIdent key) $ \name =>
  andThen (planProbeStmt (CheckLawPin key) names sp imports sz w params AsPlanned p mine) $ \st =>
  Done (ReplayIdentical (MkNativeProbe (MkViolation (ViolatesConstraint key) name target) st), rest)
planConflict names sp imports sz w params target (ReplaceProbe attrs p) ss =
  let (mine, rest) = splitSeeks {xs = p.query.demands} ss
      key = PrimaryKeyOf target in
  andThen (sp.constraintIdent key) $ \name =>
  -- a duplicate key in the caller's own rows would let one statement replace its row twice: its probe answers each key
  -- more than one submitted row holds
  andThen (planProbeStmt (CheckLawPin key) names sp imports sz w params DuplicateItems p mine) $ \dup =>
  Done (ReplaceByKey (map (catAttribute sp.catalogue) attrs)
          (MkNativeProbe (MkViolation (ViolatesConstraint key) name target) dup) [], rest)

inputViolation : (Spelling r) -> QualName -> InputRule -> Outcome Violation
inputViolation sp q (SuppliedComputed a) = mapOutcome (\n => MkViolation (ViolatesComputed q a) n q) (sp.computedCheckIdent q a)
inputViolation sp q (TupleRule c) =
  mapOutcome (\n => MkViolation (ViolatesConstraint c) n q) (sp.constraintIdent c)

planInputChecks : {cs : CheckedSchema} -> {ixp : IndexPlan cs} -> IndexNames ixp.indexes -> (Spelling (rosterOf (envOf cs))) -> TotalMap QualName ImportTarget -> SizeEnv -> (WriteIR (rosterOf (envOf cs))) -> (params : List (StmtParam (rosterOf (envOf cs)))) -> QualName
              -> (ccs : List (InputCheckReady {r = rosterOf (envOf cs)} cs)) -> {ws : List (SeekDemand cs)} -> Seeks ixp (inputDemands ccs ws)
              -> Outcome (List (InputCheck {r = rosterOf (envOf cs)} ixp (length params)), Seeks ixp ws)
planInputChecks _ _ _ _ _ _ _ [] ss = Done ([], ss)
planInputChecks names sp imports sz w params target (cc :: ccs) ss =
  let (mine, rest) = splitSeeks {xs = cc.probe.query.demands} ss in
  andThen (inputViolation sp target cc.rule) $ \violation =>
  let pinPolicy = case cc.rule of
                    TupleRule c => CheckLawPin c
                    SuppliedComputed _ => CheckSplitPin in
  andThen (planProbeStmt pinPolicy names sp imports sz w params AsPlanned cc.probe mine) $ \st =>
  mapOutcome (\(cs, left) => (MkInputCheck violation st :: cs, left))
    (planInputChecks names sp imports sz w params target ccs rest)

-- One insert planned: its query planned against the installation's index plan with its own seeks, projected as
-- INSERT INTO <target> (<columns>) <query> ON CONFLICT (<key>) (Plan.Dml); its facts the query's
-- occurrences, the native foreign keys PostgreSQL checks as it writes (each with its probe), and how it meets a stored
-- row of a submitted key.
-- An insert or delete changing a family planned, before the member change: its owners locked FOR NO KEY UPDATE in key
-- order (no heap write, no dead tuple), its new members' positions checked against their owners' counts when
-- positioned, then its owners advanced (Plan.Dml's DmlLockOwners, DmlAppendCheck and DmlAdvance). `DmlLockOwners`
-- stays before `DmlAdvance` for both positioned and unpositioned families: under READ COMMITTED, `DmlAdvance`
-- materializes `fresh` (arrivals not in member, or stored rows being removed) at its statement snapshot before row
-- locks are taken, so locking owners first serializes concurrent writers before `fresh` is read and prevents double
-- counting replays or applying stale fold deltas after EvalPlanQual. One keyed lock and update an owner, each member
-- read once: O(1) work per appended member, whatever its family holds.
planAppend : {cs : CheckedSchema} -> {ixp : IndexPlan cs} -> IndexNames ixp.indexes -> (Spelling (rosterOf (envOf cs))) -> TotalMap QualName ImportTarget -> SizeEnv -> (WriteIR (rosterOf (envOf cs))) -> (params : List (StmtParam (rosterOf (envOf cs))))
          -> (change : Nat) -> AdvanceDirection -> (a : List (AppendReady {r = rosterOf (envOf cs)} cs)) -> {ws : List (SeekDemand cs)} -> Seeks ixp (appendDemands a ws)
          -> Outcome (List (PlannedStmt {r = rosterOf (envOf cs)} ixp (length params)), Seeks ixp ws)
planAppend _ _ _ _ _ _ _ _ [] ss = Done ([], ss)
planAppend names sp imports sz w params change direction (Appends fa groups fresh :: remaining) {ws} ss =
  let (gSeeks, rest1) = splitSeeks {xs = groups.query.demands} ss
      (fSeeks, rest) = splitSeeks {xs = fresh.query.demands} rest1
      statement = paramSpelling sp WriterClaims params
      col = catAttribute sp.catalogue . Authored
      owner = catTable sp.catalogue fa.owner
      group = map (\(m, o) => (col m, col o)) fa.group
      count = col (head fa.ends).end in
  case keyIndexIn cs fa.owner ixp.indexes of
    Missing => Internal (MkIce InPlanCatalogue (Missed (LookupMember MIndex (SubjectRelation fa.owner))))
    Found (ix ** member) =>
      let ixName = nameAt names ix member in
      andThen (planned w.at (planRel (MkPlanInputs (Val cs) w.path noScans groups.query.demands gSeeks (topSizes sz) sp.catalogue (nameAt names) 0 WholeResult imports [] 0 [] KeepDeclaredRows (PinSeeding topPinEnv)) (planTerm groups.query))) $ \gp =>
      andThen (planned w.at (planRel (MkPlanInputs (Val cs) w.path noScans fresh.query.demands fSeeks (topSizes sz) sp.catalogue (nameAt names) 0 WholeResult imports [] 0 [] KeepDeclaredRows (PinSeeding topPinEnv)) (planTerm fresh.query))) $ \fp =>
      andThen (occurrencesOf ixp gp.entry) $ \gOccs =>
      andThen (occurrencesOf ixp fp.entry) $ \fOccs =>
      andThen (sp.constraintIdent (ConstraintDecl fa.sequence)) $ \seqName =>
      let violation = MkViolation (ViolatesConstraint (ConstraintDecl fa.sequence)) seqName fa.member in
      let lockShape = DmlLockOwners owner ix ixName member group in
      andThen (projected (projectDml sp.watched statement lockShape gp) gOccs (addStmtCost (entryCost gp.entry) (dmlExtraCost lockShape))) $ \lock =>
      andThen (case fa.positions of
                 CheckPositions p =>
                   let chkShape = DmlAppendCheck owner (MkOccId fp.nextFree) ix ixName member group (col p) count in
                   mapOutcome (\st => [AppendCheck change violation st])
                     (projected (projectDml sp.watched statement chkShape fp) fOccs (addStmtCost (entryCost fp.entry) (dmlExtraCost chkShape)))
                 UnpositionedMembers => Done []) $ \checks =>
      andThen (let rg = advanceAlias fp in
               andThen (endOf rg (head fa.ends)) (\e0 => mapOutcome (e0 :::) (gatherAll (endOf rg) (tail fa.ends)))) $ \advEnds =>
      let advShape = DmlAdvance owner ix ixName member group advEnds direction in
      andThen (projected (projectDml sp.watched statement advShape fp) fOccs (addStmtCost (entryCost fp.entry) (dmlExtraCost advShape))) $ \advance =>
      mapOutcome (\(more, finalSeeks) => (AppendRun change lock :: checks ++ (AppendRun change advance :: more), finalSeeks))
        (planAppend names sp imports sz w params change direction remaining {ws = ws} rest)
  where
    projected : DmlProjection (length params) -> List ((Occurrence {r = rosterOf (envOf cs)}) ixp) -> StmtCost -> Outcome (Stmt {r = rosterOf (envOf cs)} ixp (length params))
    projected (DmlProjected s a adv) occs cost = Done (MkStmt s a adv occs [] cost)
    projected (DmlFailed (TermRefused rs)) _ _ = Refused rs
    projected (DmlFailed (TermInternal ice)) _ _ = Internal ice
    projected (DmlFailed _) _ _ = Internal (MkIce InPlanCatalogue (Rejected PlanNotProjecting (SubjectDecl w.path)))
    singleAdvance : SqlIdent -> (IdentName -> Outcome SqlIdent) -> (SqlIdent -> Outcome SqlIdent) -> EndSpell cs -> Outcome (Advance (length params))
    singleAdvance rg stepIdent fltIdent e =
      andThen (case e.filter of
                 Nothing => Done Nothing
                 Just (m ** flt) => mapOutcome Just (tupleCheckSqlOver sp.catalogue (heading (envOf cs) m) (\i => mapOutcome (ECol rg) (fltIdent i)) flt)) $ \fltSql =>
      case (e.monoid, e.step) of
        (_, StepCounted) => Done (case fltSql of { Nothing => AdvanceCount; Just flt => AdvanceCountWhere flt })
        (MonoidMax, StepValued v) => mapOutcome (\vi => AdvanceMax (ECol rg vi) fltSql e.identity) (stepIdent v)
        (_, StepValued v) => mapOutcome (\vi => AdvanceSum (ECol rg vi) fltSql) (stepIdent v)
        (mo, StepArmValued v sumTy tag fld) =>
          andThen (stepIdent v) $ \vi =>
          let cellSql = ECol rg vi in
          andThen (sp.catalogue.catSums.sumField sumTy cellSql tag fld) $ \valSql =>
          mapOutcome (\tagLit =>
            let tagGuard = EBinOp OpEq (sp.catalogue.catSums.sumTag cellSql) tagLit
                guard = Just (case fltSql of { Nothing => tagGuard; Just flt => EBinOp OpAnd tagGuard flt }) in
            case mo of
              MonoidMax => AdvanceMax valSql guard e.identity
              _ => AdvanceSum valSql guard)
            (sp.catalogue.catSums.sumTagOf sumTy tag)
    endOf : SqlIdent -> EndSpell cs -> Outcome (OwnerEnd (length params))
    endOf rg e =
      let colOut = catAttribute sp.catalogue (Authored e.end) in
      case direction of
        Updating =>
          andThen (relationAt cs fa.member) $ \mDecl =>
          let mh = heading (envOf cs) mDecl
              identPos = map (\(p, a) => (catAttribute sp.catalogue a.attributeName, p)) (indexed (attributes mh))
              posOfName : IdentName -> Outcome Nat
              posOfName n = case indexWhere (\a => isAuthored n a.attributeName) (attributes mh) of
                Found p => Done p
                Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn (SubjectRelation fa.member)))
              posOfIdent : SqlIdent -> Outcome Nat
              posOfIdent i = case lookupAssoc i identPos of
                Found p => Done p
                Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn (SubjectRelation fa.member)))
              stepAt : Nat -> IdentName -> Outcome SqlIdent
              stepAt tag n = mapOutcome (\p => catAttribute sp.catalogue (Positional tag p)) (posOfName n)
              fltAt : Nat -> SqlIdent -> Outcome SqlIdent
              fltAt tag i = mapOutcome (\p => catAttribute sp.catalogue (Positional tag p)) (posOfIdent i) in
          andThen (singleAdvance rg (stepAt Z) (fltAt Z) e) $ \oldAdv =>
          mapOutcome (\newAdv => MkOwnerEnd colOut (AdvanceDelta oldAdv newAdv))
            (singleAdvance rg (stepAt (S Z)) (fltAt (S Z)) e)
        _ =>
          mapOutcome (MkOwnerEnd colOut)
            (singleAdvance rg (\v => Done (catAttribute sp.catalogue (Authored v))) Done e)

-- A hierarchy's growth planned, after its insert: its new members' parents, each advanced past its greatest new member's
-- position (Plan.Dml's DmlGrow), one keyed update a parent over the members' planned rows, in the parents' key order:
-- O(1) work per member, whatever its parent already holds.
planGrowth : {cs : CheckedSchema} -> {ixp : IndexPlan cs} -> IndexNames ixp.indexes -> (Spelling (rosterOf (envOf cs))) -> TotalMap QualName ImportTarget -> SizeEnv -> (WriteIR (rosterOf (envOf cs))) -> (params : List (StmtParam (rosterOf (envOf cs))))
          -> (change : Nat) -> (g : (GrowthReady {r = rosterOf (envOf cs)} cs)) -> {ws : List (SeekDemand cs)} -> Seeks ixp (growthDemands g ws)
          -> Outcome (List (PlannedStmt {r = rosterOf (envOf cs)} ixp (length params)), Seeks ixp ws)
planGrowth _ _ _ _ _ _ _ NoGrowth ss = Done ([], ss)
planGrowth names sp imports sz w params change (Grows hg members) ss =
  let (mSeeks, rest) = splitSeeks {xs = members.query.demands} ss
      statement = paramSpelling sp WriterClaims params
      col = catAttribute sp.catalogue . Authored
      owner = catTable sp.catalogue hg.relation
      group = map (\(m, o) => (col m, col o)) hg.group in
  case keyIndexIn cs hg.relation ixp.indexes of
    Missing => Internal (MkIce InPlanCatalogue (Missed (LookupMember MIndex (SubjectRelation hg.relation))))
    Found (ix ** member) =>
      andThen (planned w.at (planRel (MkPlanInputs (Val cs) w.path noScans members.query.demands mSeeks (topSizes sz) sp.catalogue (nameAt names) 0 WholeResult imports [] 0 [] KeepDeclaredRows (PinSeeding topPinEnv)) (planTerm members.query))) $ \mp =>
      andThen (occurrencesOf ixp mp.entry) $ \occs =>
      let growShape = DmlGrow owner ix (nameAt names ix member) member group (col hg.position) (col hg.count) in
      case projectDml sp.watched statement growShape mp of
        DmlProjected s a adv => Done ([AppendRun change (MkStmt s a adv occs [] (addStmtCost (entryCost mp.entry) (dmlExtraCost growShape)))], rest)
        DmlFailed (TermRefused rs) => Refused rs
        DmlFailed (TermInternal ice) => Internal ice
        DmlFailed _ => Internal (MkIce InPlanCatalogue (Rejected PlanNotProjecting (SubjectDecl w.path)))

-- Each unique index's check of an insert planned, after the insert: its probe, refusing the call 23505 under the index's
-- name (its constraint's spelling, ConstraintName.constraintIdent) with the rows it finds.
planUniques : {cs : CheckedSchema} -> {ixp : IndexPlan cs} -> IndexNames ixp.indexes -> (Spelling (rosterOf (envOf cs))) -> TotalMap QualName ImportTarget -> SizeEnv -> (WriteIR (rosterOf (envOf cs))) -> (params : List (StmtParam (rosterOf (envOf cs))))
           -> (change : Nat) -> (target : QualName) -> (us : List (UniqueReady {r = rosterOf (envOf cs)} cs)) -> {ws : List (SeekDemand cs)} -> Seeks ixp (uniqueDemands us ws)
           -> Outcome (List (PlannedStmt {r = rosterOf (envOf cs)} ixp (length params)), Seeks ixp ws)
planUniques _ _ _ _ _ _ _ _ [] ss = Done ([], ss)
planUniques names sp imports sz w params change target (u :: us) ss =
  let (mine, rest) = splitSeeks {xs = u.probe.query.demands} ss in
  andThen (sp.constraintIdent u.stands) $ \name =>
  let pinPolicy = case scanDecision u.scans target of
                    Declared _ => CheckSplitPin
                    Undeclared => CheckLawPin u.stands in
  andThen (planOptionalProbeStmtWithScans pinPolicy names sp imports sz w params u.scans AsPlanned u.probe mine) $ \mst =>
  let head = case mst of
        Nothing => []
        Just st => case u.conflict of
          UniqueAtOtherKey => [UniqueCheck change (MkNativeProbe (MkViolation (ViolatesUnique u.stands) name target) st)]
          ExcludedByRange => [ExclusionCheck change (MkViolation (ViolatesConstraint u.stands) name target) st] in
  mapOutcome (\(more, left) => (head ++ more, left))
    (planUniques names sp imports sz w params change target us rest)

-- Each native secondary unique, partial unique, or overlap exclusion probe of a put or keyed update planned.
planNativeUniques : {cs : CheckedSchema} -> {ixp : IndexPlan cs} -> IndexNames ixp.indexes -> (Spelling (rosterOf (envOf cs))) -> TotalMap QualName ImportTarget -> SizeEnv -> (WriteIR (rosterOf (envOf cs))) -> (params : List (StmtParam (rosterOf (envOf cs))))
                 -> (target : QualName) -> (us : List (UniqueReady {r = rosterOf (envOf cs)} cs)) -> {ws : List (SeekDemand cs)} -> Seeks ixp (uniqueDemands us ws)
                 -> Outcome (List (IndexProbe {r = rosterOf (envOf cs)} ixp (length params)), Seeks ixp ws)
planNativeUniques _ _ _ _ _ _ _ [] ss = Done ([], ss)
planNativeUniques names sp imports sz w params target (u :: us) ss =
  let (mine, rest) = splitSeeks {xs = u.probe.query.demands} ss in
  andThen (sp.constraintIdent u.stands) $ \name =>
  let pinPolicy = case scanDecision u.scans target of
                    Declared _ => CheckSplitPin
                    Undeclared => CheckLawPin u.stands in
  andThen (planOptionalProbeStmtWithScans pinPolicy names sp imports sz w params u.scans AsPlanned u.probe mine) $ \mst =>
  let head = case mst of
        Nothing => []
        Just st => case u.conflict of
          UniqueAtOtherKey => [UniqueNativeProbe (MkNativeProbe (MkViolation (ViolatesUnique u.stands) name target) st)]
          ExcludedByRange => [ExclusionNativeProbe (MkNativeProbe (MkViolation (ViolatesConstraint u.stands) name target) st)] in
  mapOutcome (\(more, left) => (head ++ more, left))
    (planNativeUniques names sp imports sz w params target us rest)

planInsert : {cs : CheckedSchema} -> {ixp : IndexPlan cs} -> IndexNames ixp.indexes -> (Spelling (rosterOf (envOf cs)))
          -> TotalMap QualName ImportTarget -> TotalMap QualName ImportTarget -> TotalMap QualName ImportTarget -> SizeEnv -> (WriteIR (rosterOf (envOf cs)))
          -> (params : List (StmtParam (rosterOf (envOf cs)))) -> (ir : (InsertReady {r = rosterOf (envOf cs)} cs)) -> {ws : List (SeekDemand cs)} -> Seeks ixp (oneInsertDemands ir ws)
          -> Outcome (List (PlannedStmt {r = rosterOf (envOf cs)} ixp (length params)), Seeks ixp ws)
planInsert names sp imports probeImports lawImports sz w params ir ss =
  let (seeks, afterQuery) = splitSeeks {xs = ir.query.demands} ss
      statement = paramSpelling sp WriterClaims params
      inputs = MkPlanInputs (Val cs) w.path noScans ir.query.demands seeks (topSizes sz)
                 sp.catalogue (nameAt names) 0 WholeResult imports [] 0 [] KeepDeclaredRows (PinSeeding topPinEnv) in
  andThen (planned w.at (planRel inputs (planTerm ir.query))) $ \pr =>
  andThen (columnsOf ir.written.attributes) $ \cols =>
  andThen (occurrencesOf ixp pr.entry) $ \occs =>
  andThen (planForeignKeys names sp probeImports lawImports sz w params ir.foreignKeys afterQuery) $ \(checks, afterKeys) =>
  andThen (planConflict names sp imports sz w params ir.target ir.conflict afterKeys) $ \(conflict0, afterConflict) =>
  andThen (planInputChecks names sp imports sz w params ir.target ir.inputChecks afterConflict) $ \(inputChecks, afterChecks) =>
  andThen (planAppend names sp imports sz w params ir.change Appending ir.append afterChecks) $ \(appends, rest) =>
  andThen (planGrowth names sp imports sz w params ir.change ir.growth rest) $ \(grows, afterGrowth) =>
  andThen (case conflict0 of
             ReplaceByKey attrs dup _ =>
               mapOutcome (\(ixs, left) => (ReplaceByKey attrs dup ixs, Prelude.Nil, left))
                 (planNativeUniques names sp imports sz w params ir.target ir.uniques afterGrowth)
             _ =>
               mapOutcome (\(us, left) => (conflict0, us, left))
                 (planUniques names sp imports sz w params ir.change ir.target ir.uniques afterGrowth)) $ \(conflict, uniques, afterUniques) =>
  andThen (keyIdents ir.head ir.keyColumns) $ \keys =>
  let onKey = case conflict of
        ReplaceByKey attrs _ _ => ReplaceConflict keys attrs
        _ => if ir.nativeExclusion then SkipKeyConflict keys else SkipConflict in
  case projectDml sp.watched statement (DmlInsert (catTable sp.catalogue ir.target) cols onKey (map (\c => (c, c)) returned) (shapeOf cols ir.arity)) pr of
    DmlFailed (TermRefused rs) => Refused rs
    DmlFailed (TermInternal ice) => Internal ice
    DmlFailed ShapeOverArms => refuseAt w.at (NotImplemented OrderBeyondOneRegion)
    DmlFailed _ => Internal (MkIce InPlanCatalogue (Rejected PlanNotProjecting (SubjectDecl w.path)))
    DmlProjected stmt advice adv =>
      Done (appends ++ [ChangeStmt ir.change (InsertRows (arityOf keys ir.arity) OnPrimaryKey conflict inputChecks returned)
                         (MkStmt stmt advice adv occs ir.fact.binds (entryCost pr.entry)) checks] ++ grows ++ uniques, afterUniques)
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
        -- a stored column the term reads: one of the written columns (a computed key reads only what the insert
        -- writes), so one written by none is the engine's own error, never a guessed spelling
        itemOf : SqlIdent -> Outcome (SqlExpr (length params) NotNull)
        itemOf n = case lookupAssoc n (zip (forget cols) (forget items)) of
          Found e => Done e
          Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn (SubjectRelation ir.target)))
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

splitTargetSeek : {cs : CheckedSchema} -> {ixp : IndexPlan cs} -> {ih : Heading (rosterOf (envOf cs))} -> {ws : List (SeekDemand cs)}
               -> (k : KeyedKind {r = rosterOf (envOf cs)} cs ih) -> Seeks ixp (keyedKindDemands k ws)
               -> (Maybe (d : SeekDemand cs ** PlannedSeek ixp d), Seeks ixp ws)
splitTargetSeek (DeleteUnderIndexRows sk) (psk :: rest) = (Just (sk ** psk), rest)
splitTargetSeek (DeleteUnderIndexRows _) (Lost rest) = (Nothing, rest)
splitTargetSeek (SetColumns _) ss = (Nothing, ss)
splitTargetSeek DeleteRows ss = (Nothing, ss)
splitTargetSeek DeleteUnderRows ss = (Nothing, ss)

-- An update or delete by key planned as ONE statement, one snapshot (Plan.Dml's DmlKeyed prints it and its advice):
-- its input rows in their key's order, the change reaching each stored row by the relation's key index (or the planned
-- covering B-tree index for an erasable link's secondary-key delete), and the submitted keys no stored row held or
-- submitted twice, its rows (the lowering refuses the call on any). The target's alias is the statement's next free number.
planKeyed : {cs : CheckedSchema} -> {ixp : IndexPlan cs} -> IndexNames ixp.indexes -> (Spelling (rosterOf (envOf cs))) -> TotalMap QualName ImportTarget -> SizeEnv -> (WriteIR (rosterOf (envOf cs))) -> (params : List (StmtParam (rosterOf (envOf cs))))
         -> (kr : (KeyedReady {r = rosterOf (envOf cs)} cs)) -> {ws : List (SeekDemand cs)} -> Seeks ixp (keyedKindDemands kr.kind (kr.query.demands ++ appendDemands kr.remove (uniqueDemands kr.uniques ws)))
         -> Outcome (List (PlannedStmt {r = rosterOf (envOf cs)} ixp (length params)), Seeks ixp ws)
planKeyed names sp imports sz w params kr ss =
  let (targetPsk, ss0) = splitTargetSeek kr.kind ss
      (seeks, afterKeyed) = splitSeeks {xs = kr.query.demands} ss0
      statement = paramSpelling sp WriterClaims params
      inputs = MkPlanInputs (Val cs) w.path noScans kr.query.demands seeks (topSizes sz)
                 sp.catalogue (nameAt names) 0 WholeResult imports [] 0 [] KeepDeclaredRows (PinSeeding topPinEnv) in
  andThen (planned w.at (planRel inputs (planTerm kr.query))) $ \pr =>
  andThen (occurrencesOf ixp pr.entry) $ \occs =>
  let advDir = case kr.kind of { SetColumns _ => Updating; _ => Removing } in
  andThen (planAppend names sp imports sz w params kr.change advDir kr.remove afterKeyed) $ \(removes, afterRemoves) =>
  andThen (planNativeUniques names sp imports sz w params kr.target kr.uniques afterRemoves) $ \(uniques, rest) =>
  let targetIndex : Lookup (ix : Index cs ** (Elem ix ixp.indexes, List (Occurrence {r = rosterOf (envOf cs)} ixp)))
      targetIndex = case (kr.kind, targetPsk) of
        (DeleteUnderIndexRows _, Just (_ ** psk)) =>
          let sh = case serving psk of { KeyPrefix => KeySeek; ExactPrefix => PrefixSeek }
              occ = MkOccurrence (keyedTargetOcc pr)
                      (OwnRelation kr.target (catTable sp.catalogue kr.target))
                      (IndexSeek (seekIndex psk) (seekMember psk) (nameAt names (seekIndex psk) (seekMember psk)) sh)
                      Update [] in
          Found (seekIndex psk ** (seekMember psk, [occ]))
        (DeleteUnderIndexRows _, Nothing) => Missing
        _ => mapLookup (\(ix ** m) => (ix ** (m, []))) (keyIndexIn cs kr.target ixp.indexes) in
  case targetIndex of
    Missing => Internal (MkIce InPlanCatalogue (Missed (LookupMember MIndex (SubjectRelation kr.target))))
    Found (ix ** (member, extraOccs)) =>
      let col = \n => catAttribute sp.catalogue n
          qsIn = keyedInputAlias pr
          rowCol : Nat -> Nat -> Outcome (SqlExpr (length params) NotNull)
          rowCol Z pos = case indexList pos (attributes kr.input) of
            Found a => Done (ECol qsIn (catAttribute sp.catalogue a.attributeName))
            Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn (SubjectRelation kr.target)))
          rowCol _ _ = Internal (MkIce InPlanCatalogue (PastItsEnd MRow (SubjectRelation kr.target)))
          setRender : SqlRender (rosterOf (envOf cs)) (length params)
          setRender = MkSqlRender sp.catalogue ({ stmtColumn := rowCol } statement)
          setAssign : KeyedSet (rosterOf (envOf cs)) kr.input -> Outcome (SetAssign (length params))
          setAssign (MkKeyedSet a (MkAnyExpr _ e)) = mapOutcome (MkSetAssign (col a)) (exprSql setRender e)
          changeO : Outcome (KeyedChange (length params))
          changeO = case kr.kind of
            SetColumns (s ::: ss') =>
              andThen (setAssign s) (\s' => mapOutcome (\ss'' => SetKeyed (s' ::: ss'')) (gatherAll setAssign ss'))
            DeleteRows => Done DeleteKeyed
            DeleteUnderRows => Done DeleteUnderKeyed
            DeleteUnderIndexRows _ => Done DeleteUnderKeyed
          keyRef = PrimaryKeyOf kr.target in
      andThen changeO $ \change =>
      andThen (sp.constraintIdent keyRef) $ \keyName =>
      let violation = MkViolation (ViolatesConstraint keyRef) keyName kr.target
          refusals = MkKeyedRefusals violation violation
          arity = if kr.fact.oneRow then OneRowWritten else InKeyOrder (map col kr.key)
          reach = if isNil kr.uniques then NonKeyColumns else KeyColumns
          access = case kr.kind of
            SetColumns _ => UpdateByKey arity reach refusals uniques
            DeleteRows => DeleteByKey arity refusals
            DeleteUnderRows => DeleteByKey arity refusals
            DeleteUnderIndexRows _ => DeleteByKey arity refusals in
      let keyedShape = DmlKeyed (catTable sp.catalogue kr.target) ix (nameAt names ix member) member (map col kr.key) change in
      case projectDml sp.watched statement keyedShape pr of
        DmlProjected stmt advice adv => Done (removes ++ [ChangeStmt kr.change access (MkStmt stmt advice adv (extraOccs ++ occs) kr.fact.binds (addStmtCost (entryCost pr.entry) (dmlExtraCost keyedShape))) []], rest)
        DmlFailed (TermRefused rs) => Refused rs
        DmlFailed (TermInternal ice) => Internal ice
        DmlFailed _ => Internal (MkIce InPlanCatalogue (Rejected PlanNotProjecting (SubjectDecl w.path)))

planInserts : {cs : CheckedSchema} -> {ixp : IndexPlan cs} -> IndexNames ixp.indexes -> (Spelling (rosterOf (envOf cs)))
           -> TotalMap QualName ImportTarget -> TotalMap QualName ImportTarget -> TotalMap QualName ImportTarget -> SizeEnv -> (WriteIR (rosterOf (envOf cs)))
           -> (params : List (StmtParam (rosterOf (envOf cs)))) -> (irs : List (ChangeReady {r = rosterOf (envOf cs)} cs)) -> {ws : List (SeekDemand cs)}
           -> Seeks ixp (insertDemands irs ws) -> Outcome (List (PlannedStmt {r = rosterOf (envOf cs)} ixp (length params)), Seeks ixp ws)
planInserts _ _ _ _ _ _ _ _ [] ss = Done ([], ss)
planInserts names sp imports probeImports lawImports sz w params (InsertChange ir :: irs) ss =
  andThen (planInsert names sp imports probeImports lawImports sz w params ir ss) $ \(st, rest) =>
  mapOutcome (\(sts, left) => (st ++ sts, left)) (planInserts names sp imports probeImports lawImports sz w params irs rest)
planInserts names sp imports probeImports lawImports sz w params (KeyedChange kr :: irs) ss =
  andThen (planKeyed names sp imports sz w params kr ss) $ \(st, rest) =>
  mapOutcome (\(sts, left) => (st ++ sts, left)) (planInserts names sp imports probeImports lawImports sz w params irs rest)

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

-- A side's row-local selection spelled over a SQL alias (`g` for the locked parent, `c` for the outer child).
sideFilterSql : {0 ar : Nat} -> CatalogRender r -> SqlIdent -> (h : Heading r) -> SideRowsIR {r} h -> Outcome (List (SqlExpr ar NotNull))
sideFilterSql _ _ _ EveryRowIR = Done []
sideFilterSql cr alias h (SelectedIR tc) = mapOutcome (\e => [e]) (tupleCheckSqlOver cr h (\col => Done (ECol alias col)) tc)

-- The locking probe's statement: its rows planned (q_s), the parent sought by the planned pair seek `psk` and locked in
-- its key order (filtered by `parentRows` and projecting `parentProjected`), answering what `answers` states at the
-- parent's occurrence.
export
lockingStmt : {cs : CheckedSchema} -> {ixp : IndexPlan cs} -> PlanMemo -> IndexNames ixp.indexes -> (Spelling (rosterOf (envOf cs))) -> TotalMap QualName ImportTarget -> SizeEnv -> (WriteIR (rosterOf (envOf cs)))
           -> (params : List (StmtParam (rosterOf (envOf cs)))) -> (p : (ProbeReady {r = rosterOf (envOf cs)} cs)) -> Seeks ixp p.query.demands
           -> (parent : Decl (envOf cs) KRelation) -> NonEmpty (Nat, Nat) -> NonEmpty Nat
           -> SideRowsIR {r = rosterOf (envOf cs)} (heading (envOf cs) parent) -> ParentLock -> {d : SeekDemand cs} -> PlannedSeek ixp d
           -> (OccId -> Outcome (ProbeAnswers ixp (length params), List ((Occurrence {r = rosterOf (envOf cs)}) ixp)))
           -> Outcome (Stmt {r = rosterOf (envOf cs)} ixp (length params), PlanMemo)
lockingStmt memo names sp imports sz w params p mine parent lockPairs parentProjected parentRows share psk answers =
  let statement = paramSpelling sp WriterClaims params
      inputs = MkPlanInputs (Val cs) w.path noScans p.query.demands mine (topSizes sz) sp.catalogue (nameAt names) 0 WholeResult imports [] 0 [] KeepDeclaredRows (PinSeeding topPinEnv)
      ph = heading (envOf cs) parent
      parentName = declName (envOf cs) parent
      table = catTable sp.catalogue parentName
      pname = nameAt names (seekIndex psk) (seekMember psk) in
  andThen (planned w.at (planRelMemo memo inputs (planTerm p.query))) $ \(pr, m1) =>
  andThen (occurrencesOf ixp pr.entry) $ \occs =>
  andThen (gather1 (\(v, q) => andThen (spelledAt sp.catalogue w.path p.head v) (\vi => mapOutcome (\qi => (vi, qi)) (spelledAt sp.catalogue w.path ph q))) lockPairs) $ \lockIdents =>
  andThen (gather1 (spelledAt sp.catalogue w.path ph) parentProjected) $ \projIdents =>
  andThen (gather1 (spelledAt sp.catalogue w.path ph) (primaryKeyOf cs parent)) $ \parentKey =>
  let occ = MkOccId pr.nextFree in
  andThen (sideFilterSql sp.catalogue (aliasIdent occ) (heading (envOf cs) parent) parentRows) $ \parentFilter =>
  andThen (answers occ) $ \(ans, answerOccs) =>
  let probeShape = DmlLockingProbe table occ (seekIndex psk) pname (seekMember psk) lockIdents projIdents parentFilter parentKey (rowShareOf share) ans in
  case projectDml sp.watched statement probeShape pr of
    DmlProjected st advice adv =>
      andThen (checkJudgePin (CheckLawPin p.inclusion) w pr.entry) $ \() =>
      Done (MkStmt st advice adv (occs ++ MkOccurrence occ (OwnRelation parentName table) (IndexSeek (seekIndex psk) (seekMember psk) pname (seekShapeOf psk)) (lockModeOf share) [] :: answerOccs) [] (addStmtCost (entryCost pr.entry) (dmlExtraCost probeShape)), m1)
    DmlFailed (TermRefused rs) => Refused rs
    DmlFailed (TermInternal ice) => Internal ice
    DmlFailed _ => Internal (MkIce InPlanCatalogue (Rejected PlanNotProjecting (SubjectDecl w.path)))

-- A probe's statement by how it reads its parent: plainly, its term's plan; locking, its rows' plan (q_s) under the lock
-- of the parent rows at their values (Plan.Dml's DmlLockingProbe), the parent sought by its pair seek and locked in its
-- key order, a child's rows by theirs. The statement's facts: its rows' plan's occurrences, the parent's (locked in the
-- check's mode) and the child's.
planLocked : {cs : CheckedSchema} -> {ixp : IndexPlan cs} -> PlanMemo -> IndexNames ixp.indexes -> (Spelling (rosterOf (envOf cs))) -> TotalMap QualName ImportTarget -> SizeEnv -> (WriteIR (rosterOf (envOf cs)))
          -> (params : List (StmtParam (rosterOf (envOf cs)))) -> (p : (ProbeReady {r = rosterOf (envOf cs)} cs)) -> Seeks ixp p.query.demands
          -> (rd : ProbeRead cs) -> Seeks ixp (readDemands rd) -> Outcome (Stmt {r = rosterOf (envOf cs)} ixp (length params), PlanMemo)
planLocked memo names sp imports sz w params p mine ReadsPlainly _ =
  planProbeStmtMemo (CheckLawPin p.inclusion) memo names sp imports sz w params AsPlanned (MkProbeTerm p.head p.query) mine
planLocked memo names sp imports sz w params p mine (LocksParents parent _ lockPairs proj parentRows share (ArrivalsAnswer key)) (psk :: _) =
  andThen (gather1 (spelledAt sp.catalogue w.path p.head) key) $ \keyIdents =>
  lockingStmt memo names sp imports sz w params p mine parent lockPairs proj parentRows share psk (\_ => Done (ArrivingRows keyIdents, []))
planLocked memo names sp imports sz w params p mine (LocksParents parent _ lockPairs proj parentRows share (ChildrenAnswer child _ cpairs sumMatches childRows)) (psk :: csk :: _) =
  let ch = heading (envOf cs) child
      childName = declName (envOf cs) child
      cname = nameAt names (seekIndex csk) (seekMember csk) in
  andThen (gatherAll (\(v, c) => andThen (spelledAt sp.catalogue w.path p.head v) (\vi => mapOutcome (\ci => (vi, ci)) (spelledAt sp.catalogue w.path ch c))) cpairs) $ \cpairIdents =>
  andThen (gather1 (spelledAt sp.catalogue w.path ch) (ascending (primaryKeyOf cs child))) $ \keyIdents =>
  lockingStmt memo names sp imports sz w params p mine parent lockPairs proj parentRows share psk (\occ =>
    let rAlias = aliasIdent (MkOccId (occ.occNumber + 4))
        childOcc = MkOccId (occ.occNumber + 7)
        cAlias = aliasIdent childOcc
        sumConds : ChildSumMatch -> Outcome (List (SqlExpr (length params) NotNull))
        sumConds (MkChildSumMatch ip cp tg fl) = case indexList cp (attributes ch) of
          Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn (SubjectDecl w.path)))
          Found a =>
            andThen (spelledAt sp.catalogue w.path p.head ip) $ \rCol =>
            let cellSql = ECol cAlias (catAttribute sp.catalogue a.attributeName) in
            andThen (sp.catalogue.catSums.sumTagOf a.attributeTy tg) $ \tagLit =>
            mapOutcome (\fldSql => [EBinOp OpEq (sp.catalogue.catSums.sumTag cellSql) tagLit, EBinOp OpEq fldSql (ECol rAlias rCol)])
              (sp.catalogue.catSums.sumField a.attributeTy cellSql tg fl) in
    andThen (sideFilterSql sp.catalogue cAlias (heading (envOf cs) child) childRows) $ \baseFilter =>
    mapOutcome (\extra =>
      (ChildrenAt (catTable sp.catalogue childName) (seekIndex csk) cname (seekMember csk) cpairIdents (baseFilter ++ concat extra) keyIdents,
       [MkOccurrence childOcc (OwnRelation childName (catTable sp.catalogue childName))
          (IndexSeek (seekIndex csk) (seekMember csk) cname (seekShapeOf csk)) Unlocked []]))
      (gatherAll sumConds sumMatches))
planLocked memo names sp imports sz w params p mine (LocksParents parent _ lockPairs proj parentRows share (KeyedChildrenAnswer child _ keyPairs sumKeyMatches checkPairs childRows)) (psk :: csk :: _) =
  let ch = heading (envOf cs) child
      ph = heading (envOf cs) parent
      childName = declName (envOf cs) child
      cname = nameAt names (seekIndex csk) (seekMember csk) in
  andThen (gatherAll (\(v, c) => andThen (spelledAt sp.catalogue w.path p.head v) (\vi => mapOutcome (\ci => (vi, ci)) (spelledAt sp.catalogue w.path ch c))) keyPairs) $ \keyPairIdents =>
  andThen (gather1 (spelledAt sp.catalogue w.path ch) (ascending (primaryKeyOf cs child))) $ \keyIdents =>
  lockingStmt memo names sp imports sz w params p mine parent lockPairs proj parentRows share psk (\occ =>
    let rAlias = aliasIdent (MkOccId (occ.occNumber + 4))
        childOcc = MkOccId (occ.occNumber + 7)
        cAlias = aliasIdent childOcc
        sumMatchConds : ChildSumMatch -> Outcome (List (SqlExpr (length params) NotNull))
        sumMatchConds (MkChildSumMatch ip cp tg fl) = case indexList cp (attributes ch) of
          Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn (SubjectDecl w.path)))
          Found a =>
            andThen (spelledAt sp.catalogue w.path p.head ip) $ \rCol =>
            let cellSql = ECol cAlias (catAttribute sp.catalogue a.attributeName) in
            andThen (sp.catalogue.catSums.sumTagOf a.attributeTy tg) $ \tagLit =>
            mapOutcome (\fldSql => [EBinOp OpEq (sp.catalogue.catSums.sumTag cellSql) tagLit, EBinOp OpEq fldSql (ECol rAlias rCol)])
              (sp.catalogue.catSums.sumField a.attributeTy cellSql tg fl)
        checkTagGuard : (Nat, SideRead, Nat) -> Outcome (List (SqlExpr (length params) NotNull))
        checkTagGuard (cp, AsSumField tg _, _) = case indexList cp (attributes ch) of
          Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn (SubjectDecl w.path)))
          Found a =>
            let cellSql = ECol cAlias (catAttribute sp.catalogue a.attributeName) in
            mapOutcome (\tagLit => [EBinOp OpEq (sp.catalogue.catSums.sumTag cellSql) tagLit])
              (sp.catalogue.catSums.sumTagOf a.attributeTy tg)
        checkTagGuard _ = Done []
        checkExpr : (Nat, SideRead, Nat) -> Outcome (SqlExpr (length params) NotNull, SqlIdent)
        checkExpr (cp, AsValue, qp) =
          andThen (spelledAt sp.catalogue w.path ch cp) (\ci =>
          mapOutcome (\qi => (ECol cAlias ci, qi)) (spelledAt sp.catalogue w.path ph qp))
        checkExpr (cp, AsSumField tg fl, qp) = case indexList cp (attributes ch) of
          Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn (SubjectDecl w.path)))
          Found a =>
            let cellSql = ECol cAlias (catAttribute sp.catalogue a.attributeName) in
            andThen (sp.catalogue.catSums.sumField a.attributeTy cellSql tg fl) (\fldSql =>
            mapOutcome (\qi => (fldSql, qi)) (spelledAt sp.catalogue w.path ph qp))
        checkExpr _ = Internal (MkIce InPlanCatalogue (PastItsEnd MColumn (SubjectDecl w.path))) in
    andThen (gather1 checkExpr checkPairs) $ \checkPairExprs =>
    andThen (sideFilterSql sp.catalogue cAlias (heading (envOf cs) child) childRows) $ \baseFilter =>
    andThen (gatherAll sumMatchConds sumKeyMatches) $ \keyExtra =>
    mapOutcome (\tagExtra =>
      (ChildrenOfKeyed (catTable sp.catalogue childName) (seekIndex csk) cname (seekMember csk) keyPairIdents checkPairExprs
         (baseFilter ++ concat keyExtra ++ concat tagExtra) keyIdents,
       [MkOccurrence childOcc (OwnRelation childName (catTable sp.catalogue childName))
          (IndexSeek (seekIndex csk) (seekMember csk) cname (seekShapeOf csk)) Unlocked []]))
      (gatherAll checkTagGuard (neToList checkPairs)))
-- a lock's seek is its statement's own, never a candidate: one the pruned plan lost is the usage walk's miss
planLocked _ _ _ _ _ w _ _ _ (LocksParents _ _ _ _ _ _ (ArrivalsAnswer _)) (Lost _) = Internal (MkIce InPlanCatalogue (Disagreed SeekPruned (SubjectDecl w.path)))
planLocked _ _ _ _ _ w _ _ _ (LocksParents _ _ _ _ _ _ (ChildrenAnswer _ _ _ _ _)) (Lost _) = Internal (MkIce InPlanCatalogue (Disagreed SeekPruned (SubjectDecl w.path)))
planLocked _ _ _ _ _ w _ _ _ (LocksParents _ _ _ _ _ _ (ChildrenAnswer _ _ _ _ _)) (_ :: Lost _) = Internal (MkIce InPlanCatalogue (Disagreed SeekPruned (SubjectDecl w.path)))
planLocked _ _ _ _ _ w _ _ _ (LocksParents _ _ _ _ _ _ (KeyedChildrenAnswer _ _ _ _ _ _)) (Lost _) = Internal (MkIce InPlanCatalogue (Disagreed SeekPruned (SubjectDecl w.path)))
planLocked _ _ _ _ _ w _ _ _ (LocksParents _ _ _ _ _ _ (KeyedChildrenAnswer _ _ _ _ _ _)) (_ :: Lost _) = Internal (MkIce InPlanCatalogue (Disagreed SeekPruned (SubjectDecl w.path)))

-- One commit-time probe planned against the installation's index plan with its own seeks: a plain probe's statement the
-- arrivals no parent holds (SELECT, the antijoin a NOT EXISTS over the parent's planned seek), its facts the plan's
-- occurrences (the parent's seek unlocked); a locking probe's its rows' plan under the lock of the parent rows they
-- rest on (planLocked); each binding the write's parameters as its insert does, with the violation a returned row is a
-- counterexample of.
planProbeMemo : {cs : CheckedSchema} -> {ixp : IndexPlan cs} -> PlanMemo -> IndexNames ixp.indexes -> (Spelling (rosterOf (envOf cs))) -> TotalMap QualName ImportTarget -> SizeEnv -> (WriteIR (rosterOf (envOf cs)))
             -> (params : List (StmtParam (rosterOf (envOf cs)))) -> (p : (ProbeReady {r = rosterOf (envOf cs)} cs)) -> Seeks ixp (probeReadyDemands p) -> Outcome (PlannedProbe {r = rosterOf (envOf cs)} ixp (length params), PlanMemo)
planProbeMemo memo names sp imports sz w params (MkProbeReady inc child hd q rd) seeks =
  let (mine, locks) = splitSeeks {xs = q.demands} seeks in
  andThen (sp.constraintIdent inc) $ \name =>
  mapOutcome (\(st, m1) => (MkPlannedProbe (MkViolation (ViolatesConstraint inc) name child) st, m1))
    (planLocked memo names sp imports sz w params (MkProbeReady inc child hd q rd) mine rd locks)

planProbes : {cs : CheckedSchema} -> {ixp : IndexPlan cs} -> PlanMemo -> IndexNames ixp.indexes -> (Spelling (rosterOf (envOf cs))) -> TotalMap QualName ImportTarget -> SizeEnv -> (WriteIR (rosterOf (envOf cs)))
          -> (params : List (StmtParam (rosterOf (envOf cs)))) -> (ps : List (ProbeReady {r = rosterOf (envOf cs)} cs)) -> {ws : List (SeekDemand cs)}
          -> Seeks ixp (probeDemands ps ws) -> Outcome (List (PlannedProbe {r = rosterOf (envOf cs)} ixp (length params)), Seeks ixp ws, PlanMemo)
planProbes memo _ _ _ _ _ _ [] ss = Done ([], ss, memo)
planProbes memo names sp imports sz w params (p :: ps) ss =
  let (mine, rest) = splitSeeks {xs = probeReadyDemands p} ss in
  andThen (planProbeMemo memo names sp imports sz w params p mine) $ \(st, m1) =>
  mapOutcome (\(sts, left, m2) => (st :: sts, left, m2)) (planProbes m1 names sp imports sz w params ps rest)

-- Each split read planned, in change order: one SELECT of its stored rows, projecting its heading.
-- Uses `CheckSplitPin`: a split read whose source query is intentionally constant-filtered or whole-table (e.g. a
-- parameterless batch write's own declared rows) is admitted, whereas any dynamically-pinned split read (such as
-- `Doc[root = 0] ⋈ X[id = $1]`) enforces the exact same `unpinnedJudgeBlocks` planner backstop.
planSplits : {cs : CheckedSchema} -> {ixp : IndexPlan cs} -> PlanMemo -> IndexNames ixp.indexes -> (Spelling (rosterOf (envOf cs))) -> TotalMap QualName ImportTarget -> SizeEnv -> (WriteIR (rosterOf (envOf cs))) -> (params : List (StmtParam (rosterOf (envOf cs))))
          -> (ss : List (SplitReady {r = rosterOf (envOf cs)} cs)) -> {ws : List (SeekDemand cs)}
          -> Seeks ixp (splitDemands ss ws) -> Outcome (List (SplitRead {r = rosterOf (envOf cs)} ixp (length params)), Seeks ixp ws, PlanMemo)
planSplits memo _ _ _ _ _ _ [] ss = Done ([], ss, memo)
planSplits memo names sp imports sz w params (s :: rest) seeks =
  let (mine, others) = splitSeeks {xs = s.read.query.demands} seeks in
  andThen (planProbeStmtMemo CheckSplitPin memo names sp imports sz w params AsPlanned s.read mine) $ \(st, m1) =>
  mapOutcome (\(rs, left, m2) => (MkSplitRead s.feeds s.read.head st :: rs, left, m2)) (planSplits m1 names sp imports sz w params rest others)

-- One read-back planned against the installation's index plan with its own seeks: a SELECT the write function runs
-- after its last statement, under the writer side's claims (the caller's, which the function copied), binding the
-- write's statement parameters (its call's, its split reads' and its added tuples' arrays), its facts the plan's
-- occurrences.
planReadBackMemo : {cs : CheckedSchema} -> {ixp : IndexPlan cs} -> PlanMemo -> IndexNames ixp.indexes -> (Spelling (rosterOf (envOf cs))) -> TotalMap QualName ImportTarget -> (WriteIR (rosterOf (envOf cs)))
                -> (params : List (StmtParam (rosterOf (envOf cs)))) -> (rb : (ReadBackReady {r = rosterOf (envOf cs)} cs))
                -> Seeks ixp (backDemands rb) -> Outcome (PlannedReadBack {r = rosterOf (envOf cs)} ixp (length params), PlanMemo)
planReadBackMemo memo names sp imports w params rb seeks =
  let (mine, theirs) = splitSeeks {xs = rb.demands} seeks
      statement = paramSpelling sp WriterClaims params
      inputs = MkPlanInputs (Val cs) w.path noScans rb.demands mine (topSizes rb.sizes) sp.catalogue (nameAt names) 0 WholeResult imports [] 0 [] KeepDeclaredRows DefaultSeeding in
  andThen (planned w.at (planRelMemo memo inputs rb.term)) $ \(pr, m1) =>
  andThen (occurrencesOf ixp pr.entry) $ \occs =>
  andThen (projected w.at statement AsPlanned pr.entry) $ \p =>
  mapOutcome (\(ks, m2) => (MkPlannedReadBack rb.name rb.head p.statement p.advice p.advised occs ks (entryCost pr.entry), m2))
    (planChildrenMemo m1 names sp WriterClaims w.path noScans w.at rb.sizes imports params rb.children theirs)

planReadBacks : {cs : CheckedSchema} -> {ixp : IndexPlan cs} -> PlanMemo -> IndexNames ixp.indexes -> (Spelling (rosterOf (envOf cs))) -> TotalMap QualName ImportTarget -> (WriteIR (rosterOf (envOf cs)))
             -> (params : List (StmtParam (rosterOf (envOf cs))))
             -> (rbs : List (ReadBackReady {r = rosterOf (envOf cs)} cs)) -> {ws : List (SeekDemand cs)}
             -> Seeks ixp (readBackDemands rbs ws) -> Outcome (List (PlannedReadBack {r = rosterOf (envOf cs)} ixp (length params)), Seeks ixp ws, PlanMemo)
planReadBacks memo _ _ _ _ _ [] ss = Done ([], ss, memo)
planReadBacks memo names sp imports w params (rb :: rbs) ss =
  let (mine, rest) = splitSeeks {xs = backDemands rb} ss in
  andThen (planReadBackMemo memo names sp imports w params rb mine) $ \(b, m1) =>
  mapOutcome (\(bs, left, m2) => (b :: bs, left, m2)) (planReadBacks m1 names sp imports w params rbs rest)

||| Where a statement is planned: the program or relation asking (its demands' origin), the relations it declares read
||| whole, and its node.
record PlanSite where
  constructor MkPlanSite
  path : DeclPath
  scans : DeclaredScans
  at : JsonPath

-- A statement's rows planned with its own seeks, and their occurrences.
rowsPlanned : {cs : CheckedSchema} -> {ixp : IndexPlan cs} -> {0 h : Heading (rosterOf (envOf cs))} -> IndexNames ixp.indexes -> Spelling (rosterOf (envOf cs)) -> TotalMap QualName ImportTarget -> SizeEnv -> PlanSite
           -> (ds : List (SeekDemand cs)) -> Seeks ixp ds -> Rel {r = rosterOf (envOf cs)} [] [] h
           -> Outcome (PlannedRel {r = rosterOf (envOf cs)} ixp h, List (Occurrence {r = rosterOf (envOf cs)} ixp))
rowsPlanned names sp imports sz site ds seeks rows =
  let inputs = MkPlanInputs (Val cs) site.path site.scans ds seeks (topSizes sz) sp.catalogue (nameAt names) 0 WholeResult imports [] 0 [] KeepDeclaredRows (PinSeeding topPinEnv) in
  andThen (planned site.at (planRel inputs rows)) $ \pr =>
  mapOutcome (\occs => (pr, occs)) (occurrencesOf ixp pr.entry)

-- The data-changing statement a statement's rows' plan feeds, with that plan's advice.
dmlStmt : {0 cs : CheckedSchema} -> {ixp : IndexPlan cs} -> {0 ar : Nat} -> {0 h : Heading (rosterOf (envOf cs))} -> DeclPath -> Watched -> StatementSpelling (rosterOf (envOf cs)) ar
       -> List (Occurrence {r = rosterOf (envOf cs)} ixp) -> PlannedRel {r = rosterOf (envOf cs)} ixp h -> DmlShape ixp ar
       -> Outcome (Stmt {r = rosterOf (envOf cs)} ixp ar)
dmlStmt path watched statement occs planned shape = case projectDml watched statement shape planned of
  DmlProjected stmt advice adv => Done (MkStmt stmt advice adv occs [] (addStmtCost (entryCost planned.entry) (dmlExtraCost shape)))
  DmlFailed (TermRefused rs) => Refused rs
  DmlFailed (TermInternal ice) => Internal ice
  DmlFailed _ => Internal (MkIce InPlanCatalogue (Rejected PlanNotProjecting (SubjectDecl path)))

-- One statement of a stored relation's kernel planned against the installation's index plan with its own seeks: its
-- rows' query planned as any probe's, fed to the DELETE, UPDATE or INSERT of the stored table (Plan.Dml), the UPDATE's
-- and DELETE's target reached by the planned seek of its primary key (their SeekProof), an UPDATE setting only a row
-- that differs (record_image_ne, as a put's).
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
  andThen (rowsPlanned names sp emptyMap sz site ds mine rows) $ \(pr, occs) =>
  let cols = map (catAttribute sp.catalogue) key in
  mapOutcome (\st => ((DeleteRemoved, st), rest))
    (dmlStmt site.path sp.watched (paramSpelling sp WriterClaims params) occs pr
       (DmlDelete (catTable sp.catalogue rel) (seekIndex sk) (nameAt names (seekIndex sk) (seekMember sk))
          (MkSeekProof _ sk Refl (BindsColumn Refl)) (map (\c => (c, c)) cols) (\_, _ => []) (hookColumns 0 hooked)))
planKernel names sp sz site params hooked (ChangedReady rel t hd key others rows ds) (sk :: ss) =
  let (mine, rest) = splitSeeks {xs = ds} ss in
  andThen (rowsPlanned names sp emptyMap sz site ds mine rows) $ \(pr, occs) =>
  let cols = map (catAttribute sp.catalogue) key
      sets = map (catAttribute sp.catalogue) others
      differs = \g, q => EFnCall (Catalog FnRecordImageNe) [ERow (map (ECol g) sets), ERow (map (ECol q) sets)] in
  mapOutcome (\st => ((UpdateChanged, st), rest))
    (dmlStmt site.path sp.watched (paramSpelling sp WriterClaims params) occs pr
       (DmlUpdate (catTable sp.catalogue rel) (seekIndex sk) (nameAt names (seekIndex sk) (seekMember sk))
          (MkSeekProof _ sk Refl (BindsColumn Refl)) (map (\c => (c, c)) cols) (\q => map (\c => MkSetAssign c (ECol q c)) sets)
          (\g, q => [differs g q]) (hookOldNew hooked)))
-- a kernel's target seek is its key's, never a candidate: one the pruned plan lost is the usage walk's miss
planKernel _ _ _ site _ _ (RemovedReady _ _ _ _ _ _) (Lost _) = Internal (MkIce InPlanCatalogue (Disagreed SeekPruned (SubjectDecl site.path)))
planKernel _ _ _ site _ _ (ChangedReady _ _ _ _ _ _ _) (Lost _) = Internal (MkIce InPlanCatalogue (Disagreed SeekPruned (SubjectDecl site.path)))
planKernel names sp sz site params hooked (AddedReady rel hd conflict rows ds) ss =
  let (mine, rest) = splitSeeks {xs = ds} ss in
  andThen (rowsPlanned names sp emptyMap sz site ds mine rows) $ \(pr, occs) =>
  case map (\a => catAttribute sp.catalogue a.attributeName) (attributes hd) of
    [] => Internal (MkIce InPlanCatalogue (WasEmpty (EmptyOf MColumn) (SubjectRelation rel)))
    (c :: more) =>
      mapOutcome (\st => ((InsertAdded, st), rest))
        (dmlStmt site.path sp.watched (paramSpelling sp WriterClaims params) occs pr
           (DmlInsert (catTable sp.catalogue rel) (c ::: more) conflict (hookColumns 0 hooked) AsPlanned))

planKernels : {cs : CheckedSchema} -> {ixp : IndexPlan cs} -> IndexNames ixp.indexes -> (Spelling (rosterOf (envOf cs))) -> SizeEnv -> PlanSite
           -> (params : List (StmtParam (rosterOf (envOf cs)))) -> (hooked : List SqlIdent) -> (ks : List (KernelReady {r = rosterOf (envOf cs)} cs)) -> {ws : List (SeekDemand cs)}
           -> Seeks ixp (maintainDemands ks ws) -> Outcome (List (KernelStatement, Stmt {r = rosterOf (envOf cs)} ixp (length params)), Seeks ixp ws)
planKernels _ _ _ _ _ _ [] ss = Done ([], ss)
planKernels names sp sz site params hooked (k :: ks) ss =
  andThen (planKernel names sp sz site params hooked k ss) $ \(st, rest) =>
  mapOutcome (\(sts, left) => (st :: sts, left)) (planKernels names sp sz site params hooked ks rest)


kernelText : KernelStatement -> String
kernelText DeleteRemoved = "delete-removed"
kernelText UpdateChanged = "update-changed"
kernelText InsertAdded = "insert-added"
kernelText AddWeights = "add-weights"
kernelText DropZeros = "drop-zeros"
kernelText InsertNew = "insert-new"

-- A call of a stored relation's maintenance planned (a write's, or a cascade of another relation's maintenance): its
-- reached keys' query planned with its own seeks, the function (the relation's planned maintenance) called once over
-- them.
planCallStmts : {cs : CheckedSchema} -> {ixp : IndexPlan cs} -> IndexNames ixp.indexes -> (Spelling (rosterOf (envOf cs))) -> TotalMap QualName ImportTarget -> SizeEnv -> PlanSite
             -> (params : List (StmtParam (rosterOf (envOf cs)))) -> List (QualName, Obj) -> (calls : List (CallReady {r = rosterOf (envOf cs)} cs)) -> {ws : List (SeekDemand cs)}
             -> Seeks ixp (callDemands calls ws) -> Outcome (List (QualName, Stmt {r = rosterOf (envOf cs)} ixp (length params)), Seeks ixp ws)
planCallStmts _ _ _ _ _ _ _ [] ss = Done ([], ss)
planCallStmts names sp imports sz site params fns (c :: more) ss =
  let (mine, rest) = splitSeeks {xs = c.reached.demands} ss in
  andThen (rowsPlanned names sp imports sz site c.reached.demands mine (planTerm c.reached)) $ \(pr, occs) =>
  andThen (case (lookupAssoc c.relation fns, map typed (attributes c.keys)) of
             (Found fn, k :: ks) =>
               dmlStmt site.path sp.watched (paramSpelling sp WriterClaims params) occs pr
                 (DmlMaintainCall (Internals sp.catalogue.sqlNames.root fn) (MkOccId pr.nextFree) (k ::: ks) (wholeOf c.scope))
             (Missing, _) => Internal (MkIce InPlanCatalogue (Missed (LookupDecl (MkDeclPath DeclRelation c.relation))))
             (_, []) => Internal (MkIce InPlanCatalogue (WasEmpty (EmptyOf MKey) (SubjectRelation c.relation)))) $ \st =>
  mapOutcome (\(sts, left) => ((c.relation, st) :: sts, left)) (planCallStmts names sp imports sz site params fns more rest)
  where
    typed : Attribute (rosterOf (envOf cs)) -> (SqlIdent, SqlType)
    typed a = (catAttribute sp.catalogue a.attributeName, sqlTypeOf sp.catalogue.catSpell sp.catalogue.sqlNames a.attributeTy)
    wholeOf : CallScope -> List Nat
    wholeOf ByKeys = []
    wholeOf (ByGroups gs) = forget gs

maintenancesDemands : List (MaintenanceReady {r} cs) -> List (SeekDemand cs) -> List (SeekDemand cs)
maintenancesDemands [] ws = ws
maintenancesDemands (m :: ms) ws = maintainDemands m.kernels (callDemands m.cascades (maintenancesDemands ms ws))

-- A relation's groups' lock (groupLock), where it has groups: each group its constants as SQL literals.
groupLocks : QualName -> List (List (SqlExpr n NotNull)) -> SqlExpr n NotNull -> Lookup (List (SelectStmt n))
groupLocks rel gs whole = case the (List (List1 (SqlExpr n NotNull))) (concatMap (\g => case g of { (x :: xs) => [x ::: xs]; [] => [] }) gs) of
  [] => Found []
  (g :: rest) => mapLookup (\l => [l]) (groupLock rel (g ::: rest) whole)

planMaintenances : {cs : CheckedSchema} -> {ixp : IndexPlan cs} -> IndexNames ixp.indexes -> (Spelling (rosterOf (envOf cs))) -> SizeEnv
                -> List (QualName, Obj) -> (ms : List (MaintenanceReady {r = rosterOf (envOf cs)} cs)) -> {ws : List (SeekDemand cs)}
                -> Seeks ixp (maintenancesDemands ms ws) -> Outcome (List (PlannedMaintenance {r = rosterOf (envOf cs)} ixp), Seeks ixp ws)
planMaintenances _ _ _ _ [] ss = Done ([], ss)
planMaintenances names sp sz fns (m :: ms) ss =
  let site = MkPlanSite (MkDeclPath DeclRelation m.relation) noScans m.at
      -- a cascade reads every column of the captured rows (its dependent's key may be read off any), a hook its own
      hooked = hookedColumns m.hooks ++ concatMap (\_ => positionsOf m.stored) (take 1 m.cascades)
      captured = sort (nub hooked) in
  -- each captured position is a column of the stored heading (a hook's columns and a cascade's are its positions):
  -- one past it is the engine's own error, never a column dropped from the function's parameters
  andThen (gatherAll (\j => case indexList j (attributes m.stored) of
                              Found a => Done a
                              Missing => Internal (MkIce InPlanCatalogue (PastItsEnd MColumn (SubjectRelation m.relation)))) captured) $ \capturedAttrs =>
  let hookedIdents = map (\a => catAttribute sp.catalogue a.attributeName) capturedAttrs
      params = maintenanceParams m.keys capturedAttrs in
  andThen (planKernels names sp sz site params hookedIdents m.kernels ss) $ \(sts, afterKernels) =>
  andThen (planCallStmts names sp emptyMap sz site params fns m.cascades afterKernels) $ \(cascades, rest) =>
  andThen (rowsParamAt params (ByName reachedParam.text) m.keys) $ \bound =>
  -- the reached keys are the function's own column arrays (ColumnOf), never a caller's row array
  andThen (case bound of
             ColumnArrays as => Done as
             RowArray _ => Internal (MkIce InPlanCatalogue (Mistyping (TwoHeadings (SubjectRelation m.relation))))) $ \arrays =>
  andThen (rowsParamAt params (ByName (show MkWholeGroups)) wholeHeading) $ \wholeBound =>
  andThen (case wholeBound of
             ColumnArrays (w ::: _) => Done w
             RowArray _ => Internal (MkIce InPlanCatalogue (Mistyping (TwoHeadings (SubjectRelation m.relation))))) $ \whole =>
  andThen (gatherAll (\g => gatherAll (\(_, t, l) => sqlLit sp.catalogue.catSpell sp.catalogue.sqlNames t l) (forget g)) m.groups) $ \constants =>
  case map (\a => catAttribute sp.catalogue a.attributeName) (attributes m.keys) of
   [] => Internal (MkIce InPlanCatalogue (WasEmpty (EmptyOf MKey) (SubjectRelation m.relation)))
   (k :: ks) => case (maintenanceLock m.relation (k ::: ks) arrays whole, groupLocks m.relation constants whole) of
    (Found keyLock, Found groupLocked) =>
     let locks = groupLocked ++ [keyLock]
         lock1 = case groupLocked of { [] => keyLock ::: []; (gl :: _) => gl ::: [keyLock] }
         text = "maintain " ++ m.relation.schema.schemaText ++ "." ++ m.relation.name.userNameText ++ "\n" ++ concatMap (\l => printSql (StmtSelect l) ++ "\n") locks
                ++ concatMap (\(kn, st) => kernelText kn ++ "\n" ++ printAdvice st.advice ++ "\n" ++ printBody st.sql ++ "\n") sts
                ++ concatMap (\(q, st) => "cascade " ++ q.schema.schemaText ++ "." ++ q.name.userNameText ++ "\n" ++ printAdvice st.advice ++ "\n" ++ printBody st.sql ++ "\n") cascades
         name = Content WriteFn (contentOf WriteFn (bytesFromUtf8 text))
         planned = MkPlannedMaintenance m.relation m.keys params lock1 sts cascades name m.stored m.hooks captured in
     mapOutcome (\(ps, left) => (planned :: ps, left)) (planMaintenances names sp sz ((m.relation, name) :: fns) ms rest)
    _ => Internal (MkIce InPlanCatalogue (WasEmpty (EmptyOf MKey) (SubjectRelation m.relation)))

planEraseGuardMemo : {cs : CheckedSchema} -> {ixp : IndexPlan cs} -> PlanMemo -> IndexNames ixp.indexes -> (Spelling (rosterOf (envOf cs)))
                  -> TotalMap QualName ImportTarget -> SizeEnv -> (WriteIR (rosterOf (envOf cs))) -> (params : List (StmtParam (rosterOf (envOf cs))))
                  -> (eg : EraseGuardReady {r = rosterOf (envOf cs)} cs) -> Seeks ixp eg.guardProbe.query.demands
                  -> Outcome (PlannedProbe {r = rosterOf (envOf cs)} ixp (length params), PlanMemo)
planEraseGuardMemo memo names sp imports sz w params eg ss =
  let ref = ConstraintDecl eg.constraint in
  andThen (sp.constraintIdent ref) $ \name =>
  mapOutcome (\(st, m1) => (MkPlannedProbe (MkViolation (ViolatesConstraint ref) name eg.constraint) st, m1))
    (planProbeStmtMemo (CheckLawPin ref) memo names sp imports sz w params AsPlanned eg.guardProbe ss)

planEraseGuards : {cs : CheckedSchema} -> {ixp : IndexPlan cs} -> PlanMemo -> IndexNames ixp.indexes -> (Spelling (rosterOf (envOf cs)))
               -> TotalMap QualName ImportTarget -> SizeEnv -> (WriteIR (rosterOf (envOf cs))) -> (params : List (StmtParam (rosterOf (envOf cs))))
               -> (egs : List (EraseGuardReady {r = rosterOf (envOf cs)} cs)) -> {ws : List (SeekDemand cs)}
               -> Seeks ixp (eraseGuardDemands egs ws) -> Outcome (List (PlannedProbe {r = rosterOf (envOf cs)} ixp (length params)), Seeks ixp ws, PlanMemo)
planEraseGuards memo _ _ _ _ _ _ [] ss = Done ([], ss, memo)
planEraseGuards memo names sp imports sz w params (eg :: egs) ss =
  let (mine, rest) = splitSeeks {xs = eg.guardProbe.query.demands} ss in
  andThen (planEraseGuardMemo memo names sp imports sz w params eg mine) $ \(p, m1) =>
  mapOutcome (\(ps, left, m2) => (p :: ps, left, m2)) (planEraseGuards m1 names sp imports sz w params egs rest)

planGuard : {cs : CheckedSchema} -> {ixp : IndexPlan cs} -> {cat : AC.Catalogue} -> (rp : RobustPlan cat) -> (ix : ProgramIx cat dp)
         -> IndexNames ixp.indexes -> (Spelling (rosterOf (envOf cs))) -> TotalMap QualName ImportTarget -> SizeEnv -> (WriteIR (rosterOf (envOf cs))) -> (params : List (StmtParam (rosterOf (envOf cs))))
         -> (g : (GuardReady {r = rosterOf (envOf cs)} cs)) -> {ws : List (SeekDemand cs)} -> Seeks ixp (guardDemands g ws)
         -> Outcome (Decision {r = rosterOf (envOf cs)} ixp rp ix (length params), Seeks ixp ws)
planGuard _ _ _ _ _ _ _ _ Unguarded ss = Done (Direct, ss)
planGuard rp ix names sp imports sz w params (MatchRequired src v p) ss with (lockedAtEntry cs rp ix src) proof ok
  _ | False = refuseAt w.at (NotImplemented GuardWithoutSourceLock)
  _ | True =
    let (mine, rest) = splitSeeks {xs = p.query.demands} ss in
    mapOutcome (\st => (Require src ok v st, rest)) (planProbeStmt CheckSplitPin names sp imports sz w params AsPlanned p mine)

-- Place each stratum's MaintainCall statements right after that stratum's last change statement and before
-- the next stratum's first change statement (and final maintenance after the last stratum). Lower.Program.placed
-- keeps `k'` unchanged across MaintainCall (`changeOf = []`), so MaintainCall(afterStratum = k) runs after
-- all changes of stratum k and strictly before stratum k + 1's split fills.
interleaveMaintenance : {0 r : Roster} -> {0 ls : List (Heading r)} -> {0 s : CheckedSchema} -> {0 ixp : IndexPlan s} -> {0 ar : Nat}
                     -> List (Stratum r ls)
                     -> List (PlannedStmt {r} ixp ar)
                     -> List (Nat, PlannedStmt {r} ixp ar)
                     -> List (PlannedStmt {r} ixp ar)
interleaveMaintenance strata sts0 maint0 = go Z sts0 maint0
  where
    starts : List Nat
    starts = case strata of
      [] => []
      (st :: rest) => from (length (stratumChanges st)) rest
      where
        from : Nat -> List (Stratum r ls) -> List Nat
        from _ [] = []
        from n (x :: xs) = n :: from (n + length (stratumChanges x)) xs

    stratumOfChange : Nat -> Nat
    stratumOfChange c = length (filter (\x => x <= c) starts)

    stmtStratum : PlannedStmt {r} ixp ar -> Maybe Nat
    stmtStratum (ChangeStmt i _ _ _) = Just (stratumOfChange i)
    stmtStratum (AppendRun i _) = Just (stratumOfChange i)
    stmtStratum (AppendCheck i _ _) = Just (stratumOfChange i)
    stmtStratum (UniqueCheck i _) = Just (stratumOfChange i)
    stmtStratum (ExclusionCheck i _ _) = Just (stratumOfChange i)
    stmtStratum (GuardBeforeEffects _ _) = Nothing
    stmtStratum (MaintainCall _ _) = Nothing

    go : Nat -> List (PlannedStmt {r} ixp ar)
      -> List (Nat, PlannedStmt {r} ixp ar)
      -> List (PlannedStmt {r} ixp ar)
    go _ [] ms = map snd ms
    go cur (st :: rest) ms = case stmtStratum st of
      Just k =>
        if k > cur
          then let due = map snd (filter (\(j, _) => j < k) ms)
                   later = filter (\(j, _) => j >= k) ms in
               due ++ st :: go k rest later
          else st :: go cur rest ms
      Nothing => st :: go cur rest ms

-- One write planned against the installation's index plan with its own seeks (ownDemands). A write reading an
-- imported relation is planned once per principal, each plan reading that principal's barrier view (refused
-- NotARecipient where the publication is not offered to the principal); any other write is planned once for all its
-- principals. Outgoing FK probes and commit-time law probes resolve imported law targets through `lawImportTargets iv`.
planWriteMemo : {cs : CheckedSchema} -> {ixp : IndexPlan cs} -> {0 v : PolicyViews (rosterOf (envOf cs))} -> {cat : AC.Catalogue} -> (rp : RobustPlan cat) -> PlanMemo -> IndexNames ixp.indexes -> (Spelling (rosterOf (envOf cs)))
             -> ImportViews -> SizeEnv -> List (QualName, Obj) -> (wr : (WriteReady {r = rosterOf (envOf cs)} cs) v)
             -> Seeks ixp (ownDemands wr) -> Outcome (List (PlannedWrite {r = rosterOf (envOf cs)} v ixp cat rp), PlanMemo)
planWriteMemo rp memo names sp iv sz fns wr ss =
  let w = provedWriteIR wr.proved
      params = stmtParamsOf w.params
                 ++ concatMap (\(n, s) => map (SplitColumn n) s.read.head.attributes) (zip [0 .. length wr.splits] wr.splits)
                 ++ concatMap (\(q, as) => map (AddedColumn q) as)
                              (nubBy (\x, y => fst x == fst y)
                                 (map (\c => let q = relRefName c.target in
                                             (q, if elem q (writeAdded w) then c.targetHeading.attributes else foundedLead c))
                                      (writeChanges w)))
      lawImports = lawImportTargets iv
      reads : List QualName
      reads = Data.List.nub (concatMap (\t => case t of
                TouchRead q _ => case lookupMap q iv.byRelation of { Found _ => [q]; Missing => [] }
                _ => []) (writePlan (provedWriteProofs wr.proved).neHead).report.readTouches) in
  case programIx rp (provedWriteRef wr.proved).path of
    Missing => Internal (MkIce InPlanCatalogue (Missed (LookupDecl (provedWriteRef wr.proved).path)))
    Found ix =>
      case reads of
        [] => mapOutcome (\(pw, m) => ([pw], m)) (planFor memo w params ix emptyMap lawImports (provedWriteProofs wr.proved))
        _ :: _ => mapOutcome (\pws => (pws, memo)) (gatherAll (\p => andThen (viewsOf w reads p) (\vs => mapOutcome fst (planFor memo w params ix vs lawImports (neSingleton p)))) (neToList (provedWriteProofs wr.proved)))
  where
    viewsOf : WriteIR (rosterOf (envOf cs)) -> List QualName -> WriteProof v (provedWriteRef wr.proved) -> Outcome (TotalMap QualName ImportTarget)
    viewsOf w reads p =
      let u = (writePrincipal p).declName.name in
      mapOutcome mapFromList (gatherAll (\q => case lookupMap q iv.byRelation of
        Found b => case lookupMap u b.views of
          Found view => Done (q, MkImportTarget view b.plan b.barrier)
          Missing => refuseAt w.at (NotARecipient (identNameText iv.consumer) u.userNameText (identNameText b.publisher) b.publication)
        Missing => Internal (MkIce InPlanCatalogue (Missed (LookupDecl (MkDeclPath DeclRelation q))))) reads)

    planFor : PlanMemo -> WriteIR (rosterOf (envOf cs)) -> (params : List (StmtParam (rosterOf (envOf cs)))) -> ProgramIx cat (provedWriteRef wr.proved).path
           -> TotalMap QualName ImportTarget -> TotalMap QualName ImportTarget -> NonEmpty (WriteProof v (provedWriteRef wr.proved))
           -> Outcome (PlannedWrite {r = rosterOf (envOf cs)} v ixp cat rp, PlanMemo)
    planFor m0 w params ix imports lawImports proved =
      let probeImports = foldl (\acc, (q, t) => insertMap q t acc) imports (mapToList lawImports) in
      andThen (planGuard rp ix names sp imports sz w params wr.admission ss) $ \(decision, afterDecision) =>
      andThen (planEraseGuards m0 names sp probeImports sz w params wr.eraseGuards afterDecision) $ \(eraseGuards, afterGuards, m0') =>
      andThen (planSplits m0' names sp imports sz w params wr.splits afterGuards) $ \(splits, afterSplits, m1) =>
      andThen (planInserts names sp imports probeImports lawImports sz w params wr.changes afterSplits) $ \(sts, afterInserts) =>
      andThen (mapOutcome (\(xs, left) => (zip (map (.afterStratum) wr.maintenance) (map (\(q, st) => MaintainCall q st) xs), left))
                 (planCallStmts names sp imports sz (MkPlanSite w.path noScans w.at) params fns (map (.call) wr.maintenance) afterInserts)) $ \(maintained, afterMaintenance) =>
      andThen (planProbes m1 names sp probeImports sz w params wr.probes afterMaintenance) $ \(probes, afterProbes, m2) =>
      andThen (planReadBacks m2 names sp imports w params wr.readBacks afterProbes) $ \(backs, afterBacks, m3) =>
      andThen (planReadBacks m3 names sp imports w params wr.preState afterBacks) $ \(pre, afterPre, m4) =>
      mapOutcome (\(arms, _, m5) => (MkPlannedWrite (provedWriteRef wr.proved) w ix proved params decision eraseGuards splits (interleaveMaintenance w.strata sts maintained) probes backs pre arms, m5))
        (planReadBacks m4 names sp imports w params wr.arms afterPre)

    -- the lead attributes of a change into a write-once group's member (Analysis.Catalogue.foundingOf), in the group
    -- key's order: its statement returns them, and Lower.Founding founds the keys of the rows it added alone
    foundedLead : {0 ls : List (Heading (rosterOf (envOf cs)))} -> Write.Change (rosterOf (envOf cs)) ls -> List (Attribute (rosterOf (envOf cs)))
    foundedLead c = case relationNamed cs (relRefName c.target) of
      Found r => case foundingOf cs r of
        FoundsAt _ lead => concatMap (\col => case indexList (columnPos col) c.targetHeading.attributes of { Found a => [a]; Missing => [] })
                             (neToList lead)
        FoundsNone => []
      Missing => []

-- Every write planned, each with its own seeks: a write the planner refuses is kept from the catalogue, and every other
-- write is planned beside it.
planWrites : {cs : CheckedSchema} -> {ixp : IndexPlan cs} -> {0 v : PolicyViews (rosterOf (envOf cs))} -> {cat : AC.Catalogue} -> (rp : RobustPlan cat) -> PlanMemo -> IndexNames ixp.indexes -> (Spelling (rosterOf (envOf cs)))
          -> ImportViews -> SizeEnv -> List (QualName, Obj) -> (wrs : List ((WriteReady {r = rosterOf (envOf cs)} cs) v)) -> {ws : List (SeekDemand cs)}
          -> Seeks ixp (writesDemands wrs ws) -> Sifted (List (PlannedWrite {r = rosterOf (envOf cs)} v ixp cat rp), Seeks ixp ws)
planWrites rp memo names sp iv sz fns wrs ss =
  let (items, left) = splitWriteSeeks wrs ss
      plannedItems = parMap (runOne memo) items
   in mergeItems plannedItems left
  where
    WriteItem : Type
    WriteItem = (wr : WriteReady {r = rosterOf (envOf cs)} cs v ** Seeks ixp (ownDemands wr))

    splitWriteSeeks : (xs : List (WriteReady {r = rosterOf (envOf cs)} cs v)) -> {ws' : List (SeekDemand cs)}
                   -> Seeks ixp (writesDemands xs ws') -> (List WriteItem, Seeks ixp ws')
    splitWriteSeeks [] s = ([], s)
    splitWriteSeeks (wr :: rest) s =
      let (mine, after) = splitSeeks {xs = ownDemands wr} s
          (more, tailS) = splitWriteSeeks rest after
       in ((wr ** mine) :: more, tailS)

    runOne : PlanMemo -> WriteItem -> (Gathered, List (PlannedWrite {r = rosterOf (envOf cs)} v ixp cat rp))
    runOne m (wr ** mine) =
      case planWriteMemo rp m names sp iv sz fns wr mine of
        Done (p, _) => (Clear, p)
        o => (gathered o, [])

    mergeItems : List (Gathered, List (PlannedWrite {r = rosterOf (envOf cs)} v ixp cat rp)) -> Seeks ixp ws
              -> Sifted (List (PlannedWrite {r = rosterOf (envOf cs)} v ixp cat rp), Seeks ixp ws)
    mergeItems [] l = MkSifted Clear ([], l)
    mergeItems ((g1, p1) :: rest) l =
      case mergeItems rest l of
        MkSifted g2 (p2, l2) => MkSifted (g1 <+> g2) (p1 ++ p2, l2)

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
                   (MkReadIR path at Many [] (OutNode _ []) (MkNestedPlan (bindDerivedReads (definitionsOf ls) body) ByResultKey NoChildren) Unpaged [] scans NoPremise UnfoldedView)) $ \o =>
        case optimizedRead o of
          MkReadIR _ _ _ _ _ (MkNestedPlan {h = h'} root _ NoChildren) _ _ _ _ _ =>
            andThen (readingWithMode AsEmitted (MkSite reader path at) (refinementEqOf (rosterOf (envOf (schemaOf ls)))) owned [MkSomeRel [] [] h' root]) $ \reading =>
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

releaseDemands : List (ReleaseReady {r} k cs v) -> List (SeekDemand cs) -> List (SeekDemand cs)
releaseDemands [] ws = ws
releaseDemands (x :: xs) ws = x.demands ++ releaseDemands xs ws

-- One release planned against the installation's index plan with its own seeks: its statement binds nothing.
planRelease : {cs : CheckedSchema} -> {ixp : IndexPlan cs} -> {0 v : PolicyViews (rosterOf (envOf cs))} -> IndexNames ixp.indexes
           -> Spelling (rosterOf (envOf cs)) -> (rr : ReleaseReady {r = rosterOf (envOf cs)} k cs v) -> Seeks ixp rr.demands
           -> Outcome (PlannedDerivedRead {r = rosterOf (envOf cs)} k v ixp)
planRelease names sp rr seeks =
  let statement = paramSpelling sp ReaderClaims []
      inputs = MkPlanInputs (Val cs) rr.path rr.scans rr.demands seeks (topSizes rr.sizes) sp.catalogue (nameAt names) 0 WholeResult emptyMap [] 0 [] KeepDeclaredRows DefaultSeeding in
  andThen (planned rr.at (planRel inputs rr.term)) $ \pr =>
  andThen (occurrencesOf ixp pr.entry) $ \occs =>
  mapOutcome (\p => MkPlannedDerivedRead rr.released rr.head rr.releaseGates p.statement p.advice p.advised occs pr.entry rr.columnsRead)
    (projected rr.at statement AsPlanned pr.entry)

planReleases : {cs : CheckedSchema} -> {ixp : IndexPlan cs} -> {0 v : PolicyViews (rosterOf (envOf cs))} -> IndexNames ixp.indexes
            -> Spelling (rosterOf (envOf cs)) -> (rs : List (ReleaseReady {r = rosterOf (envOf cs)} k cs v))
            -> {ws : List (SeekDemand cs)} -> Seeks ixp (releaseDemands rs ws)
            -> Sifted (List (PlannedDerivedRead {r = rosterOf (envOf cs)} k v ixp), Seeks ixp ws)
planReleases _ _ [] ss = MkSifted Clear ([], ss)
planReleases names sp (x :: xs) ss =
  let (mine, rest) = splitSeeks {xs = x.demands} ss in
  siftCons (planRelease names sp x mine) (planReleases names sp xs rest)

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
                 (MkReadIR path at Many params (OutNode _ []) (MkNestedPlan (bindDerivedReads (definitionsOf ls) term) ByResultKey NoChildren) Unpaged [] scans NoPremise UnfoldedView)) $ \o =>
      case optimizedRead o of
        MkReadIR _ _ _ ps _ (MkNestedPlan {h = h'} root0 _ NoChildren) _ _ _ _ _ =>
          andThen (case pushGroupBindingsIn ReadPush deps root0 of
                     Unchanged => Done root0
                     Pushed t1 => mapOutcome optimizedTerm (optimizeRel facts t1)) $ \root =>
          mapOutcome (\ds => MkPubKeyReady pub j path at (optimizedSizes o) scans ps h' root ds)
            (demandsOfRel (schemaOf ls) deps scans path at root)
        _ => Internal (MkIce InPlanCatalogue (Missed (LookupDecl path)))

pubKeyDemands : List (PubKeyReady {r} cs) -> List (SeekDemand cs) -> List (SeekDemand cs)
pubKeyDemands [] ws = ws
pubKeyDemands (x :: xs) ws = x.demands ++ pubKeyDemands xs ws

-- One keyed publication read planned: its advice, the plan its importer's keyed read re-roots.
planPubKey : {cs : CheckedSchema} -> {ixp : IndexPlan cs} -> IndexNames ixp.indexes -> Spelling (rosterOf (envOf cs))
         -> (kr : PubKeyReady {r = rosterOf (envOf cs)} cs) -> Seeks ixp kr.demands -> Outcome (KeyPrefixAdvice, List ((Occurrence {r = rosterOf (envOf cs)}) ixp))
planPubKey names sp kr seeks =
  let params = stmtParamsOf kr.params
      statement = paramSpelling sp ReaderClaims params
      inputs = MkPlanInputs (Val cs) kr.path kr.scans kr.demands seeks (topSizes kr.sizes) sp.catalogue (nameAt names) 0 WholeResult emptyMap [] 0 [] KeepDeclaredRows DefaultSeeding in
  andThen (planned kr.at (planRel inputs kr.term)) $ \pr =>
  andThen (occurrencesOf ixp pr.entry) $ \occs =>
  mapOutcome (\p => (MkKeyPrefixAdvice kr.publication kr.bound p.advice, occs)) (projected kr.at statement AsPlanned pr.entry)

planPubKeys : {cs : CheckedSchema} -> {ixp : IndexPlan cs} -> IndexNames ixp.indexes -> Spelling (rosterOf (envOf cs))
          -> (ks : List (PubKeyReady {r = rosterOf (envOf cs)} cs)) -> {ws : List (SeekDemand cs)} -> Seeks ixp (pubKeyDemands ks ws)
          -> Sifted (List KeyPrefixAdvice, List ((Occurrence {r = rosterOf (envOf cs)}) ixp), Seeks ixp ws)
planPubKeys _ _ [] ss = MkSifted Clear ([], [], ss)
planPubKeys names sp (x :: xs) ss =
  let (mine, rest) = splitSeeks {xs = x.demands} ss in
  case planPubKeys names sp xs rest of
    MkSifted g (ps, more, left) => case planPubKey names sp x mine of
      Done (p, occs) => MkSifted g (p :: ps, occs ++ more, left)
      o => MkSifted (gathered o <+> g) (ps, more, left)

-- The derived relations the storage plan stores, each filled at its table's creation.
storedRelations : LogicalSet -> List QualName
storedRelations ls = map (.name) (filter (\d => case d.storage of { Stored _ => True; _ => False }) (storagePlanOf ls).decisions)

||| Each positioned page's rank index as its stored relation's row hook (Plan.Positioned): its Apply, called with the
||| removed and added rows' scope columns, then its order columns, so every write that changes the relation keeps the
||| counts its pages read. The hooks are the reads': a relation keeps a rank exactly where a page reads one, once however
||| many pages read it.
rankHooksOf : (cs : CheckedSchema) -> {0 v : PolicyViews (rosterOf (envOf cs))} -> Spelling (rosterOf (envOf cs))
           -> List ((Ready {r = rosterOf (envOf cs)} cs) v)
           -> Sifted (List ((Ready {r = rosterOf (envOf cs)} cs) v), List (QualName, RowHook))
rankHooksOf cs sp rds = case sifted (\rd => mapOutcome (\h => (rd, h)) (hookOf rd)) rds of
  MkSifted refused kept => MkSifted refused (map fst kept, nubBy (\(a, h), (b, g) => andB (a == b) (h.function == g.function)) (concatMap snd kept))
  where
    hookOf : (Ready {r = rosterOf (envOf cs)} cs) v -> Outcome (List (QualName, RowHook))
    hookOf rd = case rd.paged of
      PositionedRead d =>
        -- Provisional placeholder Apply name (AdviceOff, no callers); Lower.Program rewrites it to the finalized
        -- AdviceMode- and typed-shape-addressed RankApply name before hashing MaintainSource.
        let root = sp.catalogue.sqlNames.root in
        mapOutcome (\shape =>
          let ins = rankFnName root AdviceOff [] shape RankInsert
              del = rankFnName root AdviceOff [] shape RankDelete in
          [(d.relation, MkRowHook (rankFnName root AdviceOff [] shape (RankApply ins del))
                          (case d.scope of
                             [] => d.order
                             (s :: ss) => s ::: (ss ++ forget d.order)))])
          (rankShapeOf rd.at cs sp.catalogue d)
      _ => Done []

||| A stored relation's row hooks.
hooksOn : List (QualName, RowHook) -> QualName -> List RowHook
hooksOn hs rel = map snd (filter (\(q, _) => q == rel) hs)

-- ---------------------------------------------------------------------------------------------------------------
-- Round-2 index-plan pruning transport: re-index unchanged statements from the full `IndexPlan` to the pruned
-- subsequence `IndexPlan` when every seek in a statement (or write sub-statement) is identical between Round 1 and
-- Round 2, avoiding redundant decomposition, DPhyp enumeration, and SQL/advice projection while preserving all
-- formal proofs (`Elem`, `TableSeek`, `SeekProof`, `ValidLowering`, `TopSort`, `PlanAdvised`).

record IndexRemap (cs : CheckedSchema) (ixp, pruned : IndexPlan cs) where
  constructor MkIndexRemap
  byOldPos : TotalMap Nat (y : Index cs ** (Elem y pruned.indexes, Nat))

elemWithPos : (xs : List a) -> List (y : a ** (Elem y xs, Nat))
elemWithPos = go 0
  where
    go : Nat -> (ys : List a) -> List (y : a ** (Elem y ys, Nat))
    go _ [] = []
    go k (z :: zs) = (z ** (Here, k)) :: map (\(w ** (e, j)) => (w ** (There e, j))) (go (S k) zs)

buildIndexRemap : (cs : CheckedSchema) -> (ixp, pruned : IndexPlan cs) -> IndexRemap cs ixp pruned
buildIndexRemap cs ixp pruned = MkIndexRemap (match 0 ixp.indexes (elemWithPos pruned.indexes) emptyMap)
  where
    match : Nat -> List (Index cs) -> List (y : Index cs ** (Elem y pruned.indexes, Nat))
         -> TotalMap Nat (y : Index cs ** (Elem y pruned.indexes, Nat))
         -> TotalMap Nat (y : Index cs ** (Elem y pruned.indexes, Nat))
    match _ [] _ m = m
    match _ _ [] m = m
    match pos (x :: xs) ys@((y ** yn) :: yrest) m =
      if x == y
        then match (S pos) xs yrest (insertMap pos (y ** yn) m)
        else match (S pos) xs ys m

sameServing : Serving -> Serving -> Bool
sameServing ExactPrefix ExactPrefix = True
sameServing KeyPrefix KeyPrefix = True
sameServing _ _ = False

samePlannedSeek : {0 cs : CheckedSchema} -> {0 p1, p2 : IndexPlan cs} -> {0 d : SeekDemand cs}
               -> PlannedSeek p1 d -> PlannedSeek p2 d -> Bool
samePlannedSeek sk1 sk2 =
  seekIndex sk1 == seekIndex sk2 && sameServing (serving sk1) (serving sk2) && eqPrefix sk1 == eqPrefix sk2

-- Every demand kept the exact same planned seek (or stayed Lost) in `pruned`, guaranteeing identical
-- access lists, ScanKey indices, DP tie-breaks, SQL, and advice in Round 2.
sameSeeks : {0 cs : CheckedSchema} -> {0 p1, p2 : IndexPlan cs} -> {0 ds : List (SeekDemand cs)}
         -> Seeks p1 ds -> Seeks p2 ds -> Bool
sameSeeks [] [] = True
sameSeeks (s1 :: r1) (s2 :: r2) = samePlannedSeek s1 s2 && sameSeeks r1 r2
sameSeeks (Lost r1) (Lost r2) = sameSeeks r1 r2
sameSeeks _ _ = False

restrictedOfDemand : (cs : CheckedSchema) -> DeclaredScans -> (d : SeekDemand cs) -> Lookup (Restricted d)
restrictedOfDemand cs scans d with (isNil d.eqCols) proof eqP
  _ | False = Found (BindsColumn eqP)
  _ | True = case scanDecision scans (declName (envOf cs) d.demandRel) of
    Declared declared => Found (DeclaredWhole declared)
    Undeclared => checkOrder d
  where
    checkOrder : (d0 : SeekDemand cs) -> Lookup (Restricted d0)
    checkOrder d0 with (isNil d0.orderCols) proof ordP
      _ | False = Found (WalksInOrder ordP)
      _ | True = Missing

record SeekProofEntry (0 cs : CheckedSchema) (0 pruned : IndexPlan cs) where
  constructor MkSeekProofEntry
  ix : Index cs
  member : Elem ix pruned.indexes
  0 seekProof : SeekProof pruned ix

seekLifterOf : (cs : CheckedSchema) -> {0 ixp, pruned : IndexPlan cs} -> IndexRemap cs ixp pruned
            -> DeclaredScans -> {ds : List (SeekDemand cs)} -> Seeks pruned ds -> SeekLifter ixp pruned
seekLifterOf cs remap scans seeks2 =
  let proofByNewPos = collect seeks2 emptyMap in
  MkSeekLifter (liftTS proofByNewPos) remapPos
  where
    collect : {ks : List (SeekDemand cs)} -> Seeks pruned ks -> TotalMap Nat (SeekProofEntry cs pruned) -> TotalMap Nat (SeekProofEntry cs pruned)
    collect [] m = m
    collect (Lost rest) m = collect rest m
    collect {ks = d :: _} (sk :: rest) m =
      let m' = case restrictedOfDemand cs scans d of
                 Missing => m
                 Found restr =>
                   let mem = seekMember sk in
                   insertWithMap (\_, old => old) (elemToNat mem) (MkSeekProofEntry (seekIndex sk) mem (MkSeekProof d sk Refl restr)) m
       in collect rest m'

    remapPos : Nat -> Nat
    remapPos oldPos = case lookupMap oldPos remap.byOldPos of
      Found (_ ** (_, newPos)) => newPos
      Missing => oldPos

    liftTS : TotalMap Nat (SeekProofEntry cs pruned) -> {0 rel : QualName} -> TableSeek ixp rel -> Lookup (TableSeek pruned rel)
    liftTS byNew ts = case lookupMap (elemToNat ts.member) remap.byOldPos of
      Missing => Missing
      Found (_ ** (_, newPos)) => case lookupMap newPos byNew of
        Missing => Missing
        Found (MkSeekProofEntry ix mem' sp) => case decEq (declName (envOf cs) ix.indexRel) (declName (envOf cs) ts.index.indexRel) of
          Yes eq => Found (MkTableSeek ix mem' sp (trans eq ts.onRelation) ts.spelled ts.dir ts.shape ts.reads ts.eqCount)
          No _ => Missing

traverseLookup : (a -> Lookup b) -> List a -> Lookup (List b)
traverseLookup _ [] = Found []
traverseLookup f (x :: xs) = case f x of
  Missing => Missing
  Found y => mapLookup (y ::) (traverseLookup f xs)

liftProbe : {0 cs : CheckedSchema} -> {0 ixp, pruned : IndexPlan cs} -> IndexRemap cs ixp pruned
         -> Probe {r} ixp -> Lookup (Probe {r} pruned)
liftProbe remap (IndexSeek _ mem spelled shape) =
  mapLookup (\(y ** (mem', _)) => IndexSeek y mem' spelled shape) (lookupMap (elemToNat mem) remap.byOldPos)
liftProbe _ RowsScan = Found RowsScan
liftProbe _ TableScan = Found TableScan

liftOccurrence : {0 cs : CheckedSchema} -> {0 ixp, pruned : IndexPlan cs} -> IndexRemap cs ixp pruned
              -> Occurrence {r} ixp -> Lookup (Occurrence {r} pruned)
liftOccurrence remap (MkOccurrence occ own pr lock atSc) =
  mapLookup (\pr' => MkOccurrence occ own pr' lock atSc) (liftProbe remap pr)

liftOccurrences : {0 cs : CheckedSchema} -> {0 ixp, pruned : IndexPlan cs} -> IndexRemap cs ixp pruned
               -> List (Occurrence {r} ixp) -> Lookup (List (Occurrence {r} pruned))
liftOccurrences remap = traverseLookup (liftOccurrence remap)

liftStmt : {0 cs : CheckedSchema} -> {0 ixp, pruned : IndexPlan cs} -> IndexRemap cs ixp pruned
        -> Stmt {r} ixp ar -> Lookup (Stmt {r} pruned ar)
liftStmt remap (MkStmt sql adv advised occs binds cost) =
  mapLookup (\occs' => MkStmt sql adv advised occs' binds cost) (liftOccurrences remap occs)

liftNativeProbe : {0 cs : CheckedSchema} -> {0 ixp, pruned : IndexPlan cs} -> IndexRemap cs ixp pruned
               -> NativeProbe {r} cond ixp ar -> Lookup (NativeProbe {r} cond pruned ar)
liftNativeProbe remap (MkNativeProbe v pr) = mapLookup (MkNativeProbe v) (liftStmt remap pr)

liftIndexProbe : {0 cs : CheckedSchema} -> {0 ixp, pruned : IndexPlan cs} -> IndexRemap cs ixp pruned
              -> IndexProbe {r} ixp ar -> Lookup (IndexProbe {r} pruned ar)
liftIndexProbe remap (UniqueNativeProbe np) = mapLookup UniqueNativeProbe (liftNativeProbe remap np)
liftIndexProbe remap (ExclusionNativeProbe np) = mapLookup ExclusionNativeProbe (liftNativeProbe remap np)

liftConflictRead : {0 cs : CheckedSchema} -> {0 ixp, pruned : IndexPlan cs} -> IndexRemap cs ixp pruned
                -> ConflictRead {r} ixp ar -> Lookup (ConflictRead {r} pruned ar)
liftConflictRead _ FirstWriterWins = Found FirstWriterWins
liftConflictRead _ IdenticalByKey = Found IdenticalByKey
liftConflictRead remap (ReplayIdentical np) = mapLookup ReplayIdentical (liftNativeProbe remap np)
liftConflictRead remap (ReplaceByKey cs' np ixs) = case liftNativeProbe remap np of
  Missing => Missing
  Found np' => mapLookup (ReplaceByKey cs' np') (traverseLookup (liftIndexProbe remap) ixs)

liftInputCheck : {0 cs : CheckedSchema} -> {0 ixp, pruned : IndexPlan cs} -> IndexRemap cs ixp pruned
              -> InputCheck {r} ixp ar -> Lookup (InputCheck {r} pruned ar)
liftInputCheck remap (MkInputCheck v pr) = mapLookup (MkInputCheck v) (liftStmt remap pr)

liftWriteAccess : {0 cs : CheckedSchema} -> {0 ixp, pruned : IndexPlan cs} -> IndexRemap cs ixp pruned
               -> WriteAccess {r} ixp ar -> Lookup (WriteAccess {r} pruned ar)
liftWriteAccess remap (InsertRows arity arb cr ics added) = case liftConflictRead remap cr of
  Missing => Missing
  Found cr' => mapLookup (\ics' => InsertRows arity arb cr' ics' added) (traverseLookup (liftInputCheck remap) ics)
liftWriteAccess remap (UpdateByKey arity reach refs ixs) =
  mapLookup (UpdateByKey arity reach refs) (traverseLookup (liftIndexProbe remap) ixs)
liftWriteAccess _ (DeleteByKey arity refs) = Found (DeleteByKey arity refs)

liftNativeCheck : {0 cs : CheckedSchema} -> {0 ixp, pruned : IndexPlan cs} -> IndexRemap cs ixp pruned
               -> NativeCheck {r} ixp ar -> Lookup (NativeCheck {r} pruned ar)
liftNativeCheck remap (MkNativeCheck v par pr) = case liftOccurrence remap par of
  Missing => Missing
  Found par' => mapLookup (MkNativeCheck v par') (liftNativeProbe remap pr)

liftPlannedStmt : {0 cs : CheckedSchema} -> {0 ixp, pruned : IndexPlan cs} -> IndexRemap cs ixp pruned
               -> PlannedStmt {r} ixp ar -> Lookup (PlannedStmt {r} pruned ar)
liftPlannedStmt remap (GuardBeforeEffects v st) = mapLookup (GuardBeforeEffects v) (liftStmt remap st)
liftPlannedStmt remap (ChangeStmt ch acc st checks) = case liftWriteAccess remap acc of
  Missing => Missing
  Found acc' => case liftStmt remap st of
    Missing => Missing
    Found st' => mapLookup (ChangeStmt ch acc' st') (traverseLookup (liftNativeCheck remap) checks)
liftPlannedStmt remap (AppendRun ch st) = mapLookup (AppendRun ch) (liftStmt remap st)
liftPlannedStmt remap (AppendCheck ch v st) = mapLookup (AppendCheck ch v) (liftStmt remap st)
liftPlannedStmt remap (MaintainCall q st) = mapLookup (MaintainCall q) (liftStmt remap st)
liftPlannedStmt remap (UniqueCheck ch np) = mapLookup (UniqueCheck ch) (liftNativeProbe remap np)
liftPlannedStmt remap (ExclusionCheck ch v st) = mapLookup (ExclusionCheck ch v) (liftStmt remap st)

liftSplitRead : {0 cs : CheckedSchema} -> {0 ixp, pruned : IndexPlan cs} -> IndexRemap cs ixp pruned
             -> SplitRead {r} ixp ar -> Lookup (SplitRead {r} pruned ar)
liftSplitRead remap (MkSplitRead f hd st) = mapLookup (MkSplitRead f hd) (liftStmt remap st)

liftPlannedProbe : {0 cs : CheckedSchema} -> {0 ixp, pruned : IndexPlan cs} -> IndexRemap cs ixp pruned
                -> PlannedProbe {r} ixp ar -> Lookup (PlannedProbe {r} pruned ar)
liftPlannedProbe remap (MkPlannedProbe v pr) = mapLookup (MkPlannedProbe v) (liftStmt remap pr)

liftDecision : {0 cs : CheckedSchema} -> {0 ixp, pruned : IndexPlan cs} -> IndexRemap cs ixp pruned
            -> Decision {r} ixp rp ix ar -> Lookup (Decision {r} pruned rp ix ar)
liftDecision _ Direct = Found Direct
liftDecision remap (Require src under v st) = mapLookup (Require src under v) (liftStmt remap st)

mutual
  liftPlannedChild : {0 cs : CheckedSchema} -> {0 ixp, pruned : IndexPlan cs}
                  -> IndexRemap cs ixp pruned -> SeekLifter ixp pruned
                  -> PlannedChild {r} ixp -> Lookup (PlannedChild {r} pruned)
  liftPlannedChild remap lifter (MkPlannedChild nm card par ppos ps prt occs chHead ch kids) =
    case liftOccurrences remap occs of
      Missing => Missing
      Found occs' => case liftPlanEntry lifter ch of
        Missing => Missing
        Found ch' => mapLookup (MkPlannedChild nm card par ppos ps prt occs' chHead ch') (liftPlannedChildren remap lifter kids)

  liftPlannedChildren : {0 cs : CheckedSchema} -> {0 ixp, pruned : IndexPlan cs}
                     -> IndexRemap cs ixp pruned -> SeekLifter ixp pruned
                     -> List (PlannedChild {r} ixp) -> Lookup (List (PlannedChild {r} pruned))
  liftPlannedChildren _ _ [] = Found []
  liftPlannedChildren remap lifter (c :: cs') = case liftPlannedChild remap lifter c of
    Missing => Missing
    Found c' => mapLookup (c' ::) (liftPlannedChildren remap lifter cs')

liftPlannedReadBack : {0 cs : CheckedSchema} -> {0 ixp, pruned : IndexPlan cs}
                   -> IndexRemap cs ixp pruned -> SeekLifter ixp pruned
                   -> PlannedReadBack {r} ixp ar -> Lookup (PlannedReadBack {r} pruned ar)
liftPlannedReadBack remap lifter (MkPlannedReadBack nm hd st adv advised occs kids cost) =
  case liftOccurrences remap occs of
    Missing => Missing
    Found occs' => mapLookup (\ks => MkPlannedReadBack nm hd st adv advised occs' ks cost) (liftPlannedChildren remap lifter kids)

liftAfterAnchor : {0 cs : CheckedSchema} -> {0 ixp, pruned : IndexPlan cs}
               -> IndexRemap cs ixp pruned -> SeekLifter ixp pruned
               -> AfterAnchorStmt {r} ixp -> Lookup (AfterAnchorStmt {r} pruned)
liftAfterAnchor remap lifter (MkAfterAnchorStmt ps prt occs chHead ch) =
  case liftOccurrences remap occs of
    Missing => Missing
    Found occs' => mapLookup (\ch' => MkAfterAnchorStmt ps prt occs' chHead ch') (liftPlanEntry lifter ch)

liftPlannedPage : {0 cs : CheckedSchema} -> {0 ixp, pruned : IndexPlan cs}
               -> IndexRemap cs ixp pruned -> SeekLifter ixp pruned
               -> PlannedPage {r} ixp -> Lookup (PlannedPage {r} pruned)
liftPlannedPage _ _ NoPage = Found NoPage
liftPlannedPage remap lifter (KeysetPage after cur) = mapLookup (\a' => KeysetPage a' cur) (liftAfterAnchor remap lifter after)
liftPlannedPage _ _ (PositionedPage sh dir) = Found (PositionedPage sh dir)

liftPlannedRead : {0 cs : CheckedSchema} -> {0 ixp, pruned : IndexPlan cs}
               -> IndexRemap cs ixp pruned -> SeekLifter ixp pruned
               -> PlannedRead {r} v ixp -> Lookup (PlannedRead {r} v pruned)
liftPlannedRead remap lifter (MkPlannedRead ref ir prov ps st adv advised pg occs chHead ch kids) =
  case liftPlannedPage remap lifter pg of
    Missing => Missing
    Found pg' => case liftOccurrences remap occs of
      Missing => Missing
      Found occs' => case liftPlanEntry lifter ch of
        Missing => Missing
        Found ch' => mapLookup (MkPlannedRead ref ir prov ps st adv advised pg' occs' chHead ch') (liftPlannedChildren remap lifter kids)

liftPlannedDerivedRead : {0 cs : CheckedSchema} -> {0 ixp, pruned : IndexPlan cs}
                      -> IndexRemap cs ixp pruned -> SeekLifter ixp pruned
                      -> PlannedDerivedRead {r} k v ixp -> Lookup (PlannedDerivedRead {r} k v pruned)
liftPlannedDerivedRead remap lifter (MkPlannedDerivedRead rel hd gs st adv advised occs ch cols) =
  case liftOccurrences remap occs of
    Missing => Missing
    Found occs' => mapLookup (\ch' => MkPlannedDerivedRead rel hd gs st adv advised occs' ch' cols) (liftPlanEntry lifter ch)

liftPlannedMaintenance : {0 cs : CheckedSchema} -> {0 ixp, pruned : IndexPlan cs}
                      -> IndexRemap cs ixp pruned
                      -> PlannedMaintenance {r} ixp -> Lookup (PlannedMaintenance {r} pruned)
liftPlannedMaintenance remap (MkPlannedMaintenance rel ks ps locks sts cascs nm st hks hkd) =
  case traverseLookup (\(k, s) => mapLookup (\s' => (k, s')) (liftStmt remap s)) sts of
    Missing => Missing
    Found sts' =>
      mapLookup (\cascs' => MkPlannedMaintenance rel ks ps locks sts' cascs' nm st hks hkd)
        (traverseLookup (\(q, s) => mapLookup (\s' => (q, s')) (liftStmt remap s)) cascs)

liftPlannedWrite : {0 cs : CheckedSchema} -> {0 ixp, pruned : IndexPlan cs}
                -> IndexRemap cs ixp pruned -> SeekLifter ixp pruned
                -> PlannedWrite {r} v ixp cat rp -> Lookup (PlannedWrite {r} v pruned cat rp)
liftPlannedWrite remap lifter (MkPlannedWrite ref ir ix prov ps dec egs splits stmts probes backs pre arms) =
  case liftDecision remap dec of
    Missing => Missing
    Found dec' => case traverseLookup (liftPlannedProbe remap) egs of
      Missing => Missing
      Found egs' => case traverseLookup (liftSplitRead remap) splits of
        Missing => Missing
        Found splits' => case traverseLookup (liftPlannedStmt remap) stmts of
          Missing => Missing
          Found stmts' => case traverseLookup (liftPlannedProbe remap) probes of
            Missing => Missing
            Found probes' => case traverseLookup (liftPlannedReadBack remap lifter) backs of
              Missing => Missing
              Found backs' => case traverseLookup (liftPlannedReadBack remap lifter) pre of
                Missing => Missing
                Found pre' =>
                  mapLookup (MkPlannedWrite ref ir ix prov ps dec' egs' splits' stmts' probes' backs' pre')
                    (traverseLookup (liftPlannedReadBack remap lifter) arms)

-- Lockstep seek comparisons over compound demand lists (avoiding list-append reassociation proofs).
sameForeignKeyDemands : {0 cs : CheckedSchema} -> {0 p1, p2 : IndexPlan cs}
                     -> (fks : List (ForeignKeyReady {r} cs)) -> {ws : List (SeekDemand cs)}
                     -> Seeks p1 (foreignKeyDemands fks ws) -> Seeks p2 (foreignKeyDemands fks ws)
                     -> (Bool, Seeks p1 ws, Seeks p2 ws)
sameForeignKeyDemands [] s1 s2 = (True, s1, s2)
sameForeignKeyDemands (fk :: fks) s1 s2 =
  let (a1, r1) = splitSeeks {xs = fk.probe.query.demands} s1
      (a2, r2) = splitSeeks {xs = fk.probe.query.demands} s2
      (ok, t1, t2) = sameForeignKeyDemands fks r1 r2
   in (sameSeeks a1 a2 && ok, t1, t2)

sameConflictDemands : {0 cs : CheckedSchema} -> {0 p1, p2 : IndexPlan cs}
                   -> (cr : ConflictReady {r} cs) -> {ws : List (SeekDemand cs)}
                   -> Seeks p1 (conflictDemands cr ws) -> Seeks p2 (conflictDemands cr ws)
                   -> (Bool, Seeks p1 ws, Seeks p2 ws)
sameConflictDemands KeepFirst s1 s2 = (True, s1, s2)
sameConflictDemands KeyAlone s1 s2 = (True, s1, s2)
sameConflictDemands (ReplayProbe p) s1 s2 =
  let (a1, r1) = splitSeeks {xs = p.query.demands} s1
      (a2, r2) = splitSeeks {xs = p.query.demands} s2
   in (sameSeeks a1 a2, r1, r2)
sameConflictDemands (ReplaceProbe _ p) s1 s2 =
  let (a1, r1) = splitSeeks {xs = p.query.demands} s1
      (a2, r2) = splitSeeks {xs = p.query.demands} s2
   in (sameSeeks a1 a2, r1, r2)

sameInputDemands : {0 cs : CheckedSchema} -> {0 p1, p2 : IndexPlan cs}
                -> (ics : List (InputCheckReady {r} cs)) -> {ws : List (SeekDemand cs)}
                -> Seeks p1 (inputDemands ics ws) -> Seeks p2 (inputDemands ics ws)
                -> (Bool, Seeks p1 ws, Seeks p2 ws)
sameInputDemands [] s1 s2 = (True, s1, s2)
sameInputDemands (cc :: ccs) s1 s2 =
  let (a1, r1) = splitSeeks {xs = cc.probe.query.demands} s1
      (a2, r2) = splitSeeks {xs = cc.probe.query.demands} s2
      (ok, t1, t2) = sameInputDemands ccs r1 r2
   in (sameSeeks a1 a2 && ok, t1, t2)

sameAppendDemands : {0 cs : CheckedSchema} -> {0 p1, p2 : IndexPlan cs}
                 -> (aps : List (AppendReady {r} cs)) -> {ws : List (SeekDemand cs)}
                 -> Seeks p1 (appendDemands aps ws) -> Seeks p2 (appendDemands aps ws)
                 -> (Bool, Seeks p1 ws, Seeks p2 ws)
sameAppendDemands [] s1 s2 = (True, s1, s2)
sameAppendDemands (Appends _ groups fresh :: xs) s1 s2 =
  let (g1, r1) = splitSeeks {xs = groups.query.demands} s1
      (g2, r2) = splitSeeks {xs = groups.query.demands} s2
      (f1, q1) = splitSeeks {xs = fresh.query.demands} r1
      (f2, q2) = splitSeeks {xs = fresh.query.demands} r2
      (ok, t1, t2) = sameAppendDemands xs q1 q2
   in (sameSeeks g1 g2 && sameSeeks f1 f2 && ok, t1, t2)

sameGrowthDemands : {0 cs : CheckedSchema} -> {0 p1, p2 : IndexPlan cs}
                 -> (gr : GrowthReady {r} cs) -> {ws : List (SeekDemand cs)}
                 -> Seeks p1 (growthDemands gr ws) -> Seeks p2 (growthDemands gr ws)
                 -> (Bool, Seeks p1 ws, Seeks p2 ws)
sameGrowthDemands NoGrowth s1 s2 = (True, s1, s2)
sameGrowthDemands (Grows _ members) s1 s2 =
  let (a1, r1) = splitSeeks {xs = members.query.demands} s1
      (a2, r2) = splitSeeks {xs = members.query.demands} s2
   in (sameSeeks a1 a2, r1, r2)

sameUniqueDemands : {0 cs : CheckedSchema} -> {0 p1, p2 : IndexPlan cs}
                 -> (us : List (UniqueReady {r} cs)) -> {ws : List (SeekDemand cs)}
                 -> Seeks p1 (uniqueDemands us ws) -> Seeks p2 (uniqueDemands us ws)
                 -> (Bool, Seeks p1 ws, Seeks p2 ws)
sameUniqueDemands [] s1 s2 = (True, s1, s2)
sameUniqueDemands (u :: us) s1 s2 =
  let (a1, r1) = splitSeeks {xs = u.probe.query.demands} s1
      (a2, r2) = splitSeeks {xs = u.probe.query.demands} s2
      (ok, t1, t2) = sameUniqueDemands us r1 r2
   in (sameSeeks a1 a2 && ok, t1, t2)

sameKeyedKindDemands : {0 cs : CheckedSchema} -> {0 p1, p2 : IndexPlan cs} -> {0 ih : Heading r}
                    -> (k : KeyedKind {r} cs ih) -> {ws : List (SeekDemand cs)}
                    -> Seeks p1 (keyedKindDemands k ws) -> Seeks p2 (keyedKindDemands k ws)
                    -> (Bool, Seeks p1 ws, Seeks p2 ws)
sameKeyedKindDemands (DeleteUnderIndexRows sk) s1 s2 =
  let (a1, r1) = splitSeeks {xs = [sk]} s1
      (a2, r2) = splitSeeks {xs = [sk]} s2
   in (sameSeeks a1 a2, r1, r2)
sameKeyedKindDemands (SetColumns _) s1 s2 = (True, s1, s2)
sameKeyedKindDemands DeleteRows s1 s2 = (True, s1, s2)
sameKeyedKindDemands DeleteUnderRows s1 s2 = (True, s1, s2)

sameInsertDemands : {0 cs : CheckedSchema} -> {0 p1, p2 : IndexPlan cs}
                 -> (chs : List (ChangeReady {r} cs)) -> {ws : List (SeekDemand cs)}
                 -> Seeks p1 (insertDemands chs ws) -> Seeks p2 (insertDemands chs ws)
                 -> (Bool, Seeks p1 ws, Seeks p2 ws)
sameInsertDemands [] s1 s2 = (True, s1, s2)
sameInsertDemands (InsertChange ir :: rest) s1 s2 =
  let (q1, a1) = splitSeeks {xs = ir.query.demands} s1
      (q2, a2) = splitSeeks {xs = ir.query.demands} s2
      (okFk, b1, b2) = sameForeignKeyDemands ir.foreignKeys a1 a2
      (okCr, c1, c2) = sameConflictDemands ir.conflict b1 b2
      (okIc, d1, d2) = sameInputDemands ir.inputChecks c1 c2
      (okAp, e1, e2) = sameAppendDemands ir.append d1 d2
      (okGr, f1, f2) = sameGrowthDemands ir.growth e1 e2
      (okUn, g1, g2) = sameUniqueDemands ir.uniques f1 f2
      (okRest, t1, t2) = sameInsertDemands rest g1 g2
   in (sameSeeks q1 q2 && okFk && okCr && okIc && okAp && okGr && okUn && okRest, t1, t2)
sameInsertDemands (KeyedChange kr :: rest) s1 s2 =
  let (okTk, k1, k2) = sameKeyedKindDemands kr.kind s1 s2
      (q1, a1) = splitSeeks {xs = kr.query.demands} k1
      (q2, a2) = splitSeeks {xs = kr.query.demands} k2
      (okAp, b1, b2) = sameAppendDemands kr.remove a1 a2
      (okUn, c1, c2) = sameUniqueDemands kr.uniques b1 b2
      (okRest, t1, t2) = sameInsertDemands rest c1 c2
   in (okTk && sameSeeks q1 q2 && okAp && okUn && okRest, t1, t2)

sameMaintainDemands : {0 cs : CheckedSchema} -> {0 p1, p2 : IndexPlan cs}
                   -> (ks : List (KernelReady {r} cs)) -> {ws : List (SeekDemand cs)}
                   -> Seeks p1 (maintainDemands ks ws) -> Seeks p2 (maintainDemands ks ws)
                   -> (Bool, Seeks p1 ws, Seeks p2 ws)
sameMaintainDemands [] s1 s2 = (True, s1, s2)
sameMaintainDemands (k :: ks) s1 s2 =
  let (a1, r1) = splitSeeks {xs = kernelDemands k} s1
      (a2, r2) = splitSeeks {xs = kernelDemands k} s2
      (ok, t1, t2) = sameMaintainDemands ks r1 r2
   in (sameSeeks a1 a2 && ok, t1, t2)

sameCallDemands : {0 cs : CheckedSchema} -> {0 p1, p2 : IndexPlan cs}
               -> (calls : List (CallReady {r} cs)) -> {ws : List (SeekDemand cs)}
               -> Seeks p1 (callDemands calls ws) -> Seeks p2 (callDemands calls ws)
               -> (Bool, Seeks p1 ws, Seeks p2 ws)
sameCallDemands [] s1 s2 = (True, s1, s2)
sameCallDemands (c :: more) s1 s2 =
  let (a1, r1) = splitSeeks {xs = c.reached.demands} s1
      (a2, r2) = splitSeeks {xs = c.reached.demands} s2
      (ok, t1, t2) = sameCallDemands more r1 r2
   in (sameSeeks a1 a2 && ok, t1, t2)

samePubKeyDemands : {0 cs : CheckedSchema} -> {0 p1, p2 : IndexPlan cs}
                 -> (ks : List (PubKeyReady {r} cs)) -> {ws : List (SeekDemand cs)}
                 -> Seeks p1 (pubKeyDemands ks ws) -> Seeks p2 (pubKeyDemands ks ws)
                 -> (Bool, Seeks p1 ws, Seeks p2 ws)
samePubKeyDemands [] s1 s2 = (True, s1, s2)
samePubKeyDemands (k :: ks) s1 s2 =
  let (a1, r1) = splitSeeks {xs = k.demands} s1
      (a2, r2) = splitSeeks {xs = k.demands} s2
      (ok, t1, t2) = samePubKeyDemands ks r1 r2
   in (sameSeeks a1 a2 && ok, t1, t2)

planChildrenPruned : {cs : CheckedSchema} -> {ixp, pruned : IndexPlan cs}
                  -> PlanMemo -> IndexRemap cs ixp pruned -> IndexNames pruned.indexes -> Spelling (rosterOf (envOf cs)) -> ClaimSide
                  -> DeclPath -> DeclaredScans -> JsonPath -> SizeEnv -> TotalMap QualName ImportTarget -> List (StmtParam (rosterOf (envOf cs)))
                  -> (kids : List (ReadyChild {r = rosterOf (envOf cs)} cs)) -> List (PlannedChild {r = rosterOf (envOf cs)} ixp)
                  -> Seeks ixp (childDemands kids) -> Seeks pruned (childDemands kids)
                  -> Outcome (List (PlannedChild {r = rosterOf (envOf cs)} pruned), PlanMemo)
planChildrenPruned memo _ _ _ _ _ _ _ _ _ _ [] _ _ _ = Done ([], memo)
planChildrenPruned memo remap names sp side path scans at sizes imports own (MkReadyChild n card p positions ch _ term ds grand :: more) prev s1 s2 =
  let (mine1, rest1a) = splitSeeks {xs = ds} s1
      (theirs1, rest1) = splitSeeks {xs = childDemands grand} rest1a
      (mine2, rest2a) = splitSeeks {xs = ds} s2
      (theirs2, rest2) = splitSeeks {xs = childDemands grand} rest2a
      (prevHere, prevRest) = case prev of { (x :: xs) => (Just x, xs); [] => (Nothing, []) }
      prevGrand = case prevHere of { Just pc => pc.children; Nothing => [] }
      plannedHere : Outcome (List (PlannedChild {r = rosterOf (envOf cs)} pruned) -> PlannedChild {r = rosterOf (envOf cs)} pruned, PlanMemo)
      plannedHere =
        case prevHere of
          Just (MkPlannedChild pn pcard pp ppos pps pprinted poccs pch pchosen _) =>
            if sameSeeks mine1 mine2
              then case (liftOccurrences remap poccs, liftPlanEntry (seekLifterOf cs remap scans mine2) pchosen) of
                     (Found occs', Found ch') => Done (MkPlannedChild pn pcard pp ppos pps pprinted occs' pch ch', memo)
                     _ => replanSelf
              else replanSelf
          Nothing => replanSelf
   in andThen plannedHere $ \(mkSelf, m1) =>
      andThen (planChildrenPruned m1 remap names sp side path scans at sizes imports own grand prevGrand theirs1 theirs2) $ \(grandkids, m2) =>
      mapOutcome (\(others, m3) => (mkSelf grandkids :: others, m3)) (planChildrenPruned m2 remap names sp side path scans at sizes imports own more prevRest rest1 rest2)
  where
    replanSelf : Outcome (List (PlannedChild {r = rosterOf (envOf cs)} pruned) -> PlannedChild {r = rosterOf (envOf cs)} pruned, PlanMemo)
    replanSelf =
      let ps = readBy term own ++ map ParentField p.attributes
          statement = paramSpelling sp side ps
          inputs = MkPlanInputs (Val cs) path scans ds (fst (splitSeeks {xs = ds} s2)) (topSizes sizes) sp.catalogue (nameAt names) 0 WholeResult imports [] 0 [] KeepDeclaredRows DefaultSeeding in
      andThen (planned at (planRelMemo memo inputs term)) $ \(pr, m1) =>
      andThen (occurrencesOf pruned pr.entry) $ \occs =>
      mapOutcome (\printed => (MkPlannedChild n card p positions ps printed occs ch pr.entry, m1))
        (projected at statement UnderParents pr.entry)

planReadySubPruned : {cs : CheckedSchema} -> {ixp, pruned : IndexPlan cs} -> {0 v : PolicyViews (rosterOf (envOf cs))}
                  -> PlanMemo -> IndexRemap cs ixp pruned -> IndexNames pruned.indexes -> Spelling (rosterOf (envOf cs))
                  -> (rd : Ready {r = rosterOf (envOf cs)} cs v) -> PlannedRead {r = rosterOf (envOf cs)} v ixp
                  -> Seeks ixp (readyDemands rd) -> Seeks pruned (readyDemands rd)
                  -> Outcome (PlannedRead {r = rosterOf (envOf cs)} v pruned, PlanMemo)
planReadySubPruned memo remap names sp rd prev s1 s2 =
  let (root1, kids1) = splitSeeks {xs = rd.rootDemands} s1
      (root2, kids2) = splitSeeks {xs = rd.rootDemands} s2
      planKids : PlanMemo -> Outcome (List (PlannedChild {r = rosterOf (envOf cs)} pruned), PlanMemo)
      planKids m = planChildrenPruned m remap names sp ReaderClaims rd.ref.path rd.ir.readScans rd.at rd.sizes emptyMap (stmtParamsOf rd.ir.readParams) rd.children prev.children kids1 kids2
   in if sameSeeks root1 root2
        then let lifter = seekLifterOf cs remap rd.ir.readScans root2 in
             case (liftPlannedPage remap lifter prev.page, liftOccurrences remap prev.occurrences, liftPlanEntry lifter prev.chosen) of
               (Found pg', Found occs', Found ch') =>
                 mapOutcome (\(ks, m1) => (MkPlannedRead prev.ref prev.ir prev.proved prev.params prev.statement prev.advice prev.advised pg' occs' prev.chosenHead ch' ks, m1)) (planKids memo)
               _ => replanRoot memo root2 planKids
        else replanRoot memo root2 planKids
  where
    planOne : PlanMemo -> Seeks pruned rd.rootDemands -> (ps : List (StmtParam (rosterOf (envOf cs)))) -> PageStmt
           -> Outcome (PrintedSelect (length ps), List (Occurrence {r = rosterOf (envOf cs)} pruned), PlannedRel {r = rosterOf (envOf cs)} pruned rd.head, PlanMemo)
    planOne m0 root2 ps page =
      let statement = paramSpelling sp ReaderClaims ps
          inputs = MkPlanInputs (Val cs) rd.ref.path rd.ir.readScans rd.rootDemands root2 (topSizes rd.sizes) sp.catalogue (nameAt names) 0 page emptyMap [] 0 [] KeepDeclaredRows DefaultSeeding in
      andThen (planned rd.at (planRelMemo m0 inputs rd.term)) $ \(pr, m1) =>
      andThen (occurrencesOf pruned pr.entry) $ \occs =>
      mapOutcome (\p => (p, occs, pr, m1)) (projected rd.at statement AsPlanned pr.entry)

    replanRoot : PlanMemo -> Seeks pruned rd.rootDemands -> (PlanMemo -> Outcome (List (PlannedChild {r = rosterOf (envOf cs)} pruned), PlanMemo))
              -> Outcome (PlannedRead {r = rosterOf (envOf cs)} v pruned, PlanMemo)
    replanRoot m0 root2 planKids =
      let base = readBy rd.term (stmtParamsOf rd.ir.readParams) in
      case rd.paged of
        WholeRead =>
          andThen (planOne m0 root2 base WholeResult) $ \(p, occs, pr, m1) =>
          mapOutcome (\(ks, m2) => (MkPlannedRead rd.ref rd.ir rd.proved base p.statement p.advice p.advised NoPage occs rd.head pr.entry ks, m2)) (planKids m1)
        KeysetRead =>
          let first = base ++ [PageArg PageRows] in
          andThen (cursorOf rd.at rd.head rd.term) $ \cursor =>
          let after = first ++ zipWith (\j, a => PageArg (AnchorPart j a.attributeTy)) (natsBelow (length (forget cursor))) (forget cursor) in
          andThen (planOne m0 root2 first FirstPage) $ \(p, occs, pr, m1) =>
          andThen (planOne m1 root2 after AfterAnchor) $ \(p', occs', pr', m2) =>
          mapOutcome (\(ks, m3) => (MkPlannedRead rd.ref rd.ir rd.proved first p.statement p.advice p.advised
                        (KeysetPage (MkAfterAnchorStmt after p' occs' rd.head pr'.entry) cursor) occs rd.head pr.entry ks, m3)) (planKids m2)
        PositionedRead d =>
          let ps = base ++ [PageArg PagePosition, PageArg PageRows] in
          andThen (rankShapeOf rd.at cs sp.catalogue d) $ \shape =>
          let root = sp.catalogue.sqlNames.root
              at = MkRankAt (rankFnName root AdviceOff [] shape (RankSelect (rankDirection d.direction)))
                     (rankFnName root AdviceOff [] shape (RankSelect SortAsc))
                     (rankFnName root AdviceOff [] shape (RankCount Below))
                     (rankFnName root AdviceOff [] shape (RankCount AtOrBelow)) d.scope in
          andThen (planOne m0 root2 ps (AtPosition at)) $ \(p, occs, pr, m1) =>
          mapOutcome (\(ks, m2) => (MkPlannedRead rd.ref rd.ir rd.proved ps p.statement p.advice p.advised (PositionedPage shape d.direction) occs rd.head pr.entry ks, m2)) (planKids m1)

planAllPruned : {cs : CheckedSchema} -> {ixp, pruned : IndexPlan cs} -> {0 v : PolicyViews (rosterOf (envOf cs))}
             -> PlanMemo -> IndexRemap cs ixp pruned -> IndexNames pruned.indexes -> Spelling (rosterOf (envOf cs)) -> ImportViews
             -> (rds : List (Ready {r = rosterOf (envOf cs)} cs v)) -> List (PlannedRead {r = rosterOf (envOf cs)} v ixp)
             -> {ws : List (SeekDemand cs)} -> Seeks ixp (allDemands rds ws) -> Seeks pruned (allDemands rds ws)
             -> Sifted (List (PlannedRead {r = rosterOf (envOf cs)} v pruned), Seeks ixp ws, Seeks pruned ws, PlanMemo)
planAllPruned memo _ _ _ _ [] _ s1 s2 = MkSifted Clear ([], s1, s2, memo)
planAllPruned memo remap names sp iv (rd :: rds) prev s1 s2 =
  let (mine1, rest1) = splitSeeks {xs = readyDemands rd} s1
      (mine2, rest2) = splitSeeks {xs = readyDemands rd} s2
      (prevHere, prevRest) = span (\pr => pr.ref.path == rd.ref.path && pr.ir.readAt == rd.ir.readAt) prev
      hasImportReads = any (\t => case t of
                             TouchRead q _ => case lookupMap q iv.byRelation of { Found _ => True; Missing => False }
                             _ => False) (readReport rd.proved.neHead).readTouches
      plannedHere : Outcome (List (PlannedRead {r = rosterOf (envOf cs)} v pruned), PlanMemo)
      plannedHere =
        if sameSeeks mine1 mine2 && not (isNil prevHere)
          then case traverseLookup (liftPlannedRead remap (seekLifterOf cs remap rd.ir.readScans mine2)) prevHere of
            Found prs => Done (prs, memo)
            Missing => planReadyMemo memo names sp iv rd mine2
          else case (hasImportReads, prevHere) of
            (False, [pr]) => mapOutcome (\(pr', m1) => ([pr'], m1)) (planReadySubPruned memo remap names sp rd pr mine1 mine2)
            _ => planReadyMemo memo names sp iv rd mine2
   in case plannedHere of
        Done (p, m1) => case planAllPruned m1 remap names sp iv rds prevRest rest1 rest2 of
          MkSifted g (ps, l1, l2, m2) => MkSifted g (p ++ ps, l1, l2, m2)
        o => case planAllPruned memo remap names sp iv rds prevRest rest1 rest2 of
          MkSifted g (ps, l1, l2, m2) => MkSifted (gathered o <+> g) (ps, l1, l2, m2)

planReleasesPruned : {cs : CheckedSchema} -> {ixp, pruned : IndexPlan cs} -> {0 v : PolicyViews (rosterOf (envOf cs))}
                  -> IndexRemap cs ixp pruned -> IndexNames pruned.indexes -> Spelling (rosterOf (envOf cs))
                  -> (rs : List (ReleaseReady {r = rosterOf (envOf cs)} k cs v))
                  -> List (PlannedDerivedRead {r = rosterOf (envOf cs)} k v ixp)
                  -> {ws : List (SeekDemand cs)} -> Seeks ixp (releaseDemands rs ws) -> Seeks pruned (releaseDemands rs ws)
                  -> Sifted (List (PlannedDerivedRead {r = rosterOf (envOf cs)} k v pruned), Seeks ixp ws, Seeks pruned ws)
planReleasesPruned _ _ _ [] _ s1 s2 = MkSifted Clear ([], s1, s2)
planReleasesPruned remap names sp (x :: xs) prev s1 s2 =
  let (mine1, rest1) = splitSeeks {xs = x.demands} s1
      (mine2, rest2) = splitSeeks {xs = x.demands} s2
      (prevHere, prevRest) = case prev of
        (p :: ps') => (Just p, ps')
        [] => (Nothing, [])
      lifted = case prevHere of
        Just p => if sameSeeks mine1 mine2
                    then liftPlannedDerivedRead remap (seekLifterOf cs remap x.scans mine2) p
                    else Missing
        Nothing => Missing
   in case planReleasesPruned remap names sp xs prevRest rest1 rest2 of
        MkSifted g (ps, l1, l2) => case lifted of
          Found p => MkSifted g (p :: ps, l1, l2)
          Missing => case planRelease names sp x mine2 of
            Done p => MkSifted g (p :: ps, l1, l2)
            o => MkSifted (gathered o <+> g) (ps, l1, l2)

planMaintenancesPruned : {cs : CheckedSchema} -> {ixp, pruned : IndexPlan cs}
                      -> IndexRemap cs ixp pruned -> IndexNames pruned.indexes -> Spelling (rosterOf (envOf cs)) -> SizeEnv
                      -> Bool -> List (QualName, Obj) -> (ms : List (MaintenanceReady {r = rosterOf (envOf cs)} cs))
                      -> List (PlannedMaintenance {r = rosterOf (envOf cs)} ixp)
                      -> {ws : List (SeekDemand cs)} -> Seeks ixp (maintenancesDemands ms ws) -> Seeks pruned (maintenancesDemands ms ws)
                      -> Outcome (List (PlannedMaintenance {r = rosterOf (envOf cs)} pruned), Bool, Seeks ixp ws, Seeks pruned ws)
planMaintenancesPruned _ _ _ _ sameFns _ [] _ s1 s2 = Done ([], sameFns, s1, s2)
planMaintenancesPruned remap names sp sz sameFns fns (m :: ms) prev s1 s2 =
  let (okK, k1, k2) = sameMaintainDemands m.kernels s1 s2
      (okC, rest1, rest2) = sameCallDemands m.cascades k1 k2
   in case prev of
        (pm :: prevRest) =>
          if sameFns && okK && okC
            then case liftPlannedMaintenance remap pm of
              Found pm' =>
                mapOutcome (\(ps, sf, l1, l2) => (pm' :: ps, sf, l1, l2))
                  (planMaintenancesPruned remap names sp sz sameFns ((m.relation, pm'.name) :: fns) ms prevRest rest1 rest2)
              Missing => replanOne (Just pm.name) prevRest rest1
            else replanOne (Just pm.name) prevRest rest1
        [] => replanOne Nothing [] rest1
  where
    replanOne : Maybe Obj -> List (PlannedMaintenance {r = rosterOf (envOf cs)} ixp)
             -> Seeks ixp (maintenancesDemands ms ws)
             -> Outcome (List (PlannedMaintenance {r = rosterOf (envOf cs)} pruned), Bool, Seeks ixp ws, Seeks pruned ws)
    replanOne prevNm prevRest rest1 =
      andThen (planMaintenances names sp sz fns [m] s2) $ \(planned, rest2') =>
      case planned of
        [pm'] =>
          let sf' = sameFns && (case prevNm of { Just nm => nm == pm'.name; Nothing => False }) in
          mapOutcome (\(ps, sf, l1, l2) => (pm' :: ps, sf, l1, l2))
            (planMaintenancesPruned remap names sp sz sf' ((m.relation, pm'.name) :: fns) ms prevRest rest1 rest2')
        _ => Internal (MkIce InPlanCatalogue (Missed (LookupDecl (MkDeclPath DeclRelation m.relation))))

planGuardPruned : {cs : CheckedSchema} -> {ixp, pruned : IndexPlan cs} -> {cat : AC.Catalogue} -> (rp : RobustPlan cat) -> (ix : ProgramIx cat dp)
               -> IndexRemap cs ixp pruned -> IndexNames pruned.indexes -> Spelling (rosterOf (envOf cs))
               -> TotalMap QualName ImportTarget -> SizeEnv -> WriteIR (rosterOf (envOf cs)) -> (params : List (StmtParam (rosterOf (envOf cs))))
               -> (g : GuardReady {r = rosterOf (envOf cs)} cs) -> Decision {r = rosterOf (envOf cs)} ixp rp ix (length params)
               -> {ws : List (SeekDemand cs)} -> Seeks ixp (guardDemands g ws) -> Seeks pruned (guardDemands g ws)
               -> Outcome (Decision {r = rosterOf (envOf cs)} pruned rp ix (length params), Seeks ixp ws, Seeks pruned ws)
planGuardPruned _ _ _ _ _ _ _ _ _ Unguarded _ s1 s2 = Done (Direct, s1, s2)
planGuardPruned rp ix remap names sp imports sz w params (MatchRequired src v p) prev s1 s2 =
  let (a1, r1) = splitSeeks {xs = p.query.demands} s1
      (a2, r2) = splitSeeks {xs = p.query.demands} s2
   in if sameSeeks a1 a2
        then case liftDecision remap prev of
          Found d' => Done (d', r1, r2)
          Missing => mapOutcome (\(d', r2') => (d', r1, r2')) (planGuard rp ix names sp imports sz w params (MatchRequired src v p) s2)
        else mapOutcome (\(d', r2') => (d', r1, r2')) (planGuard rp ix names sp imports sz w params (MatchRequired src v p) s2)

planSplitsPruned : {cs : CheckedSchema} -> {ixp, pruned : IndexPlan cs}
                -> PlanMemo -> IndexRemap cs ixp pruned -> IndexNames pruned.indexes -> Spelling (rosterOf (envOf cs))
                -> TotalMap QualName ImportTarget -> SizeEnv -> WriteIR (rosterOf (envOf cs)) -> (params : List (StmtParam (rosterOf (envOf cs))))
                -> (ss : List (SplitReady {r = rosterOf (envOf cs)} cs)) -> List (SplitRead {r = rosterOf (envOf cs)} ixp (length params))
                -> {ws : List (SeekDemand cs)} -> Seeks ixp (splitDemands ss ws) -> Seeks pruned (splitDemands ss ws)
                -> Outcome (List (SplitRead {r = rosterOf (envOf cs)} pruned (length params)), Seeks ixp ws, Seeks pruned ws, PlanMemo)
planSplitsPruned memo _ _ _ _ _ _ _ [] _ s1 s2 = Done ([], s1, s2, memo)
planSplitsPruned memo remap names sp imports sz w params (s :: rest) prev s1 s2 =
  let (a1, r1) = splitSeeks {xs = s.read.query.demands} s1
      (a2, r2) = splitSeeks {xs = s.read.query.demands} s2
      (prevHere, prevRest) = case prev of { (x :: xs) => (Just x, xs); [] => (Nothing, []) }
      one = case prevHere of
        Just sr => if sameSeeks a1 a2
                     then case liftSplitRead remap sr of
                       Found sr' => Done (sr', memo)
                       Missing => replan a2
                     else replan a2
        Nothing => replan a2
   in andThen one $ \(sr', m1) =>
      mapOutcome (\(rs, l1, l2, m2) => (sr' :: rs, l1, l2, m2)) (planSplitsPruned m1 remap names sp imports sz w params rest prevRest r1 r2)
  where
    replan : Seeks pruned s.read.query.demands -> Outcome (SplitRead {r = rosterOf (envOf cs)} pruned (length params), PlanMemo)
    replan a2 = mapOutcome (\(st, m1) => (MkSplitRead s.feeds s.read.head st, m1)) (planProbeStmtMemo CheckSplitPin memo names sp imports sz w params AsPlanned s.read a2)

planCallStmtsPruned : {cs : CheckedSchema} -> {ixp, pruned : IndexPlan cs}
                   -> IndexRemap cs ixp pruned -> IndexNames pruned.indexes -> Spelling (rosterOf (envOf cs))
                   -> TotalMap QualName ImportTarget -> SizeEnv -> PlanSite -> (params : List (StmtParam (rosterOf (envOf cs))))
                   -> Bool -> List (QualName, Obj) -> (calls : List (CallReady {r = rosterOf (envOf cs)} cs))
                   -> List (PlannedStmt {r = rosterOf (envOf cs)} ixp (length params))
                   -> {ws : List (SeekDemand cs)} -> Seeks ixp (callDemands calls ws) -> Seeks pruned (callDemands calls ws)
                   -> Outcome (List (PlannedStmt {r = rosterOf (envOf cs)} pruned (length params)), Seeks ixp ws, Seeks pruned ws)
planCallStmtsPruned _ _ _ _ _ _ _ _ _ [] _ s1 s2 = Done ([], s1, s2)
planCallStmtsPruned remap names sp imports sz site params sameFns fns (c :: more) prev s1 s2 =
  let (a1, r1) = splitSeeks {xs = c.reached.demands} s1
      (a2, r2) = splitSeeks {xs = c.reached.demands} s2
      (prevHere, prevRest) = case prev of { (x :: xs) => (Just x, xs); [] => (Nothing, []) }
      lifted = if sameFns && sameSeeks a1 a2
                 then case prevHere of { Just st => liftPlannedStmt remap st; Nothing => Missing }
                 else Missing
      one = case lifted of
        Found st' => Done st'
        Missing => andThen (planCallStmts names sp imports sz site params fns [c] s2) $ \(xs, _) =>
          case xs of
            [(q, st')] => Done (MaintainCall q st')
            _ => Internal (MkIce InPlanCatalogue (Missed (LookupDecl (MkDeclPath DeclRelation c.relation))))
   in andThen one $ \st' =>
      mapOutcome (\(sts, l1, l2) => (st' :: sts, l1, l2)) (planCallStmtsPruned remap names sp imports sz site params sameFns fns more prevRest r1 r2)

planProbesPruned : {cs : CheckedSchema} -> {ixp, pruned : IndexPlan cs}
                -> PlanMemo -> IndexRemap cs ixp pruned -> IndexNames pruned.indexes -> Spelling (rosterOf (envOf cs))
                -> TotalMap QualName ImportTarget -> SizeEnv -> WriteIR (rosterOf (envOf cs)) -> (params : List (StmtParam (rosterOf (envOf cs))))
                -> (ps : List (ProbeReady {r = rosterOf (envOf cs)} cs)) -> List (PlannedProbe {r = rosterOf (envOf cs)} ixp (length params))
                -> {ws : List (SeekDemand cs)} -> Seeks ixp (probeDemands ps ws) -> Seeks pruned (probeDemands ps ws)
                -> Outcome (List (PlannedProbe {r = rosterOf (envOf cs)} pruned (length params)), Seeks ixp ws, Seeks pruned ws, PlanMemo)
planProbesPruned memo _ _ _ _ _ _ _ [] _ s1 s2 = Done ([], s1, s2, memo)
planProbesPruned memo remap names sp imports sz w params (p :: ps) prev s1 s2 =
  let (a1, r1) = splitSeeks {xs = probeReadyDemands p} s1
      (a2, r2) = splitSeeks {xs = probeReadyDemands p} s2
      (prevHere, prevRest) = case prev of { (x :: xs) => (Just x, xs); [] => (Nothing, []) }
      one = case prevHere of
        Just pp => if sameSeeks a1 a2
                     then case liftPlannedProbe remap pp of
                       Found pp' => Done (pp', memo)
                       Missing => planProbeMemo memo names sp imports sz w params p a2
                     else planProbeMemo memo names sp imports sz w params p a2
        Nothing => planProbeMemo memo names sp imports sz w params p a2
   in andThen one $ \(pp', m1) =>
      mapOutcome (\(pps, l1, l2, m2) => (pp' :: pps, l1, l2, m2)) (planProbesPruned m1 remap names sp imports sz w params ps prevRest r1 r2)

planReadBacksPruned : {cs : CheckedSchema} -> {ixp, pruned : IndexPlan cs}
                   -> PlanMemo -> IndexRemap cs ixp pruned -> IndexNames pruned.indexes -> Spelling (rosterOf (envOf cs))
                   -> TotalMap QualName ImportTarget -> WriteIR (rosterOf (envOf cs)) -> (params : List (StmtParam (rosterOf (envOf cs))))
                   -> (rbs : List (ReadBackReady {r = rosterOf (envOf cs)} cs)) -> List (PlannedReadBack {r = rosterOf (envOf cs)} ixp (length params))
                   -> {ws : List (SeekDemand cs)} -> Seeks ixp (readBackDemands rbs ws) -> Seeks pruned (readBackDemands rbs ws)
                   -> Outcome (List (PlannedReadBack {r = rosterOf (envOf cs)} pruned (length params)), Seeks ixp ws, Seeks pruned ws, PlanMemo)
planReadBacksPruned memo _ _ _ _ _ _ [] _ s1 s2 = Done ([], s1, s2, memo)
planReadBacksPruned memo remap names sp imports w params (rb :: rbs) prev s1 s2 =
  let (a1, r1) = splitSeeks {xs = backDemands rb} s1
      (a2, r2) = splitSeeks {xs = backDemands rb} s2
      (prevHere, prevRest) = case prev of { (x :: xs) => (Just x, xs); [] => (Nothing, []) }
      one = case prevHere of
        Just prb => if sameSeeks a1 a2
                      then case liftPlannedReadBack remap (seekLifterOf cs remap noScans a2) prb of
                        Found prb' => Done (prb', memo)
                        Missing => planReadBackMemo memo names sp imports w params rb a2
                      else planReadBackMemo memo names sp imports w params rb a2
        Nothing => planReadBackMemo memo names sp imports w params rb a2
   in andThen one $ \(prb', m1) =>
      mapOutcome (\(bs, l1, l2, m2) => (prb' :: bs, l1, l2, m2)) (planReadBacksPruned m1 remap names sp imports w params rbs prevRest r1 r2)

planEraseGuardsPruned : {cs : CheckedSchema} -> {ixp, pruned : IndexPlan cs}
                     -> PlanMemo -> IndexRemap cs ixp pruned -> IndexNames pruned.indexes -> Spelling (rosterOf (envOf cs))
                     -> TotalMap QualName ImportTarget -> SizeEnv -> WriteIR (rosterOf (envOf cs)) -> (params : List (StmtParam (rosterOf (envOf cs))))
                     -> (egs : List (EraseGuardReady {r = rosterOf (envOf cs)} cs)) -> List (PlannedProbe {r = rosterOf (envOf cs)} ixp (length params))
                     -> {ws : List (SeekDemand cs)} -> Seeks ixp (eraseGuardDemands egs ws) -> Seeks pruned (eraseGuardDemands egs ws)
                     -> Outcome (List (PlannedProbe {r = rosterOf (envOf cs)} pruned (length params)), Seeks ixp ws, Seeks pruned ws, PlanMemo)
planEraseGuardsPruned memo _ _ _ _ _ _ _ [] _ s1 s2 = Done ([], s1, s2, memo)
planEraseGuardsPruned memo remap names sp imports sz w params (eg :: egs) prev s1 s2 =
  let (a1, r1) = splitSeeks {xs = eg.guardProbe.query.demands} s1
      (a2, r2) = splitSeeks {xs = eg.guardProbe.query.demands} s2
      (prevHere, prevRest) = case prev of { (x :: xs) => (Just x, xs); [] => (Nothing, []) }
      one = case prevHere of
        Just pp => if sameSeeks a1 a2
                     then case liftPlannedProbe remap pp of
                       Found pp' => Done (pp', memo)
                       Missing => planEraseGuardMemo memo names sp imports sz w params eg a2
                     else planEraseGuardMemo memo names sp imports sz w params eg a2
        Nothing => planEraseGuardMemo memo names sp imports sz w params eg a2
   in andThen one $ \(pp', m1) =>
      mapOutcome (\(pps, l1, l2, m2) => (pp' :: pps, l1, l2, m2)) (planEraseGuardsPruned m1 remap names sp imports sz w params egs prevRest r1 r2)

planWriteSubPruned : {cs : CheckedSchema} -> {ixp, pruned : IndexPlan cs} -> {0 v : PolicyViews (rosterOf (envOf cs))} -> {cat : AC.Catalogue} -> (rp : RobustPlan cat)
                  -> PlanMemo -> IndexRemap cs ixp pruned -> IndexNames pruned.indexes -> Spelling (rosterOf (envOf cs)) -> ImportViews -> SizeEnv
                  -> Bool -> List (QualName, Obj) -> (wr : WriteReady {r = rosterOf (envOf cs)} cs v)
                  -> PlannedWrite {r = rosterOf (envOf cs)} v ixp cat rp
                  -> Seeks ixp (ownDemands wr) -> Seeks pruned (ownDemands wr)
                  -> Outcome (PlannedWrite {r = rosterOf (envOf cs)} v pruned cat rp, PlanMemo)
planWriteSubPruned rp memo remap names sp iv sz sameFns fns wr (MkPlannedWrite ref w ix prov params dec prevEgs prevSplits prevStmts prevProbes prevBacks prevPre prevArms) s1 s2 =
  let lawImports = lawImportTargets iv
      (prevSts, prevMaintained) = partition (\st => case st of { MaintainCall _ _ => False; _ => True }) prevStmts in
  andThen (planGuardPruned rp ix remap names sp emptyMap sz w params wr.admission dec s1 s2) $ \(decision, d1, d2) =>
  andThen (planEraseGuardsPruned memo remap names sp lawImports sz w params wr.eraseGuards prevEgs d1 d2) $ \(eraseGuards, eg1, eg2, m0') =>
  andThen (planSplitsPruned m0' remap names sp emptyMap sz w params wr.splits prevSplits eg1 eg2) $ \(splits, sp1, sp2, m1) =>
  let (okIns, ins1, ins2) = sameInsertDemands wr.changes sp1 sp2 in
  andThen (if okIns
             then case traverseLookup (liftPlannedStmt remap) prevSts of
               Found sts' => Done (sts', ins2)
               Missing => planInserts names sp emptyMap lawImports lawImports sz w params wr.changes sp2
             else planInserts names sp emptyMap lawImports lawImports sz w params wr.changes sp2) $ \(sts, afterInserts2) =>
  andThen (planCallStmtsPruned remap names sp emptyMap sz (MkPlanSite w.path noScans w.at) params sameFns fns (map (.call) wr.maintenance) prevMaintained ins1 afterInserts2) $ \(maintained, c1, c2) =>
  andThen (planProbesPruned m1 remap names sp lawImports sz w params wr.probes prevProbes c1 c2) $ \(probes, p1, p2, m2) =>
  andThen (planReadBacksPruned m2 remap names sp emptyMap w params wr.readBacks prevBacks p1 p2) $ \(backs, b1, b2, m3) =>
  andThen (planReadBacksPruned m3 remap names sp emptyMap w params wr.preState prevPre b1 b2) $ \(pre, pr1, pr2, m4) =>
  mapOutcome (\(arms, _, _, m5) => (MkPlannedWrite ref w ix prov params decision eraseGuards splits (interleaveMaintenance w.strata sts (zip (map (.afterStratum) wr.maintenance) maintained)) probes backs pre arms, m5))
    (planReadBacksPruned m4 remap names sp emptyMap w params wr.arms prevArms pr1 pr2)

planWritesPruned : {cs : CheckedSchema} -> {ixp, pruned : IndexPlan cs} -> {0 v : PolicyViews (rosterOf (envOf cs))} -> {cat : AC.Catalogue} -> (rp : RobustPlan cat)
                -> PlanMemo -> IndexRemap cs ixp pruned -> IndexNames pruned.indexes -> Spelling (rosterOf (envOf cs)) -> ImportViews -> SizeEnv
                -> Bool -> List (QualName, Obj) -> (wrs : List (WriteReady {r = rosterOf (envOf cs)} cs v))
                -> List (PlannedWrite {r = rosterOf (envOf cs)} v ixp cat rp)
                -> {ws : List (SeekDemand cs)} -> Seeks ixp (writesDemands wrs ws) -> Seeks pruned (writesDemands wrs ws)
                -> Sifted (List (PlannedWrite {r = rosterOf (envOf cs)} v pruned cat rp), Seeks ixp ws, Seeks pruned ws)
planWritesPruned rp memo remap names sp iv sz sameFns fns wrs prev s1 s2 =
  let (items, l1, l2) = splitPruned wrs prev s1 s2
      plannedItems = parMap (runOneWrap memo) items
   in mergeItems plannedItems l1 l2
  where
    PrunedItem : Type
    PrunedItem = (wr : WriteReady {r = rosterOf (envOf cs)} cs v ** (List (PlannedWrite {r = rosterOf (envOf cs)} v ixp cat rp), Seeks ixp (ownDemands wr), Seeks pruned (ownDemands wr)))

    splitPruned : (xs : List (WriteReady {r = rosterOf (envOf cs)} cs v))
               -> List (PlannedWrite {r = rosterOf (envOf cs)} v ixp cat rp)
               -> {ws' : List (SeekDemand cs)} -> Seeks ixp (writesDemands xs ws') -> Seeks pruned (writesDemands xs ws')
               -> (List PrunedItem, Seeks ixp ws', Seeks pruned ws')
    splitPruned [] _ a1 a2 = ([], a1, a2)
    splitPruned (wr :: rest) p a1 a2 =
      let (mine1, r1) = splitSeeks {xs = ownDemands wr} a1
          (mine2, r2) = splitSeeks {xs = ownDemands wr} a2
          (prevHere, prevRest) = span (\pw => pw.ref.path == (provedWriteRef wr.proved).path && pw.ir.at == (provedWriteIR wr.proved).at) p
          (more, t1, t2) = splitPruned rest prevRest r1 r2
       in ((wr ** (prevHere, mine1, mine2)) :: more, t1, t2)

    runOne : PlanMemo -> PrunedItem -> Outcome (List (PlannedWrite {r = rosterOf (envOf cs)} v pruned cat rp), PlanMemo)
    runOne m (wr ** (prevHere, mine1, mine2)) =
      let hasImportReads = any (\t => case t of
                             TouchRead q _ => case lookupMap q iv.byRelation of { Found _ => True; Missing => False }
                             _ => False) (writePlan (provedWriteProofs wr.proved).neHead).report.readTouches
       in if sameFns && sameSeeks mine1 mine2 && not (isNil prevHere)
            then case traverseLookup (liftPlannedWrite remap (seekLifterOf cs remap noScans mine2)) prevHere of
              Found pws => Done (pws, m)
              Missing => planWriteMemo rp m names sp iv sz fns wr mine2
            else case (hasImportReads, prevHere) of
              (False, [pw]) => mapOutcome (\(pw', m1) => ([pw'], m1)) (planWriteSubPruned rp m remap names sp iv sz sameFns fns wr pw mine1 mine2)
              _ => planWriteMemo rp m names sp iv sz fns wr mine2

    runOneWrap : PlanMemo -> PrunedItem -> (Gathered, List (PlannedWrite {r = rosterOf (envOf cs)} v pruned cat rp))
    runOneWrap m it =
      case runOne m it of
        Done (p, _) => (Clear, p)
        o => (gathered o, [])

    mergeItems : List (Gathered, List (PlannedWrite {r = rosterOf (envOf cs)} v pruned cat rp))
              -> Seeks ixp ws -> Seeks pruned ws
              -> Sifted (List (PlannedWrite {r = rosterOf (envOf cs)} v pruned cat rp), Seeks ixp ws, Seeks pruned ws)
    mergeItems [] a1 a2 = MkSifted Clear ([], a1, a2)
    mergeItems ((g1, p1) :: rest) a1 a2 =
      case mergeItems rest a1 a2 of
        MkSifted g2 (p2, b1, b2) => MkSifted (g1 <+> g2) (p1 ++ p2, b1, b2)

-- Round-1 result indexed explicitly by `ixp`, `cat`, `rp`, and `laws`, enabling zero-cost proof-preserving
-- transport of unchanged statements into the pruned `IndexPlan` in Round 2.
record RoundPlan {ls : LogicalSet} {ap : AccessProofs (SetRoster ls)} (cat : AC.Catalogue) (rp : RobustPlan cat) (laws : List (SeekDemand (schemaOf ls))) (ixp : IndexPlan (schemaOf ls)) where
  constructor MkRoundPlan
  names : IndexNames ixp.indexes
  reads : List (PlannedRead {r = SetRoster ls} (proofViews ap) ixp)
  released : List (PlannedDerivedRead {r = SetRoster ls} ForRelease (proofViews ap) ixp)
  published : List (PlannedDerivedRead {r = SetRoster ls} ForPublication (proofViews ap) ixp)
  keyedAdvice : List KeyPrefixAdvice
  keyedOccs : List (Occurrence {r = SetRoster ls} ixp)
  filled : List (PlannedDerivedRead {r = SetRoster ls} ForFill (proofViews ap) ixp)
  maintained : List (PlannedMaintenance {r = SetRoster ls} ixp)
  writes : List (PlannedWrite {r = SetRoster ls} (proofViews ap) ixp cat rp)
  lawSeeks : Seeks ixp laws

toPlannedPair : {ls : LogicalSet} -> {ap : AccessProofs (SetRoster ls)} -> {cat : AC.Catalogue} -> {rp : RobustPlan cat} -> {laws : List (SeekDemand (schemaOf ls))} -> {ixp : IndexPlan (schemaOf ls)}
             -> DerivedPrivileges -> RoundPlan {ls} {ap} cat rp laws ixp -> (pc : PlannedCatalogue {r = SetRoster ls} (schemaOf ls) ap ** Seeks (catalogueIndexes pc) laws)
toPlannedPair privs r1 =
  (MkPlannedCatalogue ixp r1.names r1.reads r1.released r1.published r1.keyedAdvice r1.keyedOccs r1.filled cat rp r1.maintained r1.writes privs ** r1.lawSeeks)

-- The catalogue's statements planned against one index plan, each demand with its seek on it: its reads, releases,
-- publications, fills, publications' keyed reads, maintenance functions and writes, in the demands' order; the law
-- probes' seeks, last, returned beside it.
statementsOn : {ls : LogicalSet} -> {ap : AccessProofs (SetRoster ls)} -> Spelling (SetRoster ls) -> (Index (schemaOf ls) -> Outcome QualIdent) -> ImportViews
            -> SizeEnv -> (cat : AC.Catalogue) -> (rp : RobustPlan cat)
            -> (rds : List (Ready {r = SetRoster ls} (schemaOf ls) (proofViews ap)))
            -> (rels : List (ReleaseReady {r = SetRoster ls} ForRelease (schemaOf ls) (proofViews ap)))
            -> (pubs : List (ReleaseReady {r = SetRoster ls} ForPublication (schemaOf ls) (proofViews ap)))
            -> (fls : List (ReleaseReady {r = SetRoster ls} ForFill (schemaOf ls) (proofViews ap)))
            -> (keyeds : List (PubKeyReady {r = SetRoster ls} (schemaOf ls))) -> (mrs : List (MaintenanceReady {r = SetRoster ls} (schemaOf ls)))
            -> (wrs : List (WriteReady {r = SetRoster ls} (schemaOf ls) (proofViews ap))) -> (ws : List (SeekDemand (schemaOf ls)))
            -> (laws : List (SeekDemand (schemaOf ls))) -> (ixp : IndexPlan (schemaOf ls))
            -> Seeks ixp (allDemands rds (releaseDemands rels (releaseDemands pubs (releaseDemands fls (pubKeyDemands keyeds (maintenancesDemands mrs (writesDemands wrs (ws ++ laws))))))))
            -> Outcome (RoundPlan {ls} {ap} cat rp laws ixp)
statementsOn sp indexName iv sz cat rp rds rels pubs fls keyeds mrs wrs ws laws ixp seeks =
  andThen (namesOf indexName ixp.indexes) $ \names =>
  -- each read, release, publication, fill and publication key planned with its own seeks, every one beside the others
  carryOn (planAll (newSharedPlanMemo ()) names sp iv rds seeks) $ \(reads, afterReads, _) =>
  carryOn (planReleases names sp rels afterReads) $ \(released, afterReleases) =>
  carryOn (planReleases names sp pubs afterReleases) $ \(published, afterPublished) =>
  carryOn (planReleases names sp fls afterPublished) $ \(filled, afterFilled) =>
  carryOn (planPubKeys names sp keyeds afterFilled) $ \(keyedAdvice, keyedOccs, afterKeyed) =>
  -- a maintenance function calls the ones planned before it, so one refused is every caller's refusal
  andThen (planMaintenances names sp sz [] mrs afterKeyed) $ \(maintained, rest) =>
  carryOn (planWrites rp (newSharedPlanMemo ()) names sp iv sz (map (\m => (m.relation, m.name)) maintained) wrs rest) $ \(planned, left) =>
  Done (MkRoundPlan names reads released published keyedAdvice keyedOccs filled maintained planned (snd (splitSeeks {xs = ws} left)))

-- Round 2 against the pruned index plan: lifts every statement (and every write sub-statement) whose seeks are
-- unchanged from Round 1 in O(|occurrences| + |regions|), falling back to full planning only where a seek changed.
statementsOnPruned : {ls : LogicalSet} -> {ap : AccessProofs (SetRoster ls)} -> Spelling (SetRoster ls) -> (Index (schemaOf ls) -> Outcome QualIdent) -> ImportViews
                  -> DerivedPrivileges -> SizeEnv -> (cat : AC.Catalogue) -> (rp : RobustPlan cat)
                  -> (rds : List (Ready {r = SetRoster ls} (schemaOf ls) (proofViews ap)))
                  -> (rels : List (ReleaseReady {r = SetRoster ls} ForRelease (schemaOf ls) (proofViews ap)))
                  -> (pubs : List (ReleaseReady {r = SetRoster ls} ForPublication (schemaOf ls) (proofViews ap)))
                  -> (fls : List (ReleaseReady {r = SetRoster ls} ForFill (schemaOf ls) (proofViews ap)))
                  -> (keyeds : List (PubKeyReady {r = SetRoster ls} (schemaOf ls))) -> (mrs : List (MaintenanceReady {r = SetRoster ls} (schemaOf ls)))
                  -> (wrs : List (WriteReady {r = SetRoster ls} (schemaOf ls) (proofViews ap))) -> (ws : List (SeekDemand (schemaOf ls)))
                  -> (laws : List (SeekDemand (schemaOf ls))) -> (ixp : IndexPlan (schemaOf ls))
                  -> Seeks ixp (allDemands rds (releaseDemands rels (releaseDemands pubs (releaseDemands fls (pubKeyDemands keyeds (maintenancesDemands mrs (writesDemands wrs (ws ++ laws))))))))
                  -> RoundPlan {ls} {ap} cat rp laws ixp -> (pruned : IndexPlan (schemaOf ls))
                  -> Seeks pruned (allDemands rds (releaseDemands rels (releaseDemands pubs (releaseDemands fls (pubKeyDemands keyeds (maintenancesDemands mrs (writesDemands wrs (ws ++ laws))))))))
                  -> Outcome (pc : PlannedCatalogue {r = SetRoster ls} (schemaOf ls) ap ** Seeks (catalogueIndexes pc) laws)
statementsOnPruned sp indexName iv privs sz cat rp rds rels pubs fls keyeds mrs wrs ws laws ixp seeks1 r1 pruned seeks2 =
  let remap = buildIndexRemap (schemaOf ls) ixp pruned in
  andThen (namesOf indexName pruned.indexes) $ \names =>
  carryOn (planAllPruned (newSharedPlanMemo ()) remap names sp iv rds r1.reads seeks1 seeks2) $ \(reads, ar1, ar2, _) =>
  carryOn (planReleasesPruned remap names sp rels r1.released ar1 ar2) $ \(released, rel1, rel2) =>
  carryOn (planReleasesPruned remap names sp pubs r1.published rel1 rel2) $ \(published, pub1, pub2) =>
  carryOn (planReleasesPruned remap names sp fls r1.filled pub1 pub2) $ \(filled, fl1, fl2) =>
  let (okPk, ak1, ak2) = samePubKeyDemands keyeds fl1 fl2 in
  carryOn (if okPk
             then case liftOccurrences remap r1.keyedOccs of
               Found occs' => MkSifted Clear (r1.keyedAdvice, occs', ak2)
               Missing => planPubKeys names sp keyeds fl2
             else planPubKeys names sp keyeds fl2) $ \(keyedAdvice, keyedOccs, afterKeyed2) =>
  andThen (planMaintenancesPruned remap names sp sz True [] mrs r1.maintained ak1 afterKeyed2) $ \(maintained, sameFns, rest1, rest2) =>
  carryOn (planWritesPruned rp (newSharedPlanMemo ()) remap names sp iv sz sameFns (map (\m => (m.relation, m.name)) maintained) wrs r1.writes rest1 rest2) $ \(planned, _, left2) =>
  Done (MkPlannedCatalogue pruned names reads released published keyedAdvice keyedOccs filled cat rp maintained planned privs ** snd (splitSeeks {xs = ws} left2))

||| Every proved program of the catalogue planned, every refusal gathered: each read made ready (optimized) and each
||| write's statements made ready, then the installation's one index plan over the demands of exactly the terms that
||| run (the reads' ready terms, the writes' inserted queries, the writes' own target reads), then each read and each
||| write planned against it with the seeks that plan made for it.
||| Each stored relation some write maintains (the logical set's storage plan, storagePlanOf) has its maintenance function
||| planned beside them, each write calling it over the keys its changes reach.
||| A load program's law probes (Lower.LoadLaws' lawDemands, every load's, `laws`) are demands of the same plan, last:
||| their seeks are answered beside the catalogue, so a law probe no planned index covers is the planner's internal error.
||| The DDL creates exactly the plan the statements are planned against, and each of its planned indexes is one some
||| statement seeks (everyIndexSought): a plan left with one no statement chose is cut to the sought ones and the
||| statements planned against it again.
-- ---------------------------------------------------------------------------------------------------------------
-- Action budget (GZ0311) and foreign-root isolation (GZ1112) summary extraction (top-level so Idris2 never lifts
-- `planCatalogueWith`'s local scope into these helpers).

occOwnOne : {0 s : CheckedSchema} -> {0 p : IndexPlan s} -> Occurrence {r = rosterOf (envOf s)} p -> List QualName
occOwnOne o = case o.owner of
  OwnRelation q _ => [q]
  _ => []

occOwnRels : {0 s : CheckedSchema} -> {0 p : IndexPlan s} -> List (Occurrence {r = rosterOf (envOf s)} p) -> List QualName
occOwnRels = concatMap occOwnOne

occImpOne : {0 s : CheckedSchema} -> {0 p : IndexPlan s} -> Occurrence {r = rosterOf (envOf s)} p -> List QualName
occImpOne o = case o.owner of
  Imported q _ => [q]
  _ => []

occImpRels : {0 s : CheckedSchema} -> {0 p : IndexPlan s} -> List (Occurrence {r = rosterOf (envOf s)} p) -> List QualName
occImpRels = concatMap occImpOne

occAllOne : {0 s : CheckedSchema} -> {0 p : IndexPlan s} -> Occurrence {r = rosterOf (envOf s)} p -> List QualName
occAllOne o = case o.owner of
  OwnRelation q _ => [q]
  Imported q _ => [q]
  StatementRows => []

occAllRels : {0 s : CheckedSchema} -> {0 p : IndexPlan s} -> List (Occurrence {r = rosterOf (envOf s)} p) -> List QualName
occAllRels = concatMap occAllOne

stmtSummaryOf : {0 s : CheckedSchema} -> {0 p : IndexPlan s} -> BudgetPart -> Stmt {r = rosterOf (envOf s)} p ar -> BudgetStmtSummary
stmtSummaryOf part st = MkBudgetStmtSummary part st.cost (occOwnRels st.occurrences) (occImpRels st.occurrences)

violatedQual : Violated -> QualName
violatedQual (ViolatesConstraint (ConstraintDecl q)) = q
violatedQual (ViolatesConstraint (PrimaryKeyOf q)) = q
violatedQual (ViolatesUnique (ConstraintDecl q)) = q
violatedQual (ViolatesUnique (PrimaryKeyOf q)) = q
violatedQual (ViolatesGuard q) = q
violatedQual (ViolatesComputed q _) = q

mutual
  childDepth : {0 s : CheckedSchema} -> {0 p : IndexPlan s} -> PlannedChild {r = rosterOf (envOf s)} p -> Nat
  childDepth (MkPlannedChild _ _ _ _ _ _ _ _ _ kids) = S (childrenDepth kids)

  childrenDepth : {0 s : CheckedSchema} -> {0 p : IndexPlan s} -> List (PlannedChild {r = rosterOf (envOf s)} p) -> Nat
  childrenDepth [] = 0
  childrenDepth (c :: cs') = max (childDepth c) (childrenDepth cs')

  childSummaries : {0 s : CheckedSchema} -> {0 p : IndexPlan s} -> PlannedChild {r = rosterOf (envOf s)} p -> List BudgetStmtSummary
  childSummaries (MkPlannedChild _ _ _ _ _ _ occs _ chosen kids) =
    MkBudgetStmtSummary PartNestedChild (entryCost chosen) (occOwnRels occs) (occImpRels occs) :: childrenSummaries kids

  childrenSummaries : {0 s : CheckedSchema} -> {0 p : IndexPlan s} -> List (PlannedChild {r = rosterOf (envOf s)} p) -> List BudgetStmtSummary
  childrenSummaries [] = []
  childrenSummaries (c :: cs') = childSummaries c ++ childrenSummaries cs'

readSummaryOf : {0 s : CheckedSchema} -> {0 v : PolicyViews (rosterOf (envOf s))} -> {0 p : IndexPlan s}
             -> PlannedRead {r = rosterOf (envOf s)} v p -> PlannedReadSummary
readSummaryOf rd =
  let rootPart = if rd.ref.path.declKind == DeclSnapshot then PartSnapshotBody else PartReadQuery
      kids = childrenSummaries rd.children
      rootCost = case rd.page of
                   PositionedPage _ _ => addStmtCost (entryCost rd.chosen) (MkStmtCost 1 1 OLogSeek 0 0)
                   _ => entryCost rd.chosen
      firstRoot = MkBudgetStmtSummary rootPart rootCost (occOwnRels rd.occurrences) (occImpRels rd.occurrences)
      after : List BudgetStmtSummary
      after = case rd.page of
                NoPage => []
                KeysetPage a _ => MkBudgetStmtSummary rootPart (entryCost a.chosen) (occOwnRels a.occurrences) (occImpRels a.occurrences) :: kids
                PositionedPage _ _ => [] in
  MkPlannedReadSummary rd.ref.path rd.ir.readAt (childrenDepth rd.children) (firstRoot :: kids) after

readBackSummariesOf : {0 s : CheckedSchema} -> {0 p : IndexPlan s} -> BudgetPart -> PlannedReadBack {r = rosterOf (envOf s)} p ar -> List BudgetStmtSummary
readBackSummariesOf part rb =
  MkBudgetStmtSummary part rb.cost (occOwnRels rb.occurrences) (occImpRels rb.occurrences) :: childrenSummaries rb.children

plannedStmtSummaries : {0 s : CheckedSchema} -> {0 p : IndexPlan s} -> PlannedStmt {r = rosterOf (envOf s)} p ar -> List BudgetStmtSummary
plannedStmtSummaries (GuardBeforeEffects _ st) = [stmtSummaryOf PartWriteGuard st]
plannedStmtSummaries (ChangeStmt _ acc st checks) =
  let ncCost = foldl (\a, _ => addStmtCost a (MkStmtCost 1 1 OLogSeek 0 0)) zeroStmtCost checks
      ncOwn = concatMap (\nc => occOwnOne nc.parent) checks
      ncImp = concatMap (\nc => occImpOne nc.parent) checks
      mainStmt = MkBudgetStmtSummary PartWriteChange (addStmtCost st.cost ncCost) (occOwnRels st.occurrences ++ ncOwn) (occImpRels st.occurrences ++ ncImp)
      preChecks : List BudgetStmtSummary
      preChecks = case acc of
        InsertRows _ _ _ ics _ => map (\ic => stmtSummaryOf PartWriteGuard ic.probe) ics
        _ => []
      conflictChecks : List BudgetStmtSummary
      conflictChecks = case acc of
        InsertRows _ _ (ReplayIdentical pr) _ _ => [stmtSummaryOf PartConflictProbe pr.probe]
        InsertRows _ _ (ReplaceByKey _ pr _) _ _ => [stmtSummaryOf PartConflictProbe pr.probe]
        _ => [] in
  preChecks ++ (mainStmt :: conflictChecks)
plannedStmtSummaries (AppendRun _ st) = [stmtSummaryOf PartWriteChange st]
plannedStmtSummaries (AppendCheck _ _ st) = [stmtSummaryOf PartCommitProbe st]
plannedStmtSummaries (MaintainCall q st) =
  let s0 = stmtSummaryOf PartMaintenance st
      s1 = if isNil s0.relations then { relations := [q] } s0 else s0 in
  [s1]
plannedStmtSummaries (UniqueCheck _ pr) = [stmtSummaryOf PartConflictProbe pr.probe]
plannedStmtSummaries (ExclusionCheck _ _ st) = [stmtSummaryOf PartConflictProbe st]

wholeLockOf : LockTake -> List QualName
wholeLockOf lt = case lt.target of
  RelationTake r => [r.relName]
  GroupTake _ _ => []

maintRelOf : {0 s : CheckedSchema} -> {0 p : IndexPlan s} -> PlannedStmt {r = rosterOf (envOf s)} p ar -> List QualName
maintRelOf (MaintainCall q _) = [q]
maintRelOf _ = []

nativeCheckImport : {0 s : CheckedSchema} -> {0 p : IndexPlan s} -> NativeCheck {r = rosterOf (envOf s)} p ar -> List (QualName, QualName)
nativeCheckImport nc = case nc.parent.owner of
  Imported q _ => [(violatedQual nc.violation.ref, q)]
  _ => []

stmtFkImports : {0 s : CheckedSchema} -> {0 p : IndexPlan s} -> PlannedStmt {r = rosterOf (envOf s)} p ar -> List (QualName, QualName)
stmtFkImports (ChangeStmt _ _ _ checks) = concatMap nativeCheckImport checks
stmtFkImports _ = []

writeSummaryOf : {0 s : CheckedSchema} -> {0 v : PolicyViews (rosterOf (envOf s))} -> {0 p : IndexPlan s} -> {0 cat' : AC.Catalogue} -> (rp' : RobustPlan cat')
              -> PlannedWrite {r = rosterOf (envOf s)} v p cat' rp' -> PlannedWriteSummary
writeSummaryOf rp' w =
  let wholeLocks = concatMap wholeLockOf (lockTakes rp' w.ix)
      relParamCount = length (filter (\pm => case pm of { RowsParam _ _ => True; ScalarParam _ _ => False }) w.ir.params)
      decStmts : List BudgetStmtSummary
      decStmts = case w.decision of { Direct => []; Require _ _ _ st => [stmtSummaryOf PartWriteGuard st] }
      egStmts = map (\eg => stmtSummaryOf PartEraseGuard eg.probe) w.eraseGuards
      spStmts = map (\sr => stmtSummaryOf PartSplitRead sr.stmt) w.splitReads
      bodyStmts = concatMap plannedStmtSummaries w.statements
      probeStmts = map (\pr => stmtSummaryOf PartCommitProbe pr.probe) w.probes
      rbStmts = concatMap (readBackSummariesOf PartReadBack) w.readBacks
      preStmts = concatMap (readBackSummariesOf PartOutcomeArm) w.preState
      armStmts = concatMap (readBackSummariesOf PartOutcomeArm) w.arms
      maintRels = concatMap maintRelOf w.statements
      fkImps = concatMap stmtFkImports w.statements
      lawImps = map (\pr => (violatedQual pr.violation.ref, occAllRels pr.probe.occurrences)) w.probes
      guardImps = (case w.decision of { Direct => []; Require _ _ _ st => occAllRels st.occurrences })
                  ++ concatMap (\eg => occAllRels eg.probe.occurrences) w.eraseGuards in
  MkPlannedWriteSummary w.ref.path w.ir.mode relParamCount wholeLocks
    (decStmts ++ egStmts ++ spStmts ++ bodyStmts ++ probeStmts ++ rbStmts ++ preStmts ++ armStmts)
    maintRels fkImps lawImps guardImps

maintSummaryOf : {0 s : CheckedSchema} -> {0 p : IndexPlan s} -> PlannedMaintenance {r = rosterOf (envOf s)} p -> PlannedMaintSummary
maintSummaryOf pm =
  let kStmts = map (\(_, st) => stmtSummaryOf PartMaintenance st) pm.statements
      cStmts = map (\(_, st) => stmtSummaryOf PartMaintenance st) pm.cascades in
  MkPlannedMaintSummary pm.relation (kStmts ++ cStmts) (map fst pm.cascades)

verifyCatalogueLaws : (ls : LogicalSet) -> {0 ap : AccessProofs (SetRoster ls)}
                   -> PlannedCatalogue {r = SetRoster ls} (schemaOf ls) ap -> Outcome ()
verifyCatalogueLaws ls pc =
  let rs = map readSummaryOf pc.reads
      ws = map (writeSummaryOf pc.robust) pc.writes
      ms = map maintSummaryOf pc.maintenance in
  checkCatalogueLaws ls rs ws ms

export
planCatalogueWith : IndexHistory -> (ls : LogicalSet) -> (ap : AccessProofs (SetRoster ls)) -> Spelling (SetRoster ls)
                 -> (indexName : Index (schemaOf ls) -> Outcome QualIdent) -> ImportViews -> (laws : List (SeekDemand (schemaOf ls)))
                 -> Outcome (pc : PlannedCatalogue {r = SetRoster ls} (schemaOf ls) ap ** Seeks (catalogueIndexes pc) laws)
planCatalogueWith idxHist ls ap sp indexName iv laws =
  let storage = storagePlanOf ls
      -- Every key-indexed imported relation (`SeeksKey`: published base table or stored derived table) is backed by a
      -- physical publisher table with a PostgreSQL UNIQUE/PRIMARY KEY index on its declared key. Including it as a
      -- `BaseExtent` lets `Analysis.Bounds` prove `atMost 1` on key-bound probes instead of treating it as an
      -- uncatalogued bag (which inflated multi-hop barrierless import chains to N^k and skewed DPhyp join orders).
      -- Non-stored derived publications (`SeeksDerived`) stay out of `BaseExtent` so derived-body extents are never
      -- under-bounded.
      importedExtents =
        concatMap (\(q, b) => case b.plan of
                                SeeksKey _ _ => [BaseExtent q]
                                SeeksDerived _ _ => []) (mapToList iv.byRelation)
      sz = catalogueEnv (declaredCallBounds (schemaOf ls)) (map extentOf (relationsIR ls) ++ importedExtents)
      pcache = probeSchemaCacheOf ls in
  andThen (dependenciesOf (schemaOf ls)) $ \deps =>
  andThen (orderedChecks (schemaOf ls)) $ \checks =>
  andThen (catalogueOf ls checks) $ \cat =>
  andThen (planLocks cat) $ \prior =>
  andThen (inclusionFacts ls) $ \incs =>
  let inst = MkInstallationFacts sz incs
      -- a release or a publication is read in a session of its own, under whatever that transaction wrote
      anyTx = atStatement inst AnyTransaction in
  -- each program, release, publication and fill is made ready on its own: one refused is kept from
  -- every later pass (it reaches none of them), and every other is planned beside it, so its refusal hides none of theirs
  siftAll id (parMap (ready deps (schemaOf ls) (definitionsOf ls) (proofViews ap) (atStatement inst ReadCall)) (provedReads ap)) $ \readied =>
  carryOn (rankHooksOf (schemaOf ls) sp readied) $ \(rds, rowHooks) =>
  let wrCache = AC.catSchemaCacheWithDefs (schemaOf ls) (definitionsOf ls) (denialsIR ls) checks in
  siftAll id (parMap (writeReady pcache deps ls wrCache (proofViews ap) inst cat) (provedWrites ap)) $ \wrs =>
  andThen (augmentPrivileges ls (proofPrivileges ap) (concatMap (.postOptTouches) rds ++ concatMap (.postOptTouches) wrs)) $ \privs =>
  andThen (provedReleases (proofViews ap)) $ \releases =>
  siftAll (\rl => releaseReady deps ls anyTx ForRelease rl (releasedPrincipal rl) (releasedRelation rl)) releases $ \rels =>
  siftAll (\(p, q) => releaseReady deps ls anyTx ForPublication (MkPublishedDerived p q) (MkDeclPath DeclPublication p) q) derivedPublications $ \pubs =>
  -- a fill runs in the migration's transaction, under whatever it wrote before: read as in any transaction
  siftAll (\q => releaseReady deps ls anyTx ForFill q (MkDeclPath DeclRelation q) q) (storedRelations ls) $ \fls =>
  siftAll (pubKeyReady deps ls anyTx) derivedPublications $ \keyed =>
  let keyeds = concat keyed in
  -- a stored relation's maintenance calls its dependents', so they are made ready together, every refusal gathered
  andThen (gatherAll (\(rel, at, rep) => mapOutcome (\st => { hooks := hooksOn rowHooks rel } st) (storedRel ls rel at rep)) (maintainedRelations storage)) $ \sts =>
  andThen (gatherAll (\st => andThen (cascadesOf deps ls anyTx sts st) (\cs => maintenanceReady deps ls cs st)) sts) $ \unordered =>
  andThen (calleesFirst unordered) $ \mrs =>
  andThen (guardLocks (concatMap (guardSources . admission) wrs) prior) $ \rp0 =>
  andThen (preStateLocks (concatMap (preStateSources cat) wrs) rp0) $ \rp =>
  siftAll (writeDemands (schemaOf ls)) (writes (logicalPrograms ls)) $ \targets =>
  let ws = concat targets
      allDs = allDemands rds (releaseDemands rels (releaseDemands pubs (releaseDemands fls (pubKeyDemands keyeds (maintenancesDemands mrs (writesDemands wrs (ws ++ laws))))))) in
  andThen (planIndexesWith idxHist (schemaOf ls) deps (allDemands rds (releaseDemands rels (releaseDemands pubs (releaseDemands fls (pubKeyDemands keyeds (maintenancesDemands mrs (writesDemands wrs (ws ++ laws))))))))) $ \(MkPlanned ixp seeks) =>
  andThen (statementsOn sp indexName iv sz cat rp rds rels pubs fls keyeds mrs wrs ws laws ixp seeks) $ \r1 =>
  let first = toPlannedPair privs r1
      used1 = usedBy allDs first in
  case unusedIndexes ixp used1 of
    [] => mapOutcome (const first) (verifyCatalogueLaws ls (fst first))
    (_ :: _) =>
      let pruned = prunedPlan ixp used1 in
      andThen (statementsOnPruned sp indexName iv privs sz cat rp rds rels pubs fls keyeds mrs wrs ws laws ixp seeks r1 pruned
                 (reseek pruned (allDemands rds (releaseDemands rels (releaseDemands pubs (releaseDemands fls (pubKeyDemands keyeds (maintenancesDemands mrs (writesDemands wrs (ws ++ laws)))))))))) $ \second =>
      andThen (everyIndexSought (schemaOf ls) pruned (usedBy allDs second)) $ \_ =>
      mapOutcome (const second) (verifyCatalogueLaws ls (fst second))
  where
    -- Deduplicate an index list in O(|used| log R) by bucketing on relation name, avoiding O(|plan| * |used|) linear
    -- scans inside `unusedIndexes`, `prunedPlan`, `everyIndexSought`, and `expandGinCompanions`.
    dedupIndexes : List (Index (schemaOf ls)) -> List (Index (schemaOf ls))
    dedupIndexes ixs =
      concatMap snd (mapToList (foldl add emptyMap ixs))
      where
        add : TotalMap QualName (List (Index (schemaOf ls))) -> Index (schemaOf ls) -> TotalMap QualName (List (Index (schemaOf ls)))
        add m ix =
          let q = declName (envOf (schemaOf ls)) ix.indexRel
              cur = entriesAt q m
           in if elem ix cur then m else insertMap q (ix :: cur) m

    -- A disjunctive GIN demand (`title OR identifier`, or `docA @@ q OR docB @@ q`) is chosen via its lead column's
    -- GIN index, while PostgreSQL's BitmapOr scans every companion column's GIN index beside it. Retain every companion
    -- GIN index of each chosen GIN seek so `prunedPlan` never drops another arm's GIN index.
    expandGinCompanions : IndexPlan (schemaOf ls) -> List (SeekDemand (schemaOf ls)) -> List (Index (schemaOf ls)) -> List (Index (schemaOf ls))
    expandGinCompanions plan ds used = dedupIndexes (used ++ concatMap companionsOf ds)
      where
        isGinOn : (rg : Decl (envOf (schemaOf ls)) KRelation) -> Column (schemaOf ls) rg -> GinKind -> Index (schemaOf ls) -> Bool
        isGinOn rg col gk (MkIndex q (MkNonEmpty c []) (GinIndexKind k _)) = case decEq q rg of
          Yes Refl => c == col && k == gk
          No _ => False
        isGinOn _ _ _ _ = False

        companionsOf : SeekDemand (schemaOf ls) -> List (Index (schemaOf ls))
        companionsOf d = case (d.seekKind, d.eqCols) of
          (GinSeek gk comps, [c0]) =>
            if any (isGinOn d.demandRel c0 gk) used
              then concatMap (\(comp, ck) => filter (isGinOn d.demandRel comp ck) plan.indexes) comps
              else []
          _ => []
    -- the indexes a planned catalogue's statements and its law probes seek (every law seek: each is a law statement's
    -- table probe, Lower.LoadLaws.bindNeeds)
    usedBy : List (SeekDemand (schemaOf ls)) -> (pc : PlannedCatalogue {r = SetRoster ls} (schemaOf ls) ap ** Seeks (catalogueIndexes pc) laws) -> List (Index (schemaOf ls))
    usedBy ds (pc ** lawSeeks) = expandGinCompanions (catalogueIndexes pc) ds (dedupIndexes (catalogueSeekIndexes pc ++ seekIndexes lawSeeks))
    -- each publication of a non-stored derived relation, by its name and its relation's: its source view reads the
    -- relation's every row as the publisher (a stored derived relation's source view reads its physical StoredTable)
    derivedPublications : List (QualName, QualName)
    derivedPublications =
      let derived = map relationName (derivedRelations ls)
          sp = storagePlanOf ls in
      concatMap (\p => let q = declName (envOf (schemaOf ls)) (publicationRelation (schemaOf ls) p) in
                         if elem q derived && not (isStored sp q) then [(declName (envOf (schemaOf ls)) p, q)] else [])
                (declarations (envOf (schemaOf ls)) KPublication)
    -- The catalogue's writes, whose own target reads the index plan serves.
    writes : List (LogicalProgram (SetRoster ls)) -> List (WriteIR (SetRoster ls))
    writes [] = []
    writes (WriteLogical w :: ps) = w :: writes ps
    writes (ReadLogical _ :: ps) = writes ps

||| Stateless catalogue planning (`FreshIndexes`): identical to `planCatalogueWith FreshIndexes`.
export
planCatalogue : (ls : LogicalSet) -> (ap : AccessProofs (SetRoster ls)) -> Spelling (SetRoster ls)
             -> (indexName : Index (schemaOf ls) -> Outcome QualIdent) -> ImportViews -> (laws : List (SeekDemand (schemaOf ls)))
             -> Outcome (pc : PlannedCatalogue {r = SetRoster ls} (schemaOf ls) ap ** Seeks (catalogueIndexes pc) laws)
planCatalogue = planCatalogueWith FreshIndexes

||| Plans an installation's derived publications (whole reads and key-prefix reads) independently of its reads and
||| writes, so when an unrelated read or write of a publisher refuses, its importers still receive its real publication
||| plans and report every refusal of their own instead of being silently skipped.
export
planPublicationsOnly : (ls : LogicalSet) -> (ap : AccessProofs (SetRoster ls)) -> Spelling (SetRoster ls)
                    -> (indexName : Index (schemaOf ls) -> Outcome QualIdent)
                    -> Outcome (List (QualName, Advice), List KeyPrefixAdvice)
planPublicationsOnly ls ap sp indexName =
  let storage = storagePlanOf ls
      sz = catalogueEnv (declaredCallBounds (schemaOf ls)) (map extentOf (relationsIR ls)) in
  andThen (dependenciesOf (schemaOf ls)) $ \deps =>
  andThen (inclusionFacts ls) $ \incs =>
  let anyTx = atStatement (MkInstallationFacts sz incs) AnyTransaction
      derivedPubs =
        let derived = map relationName (derivedRelations ls) in
        concatMap (\p => let q = declName (envOf (schemaOf ls)) (publicationRelation (schemaOf ls) p) in
                           if elem q derived && not (isStored storage q) then [(declName (envOf (schemaOf ls)) p, q)] else [])
                  (declarations (envOf (schemaOf ls)) KPublication) in
  siftAll (\(p, q) => releaseReady {v = proofViews ap} deps ls anyTx ForPublication (MkPublishedDerived p q) (MkDeclPath DeclPublication p) q) derivedPubs $ \pubs =>
  siftAll (pubKeyReady deps ls anyTx) derivedPubs $ \keyed =>
  let keyeds = concat keyed in
  andThen (planIndexes (schemaOf ls) deps (releaseDemands pubs (pubKeyDemands keyeds []))) $ \(MkPlanned ixp seeks) =>
  andThen (namesOf indexName ixp.indexes) $ \names =>
  carryOn (planReleases names sp pubs seeks) $ \(published, afterPublished) =>
  carryOn (planPubKeys names sp keyeds afterPublished) $ \(keyedAdvice, _, _) =>
  Done (map (\d => ((derivedReadPublication d).publication, derivedReadAdvice d)) published, keyedAdvice)
