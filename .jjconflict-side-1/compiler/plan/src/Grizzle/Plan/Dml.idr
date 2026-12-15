||| A data-changing statement fed by a planned query, printed with its complete advice.
module Grizzle.Plan.Dml

import Data.List
import Data.List1
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Data.List.Elem
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Data.List.Elem
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Data.List.Elem
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Data.List.Elem
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.Advice
import Grizzle.Analysis.Index
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import Grizzle.Analysis.Bounds
import Grizzle.Plan.Node
import Grizzle.Plan.Project

%default total

||| How an INSERT meets a key conflict: refused (the key's 23505, mapped by the program), or skipped on the arbiter
||| index of the listed columns.
public export
data InsertConflict = RefuseConflict | SkipConflict (List1 SqlIdent)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Check.Schema
import Grizzle.Schema.Env
import Grizzle.Analysis.Bounds
import Grizzle.Plan.Node
import Grizzle.Plan.Project
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
import Grizzle.Logical.Sql
import Grizzle.Sql.PlPgSql
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Plan.Rel
import Grizzle.Logical.Sql
import Grizzle.Sql.PlPgSql
import Grizzle.Watch.Append
import Grizzle.Watch.Tables
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

%default total

||| The primary index arbitrates skips and replacements. Only a replacement carries a nonempty assignment.
public export
data InsertConflict = RefuseConflict | SkipConflict (List1 SqlIdent) | ReplaceConflict (List1 SqlIdent) (List1 SqlIdent)

||| What an update or delete by key does to the stored rows of its submitted keys: sets these columns from the
||| submitted rows, or deletes them. A delete under a key deletes every stored row whose key leads with each submitted
||| row (`key` is that lead): a key nothing is stored under is no refusal, so its statement names only the keys
||| submitted twice.
public export
data KeyedChange = SetKeyed (List1 SqlIdent) | DeleteKeyed | DeleteUnderKeyed

||| How an owner's end advances by its new members (Plan.Catalogue.planAppend): a count by how many; a sum by its value's
||| sum over them; a max to the greater of it and its value's greatest, `identity` its least value (an aggregate over no
||| member is its monoid's identity, never NULL).
public export
data Advance = AdvanceCount | AdvanceSum SqlIdent | AdvanceMax SqlIdent Integer

||| Whether a change appends members (each end combined with their steps) or removes them (each step undone: count
||| and sum are groups, so removing is subtracting, Check.Schema.Fold.Maintains m RemoveMember).
public export
data AdvanceDirection = Appending | Removing

||| An owner's end and how it advances.
public export
record OwnerEnd where
  constructor MkOwnerEnd
  column : SqlIdent
  advance : Advance

||| What a locking probe answers (DmlLockingProbe): each planned row itself, by its key columns `key` (an arriving child
||| row no locked parent holds); or the rows of `child` at a planned value no locked parent holds, sought by `childIndex`
||| (the index its paired columns lead) at `pairs` (each value column of q_s with the child column it lands on), by
||| their key columns `key`, each once.
public export
data ProbeAnswers : {0 s : CheckedSchema} -> (0 ip : IndexPlan s) -> Type where
  ArrivingRows : (key : List1 SqlIdent) -> ProbeAnswers ip
  ChildrenAt : (child : QualIdent) -> (childIndex : Index s) -> (childIndexIdent : QualIdent) -> (0 member : Elem childIndex ip.indexes)
            -> (pairs : List1 (SqlIdent, SqlIdent)) -> (key : List1 SqlIdent) -> ProbeAnswers ip
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9

||| The data-changing statement a planned query feeds. An INSERT reads the planned query directly (pg_plan_advice has no
||| item for ModifyTable, so its target is not planned). An UPDATE's or DELETE's source is the planned query as a fenced
||| subquery `(... OFFSET 0) AS q_<sourceName>`, joined to the target `g_<targetOccurrence>` on the target's key by a
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| plain nested loop whose inner side is the key index's seek (Analysis.Index's planned seek, at quantity 0), every
||| node advised; `guard` are the lowering's conditions over both aliases (a multiplicity kernel's `__cnt + __w`),
||| checked at that join. RETURNING is the lowering's.
public export
data DmlShape : Type where
  DmlInsert :
    (target : QualIdent) -> (targetOccurrence : Bits32) -> (cols : List1 SqlIdent) -> (conflict : InsertConflict) ->
    (returning : RowsReturning) -> DmlShape
  DmlUpdate :
    (target : QualIdent) -> (targetOccurrence : Bits32) -> (keyIndex : Index) -> (keyIndexIdent : QualIdent) ->
    (0 seek : SeekProof keyIndex) -> (key : List1 (SqlIdent, SqlIdent)) -> (sets : List1 SetAssign) ->
    (guard : List (SqlExpr NotNull)) -> (sourceName : Bits32) -> (returning : ReturningClause) -> DmlShape
  DmlDelete :
    (target : QualIdent) -> (targetOccurrence : Bits32) -> (keyIndex : Index) -> (keyIndexIdent : QualIdent) ->
    (0 seek : SeekProof keyIndex) -> (key : List1 (SqlIdent, SqlIdent)) ->
    (guard : List (SqlExpr NotNull)) -> (sourceName : Bits32) -> (returning : RowsReturning) -> DmlShape
=======
||| plain nested loop whose inner side is the key index's seek (Analysis.Index's planned seek in the index plan `ip`, at
||| quantity 0), every node advised; `guard` are the lowering's conditions over both aliases (a multiplicity kernel's
||| `__cnt + __w`), checked at that join. RETURNING is the lowering's. An INSERT's SELECT takes the shape its caller states
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| The data-changing statement a planned query feeds. An INSERT reads the planned query as the fenced subquery
||| `SELECT * FROM (... OFFSET 0) AS q_<source>` (pg_plan_advice has no item for ModifyTable, so its target is not
||| planned; PostgreSQL plans a source it cannot pull up, an ordered one among them, as a subplan of its own, so the source
||| is always one, named from the supply). An UPDATE's or DELETE's source is the planned query as a fenced
||| subquery `(... OFFSET 0) AS q_<source>`, joined to the target `g_<target>` on the target's key by a plain nested
||| loop whose inner side is the key index's seek (Analysis.Index's planned seek in the index plan `ip`, at quantity 0),
||| every node advised; `sets` and `guard` are the lowering's, over the aliases the printer names (a multiplicity
||| kernel's `__cnt + __w`), checked at that join. An INSERT returns `returning`, the target's columns by their names.
||| A shape that changes a table states no name of its own: its printer takes every one from the statement's supply
||| (Names), the appends' last. An INSERT's SELECT takes the shape its caller states
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| over its items (`order`: an order over the written columns' terms, Project.SelectShape).
public export
data DmlShape : {0 s : CheckedSchema} -> (0 ip : IndexPlan s) -> (ar : Nat) -> Type where
  DmlInsert :
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    (target : QualIdent) -> (targetOccurrence : OccId) -> (cols : List1 SqlIdent) -> (conflict : InsertConflict) ->
    (returning : (RowsReturning ar)) -> (order : SelectShape ar) -> DmlShape ip ar
  DmlUpdate :
    (target : QualIdent) -> (targetOccurrence : OccId) -> (keyIndex : Index s) -> (keyIndexIdent : QualIdent) ->
    (0 seek : SeekProof ip keyIndex) -> (key : List1 (SqlIdent, SqlIdent)) -> (sets : List1 (SetAssign ar)) ->
    (guard : List (SqlExpr ar NotNull)) -> (sourceName : PlanName) -> (returning : (ReturningClause ar)) -> DmlShape ip ar
  DmlDelete :
    (target : QualIdent) -> (targetOccurrence : OccId) -> (keyIndex : Index s) -> (keyIndexIdent : QualIdent) ->
    (0 seek : SeekProof ip keyIndex) -> (key : List1 (SqlIdent, SqlIdent)) ->
    (guard : List (SqlExpr ar NotNull)) -> (sourceName : PlanName) -> (returning : (RowsReturning ar)) -> DmlShape ip ar
  DmlKeyed :
    (target : QualIdent) -> (targetOccurrence : OccId) -> (keyIndex : Index s) -> (keyIndexIdent : QualIdent) ->
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    (0 member : Elem keyIndex ip.indexes) -> (key : List1 SqlIdent) -> (change : KeyedChange) -> DmlShape ip ar
  ||| A family's owners its members name, locked in key order (each a no-op update of its count), before the members
  ||| it appends are read: `group` pairs each member column with the owner key column it holds.
  DmlLockOwners :
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    (owner : QualIdent) -> (ownerOccurrence : OccId) -> (keyIndex : Index s) -> (keyIndexIdent : QualIdent) ->
    (0 member : Elem keyIndex ip.indexes) -> (group : List1 (SqlIdent, SqlIdent)) -> (count : SqlIdent) -> DmlShape ip ar
  ||| A family's owners advanced by the new members their change appends, each owner one keyed update of its ends.
  DmlAdvance :
    (owner : QualIdent) -> (ownerOccurrence : OccId) -> (keyIndex : Index s) -> (keyIndexIdent : QualIdent) ->
    (0 member : Elem keyIndex ip.indexes) -> (group : List1 (SqlIdent, SqlIdent)) -> (ends : List1 OwnerEnd) ->
    (direction : AdvanceDirection) -> DmlShape ip ar
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    (owner : QualIdent) -> (keyIndex : Index s) -> (keyIndexIdent : QualIdent) ->
    (0 member : Elem keyIndex ip.indexes) -> (group : List1 (SqlIdent, SqlIdent)) -> (count : SqlIdent) -> DmlShape ip ar
  ||| A family's owners advanced by the new members their change appends, each owner one keyed update of its ends.
  DmlAdvance :
    (owner : QualIdent) -> (keyIndex : Index s) -> (keyIndexIdent : QualIdent) ->
    (0 member : Elem keyIndex ip.indexes) -> (group : List1 (SqlIdent, SqlIdent)) -> (ends : List1 OwnerEnd) ->
    (direction : AdvanceDirection) -> DmlShape ip ar
  ||| A hierarchy's parents its insert's new members name, each advanced to past its greatest new member's position (one
  ||| keyed update of its count, after the insert, so a parent the insert itself writes stands): the count is the greater
  ||| of its own and that position plus one, so a replayed member advances nothing.
  DmlGrow :
    (owner : QualIdent) -> (keyIndex : Index s) -> (keyIndexIdent : QualIdent) ->
    (0 member : Elem keyIndex ip.indexes) -> (group : List1 (SqlIdent, SqlIdent)) -> (position : SqlIdent) ->
    (count : SqlIdent) -> DmlShape ip ar
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
  |||   WITH q_s AS MATERIALIZED (<reached keys>) SELECT fn(coalesce(array_agg(r.k1 ORDER BY r.k1, …), '{}'), …) FROM q_s AS r
  DmlMaintainCall : (fn : ObjRef) -> (callOccurrence : OccId) -> (keys : List1 (SqlIdent, SqlType)) -> DmlShape ip ar
=======
  |||   WITH q_s AS MATERIALIZED (<reached keys>) SELECT fn(coalesce(array_agg(r.k1 ORDER BY r.k1, …), '{}'), …, whole) FROM q_s AS r
  ||| `whole` the places of the relation's groups the call reaches whole (an int4 array, empty where it reaches keys).
  DmlMaintainCall : (fn : ObjRef) -> (callOccurrence : OccId) -> (keys : List1 (SqlIdent, SqlType)) -> (whole : List Nat) -> DmlShape ip ar
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  |||   WITH q_s AS MATERIALIZED (<reached keys>) SELECT fn(coalesce(array_agg(r.k1 ORDER BY r.k1, …), '{}'), …) FROM q_s AS r
  DmlMaintainCall : (fn : ObjRef) -> (callOccurrence : OccId) -> (keys : List1 (SqlIdent, SqlType)) -> DmlShape ip ar
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
    (0 member : Elem pairIndex ip.indexes) -> (pairs : List1 (SqlIdent, SqlIdent)) -> (parentKey : List1 SqlIdent) ->
    (share : SharedRowLock) -> (answers : ProbeAnswers ip) -> DmlShape ip ar

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- ---------------------------------------------------------------------------------------------------------------
-- Data-changing statements.

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
public export
data DmlProjection = DmlProjected SqlStmt Advice | DmlFailed ProjectionFault
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| That a statement's advice is the advice of the plan it was printed from: minted only by this module's projections
||| (projectSelect, projectDml), which print the statement and its advice from one plan, so no module pairs a statement
||| with advice of its own making, or with none (bug class B10). Erased wherever it is held.
export
data PlanAdvised : SqlBody ar -> Advice -> Type where
  FromItsPlan : PlanAdvised s a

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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| The target and fenced source of an UPDATE or DELETE, joined on the key: the WHERE (key equalities, then the
||| lowering's guard) and the outermost problem's advice (the source drives, the target is the plain nested loop's inner
||| side, sought by its key index).
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
keyedJoin : Bits32 -> Bits32 -> QualIdent -> List1 (SqlIdent, SqlIdent) -> List (SqlExpr NotNull) ->
            (DmlWhere, List AdviceItem)
=======
keyedJoin : {0 ar : Nat} -> OccId -> PlanName -> QualIdent -> List1 (SqlIdent, SqlIdent) -> List (SqlExpr ar NotNull) ->
            ((DmlWhere ar), List AdviceItem)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
keyedJoin : {0 ar : Nat} -> OccId -> PlanName -> QualIdent -> List1 (SqlIdent, SqlIdent) -> List (SqlExpr ar NotNull) ->
            ((DmlWhere ar), List AdviceItem)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
keyedJoin : {0 ar : Nat} -> OccId -> PlanName -> QualIdent -> List1 (SqlIdent, SqlIdent) -> List (SqlExpr ar NotNull) ->
            ((DmlWhere ar), List AdviceItem)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
keyedJoin : {0 ar : Nat} -> OccId -> PlanName -> QualIdent -> List1 (SqlIdent, SqlIdent) -> List (SqlExpr ar NotNull) ->
            ((DmlWhere ar), List AdviceItem)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
keyedJoin targetOcc sourceName keyIndexIdent key guard =
  let ta = aliasIdent targetOcc
      sa = fenceIdent sourceName
      eqs = map (\ks => EBinOp OpEq (ECol ta (fst ks)) (ECol sa (snd ks))) (forget key)
      tgt = MkAdviceTarget ta Outermost
      src = MkAdviceTarget sa Outermost
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
   in ( DmlWhereExpr (conj (eqs ++ guard))
=======
   in ( dmlHolds (conj (eqs ++ guard))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
   in ( dmlHolds (conj (eqs ++ guard))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
   in ( dmlHolds (conj (eqs ++ guard))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
   in ( dmlHolds (conj (eqs ++ guard))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      , [ JoinOrder (OrderRel src ::: [OrderRel tgt])
        , JoinMethodItem NestedLoopPlainTag (InnerRel tgt)
        , IndexScanItem tgt keyIndexIdent
        , NoGatherItem src
        , NoGatherItem tgt ] )

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

-- An end's aggregate over the new members (the CTE's rows under `r`): how many, its value's sum, its greatest, an
-- empty group's aggregate its monoid's identity.
aggregate : {0 ar : Nat} -> SqlIdent -> Advance -> SqlExpr ar NotNull
aggregate _ AdvanceCount = EAggCountStar
aggregate rg (AdvanceSum v) = ECoalesce (EAggNullable (AggUnary AggSum AggAll (ECol rg v) [])) (ELit (LitInt 0))
aggregate rg (AdvanceMax v least) = ECoalesce (EAggNullable (AggUnary AggMax AggAll (ECol rg v) [])) (ELit (LitInt least))

-- An end advanced by its aggregate: added (count, sum), or the greater kept (max).
combined : {0 ar : Nat} -> AdvanceDirection -> Advance -> SqlExpr ar NotNull -> SqlExpr ar NotNull -> SqlExpr ar NotNull
combined Appending (AdvanceMax _ _) old step = EFnCall (Catalog FnGreatest) [old, step]
combined Appending _ old step = EBinOp OpAdd old step
combined Removing _ old step = EBinOp OpSub old step

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
-- An owner update fed by its members' rows grouped per owner key, in key order (DmlLockOwners, DmlAdvance): the source
-- the materialized CTE q_s of the plan's rows, the grouped q_d, its sets over the owner `g` and q_d, its aggregates.
appendProjection : (StatementSpelling r) ar -> OccId -> QualIdent -> List1 (SqlIdent, SqlIdent) -> PlanEntry {r} ip h
                -> (SqlIdent -> SqlIdent -> List1 (SetAssign ar)) -> List (SelectItem ar) -> QualIdent -> DmlProjection ar
appendProjection st occ keyIdent group e sets aggs owner =
  case (statementOf st AsPlanned NoOffset e, adviceUnder (Subplan qs) e) of
    (Right src, Right srcAdvice) =>
      let (wh, outer) = keyedJoin occ (MkPlanName (occ.occNumber + 2)) keyIdent (map (\(_, k) => (k, k)) group) [] in
      DmlProjected (BodyUpdate (MkUpdateStmt [MkCte qs [] CteMaterialized (BodySelect src)] (Named owner) g (sets g qd)
                                 [FromSubquery NonLateral grouped qd] wh NoReturning))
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
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

-- An owner update fed by its members' rows grouped per owner key, in key order (DmlLockOwners, DmlAdvance): the source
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
    -- its names from the statement's supply, in order: the owner's alias, q_s, q_d, the CTE's scan r, then the appends'
    taken : (OccId, PlanName, PlanName, OccId, Names)
    taken =
      let (o, s1) = takeOcc (namesPast pr)
          (p1, s2) = takePlan s1
          (p2, s3) = takePlan s2
          (r, s4) = takeOcc s3 in
      (o, p1, p2, r, s4)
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    grouped : SelectStmt ar
    grouped = MkSelectStmt [] (BodySingle (MkSelectCore SelectAll
                                             (case map (\(m, k) => SelectExpr (ECol rg m) (Labelled k)) group of
                                                (x ::: xs) => x ::: (xs ++ aggs))
                                             [FromCte qs rg] NoWhere (map (\(m, _) => ECol rg m) (forget group)) NoHaving))
                (map (\(_, k) => MkOrderItem (EUnqualCol k) SortAsc) (forget group)) NoLimit NoOffset

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
||| A data-changing statement fed by a planned query, and its complete advice: an INSERT reads the query directly (its
||| advice the query's); an UPDATE or DELETE reads it as the fenced source `(... OFFSET 0) AS q_<sourceName>`, its
||| advice under that plan name, beside the outermost join of the source and the target.
export
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
projectDml : DmlShape -> PlanEntry h -> DmlProjection
projectDml (DmlInsert target occ cols conflict returning) e =
  case (statementOf NoOffset e, adviceUnder Outermost e) of
    (Right q, Right items) =>
      DmlProjected (StmtInsert (MkInsertStmt [] target (aliasIdent occ) cols (InsertSelect q) (conflictOf conflict) returning))
                   (MkAdvice items)
    (Left why, _) => DmlFailed why
    (_, Left why) => DmlFailed why
  where
    conflictOf : InsertConflict -> OnConflict
    conflictOf RefuseConflict = NoConflict
    conflictOf (SkipConflict cols') = ConflictNothing (ConflictCols cols')
projectDml (DmlUpdate target occ _ keyIdent _ key sets guard srcName returning) e =
  case (statementOf OffsetFence e, adviceUnder (Subplan (fenceIdent srcName)) e) of
    (Right q, Right items) =>
      let (wh, outer) = keyedJoin occ srcName keyIdent key guard
       in DmlProjected (StmtUpdate (MkUpdateStmt [] target (aliasIdent occ) sets
                                     [FromSubquery False q (fenceIdent srcName)] wh returning))
                       (MkAdvice (items ++ outer))
    (Left why, _) => DmlFailed why
    (_, Left why) => DmlFailed why
projectDml (DmlDelete target occ _ keyIdent _ key guard srcName returning) e =
  case (statementOf OffsetFence e, adviceUnder (Subplan (fenceIdent srcName)) e) of
    (Right q, Right items) =>
      let (wh, outer) = keyedJoin occ srcName keyIdent key guard
       in DmlProjected (StmtDelete (MkDeleteStmt [] target (aliasIdent occ)
                                     [FromSubquery False q (fenceIdent srcName)] wh returning))
                       (MkAdvice (items ++ outer))
    (Left why, _) => DmlFailed why
    (_, Left why) => DmlFailed why
=======
projectDml : (StatementSpelling r) ar -> DmlShape ip ar -> PlanEntry {r} ip h -> DmlProjection ar
projectDml st (DmlInsert target occ cols conflict returning order) e =
  case (statementOf st order NoOffset e, adviceUnder Outermost e) of
    (Right q, Right items) =>
      DmlProjected (BodyInsert (MkInsertStmt [] (Named target) (aliasIdent occ) cols (InsertSelect q) (conflictOf conflict) returning))
                   (MkAdvice items) FromItsPlan
    (Left why, _) => DmlFailed why
    (_, Left why) => DmlFailed why
  where
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A change of a table printed with its appends where a watch scans the table (Watch.Tables.sinkOf): the write as the
||| CTE that appends its route tuples (Watch.Append.appendChanges, its advice under that CTE), or as itself. Every
||| statement this module prints that changes a value of a table passes here or appends inside its own CTE (DmlKeyed),
||| and an owners' lock changes none, so no projection prints a change of a watched table without its appends.
changed : {0 ar : Nat} -> Watched -> AppendNames -> Write ar -> Advice -> (SqlBody ar, Advice)
changed w names write advice = case sinkOf w (writeTable write) of
  Unwatched => (plainWrite write, advice)
  AppendsTo ct => appendChanges names ct write advice

||| A data-changing statement fed by a planned query, and its complete advice: an INSERT reads the query as the fenced
||| source `(... OFFSET 0) AS q_<source>`, its advice under that plan name beside the source's own scan; an UPDATE
||| or DELETE reads it as the fenced source `(... OFFSET 0) AS q_<source>`, its advice under that plan name, beside
||| the outermost join of the source and the target.
export
projectDml : Watched -> (StatementSpelling r) ar -> DmlShape ip ar -> PlannedRel {r} ip h -> DmlProjection ar
projectDml w st (DmlInsert target cols conflict returning order) pr =
  case (statementOf st order OffsetFence pr.entry, adviceUnder (Subplan qs) pr.entry) of
    (Right q, Right items) =>
      let (body, advice) = changed w (appendNamesOf rest)
                             (WriteInsert [] target (aliasIdent occ) cols (InsertSelect (fromSource q)) (conflictOf conflict)
                                (map (\(c, l) => (ECol (aliasIdent occ) c, Labelled l)) returning))
                             (MkAdvice (items ++ [NoGatherItem (MkAdviceTarget qs Outermost)])) in
      DmlProjected body advice FromItsPlan
    (Left why, _) => DmlFailed why
    (_, Left why) => DmlFailed why
  where
    -- its names from the statement's supply: the target's alias, its source's plan name, then the appends'
    taken : (OccId, PlanName, Names)
    taken =
      let (o, s1) = takeOcc (namesPast pr)
          (p, s2) = takePlan s1 in
      (o, p, s2)
    occ : OccId
    occ = let (o, _, _) = taken in o
    qs : SqlIdent
    qs = let (_, p, _) = taken in fenceIdent p
    rest : Names
    rest = let (_, _, s) = taken in s
    fromSource : SelectStmt ar -> SelectStmt ar
    fromSource q = MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (SelectStar ::: []) [FromSubquery NonLateral q qs] NoWhere [] NoHaving))
                     [] NoLimit NoOffset
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    conflictOf : InsertConflict -> OnConflict ar
    conflictOf RefuseConflict = NoConflict
    conflictOf (SkipConflict cols') = ConflictNothing (ConflictCols cols')
    -- a put rewrites a stored row only where its values differ from the submitted ones, so an identical replay
    -- leaves the row (no new row version, no change a watcher sees); record_image_ne compares stored images, so a
    -- type whose = is not identity (-0 and +0, numeric scale) still counts as a change, and json, xml and point,
    -- which have no <>, compare
    conflictOf (ReplaceConflict key values) =
      ConflictUpdate (ConflictCols key) (map (\c => MkSetAssign c (EExcluded c)) values)
        (whereHolds (EFnCall (Catalog FnRecordImageNe) [ERow (map (\c => ECol (aliasIdent occ) c) values), ERow (map EExcluded values)]))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
projectDml st (DmlUpdate target occ _ keyIdent _ key sets guard srcName returning) e =
  case (statementOf st AsPlanned OffsetFence e, adviceUnder (Subplan (fenceIdent srcName)) e) of
    (Right q, Right items) =>
      let (wh, outer) = keyedJoin occ srcName keyIdent key guard
       in DmlProjected (BodyUpdate (MkUpdateStmt [] (Named target) (aliasIdent occ) sets
                                     [FromSubquery NonLateral q (fenceIdent srcName)] wh returning))
                       (MkAdvice (items ++ outer)) FromItsPlan
    (Left why, _) => DmlFailed why
    (_, Left why) => DmlFailed why
projectDml st (DmlDelete target occ _ keyIdent _ key guard srcName returning) e =
  case (statementOf st AsPlanned OffsetFence e, adviceUnder (Subplan (fenceIdent srcName)) e) of
    (Right q, Right items) =>
      let (wh, outer) = keyedJoin occ srcName keyIdent key guard
       in DmlProjected (BodyDelete (MkDeleteStmt [] (Named target) (aliasIdent occ)
                                     [FromSubquery NonLateral q (fenceIdent srcName)] wh returning))
                       (MkAdvice (items ++ outer)) FromItsPlan
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
projectDml w st (DmlUpdate target _ keyIdent _ key sets guard returning) pr =
  let (occ, s1) = takeOcc (namesPast pr)
      (srcName, rest) = takePlan s1 in
  case (statementOf st AsPlanned OffsetFence pr.entry, adviceUnder (Subplan (fenceIdent srcName)) pr.entry) of
    (Right q, Right items) =>
      let (wh, outer) = keyedJoin occ srcName keyIdent key (guard (aliasIdent occ) (fenceIdent srcName))
          (body, advice) = changed w (appendNamesOf rest)
                             (WriteUpdate [] target (aliasIdent occ) (sets (fenceIdent srcName)) [FromSubquery NonLateral q (fenceIdent srcName)] wh returning)
                             (MkAdvice (items ++ outer)) in
      DmlProjected body advice FromItsPlan
    (Left why, _) => DmlFailed why
    (_, Left why) => DmlFailed why
projectDml w st (DmlDelete target _ keyIdent _ key guard returning) pr =
  let (occ, s1) = takeOcc (namesPast pr)
      (srcName, rest) = takePlan s1 in
  case (statementOf st AsPlanned OffsetFence pr.entry, adviceUnder (Subplan (fenceIdent srcName)) pr.entry) of
    (Right q, Right items) =>
      let (wh, outer) = keyedJoin occ srcName keyIdent key (guard (aliasIdent occ) (fenceIdent srcName))
          (body, advice) = changed w (appendNamesOf rest)
                             (WriteDelete [] target (aliasIdent occ) [FromSubquery NonLateral q (fenceIdent srcName)] wh (map (\(c, l) => (ECol (aliasIdent occ) c, Labelled l)) returning))
                             (MkAdvice (items ++ outer)) in
      DmlProjected body advice FromItsPlan
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
projectDml st (DmlKeyed target occ _ keyIdent _ key change) e =
  case (statementOf st AsPlanned NoOffset e, adviceUnder (Subplan qs) e) of
    (Right src, Right srcAdvice) =>
      DmlProjected (BodySelect (missing [MkCte qs [] CteMaterialized (BodySelect src), MkCte qt [] CteDefault touched]))
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
projectDml w st (DmlKeyed target _ keyIdent _ key change) pr =
  case (statementOf st AsPlanned NoOffset pr.entry, adviceUnder (Subplan qs) pr.entry) of
    (Right src, Right srcAdvice) =>
      DmlProjected (BodySelect (missing ([MkCte qs [] CteMaterialized (BodySelect src), MkCte qt [] CteDefault touched] ++ appends)))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
                   (MkAdvice (srcAdvice ++ changeAdvice)) FromItsPlan
    (Left why, _) => DmlFailed why
    (_, Left why) => DmlFailed why
  where
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    g : SqlIdent
    g = aliasIdent occ
    qs : SqlIdent
    qs = fenceIdent (MkPlanName (occ.occNumber + 1))
    qt : SqlIdent
    qt = fenceIdent (MkPlanName (occ.occNumber + 2))
    -- the input's rows as the change reads them, an alias of their own (one alias per scan, as advice targets them)
    qsIn : SqlIdent
    qsIn = aliasIdent (MkOccId (occ.occNumber + 3))
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    -- its names from the statement's supply, in order: the target's alias, q_s, q_t, the input's scan, the appends'
    taken : (OccId, PlanName, PlanName, OccId, Names)
    taken =
      let (o, s1) = takeOcc (namesPast pr)
          (p1, s2) = takePlan s1
          (p2, s3) = takePlan s2
          (i, s4) = takeOcc s3 in
      (o, p1, p2, i, s4)
    g : SqlIdent
    g = aliasIdent (fst taken)
    qs : SqlIdent
    qs = let (_, p, _, _, _) = taken in fenceIdent p
    qt : SqlIdent
    qt = let (_, _, p, _, _) = taken in fenceIdent p
    -- the input's rows as the change reads them, an alias of their own (one alias per scan, as advice targets them)
    qsIn : SqlIdent
    qsIn = let (_, _, _, i, _) = taken in aliasIdent i
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    conjAll1 : List1 (SqlExpr ar NotNull) -> SqlExpr ar NotNull
    conjAll1 (x ::: xs) = foldl (EBinOp OpAnd) x xs
    keyEq : SqlIdent -> SqlIdent -> SqlExpr ar NotNull
    keyEq a b = conjAll1 (map (\k => EBinOp OpEq (ECol a k) (ECol b k)) key)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    returning : List1 (SelectItem ar)
    returning = map (\k => SelectExpr (ECol g k) (Labelled k)) key
    touched : SqlBody ar
    touched = case change of
      SetKeyed sets => BodyUpdate (MkUpdateStmt [] (Named target) g (map (\c => MkSetAssign c (ECol qsIn c)) sets)
                         [FromCte qs qsIn] (dmlHolds (keyEq g qsIn)) (ReturningItems DefaultReturningAliases returning))
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    keyReturned : List1 (SelectItem ar)
    keyReturned = map (\k => SelectExpr (ECol g k) (Labelled k)) key
    -- the change's appends where a watch scans its table (Watch.Tables.sinkOf): the route items its RETURNING adds
    -- after the key, and the CTE appending them after q_t (Watch.Append.appendReading), its names past the statement's
    names : AppendNames
    names = let (_, _, _, _, s) = taken in appendNamesOf s
    rowsOf : KeyedChange -> ChangedRows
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
      SetKeyed sets => BodyUpdate (MkUpdateStmt [] (Named target) g (map (\c => MkSetAssign c (ECol qsIn c)) sets)
                         [FromCte qs qsIn] (dmlHolds (keyEq g qsIn)) (ReturningItems aliases returning))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
-- members' groups, or the new members) as the materialized CTE q_s, per owner key as q_d (grouped, in key order), joined
-- to the owner `g` on its key by a plain nested loop whose inner side is the key index's seek:
--   lock:    WITH q_s AS MATERIALIZED (<groups>) UPDATE <owner> AS g SET <count> = g.<count>
--              FROM (SELECT r.<m> AS <k>… FROM q_s AS r GROUP BY r.<m>… ORDER BY <k>…) AS q_d WHERE g.<k> = q_d.<k> …
--   advance: WITH q_s AS MATERIALIZED (<new members>) UPDATE <owner> AS g SET <end> = g.<end> ⊕ q_d.<i> …
--              FROM (SELECT r.<m> AS <k>…, <aggregate i> AS <i>… FROM q_s AS r GROUP BY … ORDER BY …) AS q_d WHERE …
--   check:   WITH q_s AS MATERIALIZED (<new members>) SELECT r.<m>…, r.<position>
--              FROM (SELECT … count(*) AS n …) AS q_d, q_s AS r WHERE r.<m> = q_d.<k> … AND NOT EXISTS (SELECT g.<k>…
--              FROM <owner> AS g WHERE g.<k> = q_d.<k> … AND r.<position> >= g.<count> AND r.<position> < g.<count> + q_d.n)
--            (a member of no owner, or whose position does not continue its owner's count: the owner anti-joined)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
-- Names: the owner's alias its occurrence, q_s and q_d the two plan names after, the CTE's scans r and r' after them.
projectDml st (DmlLockOwners owner occ _ keyIdent _ group count) e =
  appendProjection st occ keyIdent group e
    (\g, qd => MkSetAssign count (ECol g count) ::: [])
    [] owner
projectDml st (DmlAdvance owner occ _ keyIdent _ group ends direction) e =
  appendProjection st occ keyIdent group e
    (\g, qd => map (\(i, end) => MkSetAssign end.column (combined direction end.advance (ECol g end.column) (ECol qd (aggLabel i)))) (indexed1 ends))
    (map (\(i, end) => SelectExpr (aggregate (aliasIdent (MkOccId (occ.occNumber + 3))) end.advance) (Labelled (aggLabel i))) (forget (indexed1 ends))) owner
projectDml st (DmlAppendCheck owner occ _ keyIdent _ group position count) e =
  case (statementOf st AsPlanned NoOffset e, adviceUnder (Subplan qs) e) of
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
--   grow:    WITH q_s AS MATERIALIZED (<members>) UPDATE <owner> AS g SET <count> = greatest(g.<count>, q_d.<p>)
--              FROM (SELECT r.<m> AS <k>…, coalesce(max(r.<position> + 1), 0) AS <p> FROM q_s AS r GROUP BY … ORDER BY …)
--              AS q_d WHERE g.<k> = q_d.<k> …   (a hierarchy's parents, after its insert writes them)
-- Names: the owner's alias its occurrence, q_s and q_d the two plan names after, the CTE's scans r and r' after them.
-- An owners' lock sets each count to itself: it changes no value, so no watch of the owner has a change to see, and
-- it appends none.
projectDml w st (DmlLockOwners owner _ keyIdent _ group count) pr =
  appendProjection st keyIdent group pr
    (\g, qd => MkSetAssign count (ECol g count) ::: [])
    (\_ => []) owner (\_, write, advice => (plainWrite write, advice))
projectDml w st (DmlAdvance owner _ keyIdent _ group ends direction) pr =
  appendProjection st keyIdent group pr
    (\g, qd => map (\(i, end) => MkSetAssign end.column (combined direction end.advance (ECol g end.column) (ECol qd (aggLabel i)))) (indexed1 ends))
    (\rg => map (\(i, end) => SelectExpr (aggregate rg end.advance) (Labelled (aggLabel i))) (forget (indexed1 ends))) owner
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
-- parent's key order (q_l, sought by the pair index, q_d driving a plain nested loop), and the answers against q_l by a
-- hash anti join, a child's rows sought by its pair index. Names: the parent's alias its occurrence, q_s, q_l and q_d the
-- plan names after it, then q_s's outer scan, its scan in q_d, q_l's scan and the child's alias.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
projectDml st (DmlLockingProbe parent occ _ pairIdent _ pairs parentKey share answers) e =
  case (statementOf st AsPlanned NoOffset e, adviceUnder (Subplan qs) e) of
=======
projectDml _ st (DmlLockingProbe parent occ _ pairIdent _ pairs parentKey share answers) pr =
  case (statementOf st AsPlanned NoOffset pr.entry, adviceUnder (Subplan qs) pr.entry) of
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
projectDml _ st (DmlLockingProbe parent occ _ pairIdent _ pairs parentKey share answers) pr =
  case (statementOf st AsPlanned NoOffset pr.entry, adviceUnder (Subplan qs) pr.entry) of
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
projectDml _ st (DmlLockingProbe parent occ _ pairIdent _ pairs parentKey share answers) pr =
  case (statementOf st AsPlanned NoOffset pr.entry, adviceUnder (Subplan qs) pr.entry) of
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
    -- each planned row's distinct values
    values : SelectStmt ar
    values = MkSelectStmt [] (BodySingle (MkSelectCore SelectDistinctAll (map (\(v, _) => SelectExpr (ECol r' v) (Labelled v)) pairs)
                                            [FromCte qs r'] NoWhere [] NoHaving))
               [] NoLimit NoOffset
    -- the parent rows at those values, locked in key order, answering their paired columns
    locked : Cte ar
    locked = MkLockCte ql (map (\(_, p) => SelectExpr (ECol g p) (Labelled p)) pairs) [FromSubquery NonLateral values qd, FromTable (Named parent) g]
               (whereHolds (conjAll1 (map (\(v, p) => EBinOp OpEq (ECol g p) (ECol qd v)) pairs)))
               (map (\k => MkOrderItem (ECol g k) SortAsc) parentKey) share g
    -- no locked parent row holds the planned row r's values
    unheld : Conjunct ar
    unheld = NotExistsIn (MkSelectStmt [] (BodySingle (MkSelectCore SelectAll (SelectExpr (ELit (LitInt 1)) DerivedLabel ::: [])
                            [FromCte ql l] (whereHolds (conjAll1 (map (\(v, p) => EBinOp OpEq (ECol l p) (ECol r v)) pairs))) [] NoHaving))
                          [] NoLimit NoOffset)
    answering : ProbeAnswers ip -> SelectCore ar
    answering (ArrivingRows key) =
      MkSelectCore SelectAll (map (\k => SelectExpr (ECol r k) (Labelled k)) key) [FromCte qs r] (WhereExpr (unheld ::: [])) [] NoHaving
    answering (ChildrenAt child _ _ _ cpairs key) =
      MkSelectCore SelectDistinctAll (map (\k => SelectExpr (ECol c k) (Labelled k)) key) [FromCte qs r, FromTable (Named child) c]
        (WhereExpr (Holds (conjAll1 (map (\(v, k) => EBinOp OpEq (ECol c k) (ECol r v)) cpairs)) ::: [unheld])) [] NoHaving
    lockAdvice : List AdviceItem
    lockAdvice =
      let dT = MkAdviceTarget qd (Subplan ql)
          gT = MkAdviceTarget g (Subplan ql) in
      [ JoinOrder (OrderRel dT ::: [OrderRel gT]), JoinMethodItem NestedLoopPlainTag (InnerRel gT)
      , IndexScanItem gT pairIdent, NoGatherItem dT, NoGatherItem gT ]
    answerAdvice : ProbeAnswers ip -> List AdviceItem
    answerAdvice (ArrivingRows _) =
      let rT = MkAdviceTarget r Outermost
          lT = MkAdviceTarget l Outermost in
      [ JoinOrder (OrderRel rT ::: [OrderRel lT]), JoinMethodItem HashJoinTag (InnerRel lT), NoGatherItem rT, NoGatherItem lT ]
    answerAdvice (ChildrenAt _ _ childIdent _ _ _) =
      let rT = MkAdviceTarget r Outermost
          lT = MkAdviceTarget l Outermost
          cT = MkAdviceTarget c Outermost in
      [ JoinOrder (OrderRel rT ::: [OrderRel lT, OrderRel cT]), JoinMethodItem HashJoinTag (InnerRel lT)
      , JoinMethodItem NestedLoopPlainTag (InnerRel cT), IndexScanItem cT childIdent
      , NoGatherItem rT, NoGatherItem lT, NoGatherItem cT ]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
projectDml st (DmlMaintainCall fn occ keys) e =
  case (statementOf st AsPlanned NoOffset e, adviceUnder (Subplan qs) e) of
=======
projectDml _ st (DmlMaintainCall fn occ keys) pr =
  case (statementOf st AsPlanned NoOffset pr.entry, adviceUnder (Subplan qs) pr.entry) of
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
    (Right src, Right srcAdvice) =>
      DmlProjected (BodySelect (MkSelectStmt [MkCte qs [] CteMaterialized (BodySelect src)]
                     (BodySingle (MkSelectCore SelectAll (SelectExpr (EFnCall (Installed fn) (map gathered (forget keys))) DerivedLabel ::: [])
=======
projectDml _ st (DmlMaintainCall fn occ keys whole) pr =
  case (statementOf st AsPlanned NoOffset pr.entry, adviceUnder (Subplan qs) pr.entry) of
    (Right src, Right srcAdvice) =>
      DmlProjected (BodySelect (MkSelectStmt [MkCte qs [] CteMaterialized (BodySelect src)]
                     (BodySingle (MkSelectCore SelectAll (SelectExpr (EFnCall (Installed fn) (map gathered (forget keys) ++ [EArray (TyBuiltin TInt4) (map (\g => ELit (LitInt (cast g))) whole)])) DerivedLabel ::: [])
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
projectDml _ st (DmlMaintainCall fn occ keys) pr =
  case (statementOf st AsPlanned NoOffset pr.entry, adviceUnder (Subplan qs) pr.entry) of
    (Right src, Right srcAdvice) =>
      DmlProjected (BodySelect (MkSelectStmt [MkCte qs [] CteMaterialized (BodySelect src)]
                     (BodySingle (MkSelectCore SelectAll (SelectExpr (EFnCall (Installed fn) (map gathered (forget keys))) DerivedLabel ::: [])
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

||| One probe of a load law's statement:
||| - a user table's rows, sought by the plan's index for the probe's demand (`sk`: the index the plan planned for it,
|||   its membership in the plan; `indexIdent` its name), filtered by `conj` (its bound key columns' equalities, then
|||   its residual conditions): the inner side of a plain nested loop, an index scan per outer row;
||| - a stage's rows of this transaction (an internals table read by its key index, led by the transaction), filtered by
|||   `conj`, holding probes of its own (`below`, over its rows and theirs, never over the outer rows): the inner side of
|||   a hash join, built once.
||| No table probe holds a probe below it, so no nested loop's inner side rebuilds a hash per outer row.
public export
data LawProbe : {0 s : CheckedSchema} -> (ip : IndexPlan s) -> Type where
  TableProbe : {0 d : SeekDemand s} -> LawAsk -> (table : QualIdent) -> (sk : PlannedSeek ip d) -> (indexIdent : QualIdent)
            -> (alias : SqlIdent) -> (conj : List (SqlExpr 0 NotNull)) -> LawProbe ip
  StageProbe : LawAsk -> (stage : ObjRef) -> (stageKey : QualIdent) -> (alias : SqlIdent) -> (conj : List (SqlExpr 0 NotNull))
            -> (below : List (LawProbe ip)) -> LawProbe ip

-- A probe's sublink: `[NOT] EXISTS (SELECT 1 FROM <rows> AS <alias> WHERE <conj> AND <below>)`.
mutual
  probeConjunct : LawProbe ip -> Conjunct 0
  probeConjunct (TableProbe k t _ _ a cs) = asked k (MkSelectStmt [] (BodySingle (oneOf (FromTable (Named t) a) (map Holds cs))) [] NoLimit NoOffset)
  probeConjunct (StageProbe k st _ a cs below) =
    asked k (MkSelectStmt [] (BodySingle (oneOf (FromTable st a) (map Holds cs ++ probeConjuncts below))) [] NoLimit NoOffset)

  probeConjuncts : List (LawProbe ip) -> List (Conjunct 0)
  probeConjuncts [] = []
  probeConjuncts (p :: ps) = probeConjunct p :: probeConjuncts ps

  asked : LawAsk -> SelectStmt 0 -> Conjunct 0
  asked Holding = ExistsIn
  asked Lacking = NotExistsIn

  oneOf : FromItem 0 -> List (Conjunct 0) -> SelectCore 0
  oneOf from cs = MkSelectCore SelectAll (SelectExpr (ELit (LitInt 1)) DerivedLabel ::: []) [from]
                    (case cs of { [] => NoWhere; (c :: rest) => WhereExpr (c ::: rest) }) [] NoHaving

-- Every relation a probe and the probes below it read, in join order.
mutual
  probeAliases : LawProbe ip -> List1 SqlIdent
  probeAliases (TableProbe _ _ _ _ a _) = a ::: []
  probeAliases (StageProbe _ _ _ a _ below) = a ::: belowAliases below

  belowAliases : List (LawProbe ip) -> List SqlIdent
  belowAliases [] = []
  belowAliases (p :: ps) = forget (probeAliases p) ++ belowAliases ps

-- A probe's advice: its place in the join order (a sub-join of it and its probes), its join method (a nested loop
-- over its table's index, or a hash join of its stage's sub-join), its scans, each by its index, and no gather.
mutual
  orderItem : LawProbe ip -> JoinOrderItem
  orderItem (TableProbe _ _ _ _ a _) = OrderRel (MkAdviceTarget a Outermost)
  orderItem (StageProbe _ _ _ a _ []) = OrderRel (MkAdviceTarget a Outermost)
  orderItem (StageProbe _ _ _ a _ (b :: bs)) = OrderFixed (OrderRel (MkAdviceTarget a Outermost) ::: orderItems (b :: bs))

  orderItems : List (LawProbe ip) -> List JoinOrderItem
  orderItems [] = []
  orderItems (p :: ps) = orderItem p :: orderItems ps

  probeAdvice : LawProbe ip -> List AdviceItem
  probeAdvice (TableProbe _ _ _ ident a _) =
    let t = MkAdviceTarget a Outermost in [JoinMethodItem NestedLoopPlainTag (InnerRel t), IndexScanItem t ident, NoGatherItem t]
  probeAdvice p@(StageProbe _ _ key a _ below) =
    let t = MkAdviceTarget a Outermost
        inner = case below of
          [] => InnerRel t
          (_ :: _) => InnerSet (map (\x => MkAdviceTarget x Outermost) (probeAliases p)) in
    [JoinMethodItem HashJoinTag inner, IndexScanItem t key, NoGatherItem t] ++ probesAdvice below

  probesAdvice : List (LawProbe ip) -> List AdviceItem
  probesAdvice [] = []
  probesAdvice (p :: ps) = probeAdvice p ++ probesAdvice ps

||| A load law's statement and its complete advice, printed from one value: `SELECT <items> FROM <stage> AS <alias>
||| WHERE <keeps> AND <each probe's sublink>`, the judged staged rows read by the stage's key index and each probe the
||| next relation of the join order, its method and scans as the probe states them (LawProbe), so a table probe's index
||| is the plan's for its demand and a missed index is the planner's internal error, never a plan PostgreSQL picks.
export
projectLawCore : List1 (SelectItem 0) -> (stage : ObjRef) -> (stageKey : QualIdent) -> (alias : SqlIdent) -> (keeps : List (SqlExpr 0 NotNull))
              -> List (LawProbe ip) -> PrintedSelect 0
projectLawCore items stage key alias keeps probes =
  let x = MkAdviceTarget alias Outermost
      conj = map Holds keeps ++ probeConjuncts probes
      stmt = MkSelectStmt [] (BodySingle (MkSelectCore SelectAll items [FromTable stage alias]
                                            (case conj of { [] => NoWhere; (c :: cs) => WhereExpr (c ::: cs) }) [] NoHaving))
               [] NoLimit NoOffset
      order = case probes of
        [] => []
        (p :: ps) => [JoinOrder (OrderRel x ::: orderItems (p :: ps))]
      items' = order ++ [IndexScanItem x key, NoGatherItem x] ++ probesAdvice probes in
  MkPrintedSelect stmt (MkAdvice items') FromItsPlan
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
