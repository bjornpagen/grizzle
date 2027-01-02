||| A data-changing statement fed by a planned query, printed with its complete advice.
module Grizzle.Plan.Dml

import Data.List
import Data.List1
import Data.List.Elem
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.Advice
import Grizzle.Sql.Reparam
import Grizzle.Analysis.Index
import Grizzle.Check.Schema
import Grizzle.Schema.Env
import Grizzle.Analysis.Bounds
import Grizzle.Plan.Node
import Grizzle.Plan.Project
import Grizzle.Plan.Rel
import Grizzle.Logical.Sql
import Grizzle.Sql.PlPgSql
import Grizzle.Watch.Append
import Grizzle.Watch.Tables

%default total

||| How an insert meets a stored row: refusing it; skipping the row on any unique index of its relation (ON CONFLICT DO
||| NOTHING, no arbiter named), each index then checked by its own probe (a replay of the primary key's, a UniqueCheck of
||| every other), so no unique violation ever escapes a write unnamed; or replacing it by the primary key (its key
||| columns and the attributes it sets).
public export
data InsertConflict = RefuseConflict | SkipConflict | SkipKeyConflict (List1 SqlIdent) | ReplaceConflict (List1 SqlIdent) (List1 SqlIdent)

||| What an update or delete by key does to the stored rows of its submitted keys: sets these columns (each to its
||| lowered SQL expression over the submitted row alias `keyedInputAlias` or `transaction_timestamp()`), or deletes
||| them. A delete under a key deletes every stored row whose key leads with each submitted row (`key` is that lead): a
||| key nothing is stored under is no refusal, so its statement names only the keys submitted twice.
public export
data KeyedChange : (ar : Nat) -> Type where
  SetKeyed : List1 (SetAssign ar) -> KeyedChange ar
  DeleteKeyed : KeyedChange ar
  DeleteUnderKeyed : KeyedChange ar

||| How an owner's end advances by its new members (Plan.Catalogue.planAppend): a count by how many (optionally
||| narrowed by a row-local filter predicate over the CTE alias), a sum by its expression's sum (optionally filtered),
||| a max to the greater of it and its expression's greatest (`identity` its least value; an aggregate over no
||| matching member is its monoid's identity, never NULL), or a net in-place update delta (`AdvanceDelta old new`,
||| subtracting the pre-update aggregate from the post-update aggregate in wide integer/numeric arithmetic).
public export
data Advance : (ar : Nat) -> Type where
  AdvanceCount : Advance ar
  AdvanceCountWhere : SqlExpr ar NotNull -> Advance ar
  AdvanceSum : SqlExpr ar NotNull -> Maybe (SqlExpr ar NotNull) -> Advance ar
  AdvanceMax : SqlExpr ar NotNull -> Maybe (SqlExpr ar NotNull) -> Integer -> Advance ar
  AdvanceDelta : Advance ar -> Advance ar -> Advance ar

||| Whether a change appends members (each end combined with their steps), removes them (each step undone: count
||| and sum are groups, so removing is subtracting, Check.Schema.Fold.Maintains m RemoveMember), or updates members'
||| fold-read values in place (each group fold end advanced by its net delta `new - old`, Check.Schema.Fold.IsGroup).
public export
data AdvanceDirection = Appending | Removing | Updating

||| An owner's end and how it advances.
public export
record OwnerEnd (ar : Nat) where
  constructor MkOwnerEnd
  column : SqlIdent
  advance : Advance ar

||| What a locking probe answers (DmlLockingProbe):
||| - `ArrivingRows`: each planned row itself, by its key columns `key` (an arriving child row no locked parent holds);
||| - `ChildrenAt`: the rows of `child` at a planned value no locked parent holds (`DeleteOp` leavers), sought by
|||   `childIndex` at `pairs` (each value column of q_s with the child column it lands on), filtered by `childFilter`,
|||   by their key columns `key`, each once;
||| - `ChildrenOfKeyed`: the rows of `child` matching a planned parent primary key (`PutOp` leavers), sought by
|||   `childIndex` at `keyPairs` (each value column of q_s with the child column paired with that parent key column),
|||   filtered by `childFilter`, where no locked parent row in q_l agrees on all paired columns `checkPairs` (each child
|||   column with the parent column it lands on), by their key columns `key`, each once.
public export
data ProbeAnswers : {0 s : CheckedSchema} -> (0 ip : IndexPlan s) -> (ar : Nat) -> Type where
  ArrivingRows : (key : List1 SqlIdent) -> ProbeAnswers ip ar
  ChildrenAt : (child : QualIdent) -> (childIndex : Index s) -> (childIndexIdent : QualIdent) -> (0 member : Elem childIndex ip.indexes)
            -> (pairs : List (SqlIdent, SqlIdent)) -> (childFilter : List (SqlExpr ar NotNull)) -> (key : List1 SqlIdent) -> ProbeAnswers ip ar
  ChildrenOfKeyed : (child : QualIdent) -> (childIndex : Index s) -> (childIndexIdent : QualIdent) -> (0 member : Elem childIndex ip.indexes)
                 -> (keyPairs : List (SqlIdent, SqlIdent)) -> (checkPairs : List1 (SqlExpr ar NotNull, SqlIdent))
                 -> (childFilter : List (SqlExpr ar NotNull)) -> (key : List1 SqlIdent) -> ProbeAnswers ip ar

||| The data-changing statement a planned query feeds. An INSERT reads the planned query as the fenced subquery
||| `SELECT * FROM (... OFFSET 0) AS q_<source>` (pg_plan_advice has no item for ModifyTable, so its target is not
||| planned; PostgreSQL plans a source it cannot pull up, an ordered one among them, as a subplan of its own, so the source
||| is always one, named from the supply). An UPDATE's or DELETE's source is the planned query as a `MATERIALIZED` CTE
||| `WITH q_<source> AS MATERIALIZED (<query ORDER BY key>)`, joined to the target `g_<target>` on the target's key by
||| a plain nested loop whose inner side is the key index's seek (Analysis.Index's planned seek in the index plan `ip`,
||| at quantity 0), every node advised; materializing the source guarantees PostgreSQL evaluates it once (never an N×N
||| nested-loop re-execution of `unnest(...)` + anti-joins under stale/cold statistics and `force_generic_plan`), and
||| sorting by the target key orders row locks deterministically and exposes Merge Join pathkeys. `sets` and `guard` are
||| the lowering's, over the aliases the printer names (a multiplicity kernel's `__cnt + __w`), checked at that join. An
||| INSERT returns `returning`, the target's columns by their names.
||| A shape that changes a table states no name of its own: its printer takes every one from the statement's supply
||| (Names), the appends' last. An INSERT's SELECT takes the shape its caller states
||| over its items (`order`: an order over the written columns' terms, Project.SelectShape).
public export
data DmlShape : {0 s : CheckedSchema} -> (0 ip : IndexPlan s) -> (ar : Nat) -> Type where
  DmlInsert :
    (target : QualIdent) -> (cols : List1 SqlIdent) -> (conflict : InsertConflict) ->
    (returning : List (SqlIdent, SqlIdent)) -> (order : SelectShape ar) -> DmlShape ip ar
  DmlUpdate :
    (target : QualIdent) -> (keyIndex : Index s) -> (keyIndexIdent : QualIdent) ->
    (0 seek : SeekProof ip keyIndex) -> (key : List1 (SqlIdent, SqlIdent)) -> (sets : SqlIdent -> List1 (SetAssign ar)) ->
    (guard : SqlIdent -> SqlIdent -> List (SqlExpr ar NotNull)) -> (returning : UpdateItems ar) -> DmlShape ip ar
  DmlDelete :
    (target : QualIdent) -> (keyIndex : Index s) -> (keyIndexIdent : QualIdent) ->
    (0 seek : SeekProof ip keyIndex) -> (key : List1 (SqlIdent, SqlIdent)) ->
    (guard : SqlIdent -> SqlIdent -> List (SqlExpr ar NotNull)) -> (returning : List (SqlIdent, SqlIdent)) -> DmlShape ip ar
  DmlKeyed :
    (target : QualIdent) -> (keyIndex : Index s) -> (keyIndexIdent : QualIdent) ->
    (0 member : Elem keyIndex ip.indexes) -> (key : List1 SqlIdent) -> (change : KeyedChange ar) -> DmlShape ip ar
  ||| A family's owners its members name, locked FOR NO KEY UPDATE in owner key order (via a materialized lock CTE,
  ||| taking row locks without writing a new tuple version) before the new members it appends are read: `group` pairs
  ||| each member column with the owner key column it holds.
  DmlLockOwners :
    (owner : QualIdent) -> (keyIndex : Index s) -> (keyIndexIdent : QualIdent) ->
    (0 member : Elem keyIndex ip.indexes) -> (group : List1 (SqlIdent, SqlIdent)) -> DmlShape ip ar
  ||| A family's owners advanced by the new members their change appends, each owner one keyed update of its ends.
  DmlAdvance :
    (owner : QualIdent) -> (keyIndex : Index s) -> (keyIndexIdent : QualIdent) ->
    (0 member : Elem keyIndex ip.indexes) -> (group : List1 (SqlIdent, SqlIdent)) -> (ends : List1 (OwnerEnd ar)) ->
    (direction : AdvanceDirection) -> DmlShape ip ar
  ||| A hierarchy's parents its insert's new members name, each advanced to past its greatest new member's position (one
  ||| keyed update of its count, after the insert, so a parent the insert itself writes stands): the count is the greater
  ||| of its own and that position plus one, so a replayed member advances nothing.
  DmlGrow :
    (owner : QualIdent) -> (keyIndex : Index s) -> (keyIndexIdent : QualIdent) ->
    (0 member : Elem keyIndex ip.indexes) -> (group : List1 (SqlIdent, SqlIdent)) -> (position : SqlIdent) ->
    (count : SqlIdent) -> DmlShape ip ar
  ||| The new members of no owner, or whose positions do not continue their owner's count (each owner's n new members at
  ||| count, …, count + n - 1), by the member's key: a check refusing the call on any row, so the sequence's own inclusion
  ||| needs no probe of its own.
  DmlAppendCheck :
    (owner : QualIdent) -> (ownerOccurrence : OccId) -> (keyIndex : Index s) -> (keyIndexIdent : QualIdent) ->
    (0 member : Elem keyIndex ip.indexes) -> (group : List1 (SqlIdent, SqlIdent)) -> (position : SqlIdent) ->
    (count : SqlIdent) -> DmlShape ip ar
  ||| A stored relation's maintenance called over the keys a write's change reaches (Plan.Catalogue's CallReady): the
  ||| planned keys as the materialized CTE q_s, gathered into one array a key attribute, each in the key's order (so
  ||| the arrays' k-th elements are one key), the function called once over them (the empty arrays where none):
  |||   WITH q_s AS MATERIALIZED (<reached keys>) SELECT fn(coalesce(array_agg(r.k1 ORDER BY r.k1, …), '{}'), …, whole) FROM q_s AS r
  ||| `whole` the places of the relation's groups the call reaches whole (an int4 array, empty where it reaches keys).
  DmlMaintainCall : (fn : ObjRef) -> (callOccurrence : OccId) -> (keys : List1 (SqlIdent, SqlType)) -> (whole : List Nat) -> DmlShape ip ar
  ||| A commit-time probe of a set-wise inclusion whose parent may lose rows (Plan.Catalogue's planProbe of a
  ||| LockingProbe): its planned rows q_s (the arriving child rows, or the parent values a write removed), the parent
  ||| rows holding their paired values locked in the parent's key order by a lock entry (Sql.Ast's MkLockCte, `share`
  ||| the inclusion's ParentLock), and the rows violating the inclusion against the locked rows alone, so the rows the
  ||| answer rests on are the rows it locked, current, in one statement (no committed row between a lock and a probe):
  |||   WITH q_s AS MATERIALIZED (<rows>),
  |||        q_l AS MATERIALIZED (SELECT g.<p>… FROM (SELECT DISTINCT r'.<v> AS <v>… FROM q_s AS r') AS q_d, <parent> AS g
  |||                             WHERE g.<p> = q_d.<v> … ORDER BY g.<parent key>… FOR KEY SHARE OF g)
  |||   SELECT … <answers> … WHERE NOT EXISTS (SELECT 1 FROM q_l AS l WHERE l.<p> = r.<v> …)
  ||| `pairs` pairs each value column of q_s with the parent column it lands on; the parent is sought by `pairIndex`, the
  ||| index its paired columns lead (Check.Schema.SetWise's IndexDemand), one seek a distinct value.
  DmlLockingProbe :
    (parent : QualIdent) -> (parentOccurrence : OccId) -> (pairIndex : Index s) -> (pairIndexIdent : QualIdent) ->
    (0 member : Elem pairIndex ip.indexes) -> (lockPairs : List1 (SqlIdent, SqlIdent)) -> (parentProjected : List1 SqlIdent) ->
    (parentFilter : List (SqlExpr ar NotNull)) -> (parentKey : List1 SqlIdent) ->
    (share : SharedRowLock) -> (answers : ProbeAnswers ip ar) -> DmlShape ip ar


-- ---------------------------------------------------------------------------------------------------------------
-- Data-changing statements.

||| That a statement's advice is the advice of the plan it was printed from: minted only by this module's projections
||| (projectSelect, projectDml), which print the statement and its advice from one plan, so no module pairs a statement
||| with advice of its own making, or with none (bug class B10). Erased wherever it is held.
export
data PlanAdvised : SqlBody ar -> Advice -> Type where
  FromItsPlan : PlanAdvised s a

||| Renaming a content-addressed installed function call inside an advised statement leaves every relation alias, CTE,
||| subplan name, join order and scan target unchanged, so its plan advice remains exact.
export
renameInstalledFnAdvised : (f : ObjRef -> ObjRef) -> (0 _ : PlanAdvised s a) -> PlanAdvised (mapInstalledFn f s) a
renameInstalledFnAdvised _ FromItsPlan = FromItsPlan

||| Renaming a content-addressed installed function call inside an advised SELECT leaves every relation alias, CTE,
||| subplan name, join order and scan target unchanged, so its plan advice remains exact.
export
renameInstalledFnSelectAdvised : (f : ObjRef -> ObjRef) -> (0 _ : PlanAdvised (BodySelect s) a)
                              -> PlanAdvised (BodySelect (mapInstalledFnSelect f s)) a
renameInstalledFnSelectAdvised _ FromItsPlan = FromItsPlan

public export
data DmlProjection : (ar : Nat) -> Type where
  DmlProjected : (s : SqlBody ar) -> (a : Advice) -> (0 advised : PlanAdvised s a) -> DmlProjection ar
  DmlFailed : ProjectionFault -> DmlProjection ar

||| A read's or a probe's SELECT printed from its plan, with that plan's advice and the witness that it is.
public export
record PrintedSelect (ar : Nat) where
  constructor MkPrintedSelect
  statement : SelectStmt ar
  advice : Advice
  0 advised : PlanAdvised (BodySelect statement) advice

||| A planned query's SELECT and its complete advice (Project.projectPlan), with the witness that the advice is its plan's.
export
projectSelect : (StatementSpelling r) ar -> SelectShape ar -> PlanEntry {r} ip h -> Either ProjectionFault (PrintedSelect ar)
projectSelect st shape e = case projectPlan st shape e of
  Projected s a => Right (MkPrintedSelect s a FromItsPlan)
  ProjectionFailed why => Left why

||| The target and fenced source of an UPDATE or DELETE, joined on the key: the WHERE (key equalities, then the
||| lowering's guard) and the outermost problem's advice (the source drives, the target is the plain nested loop's inner
||| side, sought by its key index).
keyedJoin : {0 ar : Nat} -> OccId -> PlanName -> QualIdent -> List1 (SqlIdent, SqlIdent) -> List (SqlExpr ar NotNull) ->
            ((DmlWhere ar), List AdviceItem)
keyedJoin targetOcc sourceName keyIndexIdent key guard =
  let ta = aliasIdent targetOcc
      sa = fenceIdent sourceName
      eqs = map (\ks => EBinOp OpEq (ECol ta (fst ks)) (ECol sa (snd ks))) (forget key)
      tgt = MkAdviceTarget ta Outermost
      src = MkAdviceTarget sa Outermost
   in ( dmlHolds (conj (eqs ++ guard))
      , [ JoinOrder (OrderRel src ::: [OrderRel tgt])
        , JoinMethodItem NestedLoopPlainTag (InnerRel tgt)
        , IndexScanItem tgt keyIndexIdent
        , NoGatherItem src
        , NoGatherItem tgt ] )

-- An owner end's aggregate's label in the grouped source: its index.
aggLabel : Nat -> SqlIdent
aggLabel i = spell (FenceColumn (cast i))

-- Each element with its index, from 0.
indexed1 : List1 a -> List1 (Nat, a)
indexed1 (x ::: xs) = (0, x) ::: go 1 xs
  where
    go : Nat -> List a -> List (Nat, a)
    go _ [] = []
    go n (y :: ys) = (n, y) :: go (S n) ys

-- An end's aggregate over the new members (the CTE's rows already qualified by `advanceAlias`): how many, its value's
-- sum, or its greatest; an empty or filtered-out group's aggregate is its monoid's identity.
aggregate : {0 ar : Nat} -> Advance ar -> SqlExpr ar NotNull
aggregate AdvanceCount = EAggCountStar
aggregate (AdvanceCountWhere pred) =
  ECoalesce (EAggNullable (AggUnary AggSum AggAll (ECase ((pred, ELit (LitInt 1)) ::: []) (ELit (LitInt 0))) [])) (ELit (LitInt 0))
aggregate (AdvanceSum v Nothing) = ECoalesce (EAggNullable (AggUnary AggSum AggAll v [])) (ELit (LitInt 0))
aggregate (AdvanceSum v (Just pred)) =
  ECoalesce (EAggNullable (AggUnary AggSum AggAll (ECase ((pred, v) ::: []) (ELit (LitInt 0))) [])) (ELit (LitInt 0))
aggregate (AdvanceMax v Nothing least) = ECoalesce (EAggNullable (AggUnary AggMax AggAll v [])) (ELit (LitInt least))
aggregate (AdvanceMax v (Just pred) least) =
  ECoalesce (EAggNullable (AggUnary AggMax AggAll (ECase ((pred, v) ::: []) (ELit (LitInt least))) [])) (ELit (LitInt least))
aggregate (AdvanceDelta oldAdv newAdv) = EBinOp OpSub (aggregate newAdv) (aggregate oldAdv)

-- An end advanced by its aggregate: added (count, sum, net update delta), subtracted (removal), or the greater kept (max).
combined : {0 ar : Nat} -> AdvanceDirection -> Advance ar -> SqlExpr ar NotNull -> SqlExpr ar NotNull -> SqlExpr ar NotNull
combined Appending (AdvanceMax _ _ _) old step = EFnCall (Catalog FnGreatest) [old, step]
combined Appending _ old step = EBinOp OpAdd old step
combined Removing _ old step = EBinOp OpSub old step
combined Updating _ old step = EBinOp OpAdd old step

||| The statement-local numbers a change statement takes its names from, in order, each once: every one past its
||| planned query's (the planner's nextFree, namesPast), so a name this module prints for a change is never an offset
||| computed beside the plan: the target's alias, its own fences and scans, and last the appends' (appendNamesOf), all
||| come from one supply its printer threads.
export
data Names = MkNames Bits32

||| The supply of a statement over a planned query: every number past the query's.
namesPast : PlannedRel {r} ip h -> Names
namesPast pr = MkNames pr.nextFree

takeOcc : Names -> (OccId, Names)
takeOcc (MkNames n) = (MkOccId n, MkNames (n + 1))

takePlan : Names -> (PlanName, Names)
takePlan (MkNames n) = (MkPlanName n, MkNames (n + 1))

-- The appends' names, the supply's last use (Watch.Append's names take their numbers from its base on, each class its
-- own spelling).
appendNamesOf : Names -> AppendNames
appendNamesOf (MkNames n) = appendNamesFrom n

||| The target's occurrence of a change statement over `pr`: its supply's first number, the alias every projection of a
||| change names its target by, which the statement's occurrences name too (Plan.Catalogue).
export
targetOccurrence : PlannedRel {r} ip h -> OccId
targetOccurrence pr = fst (takeOcc (namesPast pr))

-- Names taken by `appendProjection` from the statement's supply, in order: the owner's alias, q_s, q_d, the CTE's scan
-- alias `rg`, and the remaining supply for watch appends. Shared with `advanceAlias` so callers lowering fold step and
-- filter expressions over `rg` use the exact same alias by construction.
appendNamesOfRel : PlannedRel {r} ip h -> (OccId, PlanName, PlanName, OccId, Names)
appendNamesOfRel pr =
  let (o, s1) = takeOcc (namesPast pr)
      (p1, s2) = takePlan s1
      (p2, s3) = takePlan s2
      (rg, s4) = takeOcc s3 in
  (o, p1, p2, rg, s4)

||| The CTE scan alias `rg` under which `DmlAdvance` evaluates each owner end's aggregate expression.
export
advanceAlias : PlannedRel {r} ip h -> SqlIdent
advanceAlias pr = let (_, _, _, rg, _) = appendNamesOfRel pr in aliasIdent rg

-- Names taken by `DmlKeyed` from the statement's supply, in order: the target's alias, q_s, q_t, the input's scan
-- alias `qsIn`, and the remaining supply for watch appends. Shared with `keyedInputAlias` so callers lowering UPDATE
-- SET expressions over `qsIn` use the exact same alias by construction.
keyedNamesOfRel : PlannedRel {r} ip h -> (OccId, PlanName, PlanName, OccId, Names)
keyedNamesOfRel pr =
  let (o, s1) = takeOcc (namesPast pr)
      (p1, s2) = takePlan s1
      (p2, s3) = takePlan s2
      (i, s4) = takeOcc s3 in
  (o, p1, p2, i, s4)

||| The CTE scan alias `qsIn` under which `DmlKeyed` reads the submitted input rows in its UPDATE/DELETE.
export
keyedInputAlias : PlannedRel {r} ip h -> SqlIdent
keyedInputAlias pr = let (_, _, _, i, _) = keyedNamesOfRel pr in aliasIdent i

||| The target relation's occurrence id in `DmlKeyed`.
export
keyedTargetOcc : PlannedRel {r} ip h -> OccId
keyedTargetOcc pr = fst (keyedNamesOfRel pr)

-- An owner update fed by its members' rows grouped per owner key, in key order (DmlAdvance, DmlGrow): the source
-- the materialized CTE q_s of the plan's rows, the grouped q_d, its sets over the owner `g` and q_d, its aggregates.
appendProjection : (StatementSpelling r) ar -> QualIdent -> List1 (SqlIdent, SqlIdent) -> PlannedRel {r} ip h
                -> (SqlIdent -> SqlIdent -> List1 (SetAssign ar)) -> (SqlIdent -> List (SelectItem ar)) -> QualIdent
                -> (AppendNames -> Write ar -> Advice -> (SqlBody ar, Advice)) -> DmlProjection ar
appendProjection st keyIdent group pr sets aggsOver owner printed =
  case (statementOf st AsPlanned NoOffset pr.entry, adviceUnder (Subplan qs) pr.entry) of
    (Right src, Right srcAdvice) =>
      let (wh, outer) = keyedJoin occ qdName keyIdent (map (\(_, k) => (k, k)) group) []
          (body, advice) = printed (appendNamesOf rest) (WriteUpdate [MkCte qs [] CteMaterialized (BodySelect src)] owner g (sets g qd)
                                      [FromSubquery NonLateral grouped qd] wh NoItems) (MkAdvice (srcAdvice ++ outer)) in
      DmlProjected body advice FromItsPlan
    (Left why, _) => DmlFailed why
    (_, Left why) => DmlFailed why
  where
    taken : (OccId, PlanName, PlanName, OccId, Names)
    taken = appendNamesOfRel pr
    occ : OccId
    occ = fst taken
    g : SqlIdent
    g = aliasIdent occ
    qs : SqlIdent
    qs = let (_, p, _, _, _) = taken in fenceIdent p
    qdName : PlanName
    qdName = let (_, _, p, _, _) = taken in p
    qd : SqlIdent
    qd = fenceIdent qdName
    rg : SqlIdent
    rg = let (_, _, _, r, _) = taken in aliasIdent r
    rest : Names
    rest = let (_, _, _, _, s) = taken in s
    aggs : List (SelectItem ar)
    aggs = aggsOver rg
    grouped : SelectStmt ar
    grouped = MkSelectStmt [] (BodySingle (MkSelectCore SelectAll
                                             (case map (\(m, k) => SelectExpr (ECol rg m) (Labelled k)) group of
                                                (x ::: xs) => x ::: (xs ++ aggs))
                                             [FromCte qs rg] NoWhere (map (\(m, _) => ECol rg m) (forget group)) NoHaving))
                (map (\(_, k) => MkOrderItem (EUnqualCol k) SortAsc) (forget group)) NoLimit NoOffset

||| A change of a table printed with its appends where a watch scans the table (Watch.Tables.sinkOf): the write as the
||| CTE that appends its route tuples (Watch.Append.appendChanges, its advice under that CTE), or as itself. Every
||| statement this module prints that changes a value of a table passes here or appends inside its own CTE (DmlKeyed),
||| and an owners' lock changes none, so no projection prints a change of a watched table without its appends.
changed : {0 ar : Nat} -> Watched -> AppendNames -> Write ar -> Advice -> (SqlBody ar, Advice)
changed w names write advice = case sinkOf w (writeTable write) of
  Unwatched => (plainWrite write, advice)
  AppendsTo ct => appendChanges names ct write advice

||| Order a materialized DML source query by the target's key columns (when unlimited) so PostgreSQL evaluates it once
||| in deterministic key order, acquiring row locks in key order and exposing Merge Join pathkeys under stale statistics.
orderByKey : {0 ar : Nat} -> List1 (SqlIdent, SqlIdent) -> SelectStmt ar -> SelectStmt ar
orderByKey key (MkSelectStmt cs body _ NoLimit NoOffset) =
  MkSelectStmt cs body (map (\(_, k) => MkOrderItem (EUnqualCol k) SortAsc) (forget key)) NoLimit NoOffset
orderByKey _ q = q

||| A data-changing statement fed by a planned query, and its complete advice: an INSERT reads the query as the fenced
||| source `(... OFFSET 0) AS q_<source>`, its advice under that plan name beside the source's own scan; an UPDATE
||| or DELETE lifts the query into `WITH q_<source> AS MATERIALIZED (<query ORDER BY key>)` and joins `q_<source>` to
||| the target, its advice under that plan name, beside the outermost join of the source and the target.
export
projectDml : Watched -> (StatementSpelling r) ar -> DmlShape ip ar -> PlannedRel {r} ip h -> DmlProjection ar
projectDml w st (DmlInsert target cols conflict returning order) pr =
  case projectUnder st (Subplan qs) OffsetFence wrapName order pr.entry of
    Right (q, items) =>
      let (body, advice) = changed w (appendNamesOf rest)
                             (WriteInsert [] target (aliasIdent occ) cols (InsertSelect (fromSource q)) (conflictOf conflict)
                                (map (\(c, l) => (ECol (aliasIdent occ) c, Labelled l)) returning))
                             (MkAdvice (items ++ [NoGatherItem (MkAdviceTarget qs Outermost)])) in
      DmlProjected body advice FromItsPlan
    Left why => DmlFailed why
  where
    -- its names from the statement's supply: the target's alias, its source's plan name, an inner wrapper's plan name
    -- when the insert's order wraps the source (e.g. SELECT DISTINCT or UNION + computed PK), then the appends'
    taken : (OccId, PlanName, PlanName, Names)
    taken =
      let (o, s1) = takeOcc (namesPast pr)
          (p, s2) = takePlan s1 in
      if needsShapeWrap order pr.entry.node
        then let (wn, s3) = takePlan s2 in (o, p, wn, s3)
        else (o, p, p, s2)
    occ : OccId
    occ = let (o, _, _, _) = taken in o
    qs : SqlIdent
    qs = let (_, p, _, _) = taken in fenceIdent p
    wrapName : PlanName
    wrapName = let (_, _, wn, _) = taken in wn
    rest : Names
    rest = let (_, _, _, s) = taken in s
    fromSource : SelectStmt ar -> SelectStmt ar
    fromSource q = MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (SelectStar ::: []) [FromSubquery NonLateral q qs] NoWhere [] NoHaving))
                     [] NoLimit NoOffset
    conflictOf : InsertConflict -> OnConflict ar
    conflictOf RefuseConflict = NoConflict
    conflictOf SkipConflict = ConflictSkip
    conflictOf (SkipKeyConflict key) = ConflictNothing (ConflictCols key)
    -- a put rewrites a stored row only where its values differ from the submitted ones, so an identical replay
    -- leaves the row (no new row version, no change a watcher sees); record_image_ne compares stored images, so a
    -- type whose = is not identity (-0 and +0, numeric scale) still counts as a change, and json, xml and point,
    -- which have no <>, compare
    conflictOf (ReplaceConflict key values) =
      ConflictUpdate (ConflictCols key) (map (\c => MkSetAssign c (EExcluded c)) values)
        (whereHolds (EFnCall (Catalog FnRecordImageNe) [ERow (map (\c => ECol (aliasIdent occ) c) values), ERow (map EExcluded values)]))
projectDml w st (DmlUpdate target _ keyIdent _ key sets guard returning) pr =
  let (occ, s1) = takeOcc (namesPast pr)
      (srcName, rest) = takePlan s1
      qs = fenceIdent srcName in
  case (statementOf st AsPlanned NoOffset pr.entry, adviceUnder (Subplan qs) pr.entry) of
    (Right q, Right items) =>
      let (wh, outer) = keyedJoin occ srcName keyIdent key (guard (aliasIdent occ) qs)
          (body, advice) = changed w (appendNamesOf rest)
                             (WriteUpdate [MkCte qs [] CteMaterialized (BodySelect (orderByKey key q))] target (aliasIdent occ) (sets qs) [FromCte qs qs] wh returning)
                             (MkAdvice (items ++ outer)) in
      DmlProjected body advice FromItsPlan
    (Left why, _) => DmlFailed why
    (_, Left why) => DmlFailed why
projectDml w st (DmlDelete target _ keyIdent _ key guard returning) pr =
  let (occ, s1) = takeOcc (namesPast pr)
      (srcName, rest) = takePlan s1
      qs = fenceIdent srcName in
  case (statementOf st AsPlanned NoOffset pr.entry, adviceUnder (Subplan qs) pr.entry) of
    (Right q, Right items) =>
      let (wh, outer) = keyedJoin occ srcName keyIdent key (guard (aliasIdent occ) qs)
          (body, advice) = changed w (appendNamesOf rest)
                             (WriteDelete [MkCte qs [] CteMaterialized (BodySelect (orderByKey key q))] target (aliasIdent occ) [FromCte qs qs] wh (map (\(c, l) => (ECol (aliasIdent occ) c, Labelled l)) returning))
                             (MkAdvice (items ++ outer)) in
      DmlProjected body advice FromItsPlan
    (Left why, _) => DmlFailed why
    (_, Left why) => DmlFailed why
-- An update or delete by key as ONE statement, one snapshot (the write-breadth design's review): its input rows
-- materialized once in their key's order, the change reaching each stored row by the relation's key index and
-- returning the keys it touched, and the submitted keys no stored row held or submitted twice, the statement's rows,
-- each beside its reason's code (PlPgSql.keyedFailureCode; the lowering refuses the call on any):
--   WITH q_s AS MATERIALIZED (<input ORDER BY key>),
--        q_t AS (UPDATE <target> AS g SET c = q_s.c ... FROM q_s AS q_s WHERE g.k = q_s.k RETURNING g.k)
--                | DELETE FROM <target> AS g USING q_s AS q_s WHERE g.k = q_s.k RETURNING g.k)
--   SELECT q_s.k, 1 FROM q_s AS q_s WHERE NOT EXISTS (SELECT 1 FROM q_t AS q_t WHERE q_t.k = q_s.k)
--   UNION ALL SELECT q_s.k, 2 FROM q_s AS q_s GROUP BY q_s.k HAVING count(*) > 1 ORDER BY reason, k
-- Its advice: the input's under q_s, and the change's under q_t (q_s drives, the target the plain nested loop's
-- inner side by its key index). Names: the target's alias its occurrence, q_s and q_t the two after.
projectDml w st (DmlKeyed target _ keyIdent _ key change) pr =
  case (statementOf st AsPlanned NoOffset pr.entry, adviceUnder (Subplan qs) pr.entry) of
    (Right src, Right srcAdvice) =>
      DmlProjected (BodySelect (missing ([MkCte qs [] CteMaterialized (BodySelect src), MkCte qt [] CteDefault touched] ++ appends)))
                   (MkAdvice (srcAdvice ++ changeAdvice)) FromItsPlan
    (Left why, _) => DmlFailed why
    (_, Left why) => DmlFailed why
  where
    -- its names from the statement's supply, in order: the target's alias, q_s, q_t, the input's scan, the appends'
    taken : (OccId, PlanName, PlanName, OccId, Names)
    taken = keyedNamesOfRel pr
    g : SqlIdent
    g = aliasIdent (fst taken)
    qs : SqlIdent
    qs = let (_, p, _, _, _) = taken in fenceIdent p
    qt : SqlIdent
    qt = let (_, _, p, _, _) = taken in fenceIdent p
    -- the input's rows as the change reads them, an alias of their own (one alias per scan, as advice targets them)
    qsIn : SqlIdent
    qsIn = let (_, _, _, i, _) = taken in aliasIdent i
    conjAll1 : List1 (SqlExpr ar NotNull) -> SqlExpr ar NotNull
    conjAll1 (x ::: xs) = foldl (EBinOp OpAnd) x xs
    keyEq : SqlIdent -> SqlIdent -> SqlExpr ar NotNull
    keyEq a b = conjAll1 (map (\k => EBinOp OpEq (ECol a k) (ECol b k)) key)
    keyReturned : List1 (SelectItem ar)
    keyReturned = map (\k => SelectExpr (ECol g k) (Labelled k)) key
    -- the change's appends where a watch scans its table (Watch.Tables.sinkOf): the route items its RETURNING adds
    -- after the key, and the CTE appending them after q_t (Watch.Append.appendReading), its names past the statement's
    names : AppendNames
    names = let (_, _, _, _, s) = taken in appendNamesOf s
    rowsOf : KeyedChange ar -> ChangedRows
    rowsOf (SetKeyed _) = OldAndNew (oldRow names) (newRow names)
    rowsOf DeleteKeyed = Changed g
    rowsOf DeleteUnderKeyed = Changed g
    routed : (List (SelectItem ar), List (Cte ar))
    routed = case sinkOf w target of
      Unwatched => ([], [])
      AppendsTo ct => let (items, cte) = appendReading names ct qt (rowsOf change) (length (forget key)) in (forget items, [cte])
    appends : List (Cte ar)
    appends = snd routed
    returning : List1 (SelectItem ar)
    returning = let (k ::: ks) = keyReturned in k ::: (ks ++ fst routed)
    aliases : ReturningAliases
    aliases = case sinkOf w target of
      Unwatched => DefaultReturningAliases
      AppendsTo _ => CustomReturningAliases (oldRow names) (newRow names)
    touched : SqlBody ar
    touched = case change of
      SetKeyed sets => BodyUpdate (MkUpdateStmt [] (Named target) g sets
                         [FromCte qs qsIn] (dmlHolds (keyEq g qsIn)) (ReturningItems aliases returning))
      DeleteKeyed => BodyDelete (MkDeleteStmt [] (Named target) g [FromCte qs qsIn] (dmlHolds (keyEq g qsIn)) (ReturningRows returning))
      DeleteUnderKeyed => BodyDelete (MkDeleteStmt [] (Named target) g [FromCte qs qsIn] (dmlHolds (keyEq g qsIn)) (ReturningRows returning))
    changeAdvice : List AdviceItem
    changeAdvice =
      let srcT = MkAdviceTarget qsIn (Subplan qt)
          tgtT = MkAdviceTarget g (Subplan qt) in
      [ JoinOrder (OrderRel srcT ::: [OrderRel tgtT]), JoinMethodItem NestedLoopPlainTag (InnerRel tgtT)
      , IndexScanItem tgtT keyIdent, NoGatherItem tgtT ]
    keyItems : List1 (SelectItem ar)
    keyItems = map (\k => SelectExpr (ECol qs k) (Labelled k)) key
    reasonLabel : SqlIdent
    reasonLabel = spell (FenceColumn 0)
    reason : KeyedFailure -> SelectItem ar
    reason f = SelectExpr (ELit (LitInt (natToInteger (keyedFailureCode f)))) (Labelled reasonLabel)
    appendList1 : List1 a -> List a -> List1 a
    appendList1 (x ::: xs) ys = x ::: (xs ++ ys)
    unheld : SelectCore ar
    unheld = MkSelectCore SelectAll (appendList1 keyItems [reason KeyUnheld]) [FromCte qs qs]
               (WhereExpr (NotExistsIn (MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (SelectExpr (ELit (LitInt 1)) DerivedLabel ::: [])
                  [FromCte qt qt] (whereHolds (keyEq qt qs)) [] NoHaving)) [] NoLimit NoOffset) ::: [])) [] NoHaving
    twice : SelectCore ar
    twice = MkSelectCore SelectAll (appendList1 keyItems [reason KeyTwice]) [FromCte qs qs] NoWhere
              (map (\k => ECol qs k) (forget key)) (HavingExpr (EBinOp OpGt EAggCountStar (ELit (LitInt 1))))
    missing : List (Cte ar) -> SelectStmt ar
    missing withs = MkSelectStmt withs (case change of
                        DeleteUnderKeyed => BodySingle twice
                        _ => BodyUnion UnionAll unheld (twice ::: []))
                      (MkOrderItem (EUnqualCol reasonLabel) SortAsc :: map (\k => MkOrderItem (EUnqualCol k) SortAsc) (forget key))
                      NoLimit NoOffset

-- The statements of a change appending to a family (Plan.Catalogue.planAppend), each reading its planned rows (the
-- members' groups, or the new members) as the materialized CTE q_s, per owner key as q_d, joined to the owner `g`
-- on its key by a plain nested loop whose inner side is the key index's seek:
--   lock:    WITH q_s AS MATERIALIZED (<groups>),
--                 q_l AS MATERIALIZED (SELECT 1 FROM (SELECT DISTINCT r.<m> AS <k>… FROM q_s AS r) AS q_d, <owner> AS g
--                                      WHERE g.<k> = q_d.<k> … ORDER BY g.<k> … FOR NO KEY UPDATE OF g)
--            SELECT 1 FROM q_l AS l
--   advance: WITH q_s AS MATERIALIZED (<new members>) UPDATE <owner> AS g SET <end> = g.<end> ⊕ q_d.<i> …
--              FROM (SELECT r.<m> AS <k>…, <aggregate i> AS <i>… FROM q_s AS r GROUP BY … ORDER BY …) AS q_d WHERE …
--   check:   WITH q_s AS MATERIALIZED (<new members>) SELECT r.<m>…, r.<position>
--              FROM (SELECT … count(*) AS n …) AS q_d, q_s AS r WHERE r.<m> = q_d.<k> … AND NOT EXISTS (SELECT g.<k>…
--              FROM <owner> AS g WHERE g.<k> = q_d.<k> … AND r.<position> >= g.<count> AND r.<position> < g.<count> + q_d.n)
--            (a member of no owner, or whose position does not continue its owner's count: the owner anti-joined)
--   grow:    WITH q_s AS MATERIALIZED (<members>) UPDATE <owner> AS g SET <count> = greatest(g.<count>, q_d.<p>)
--              FROM (SELECT r.<m> AS <k>…, coalesce(max(r.<position> + 1), 0) AS <p> FROM q_s AS r GROUP BY … ORDER BY …)
--              AS q_d WHERE g.<k> = q_d.<k> …   (a hierarchy's parents, after its insert writes them)
-- An owners' lock acquires FOR NO KEY UPDATE row locks in owner key order through a materialized lock CTE without
-- writing any heap tuple, so it creates no dead tuples and no watch of the owner has a change to see.
projectDml _ st (DmlLockOwners owner _ keyIdent _ group) pr =
  case (statementOf st AsPlanned NoOffset pr.entry, adviceUnder (Subplan qs) pr.entry) of
    (Right src, Right srcAdvice) =>
      DmlProjected
        (BodySelect (MkSelectStmt [MkCte qs [] CteMaterialized (BodySelect src), locked]
                       (BodySingle (MkSelectCore SelectAll (SelectExpr (ELit (LitInt 1)) DerivedLabel ::: [])
                                      [FromCte ql l] NoWhere [] NoHaving))
                       [] NoLimit NoOffset))
        (MkAdvice (srcAdvice ++ lockAdvice ++ [NoGatherItem (MkAdviceTarget l Outermost)]))
        FromItsPlan
    (Left why, _) => DmlFailed why
    (_, Left why) => DmlFailed why
  where
    taken : (OccId, PlanName, PlanName, PlanName, OccId, OccId)
    taken =
      let (o, s1) = takeOcc (namesPast pr)
          (p1, s2) = takePlan s1
          (p2, s3) = takePlan s2
          (p3, s4) = takePlan s3
          (rg', s5) = takeOcc s4
          (l', _) = takeOcc s5 in
      (o, p1, p2, p3, rg', l')
    g : SqlIdent
    g = aliasIdent (fst taken)
    qs : SqlIdent
    qs = let (_, p, _, _, _, _) = taken in fenceIdent p
    ql : SqlIdent
    ql = let (_, _, p, _, _, _) = taken in fenceIdent p
    qd : SqlIdent
    qd = let (_, _, _, p, _, _) = taken in fenceIdent p
    rg : SqlIdent
    rg = let (_, _, _, _, r, _) = taken in aliasIdent r
    l : SqlIdent
    l = let (_, _, _, _, _, r) = taken in aliasIdent r
    conjAll1 : List1 (SqlExpr ar NotNull) -> SqlExpr ar NotNull
    conjAll1 (x ::: xs) = foldl (EBinOp OpAnd) x xs
    values : SelectStmt ar
    values = MkSelectStmt [] (BodySingle (MkSelectCore SelectDistinctAll
                                            (map (\(m, k) => SelectExpr (ECol rg m) (Labelled k)) group)
                                            [FromCte qs rg] NoWhere [] NoHaving))
               [] NoLimit NoOffset
    locked : Cte ar
    locked = MkLockCte ql (SelectExpr (ELit (LitInt 1)) DerivedLabel ::: [])
               [FromSubquery NonLateral values qd, FromTable (Named owner) g]
               (whereHolds (conjAll1 (map (\(_, k) => EBinOp OpEq (ECol g k) (ECol qd k)) group)))
               (map (\(_, k) => MkOrderItem (ECol g k) SortAsc) group)
               LockNoKeyUpdate g
    lockAdvice : List AdviceItem
    lockAdvice =
      let dT = MkAdviceTarget qd (Subplan ql)
          gT = MkAdviceTarget g (Subplan ql) in
      [ JoinOrder (OrderRel dT ::: [OrderRel gT]), JoinMethodItem NestedLoopPlainTag (InnerRel gT)
      , IndexScanItem gT keyIdent, NoGatherItem dT, NoGatherItem gT ]
projectDml w st (DmlAdvance owner _ keyIdent _ group ends direction) pr =
  appendProjection st keyIdent group pr
    (\g, qd => map (\(i, end) => MkSetAssign end.column (combined direction end.advance (ECol g end.column) (ECol qd (aggLabel i)))) (indexed1 ends))
    (\_ => map (\(i, end) => SelectExpr (aggregate end.advance) (Labelled (aggLabel i))) (forget (indexed1 ends))) owner
    (changed w)
-- A hierarchy's growth changes each parent's count, which a watch of the relation sees.
projectDml w st (DmlGrow owner _ keyIdent _ group position count) pr =
  appendProjection st keyIdent group pr
    (\g, qd => MkSetAssign count (EFnCall (Catalog FnGreatest) [ECol g count, ECol qd (aggLabel 0)]) ::: [])
    (\rg => [SelectExpr (ECoalesce (EAggNullable (AggUnary AggMax AggAll (EBinOp OpAdd (ECol rg position) (ELit (LitInt 1))) [])) (ELit (LitInt 0)))
                        (Labelled (aggLabel 0))]) owner
    (changed w)
projectDml _ st (DmlAppendCheck owner occ _ keyIdent _ group position count) pr =
  case (statementOf st AsPlanned NoOffset pr.entry, adviceUnder (Subplan qs) pr.entry) of
    (Right src, Right srcAdvice) =>
      DmlProjected (BodySelect (MkSelectStmt [MkCte qs [] CteMaterialized (BodySelect src)]
                     (BodySingle (MkSelectCore SelectAll (appendList1 (map (\(m, _) => SelectExpr (ECol rg m) (Labelled m)) group)
                                                            [SelectExpr (ECol rg position) (Labelled position)])
                                   [FromSubquery NonLateral stats qd, FromCte qs rg]
                                   (WhereExpr (Holds (conjAll1 (map (\(m, k) => EBinOp OpEq (ECol rg m) (ECol qd k)) group))
                                                ::: [NotExistsIn continued]))
                                   [] NoHaving))
                     [] NoLimit NoOffset))
                   (MkAdvice (srcAdvice ++ outer)) FromItsPlan
    (Left why, _) => DmlFailed why
    (_, Left why) => DmlFailed why
  where
    g : SqlIdent
    g = aliasIdent occ
    qs : SqlIdent
    qs = fenceIdent (MkPlanName (occ.occNumber + 1))
    qd : SqlIdent
    qd = fenceIdent (MkPlanName (occ.occNumber + 2))
    rg : SqlIdent
    rg = aliasIdent (MkOccId (occ.occNumber + 3))
    r' : SqlIdent
    r' = aliasIdent (MkOccId (occ.occNumber + 4))
    nLabel : SqlIdent
    nLabel = spell (FenceColumn 0)
    conjAll1 : List1 (SqlExpr ar NotNull) -> SqlExpr ar NotNull
    conjAll1 (x ::: xs) = foldl (EBinOp OpAnd) x xs
    appendList1 : List1 a -> List a -> List1 a
    appendList1 (x ::: xs) ys = x ::: (xs ++ ys)
    -- the owner of r's group whose count r's position continues: none for a member of no owner, or of a gap
    continued : SelectStmt ar
    continued = MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (map (\(_, k) => SelectExpr (ECol g k) (Labelled k)) group)
                  [FromTable (Named owner) g]
                  (whereHolds (EBinOp OpAnd (conjAll1 (map (\(_, k) => EBinOp OpEq (ECol g k) (ECol qd k)) group))
                               (EBinOp OpAnd (EBinOp OpGte (ECol rg position) (ECol g count))
                                  (EBinOp OpLt (ECol rg position) (EBinOp OpAdd (ECol g count) (ECol qd nLabel))))))
                  [] NoHaving))
                [] NoLimit NoOffset
    stats : SelectStmt ar
    stats = MkSelectStmt [] (BodySingle (MkSelectCore SelectAll
                                           (appendList1 (map (\(m, k) => SelectExpr (ECol r' m) (Labelled k)) group)
                                              [SelectExpr EAggCountStar (Labelled nLabel)])
                                           [FromCte qs r'] NoWhere (map (\(m, _) => ECol r' m) (forget group)) NoHaving))
              [] NoLimit NoOffset
    outer : List AdviceItem
    outer =
      let dT = MkAdviceTarget qd Outermost
          gT = MkAdviceTarget g Outermost
          rT = MkAdviceTarget rg Outermost in
      [ JoinOrder (OrderRel dT ::: [OrderRel rT, OrderRel gT]), JoinMethodItem NestedLoopPlainTag (InnerRel gT)
      , IndexScanItem gT keyIdent, NoGatherItem dT, NoGatherItem gT, NoGatherItem rT ]
-- A locking probe (DmlLockingProbe): the planned rows q_s, the parent rows at their distinct values q_d locked in the
-- parent's key order (q_l, sought by the pair index, q_d driving a plain nested loop, filtered by parentFilter and
-- projecting parentProjected), and the answers against q_l by a hash anti join, a child's rows sought by its index.
-- Names: the parent's alias its occurrence, q_s, q_l and q_d the plan names after it, then q_s's outer scan, its scan
-- in q_d, q_l's scan and the child's alias.
projectDml _ st (DmlLockingProbe parent occ _ pairIdent _ lockPairs parentProjected parentFilter parentKey share answers) pr =
  case (statementOf st AsPlanned NoOffset pr.entry, adviceUnder (Subplan qs) pr.entry) of
    (Right src, Right srcAdvice) =>
      DmlProjected (BodySelect (MkSelectStmt [MkCte qs [] CteMaterialized (BodySelect src), locked] (BodySingle (answering answers)) [] NoLimit NoOffset))
                   (MkAdvice (srcAdvice ++ lockAdvice ++ answerAdvice answers)) FromItsPlan
    (Left why, _) => DmlFailed why
    (_, Left why) => DmlFailed why
  where
    g : SqlIdent
    g = aliasIdent occ
    qs : SqlIdent
    qs = fenceIdent (MkPlanName (occ.occNumber + 1))
    ql : SqlIdent
    ql = fenceIdent (MkPlanName (occ.occNumber + 2))
    qd : SqlIdent
    qd = fenceIdent (MkPlanName (occ.occNumber + 3))
    r : SqlIdent
    r = aliasIdent (MkOccId (occ.occNumber + 4))
    r' : SqlIdent
    r' = aliasIdent (MkOccId (occ.occNumber + 5))
    l : SqlIdent
    l = aliasIdent (MkOccId (occ.occNumber + 6))
    c : SqlIdent
    c = aliasIdent (MkOccId (occ.occNumber + 7))
    conjAll1 : List1 (SqlExpr ar NotNull) -> SqlExpr ar NotNull
    conjAll1 (x ::: xs) = foldl (EBinOp OpAnd) x xs
    -- each planned row's distinct seek values
    values : SelectStmt ar
    values = MkSelectStmt [] (BodySingle (MkSelectCore SelectDistinctAll (map (\(v, _) => SelectExpr (ECol r' v) (Labelled v)) lockPairs)
                                            [FromCte qs r'] NoWhere [] NoHaving))
               [] NoLimit NoOffset
    -- the parent rows at those values, locked in key order, answering their paired columns
    locked : Cte ar
    locked = MkLockCte ql (map (\p => SelectExpr (ECol g p) (Labelled p)) parentProjected) [FromSubquery NonLateral values qd, FromTable (Named parent) g]
               (WhereExpr (Holds (conjAll1 (map (\(v, p) => EBinOp OpEq (ECol g p) (ECol qd v)) lockPairs)) ::: map Holds parentFilter))
               (map (\k => MkOrderItem (ECol g k) SortAsc) parentKey) share g
    -- no locked parent row holds the `side` row's paired values
    unheldBy : SqlIdent -> List1 (SqlIdent, SqlIdent) -> Conjunct ar
    unheldBy side eqs = NotExistsIn (MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (SelectExpr (ELit (LitInt 1)) DerivedLabel ::: [])
                            [FromCte ql l] (whereHolds (conjAll1 (map (\(v, p) => EBinOp OpEq (ECol l p) (ECol side v)) eqs))) [] NoHaving))
                          [] NoLimit NoOffset)
    unheldByExpr : List1 (SqlExpr ar NotNull, SqlIdent) -> Conjunct ar
    unheldByExpr eqs = NotExistsIn (MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (SelectExpr (ELit (LitInt 1)) DerivedLabel ::: [])
                            [FromCte ql l] (whereHolds (conjAll1 (map (\(e, p) => EBinOp OpEq (ECol l p) e) eqs))) [] NoHaving))
                          [] NoLimit NoOffset)
    answering : ProbeAnswers ip ar -> SelectCore ar
    answering (ArrivingRows key) =
      MkSelectCore SelectAll (map (\k => SelectExpr (ECol r k) (Labelled k)) key) [FromCte qs r] (WhereExpr (unheldBy r lockPairs ::: [])) [] NoHaving
    answering (ChildrenAt child _ _ _ cpairs childFilter key) =
      let plainConds = map (\(v, k) => Holds (EBinOp OpEq (ECol c k) (ECol r v))) cpairs
          conds = case plainConds ++ map Holds childFilter of
            (h :: t) => h ::: (t ++ [unheldBy r lockPairs])
            [] => unheldBy r lockPairs ::: [] in
      MkSelectCore SelectDistinctAll (map (\k => SelectExpr (ECol c k) (Labelled k)) key) [FromCte qs r, FromTable (Named child) c]
        (WhereExpr conds) [] NoHaving
    answering (ChildrenOfKeyed child _ _ _ keyPairs checkPairs childFilter key) =
      let plainConds = map (\(v, k) => Holds (EBinOp OpEq (ECol c k) (ECol r v))) keyPairs
          conds = case plainConds ++ map Holds childFilter of
            (h :: t) => h ::: (t ++ [unheldByExpr checkPairs])
            [] => unheldByExpr checkPairs ::: [] in
      MkSelectCore SelectDistinctAll (map (\k => SelectExpr (ECol c k) (Labelled k)) key) [FromCte qs r, FromTable (Named child) c]
        (WhereExpr conds) [] NoHaving
    lockAdvice : List AdviceItem
    lockAdvice =
      let dT = MkAdviceTarget qd (Subplan ql)
          gT = MkAdviceTarget g (Subplan ql) in
      [ JoinOrder (OrderRel dT ::: [OrderRel gT]), JoinMethodItem NestedLoopPlainTag (InnerRel gT)
      , IndexScanItem gT pairIdent, NoGatherItem dT, NoGatherItem gT ]
    answerAdvice : ProbeAnswers ip ar -> List AdviceItem
    answerAdvice (ArrivingRows _) =
      let rT = MkAdviceTarget r Outermost
          lT = MkAdviceTarget l Outermost in
      [ JoinOrder (OrderRel rT ::: [OrderRel lT]), JoinMethodItem HashJoinTag (InnerRel lT), NoGatherItem rT, NoGatherItem lT ]
    answerAdvice (ChildrenAt _ _ childIdent _ _ _ _) =
      let rT = MkAdviceTarget r Outermost
          lT = MkAdviceTarget l Outermost
          cT = MkAdviceTarget c Outermost in
      [ JoinOrder (OrderRel rT ::: [OrderRel lT, OrderRel cT]), JoinMethodItem HashJoinTag (InnerRel lT)
      , JoinMethodItem NestedLoopPlainTag (InnerRel cT), IndexScanItem cT childIdent
      , NoGatherItem rT, NoGatherItem lT, NoGatherItem cT ]
    answerAdvice (ChildrenOfKeyed _ _ childIdent _ _ _ _ _) =
      let rT = MkAdviceTarget r Outermost
          cT = MkAdviceTarget c Outermost
          lT = MkAdviceTarget l Outermost in
      [ JoinOrder (OrderRel rT ::: [OrderRel cT, OrderRel lT])
      , JoinMethodItem NestedLoopPlainTag (InnerRel cT), IndexScanItem cT childIdent
      , JoinMethodItem HashJoinTag (InnerRel lT)
      , NoGatherItem rT, NoGatherItem cT, NoGatherItem lT ]
projectDml _ st (DmlMaintainCall fn occ keys whole) pr =
  case (statementOf st AsPlanned NoOffset pr.entry, adviceUnder (Subplan qs) pr.entry) of
    (Right src, Right srcAdvice) =>
      DmlProjected (BodySelect (MkSelectStmt [MkCte qs [] CteMaterialized (BodySelect src)]
                     (BodySingle (MkSelectCore SelectAll (SelectExpr (EFnCall (Installed fn) (map gathered (forget keys) ++ [EArray (TyBuiltin TInt4) (map (\g => ELit (LitInt (cast g))) whole)])) DerivedLabel ::: [])
                                   [FromCte qs rg] NoWhere [] NoHaving))
                     [] NoLimit NoOffset))
                   (MkAdvice (srcAdvice ++ [NoGatherItem (MkAdviceTarget rg Outermost)])) FromItsPlan
    (Left why, _) => DmlFailed why
    (_, Left why) => DmlFailed why
  where
    qs : SqlIdent
    qs = fenceIdent (MkPlanName (occ.occNumber + 1))
    rg : SqlIdent
    rg = aliasIdent occ
    keyOrder : List (OrderItem ar)
    keyOrder = map (\(k, _) => MkOrderItem (ECol rg k) SortAsc) (forget keys)
    -- one key attribute's values, in the key's order; the empty array of its type where no key is reached
    gathered : (SqlIdent, SqlType) -> SqlExpr ar NotNull
    gathered (k, t) = ECoalesce (EAggNullable (AggUnary AggArray AggAll (ECol rg k) keyOrder)) (ELit (LitEmptyArray t))

-- ---------------------------------------------------------------------------------------------------------------
-- A load law's statement (Lower.LoadLaws): its judged staged rows, probed by EXISTS and NOT EXISTS sublinks that
-- PostgreSQL pulls up into the statement's one join tree.

||| How a load law's probe asks of its rows: that one holds (EXISTS, a semi join) or that none does (NOT EXISTS, an anti
||| join).
public export
data LawAsk = Holding | Lacking

||| One relation inner-joined into a load law statement's FROM clause (either the outer core's partners or a multi-table
||| sublink's lead and joined partners):
||| - `JoinTable`: a user table sought by the plan's index for its demand (`NESTED_LOOP_PLAIN` + `INDEX_SCAN`, O(log M));
||| - `JoinStage`: a stage's rows of this transaction (`HASH_JOIN` when `equiJoin` holds, else `NESTED_LOOP_MATERIALIZE`;
|||   `INDEX_SCAN` on its key index, O(N)).
public export
data LawJoin : {0 s : CheckedSchema} -> (ip : IndexPlan s) -> Type where
  JoinTable : {0 d : SeekDemand s} -> (table : QualIdent) -> (sk : PlannedSeek ip d) -> (indexIdent : QualIdent)
           -> (alias : SqlIdent) -> (onConds : List (SqlExpr 0 NotNull)) -> LawJoin ip
  JoinStage : (stage : ObjRef) -> (stageKey : QualIdent) -> (alias : SqlIdent) -> (equiJoin : Bool)
           -> (onConds : List (SqlExpr 0 NotNull)) -> LawJoin ip

joinAlias : LawJoin ip -> SqlIdent
joinAlias (JoinTable _ _ _ a _) = a
joinAlias (JoinStage _ _ a _ _) = a

joinRef : LawJoin ip -> ObjRef
joinRef (JoinTable t _ _ _ _) = Named t
joinRef (JoinStage st _ _ _ _) = st

joinConds : LawJoin ip -> List (SqlExpr 0 NotNull)
joinConds (JoinTable _ _ _ _ cs) = cs
joinConds (JoinStage _ _ _ _ cs) = cs

joinConjOrTrue : List (SqlExpr 0 NotNull) -> SqlExpr 0 NotNull
joinConjOrTrue [] = ELit (LitBool True)
joinConjOrTrue (c :: cs) = foldl (EBinOp OpAnd) c cs

joinFrom : FromItem 0 -> List (LawJoin ip) -> FromItem 0
joinFrom acc [] = acc
joinFrom acc (j :: js) =
  joinFrom (FromJoin (InnerJoin (joinConjOrTrue (joinConds j))) acc (FromTable (joinRef j) (joinAlias j))) js

-- Inside an EXISTS/NOT EXISTS sublink, PostgreSQL's `convert_EXISTS_sublink_to_join` only pulls up outer variables
-- standing in the subquery's WHERE clause, never inside a `JOIN ... ON (...)` clause. Keeping every inner join's ON
-- clause `true` and placing partner predicates in WHERE guarantees pullup for both stage-stage and table-table joins.
joinFromTrue : FromItem 0 -> List (LawJoin ip) -> FromItem 0
joinFromTrue acc [] = acc
joinFromTrue acc (j :: js) =
  joinFromTrue (FromJoin (InnerJoin (ELit (LitBool True))) acc (FromTable (joinRef j) (joinAlias j))) js

joinLeadScanAdvice : LawJoin ip -> List AdviceItem
joinLeadScanAdvice (JoinTable _ _ ident a _) =
  let t = MkAdviceTarget a Outermost in [IndexScanItem t ident, NoGatherItem t]
joinLeadScanAdvice (JoinStage _ key a _ _) =
  let t = MkAdviceTarget a Outermost in [IndexScanItem t key, NoGatherItem t]

joinPartnerAdvice : LawJoin ip -> List AdviceItem
joinPartnerAdvice (JoinTable _ _ ident a _) =
  let t = MkAdviceTarget a Outermost in [JoinMethodItem NestedLoopPlainTag (InnerRel t), IndexScanItem t ident, NoGatherItem t]
joinPartnerAdvice (JoinStage _ key a equi _) =
  let t = MkAdviceTarget a Outermost
      method = if equi then HashJoinTag else NestedLoopMaterializeTag in
  [JoinMethodItem method (InnerRel t), IndexScanItem t key, NoGatherItem t]

||| One probe of a load law's statement:
||| - a user table's rows, sought by the plan's index for the probe's demand (`sk`: the index the plan planned for it,
|||   its membership in the plan; `indexIdent` its name), filtered by `conj` (its bound key columns' equalities, then
|||   its residual conditions): the inner side of a plain nested loop, an index scan per outer row;
||| - a user table's rows sought by an existing GiST exclusion index (`GistTableProbe`, e.g. `UNIQUE (... WITHOUT OVERLAPS)`):
|||   the inner side of a plain nested loop, a GiST index scan per outer row;
||| - an imported closed publisher relation's rows read through its consumer law barrier view (`ImportProbe`): fenced with
|||   `OFFSET 0` inside `[NOT] EXISTS` so PostgreSQL keeps the outer correlation as a SubPlan parameter and pushes it
|||   through both security-barrier views onto the publisher's key index (`O(s log n)`);
||| - a stage's rows of this transaction (an internals table read by its key index, led by the transaction), filtered by
|||   `conj`, holding probes of its own (`below`, over its rows and theirs, never over the outer rows): the inner side of
|||   a hash join, built once;
||| - a multi-relation (or nested) sublink (`GroupProbe`): `lead` joined to `partners` in FROM, filtered by `whereConds`
|||   and `below`, joined to the outer query via `outerMethod` (`NESTED_LOOP_PLAIN` for all-table seeks, `HASH_JOIN` or
|||   `NESTED_LOOP_MATERIALIZE` for stage-led sublinks built once).
||| No table probe holds a probe below it, so no nested loop's inner side rebuilds a hash per outer row.
public export
data LawProbe : {0 s : CheckedSchema} -> (ip : IndexPlan s) -> Type where
  TableProbe : {0 d : SeekDemand s} -> LawAsk -> (table : QualIdent) -> (sk : PlannedSeek ip d) -> (indexIdent : QualIdent)
            -> (alias : SqlIdent) -> (conj : List (SqlExpr 0 NotNull)) -> LawProbe ip
  GistTableProbe : LawAsk -> (table : QualIdent) -> (indexIdent : QualIdent) -> (alias : SqlIdent)
                -> (conj : List (SqlExpr 0 NotNull)) -> LawProbe ip
  ImportProbe : LawAsk -> (view : QualIdent) -> (pubIndex : QualIdent) -> (alias : SqlIdent) -> (fenceAlias : SqlIdent)
             -> (conj : List (SqlExpr 0 NotNull)) -> (barrier : ViewBarrier) -> LawProbe ip
  StageProbe : LawAsk -> (stage : ObjRef) -> (stageKey : QualIdent) -> (alias : SqlIdent) -> (conj : List (SqlExpr 0 NotNull))
            -> (below : List (LawProbe ip)) -> LawProbe ip
  GroupProbe : LawAsk -> (lead : LawJoin ip) -> (partners : List (LawJoin ip)) -> (outerMethod : JoinMethodTag)
            -> (whereConds : List (SqlExpr 0 NotNull)) -> (below : List (LawProbe ip)) -> LawProbe ip

-- A probe's sublink: `[NOT] EXISTS (SELECT 1 FROM <rows> AS <alias> WHERE <conj> AND <below>)`.
mutual
  probeConjunct : LawProbe ip -> Conjunct 0
  probeConjunct (TableProbe k t _ _ a cs) = asked k (MkSelectStmt [] (BodySingle (oneOf (FromTable (Named t) a) (map Holds cs))) [] NoLimit NoOffset)
  probeConjunct (GistTableProbe k t _ a cs) = asked k (MkSelectStmt [] (BodySingle (oneOf (FromTable (Named t) a) (map Holds cs))) [] NoLimit NoOffset)
  probeConjunct (ImportProbe k v _ a fence cs _) =
    let inner = MkSelectStmt [] (BodySingle (oneOf (FromTable (Named v) a) (map Holds cs))) [] NoLimit OffsetFence in
    asked k (MkSelectStmt [] (BodySingle (oneOf (FromSubquery NonLateral inner fence) [])) [] NoLimit NoOffset)
  probeConjunct (StageProbe k st _ a cs below) =
    asked k (MkSelectStmt [] (BodySingle (oneOf (FromTable st a) (map Holds cs ++ probeConjuncts below))) [] NoLimit NoOffset)
  probeConjunct (GroupProbe k lead partners _ whereConds below) =
    let from = joinFromTrue (FromTable (joinRef lead) (joinAlias lead)) partners
        cs = map Holds (joinConds lead ++ concatMap joinConds partners ++ whereConds) ++ probeConjuncts below in
    asked k (MkSelectStmt [] (BodySingle (oneOf from cs)) [] NoLimit NoOffset)

  probeConjuncts : List (LawProbe ip) -> List (Conjunct 0)
  probeConjuncts [] = []
  probeConjuncts (p :: ps) = probeConjunct p :: probeConjuncts ps

  asked : LawAsk -> SelectStmt 0 -> Conjunct 0
  asked Holding = ExistsIn
  asked Lacking = NotExistsIn

  oneOf : FromItem 0 -> List (Conjunct 0) -> SelectCore 0
  oneOf from cs = MkSelectCore SelectAll (SelectExpr (ELit (LitInt 1)) DerivedLabel ::: []) [from]
                    (case cs of { [] => NoWhere; (c :: rest) => WhereExpr (c ::: rest) }) [] NoHaving

-- Every pulled-up join relation a probe and the probes below it read, in join order (ImportProbe stays a fenced SubPlan).
mutual
  probeAliases : LawProbe ip -> List SqlIdent
  probeAliases (TableProbe _ _ _ _ a _) = [a]
  probeAliases (GistTableProbe _ _ _ a _) = [a]
  probeAliases (ImportProbe _ _ _ _ _ _ _) = []
  probeAliases (StageProbe _ _ _ a _ below) = a :: belowAliases below
  probeAliases (GroupProbe _ lead partners _ _ below) =
    joinAlias lead :: (map joinAlias partners ++ belowAliases below)

  belowAliases : List (LawProbe ip) -> List SqlIdent
  belowAliases [] = []
  belowAliases (p :: ps) = probeAliases p ++ belowAliases ps

-- Count prior occurrences of a barrier view name within one statement so repeated expansions get `<view>_<k>`.
viewCount : SqlIdent -> List (SqlIdent, Bits32) -> (Bits32, List (SqlIdent, Bits32))
viewCount v [] = (0, [(v, 1)])
viewCount v ((u, n) :: rest) =
  if u == v then (n, (u, n + 1) :: rest)
  else let (k, rest') = viewCount v rest in (k, (u, n) :: rest')

-- A probe's advice: its place in the join order (a sub-join of it and its probes; ImportProbe is a fenced SubPlan, so
-- absent from JOIN_ORDER), its join method (a nested loop over its table's index, or a hash join of its stage's
-- sub-join), its scans, each by its index, and no gather.
mutual
  orderItem : LawProbe ip -> List JoinOrderItem
  orderItem (TableProbe _ _ _ _ a _) = [OrderRel (MkAdviceTarget a Outermost)]
  orderItem (GistTableProbe _ _ _ a _) = [OrderRel (MkAdviceTarget a Outermost)]
  orderItem (ImportProbe _ _ _ _ _ _ _) = []
  orderItem (StageProbe _ _ _ a _ below) = case orderItems below of
    [] => [OrderRel (MkAdviceTarget a Outermost)]
    (b :: bs) => [OrderFixed (OrderRel (MkAdviceTarget a Outermost) ::: (b :: bs))]
  orderItem (GroupProbe _ lead partners _ _ below) =
    let leadItem = OrderRel (MkAdviceTarget (joinAlias lead) Outermost)
        rest = map (\j => OrderRel (MkAdviceTarget (joinAlias j) Outermost)) partners ++ orderItems below in
    case rest of
      [] => [leadItem]
      (_ :: _) => [OrderFixed (leadItem ::: rest)]

  orderItems : List (LawProbe ip) -> List JoinOrderItem
  orderItems [] = []
  orderItems (p :: ps) = orderItem p ++ orderItems ps

  probeAdviceAt : Bits32 -> List (SqlIdent, Bits32) -> LawProbe ip -> (List AdviceItem, Bits32, List (SqlIdent, Bits32))
  probeAdviceAt subN seen (TableProbe _ _ _ ident a _) =
    let t = MkAdviceTarget a Outermost in
    ([JoinMethodItem NestedLoopPlainTag (InnerRel t), IndexScanItem t ident, NoGatherItem t], subN, seen)
  probeAdviceAt subN seen (GistTableProbe _ _ ident a _) =
    let t = MkAdviceTarget a Outermost in
    ([JoinMethodItem NestedLoopPlainTag (InnerRel t), IndexScanItem t ident, NoGatherItem t], subN, seen)
  probeAdviceAt subN seen (ImportProbe _ view pubIx a fence _ Barriered) =
    let (dup, seen') = viewCount view.name seen
        bodyPlan = if dup == 0 then Subplan view.name else SubplanNth view.name dup
        sublink = Subplan (spell (PlannerPlan SublinkPlan subN))
        body = MkAdviceTarget (spell (Alias 0)) bodyPlan
        viewT = MkAdviceTarget view.name (Subplan a)
        aliasT = MkAdviceTarget a (Subplan fence)
        fenceT = MkAdviceTarget fence sublink in
    ([IndexScanItem body pubIx, NoGatherItem viewT, NoGatherItem body, NoGatherItem aliasT, NoGatherItem fenceT], subN + 1, seen')
  probeAdviceAt subN seen (ImportProbe _ _ pubIx _ fence _ Barrierless) =
    let sublink = Subplan (spell (PlannerPlan SublinkPlan subN))
        baseT = MkAdviceTarget (spell (Alias 0)) (Subplan fence)
        fenceT = MkAdviceTarget fence sublink in
    ([IndexScanItem baseT pubIx, NoGatherItem baseT, NoGatherItem fenceT], subN + 1, seen)
  probeAdviceAt subN seen p@(StageProbe _ _ key a _ below) =
    let t = MkAdviceTarget a Outermost
        inner = case probeAliases p of
          [] => InnerRel t
          [x] => InnerRel (MkAdviceTarget x Outermost)
          (x :: xs) => InnerSet (map (\y => MkAdviceTarget y Outermost) (x ::: xs))
        (belowAdv, subN', seen') = probesAdviceAt subN seen below in
    ([JoinMethodItem HashJoinTag inner, IndexScanItem t key, NoGatherItem t] ++ belowAdv, subN', seen')
  probeAdviceAt subN seen p@(GroupProbe _ lead partners outerMethod _ below) =
    let leadT = MkAdviceTarget (joinAlias lead) Outermost
        inner = case probeAliases p of
          [] => InnerRel leadT
          [x] => InnerRel (MkAdviceTarget x Outermost)
          (x :: xs) => InnerSet (map (\y => MkAdviceTarget y Outermost) (x ::: xs))
        (belowAdv, subN', seen') = probesAdviceAt subN seen below in
    ([JoinMethodItem outerMethod inner] ++ joinLeadScanAdvice lead ++ concatMap joinPartnerAdvice partners ++ belowAdv, subN', seen')

  probesAdviceAt : Bits32 -> List (SqlIdent, Bits32) -> List (LawProbe ip) -> (List AdviceItem, Bits32, List (SqlIdent, Bits32))
  probesAdviceAt subN seen [] = ([], subN, seen)
  probesAdviceAt subN seen (p :: ps) =
    let (a1, subN1, seen1) = probeAdviceAt subN seen p
        (a2, subN2, seen2) = probesAdviceAt subN1 seen1 ps in
    (a1 ++ a2, subN2, seen2)

  probesAdvice : List (LawProbe ip) -> List AdviceItem
  probesAdvice ps = fst (probesAdviceAt 1 [] ps)

coreAdvice : QualIdent -> SqlIdent -> List (LawProbe ip) -> List AdviceItem
coreAdvice key alias probes =
  let x = MkAdviceTarget alias Outermost
      order = case orderItems probes of
        [] => []
        (o :: os) => [JoinOrder (OrderRel x ::: (o :: os))] in
  order ++ [IndexScanItem x key, NoGatherItem x] ++ probesAdvice probes

cteScanAdvice : SqlIdent -> List (LawProbe ip) -> List AdviceItem
cteScanAdvice alias probes =
  let x = MkAdviceTarget alias Outermost
      order = case orderItems probes of
        [] => []
        (o :: os) => [JoinOrder (OrderRel x ::: (o :: os))] in
  order ++ [NoGatherItem x] ++ probesAdvice probes

cteJoinedAdvice : SqlIdent -> List (LawJoin ip) -> List (LawProbe ip) -> List AdviceItem
cteJoinedAdvice alias joins probes =
  let x = MkAdviceTarget alias Outermost
      jOrder = map (\j => OrderRel (MkAdviceTarget (joinAlias j) Outermost)) joins ++ orderItems probes
      order = case jOrder of
        [] => []
        (o :: os) => [JoinOrder (OrderRel x ::: (o :: os))] in
  order ++ [NoGatherItem x] ++ concatMap joinPartnerAdvice joins ++ probesAdvice probes

||| A load law's statement and its complete advice, printed from one value: `SELECT <items> FROM <stage> AS <alias>
||| [INNER JOIN <join> ...] WHERE <keeps> AND <each probe's sublink>`, the judged staged rows read by the stage's key
||| index, each joined partner and probe the next relation of the join order, its method and scans as the join/probe
||| states them, so a table probe's index is the plan's for its demand and a missed index is the planner's internal
||| error, never a plan PostgreSQL picks.
export
projectLawCoreJoined : List1 (SelectItem 0) -> (stage : ObjRef) -> (stageKey : QualIdent) -> (alias : SqlIdent)
                    -> (keeps : List (SqlExpr 0 NotNull)) -> List (LawJoin ip) -> List (LawProbe ip) -> PrintedSelect 0
projectLawCoreJoined items stage key alias keeps joins probes =
  let x = MkAdviceTarget alias Outermost
      from = joinFrom (FromTable stage alias) joins
      conj = map Holds keeps ++ probeConjuncts probes
      stmt = MkSelectStmt [] (BodySingle (MkSelectCore SelectAll items [from]
                                            (case conj of { [] => NoWhere; (c :: cs) => WhereExpr (c ::: cs) }) [] NoHaving))
               [] NoLimit NoOffset
      joinOrderItems = map (\j => OrderRel (MkAdviceTarget (joinAlias j) Outermost)) joins ++ orderItems probes
      order = case joinOrderItems of
        [] => []
        (o :: os) => [JoinOrder (OrderRel x ::: (o :: os))]
      items' = order ++ [IndexScanItem x key, NoGatherItem x] ++ concatMap joinPartnerAdvice joins ++ probesAdvice probes in
  MkPrintedSelect stmt (MkAdvice items') FromItsPlan

||| Single-stage shorthand for `projectLawCoreJoined` with no joined partners.
export
projectLawCore : List1 (SelectItem 0) -> (stage : ObjRef) -> (stageKey : QualIdent) -> (alias : SqlIdent) -> (keeps : List (SqlExpr 0 NotNull))
              -> List (LawProbe ip) -> PrintedSelect 0
projectLawCore items stage key alias keeps probes = projectLawCoreJoined items stage key alias keeps [] probes

||| One MATERIALIZED (or recursive) CTE of a windowed load-law statement:
||| - `StageArmCte`: one stage's rows of this transaction, filtered by its keeps and probes (its own table guards and
|||   any 1-row parameter stage), advised under its CTE subplan name;
||| - `CteProbeCte`: a prior CTE's rows filtered by table probes (e.g., primary-key existence checks against the base
|||   table), advised under its CTE subplan name;
||| - `CteJoinCte`: a prior CTE's rows inner-joined with planned table lookups (e.g. reading an owner's current count by
|||   its primary key), advised under its CTE subplan name;
||| - `PlainCte`: a pure `UNION ALL` / window-aggregate transform over prior CTEs, reading no base table or stage table
|||   directly and needing no join advice (PostgreSQL executes Sort + WindowAgg in O(s log s) regardless of pg_statistic
|||   or plan_cache_mode);
||| - `RecursiveCte`: a recursive `UNION ALL` CTE over prior CTEs alone (used only for within-document overlap chains),
|||   reading no base table directly and needing no join advice.
public export
data LawCte : {0 s : CheckedSchema} -> (ip : IndexPlan s) -> Type where
  StageArmCte : (name : SqlIdent) -> (items : List1 (SelectItem 0)) -> (stage : ObjRef) -> (stageKey : QualIdent)
             -> (alias : SqlIdent) -> (keeps : List (SqlExpr 0 NotNull)) -> (probes : List (LawProbe ip)) -> LawCte ip
  CteProbeCte : (name : SqlIdent) -> (items : List1 (SelectItem 0)) -> (source : SqlIdent)
             -> (alias : SqlIdent) -> (keeps : List (SqlExpr 0 NotNull)) -> (probes : List (LawProbe ip)) -> LawCte ip
  CteJoinCte : (name : SqlIdent) -> (items : List1 (SelectItem 0)) -> (source : SqlIdent)
            -> (alias : SqlIdent) -> (joins : List (LawJoin ip)) -> (keeps : List (SqlExpr 0 NotNull)) -> (probes : List (LawProbe ip)) -> LawCte ip
  PlainCte : (name : SqlIdent) -> (query : SelectStmt 0) -> LawCte ip
  RecursiveCte : (name : SqlIdent) -> (cols : List SqlIdent) -> (base : SelectCore 0) -> (step : SelectCore 0) -> LawCte ip

lawCteSql : LawCte ip -> Cte 0
lawCteSql (StageArmCte name items stage _ alias keeps probes) =
  let conj = map Holds keeps ++ probeConjuncts probes in
  MkCte name [] CteMaterialized (BodySelect (MkSelectStmt [] (BodySingle (MkSelectCore SelectAll items [FromTable stage alias]
    (case conj of { [] => NoWhere; (c :: cs) => WhereExpr (c ::: cs) }) [] NoHaving)) [] NoLimit NoOffset))
lawCteSql (CteProbeCte name items source alias keeps probes) =
  let conj = map Holds keeps ++ probeConjuncts probes in
  MkCte name [] CteMaterialized (BodySelect (MkSelectStmt [] (BodySingle (MkSelectCore SelectAll items [FromCte source alias]
    (case conj of { [] => NoWhere; (c :: cs) => WhereExpr (c ::: cs) }) [] NoHaving)) [] NoLimit NoOffset))
lawCteSql (CteJoinCte name items source alias joins keeps probes) =
  let from = joinFrom (FromCte source alias) joins
      conj = map Holds keeps ++ probeConjuncts probes in
  MkCte name [] CteMaterialized (BodySelect (MkSelectStmt [] (BodySingle (MkSelectCore SelectAll items [from]
    (case conj of { [] => NoWhere; (c :: cs) => WhereExpr (c ::: cs) }) [] NoHaving)) [] NoLimit NoOffset))
lawCteSql (PlainCte name query) = MkCte name [] CteMaterialized (BodySelect query)
lawCteSql (RecursiveCte name cols base step) = MkRecursiveCte name cols base step

lawCteAdvice : LawCte ip -> List AdviceItem
lawCteAdvice (StageArmCte name _ _ key alias _ probes) = map (rerootItem name) (coreAdvice key alias probes)
lawCteAdvice (CteProbeCte name _ _ alias _ probes) = map (rerootItem name) (cteScanAdvice alias probes)
lawCteAdvice (CteJoinCte name _ _ alias joins _ probes) = map (rerootItem name) (cteJoinedAdvice alias joins probes)
lawCteAdvice (PlainCte _ _) = []
lawCteAdvice (RecursiveCte _ _ _ _) = []

||| A windowed load-law statement and its complete advice: each stage-to-stage comparison runs as Sort + WindowAgg over
||| MATERIALIZED CTEs (eliminating stage-to-stage joins by construction so O(s^2) nested loops are unrepresentable even
||| under planAdvice "off" and force_generic_plan), while every base-table probe remains a planned index seek.
export
projectLawWindow : List (LawCte ip) -> List1 (SelectItem 0) -> (source : SqlIdent) -> (alias : SqlIdent)
                -> (keeps : List (SqlExpr 0 NotNull)) -> List (LawProbe ip) -> PrintedSelect 0
projectLawWindow ctes items source alias keeps probes =
  let conj = map Holds keeps ++ probeConjuncts probes
      stmt = MkSelectStmt (map lawCteSql ctes)
               (BodySingle (MkSelectCore SelectAll items [FromCte source alias]
                 (case conj of { [] => NoWhere; (c :: cs) => WhereExpr (c ::: cs) }) [] NoHaving))
               [] NoLimit NoOffset
      adv = concatMap lawCteAdvice ctes ++ cteScanAdvice alias probes in
  MkPrintedSelect stmt (MkAdvice adv) FromItsPlan
