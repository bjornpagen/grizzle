||| Deadlock freedom: the order in which write functions take the row locks no held lock serializes.
|||
||| Architecture section 2.14. A call takes every advisory lock in one statement, before any row lock, in ascending
||| lock id, each id once in its strongest mode (`AxLockStatementOrder`): a call waiting for an advisory lock holds
||| only advisory locks of lower id, so no wait cycle passes through an advisory wait, whatever the ranks and
||| whatever two groups' ids collide. A wait cycle of row locks needs two calls whose row locks conflict and that no
||| held lock serializes (exposed row locks). If the relations of the exposed row locks can be ranked so that each
||| program takes them in strictly ascending rank, and the rows of one relation in one statement in key order,
||| every wait cycle would ascend strictly around itself: none exists. A statement that interleaves the rows of two
||| accesses (a foreign key's check per inserted row) relates their relations both ways; a wait in a secondary
||| unique index is ordered by no group's lock and by no key order but its own.
module Grizzle.Analysis.RowOrder

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Analysis.Catalogue
import Grizzle.Analysis.SummaryGraph

%default total

||| PostgreSQL's row lock modes, and an insert's wait on a concurrent insert or update of the same key.
data RowMode : Type where
  KeyShareRow : RowMode
  ShareRow : RowMode
  NoKeyUpdateRow : RowMode
  UpdateRow : RowMode
  InsertKeyRow : RowMode

data RowLock : Type where
  NoRowLock : RowLock
  TakesRows : RowMode -> RowOrder -> RowLock

rowLockOf : AccessOp -> RowLock
rowLockOf (KeySel _) = NoRowLock
rowLockOf (PredSel _ _) = NoRowLock
rowLockOf (Ins o _) = TakesRows InsertKeyRow o
rowLockOf (KeyUpd o NonKeyColumns _ _) = TakesRows NoKeyUpdateRow o
rowLockOf (KeyUpd o GroupKeyColumns _ _) = TakesRows UpdateRow o
rowLockOf (KeyUpd o KeyColumns _ _) = TakesRows UpdateRow o
rowLockOf (PredUpd o NonKeyColumns _ _ _) = TakesRows NoKeyUpdateRow o
rowLockOf (PredUpd o GroupKeyColumns _ _ _) = TakesRows UpdateRow o
rowLockOf (PredUpd o KeyColumns _ _ _) = TakesRows UpdateRow o
rowLockOf (KeyDel o) = TakesRows UpdateRow o
rowLockOf (PredDel o _) = TakesRows UpdateRow o
rowLockOf (KeyLock o ForKeyShare _) = TakesRows KeyShareRow o
rowLockOf (KeyLock o ForShare _) = TakesRows ShareRow o
rowLockOf (PredLock o ForKeyShare _) = TakesRows KeyShareRow o
rowLockOf (PredLock o ForShare _) = TakesRows ShareRow o

||| PostgreSQL's row lock conflict table (section 13.3.2), with an insert waiting on any uncommitted version of
||| its key (a concurrent insert, update or delete of it).
rowConflict : RowMode -> RowMode -> Bool
rowConflict UpdateRow _ = True
rowConflict _ UpdateRow = True
rowConflict KeyShareRow _ = False
rowConflict _ KeyShareRow = False
rowConflict ShareRow ShareRow = False
rowConflict ShareRow InsertKeyRow = False
rowConflict InsertKeyRow ShareRow = False
rowConflict _ _ = True

rowLockMode : Effect -> Lookup (RowMode, RowOrder)
rowLockMode e = case rowLockOf e.access.op of
  NoRowLock => Missing
  TakesRows m o => Found (m, o)

||| Whether an access waits in a cross-group secondary unique index: an insert entering a secondary unique/exclusion
||| index that does not cover the relation's declared lock group's lead, or an update writing a column of one. Such a
||| wait can cross lock-group keys, so only the relation's own lock serializes it, and its index order is not the
||| order the statement takes rows in.
export
entersSecondaryUnique : AccessOp -> Bool
entersSecondaryUnique (Ins _ WithSecondaryUnique) = True
entersSecondaryUnique (KeyUpd _ KeyColumns _ _) = True
entersSecondaryUnique (PredUpd _ KeyColumns _ _ _) = True
entersSecondaryUnique (Ins _ GroupScopedUnique) = False
entersSecondaryUnique (Ins _ KeySlotOnly) = False
entersSecondaryUnique (KeyUpd _ GroupKeyColumns _ _) = False
entersSecondaryUnique (KeyUpd _ NonKeyColumns _ _) = False
entersSecondaryUnique (PredUpd _ GroupKeyColumns _ _ _) = False
entersSecondaryUnique (PredUpd _ NonKeyColumns _ _ _) = False
entersSecondaryUnique (KeySel _) = False
entersSecondaryUnique (PredSel _ _) = False
entersSecondaryUnique (KeyDel _) = False
entersSecondaryUnique (PredDel _ _) = False
entersSecondaryUnique (KeyLock _ _ _) = False
entersSecondaryUnique (PredLock _ _ _) = False

||| Whether an access waits in a secondary unique/exclusion index whose equality columns all include the relation's
||| declared lock group's lead: two calls holding different keys of the declared lock group (or its grain) can never
||| collide in the index, so the declared lock group serializes it, though an unlocked multi-row statement can still
||| deadlock within a single group key because the secondary index order differs from primary-key order.
export
entersGroupScopedUnique : AccessOp -> Bool
entersGroupScopedUnique (Ins _ GroupScopedUnique) = True
entersGroupScopedUnique (KeyUpd _ GroupKeyColumns _ _) = True
entersGroupScopedUnique (PredUpd _ GroupKeyColumns _ _ _) = True
entersGroupScopedUnique _ = False

takesRows : AccessOp -> Bool
takesRows op = case rowLockOf op of
  NoRowLock => False
  TakesRows _ _ => True

rowModeOf : AccessOp -> Lookup RowMode
rowModeOf op = case rowLockOf op of
  NoRowLock => Missing
  TakesRows m _ => Found m

||| An insert waits on its key's index entry (`_bt_check_unique`), whatever lock group its row joins: a group
||| serializes that wait only if its key leads the relation's key (a declared group); a constraint's key group
||| does not (two inserts of one key under two foreign keys take two lock ids and still wait on each other).
keyWaitServes : (insertWait : Bool) -> Serializer -> Bool
keyWaitServes False _ = True
keyWaitServes True (ByGroup (Declared _) _ _) = True
keyWaitServes True (ByGroup (ConstraintKey _) _ _) = False
-- a grain is a projection of a group's key, which leads the relation's: two inserts of one key share its grain value
keyWaitServes True (ByGroup (GrainOf _ _) _ _) = True
-- a stored derived relation's key IS its primary key: two inserts of one key share its StoredKey lock
keyWaitServes True (ByGroup (StoredKey _) _ _) = True
keyWaitServes True (ByRelation _) = True

inserts : RowMode -> Bool
inserts InsertKeyRow = True
inserts _ = False

||| Whether an access writes a tuple version (`xmin` / non-lock-only `xmax`): pure locking reads (`KeyLock`, `PredLock`)
||| set `HEAP_XMAX_IS_LOCKED_ONLY`, so PostgreSQL's `HeapTupleSatisfiesDirty` never makes a cross-group secondary unique
||| (`_bt_check_unique`) or exclusion check wait on them.
modifiesTuple : AccessOp -> Bool
modifiesTuple (Ins _ _) = True
modifiesTuple (KeyUpd _ _ _ _) = True
modifiesTuple (PredUpd _ _ _ _ _) = True
modifiesTuple (KeyDel _) = True
modifiesTuple (PredDel _ _) = True
modifiesTuple _ = False

||| A directed wait link between two row-locking classes of one relation: a member of `fromClass` (the waiter) can wait
||| on a lock held by a member of `toClass` (the holder), with the serializers that prevent that wait.
|||
||| Cross-group secondary unique/exclusion waits occur when `fromClass` `entersSecondaryUnique` AND `toClass`
||| `modifiesTuple`, and are serialized only by the whole-relation lock. Every other wait is on a heap tuple, primary
||| key, or group-scoped unique index: because a declared lock group's lead columns are an immutable prefix of the
||| primary key, two calls on disjoint group keys touch disjoint tuples and disjoint PK/group-scoped index slots, so the
||| declared lock group (or its grain or stored key) serializes it even when the holder also enters a secondary unique.
public export
record RowLink where
  constructor MkRowLink
  fromClass : Nat
  toClass : Nat
  rowSerializers : List SerializerAt

rowLinkOf : AccessClass -> AccessClass -> List RowLink
rowLinkOf c d = case (rowModeOf c.sample.op, rowModeOf d.sample.op) of
  (Found mc, Found md) =>
    if andB (entersSecondaryUnique c.sample.op) (modifiesTuple d.sample.op)
      then [MkRowLink c.classId d.classId (serializerOfLocks c d (RelationLock c.sample.rel) (RelationLock d.sample.rel))]
      else if not (rowConflict mc md) then []
      else
        let needsDeclared = orB (orB (inserts mc) (inserts md))
                                (orB (orB (entersGroupScopedUnique c.sample.op) (entersGroupScopedUnique d.sample.op))
                                     (orB (entersSecondaryUnique c.sample.op) (entersSecondaryUnique d.sample.op)))
            ss = concatMap (\s => let (tc, td) = serializerTargets s in serializerOfLocks c d tc td)
                   (filter (keyWaitServes needsDeclared) (neToList (serializersOf c.sample d.sample)))
         in [MkRowLink c.classId d.classId ss]
  _ => []

||| Every program's effects, the row-locking classes by relation, and the row links between them. O(A) members
||| and a link per pair of conflicting classes of a relation, bounded by the schema's shapes.
export
record RowLockers where
  constructor MkRowLockers
  programs : List EffectSet
  byRel : TotalMap RelRef (List AccessClass)
  rowClasses : List AccessClass
  rowLinks : List RowLink

export
rowLockers : SummaryGraph -> RowLockers
rowLockers g =
  let cs = filter (\c => takesRows c.sample.op) g.classes
      byRel = foldl (\m, c => insertWithMap (++) c.sample.rel [c] m) emptyMap cs
      ls = concatMap (\(_, xs) => [ l | c <- xs, d <- xs, l <- rowLinkOf c d ]) (mapToList byRel)
   in MkRowLockers g.effectSets byRel cs ls

||| Every row link.
export
rowLinksOf : RowLockers -> List RowLink
rowLinksOf rl = rl.rowLinks

||| The row-locking classes of one relation.
export
lockersOf : RowLockers -> RelRef -> List AccessClass
lockersOf rl r = entriesAt r rl.byRel

||| How many relations have a row-locking access (the bound on serializing rounds).
export
lockedRelationCount : RowLockers -> Nat
lockedRelationCount rl = length (mapToList rl.byRel)

||| The exposed row-lock roles under held locks, by (program, statement, index in statement):
||| - `canWait`: accesses that can block waiting on some unserialized conflicting holder;
||| - `canBlock`: accesses that some unserialized conflicting waiter can block on while held.
||| O(A log A + L) for L subclass pairs.
record ExposedSets where
  constructor MkExposedSets
  canWait : TotalMap (Nat, Nat, Nat) ()
  canBlock : TotalMap (Nat, Nat, Nat) ()

exposedSets : RowLockers -> Holdings -> ExposedSets
exposedSets rl h =
  let subs = foldl (\m, c => insertMap c.classId (subStatuses c) m) emptyMap rl.rowClasses
   in foldl (markLink subs) (MkExposedSets emptyMap emptyMap) rl.rowLinks
  where
    subStatuses : AccessClass -> List (List TargetMode, List (Nat, Effect))
    subStatuses c = mapToList (foldl (\m, (p, e) => insertWithMap (++) (statusOf h p c) [(p, e)] m) emptyMap c.members)

    markAll : List (Nat, Effect) -> TotalMap (Nat, Nat, Nat) () -> TotalMap (Nat, Nat, Nat) ()
    markAll ms m = foldl (\acc, (p, e) => insertMap (p, e.pos, e.sub) () acc) m ms

    markLink : TotalMap Nat (List (List TargetMode, List (Nat, Effect))) -> ExposedSets -> RowLink -> ExposedSets
    markLink subs st l =
      let froms = entriesAt l.fromClass subs
          tos = entriesAt l.toClass subs
          wait' = foldl (\acc, (sa, ma) =>
                    if any (\(sb, _) => not (linkSerialized sa sb l.rowSerializers)) tos then markAll ma acc else acc)
                  st.canWait froms
          block' = foldl (\acc, (sb, mb) =>
                     if any (\(sa, _) => not (linkSerialized sa sb l.rowSerializers)) froms then markAll mb acc else acc)
                   st.canBlock tos
       in MkExposedSets wait' block'

||| Whether an access locks several rows in an order the ranking cannot rely on: in scan order, or in a secondary
||| unique index whose order is not the statement's.
unordered : Effect -> Bool
unordered e = case rowLockMode e of
  Found (_, ScanOrder) => True
  Found (_, KeyOrder) => orB (entersSecondaryUnique e.access.op) (entersGroupScopedUnique e.access.op)
  Found (_, OneRow) => False
  Missing => False

||| Whether an access locks several rows (one statement then interleaves them with its other accesses' rows, a
||| foreign key's check per inserted row among them).
manyRows : Effect -> Bool
manyRows e = case rowLockMode e of
  Found (_, OneRow) => False
  Found (_, _) => True
  Missing => False

||| The directed precedence edges one program requires: `(h.rel, w.rel)` for every holder `h` (`canBlock`) that can be
||| held when a waiter `w` (`canWait`) blocks — either `h` is in an earlier statement, or in the same statement before
||| `w` (or in either order when either locks many rows), or `h == w` and `unordered h` (self-loop).
precedenceForProgram : ExposedSets -> EffectSet -> List (RelRef, RelRef)
precedenceForProgram sets es =
  let tagged = map (\e => (e, memberMap (es.program, e.pos, e.sub) sets.canWait, memberMap (es.program, e.pos, e.sub) sets.canBlock)) es.effects
      relevant = filter (\(_, w, b) => orB w b) tagged
   in walk emptyMap (groupByPos relevant)
  where
    groupByPos : List (Effect, Bool, Bool) -> List (List (Effect, Bool, Bool))
    groupByPos [] = []
    groupByPos (x :: xs) = go (fst x).pos [x] xs
      where
        go : Nat -> List (Effect, Bool, Bool) -> List (Effect, Bool, Bool) -> List (List (Effect, Bool, Bool))
        go _ acc [] = [reverse acc]
        go p acc (y :: ys) =
          if (fst y).pos == p
            then go p (y :: acc) ys
            else reverse acc :: go (fst y).pos [y] ys

    stmtEdges : List RelRef -> List (Effect, Bool, Bool) -> List (RelRef, RelRef)
    stmtEdges heldPrev grp =
      let waits = filter (\(_, w, _) => w) grp
          blocks = filter (\(_, _, b) => b) grp
          fromPrev = [ (r, w.access.rel) | (w, _, _) <- waits, r <- heldPrev ]
          within = concatMap (\(w, _, _) =>
                     concatMap (\(h, _, _) =>
                       if h.sub == w.sub
                         then if unordered h then [(h.access.rel, h.access.rel)] else []
                         else if orB (h.sub < w.sub) (orB (manyRows h) (manyRows w))
                                then [(h.access.rel, w.access.rel)]
                                else []) blocks) waits
       in fromPrev ++ within

    walk : TotalMap RelRef () -> List (List (Effect, Bool, Bool)) -> List (RelRef, RelRef)
    walk _ [] = []
    walk held (grp :: rest) =
      let edges = stmtEdges (mapKeys held) grp
          held' = foldl (\m, (e, _, b) => if b then insertMap e.access.rel () m else m) held grp
       in edges ++ walk held' rest

precedenceFrom : RowLockers -> ExposedSets -> List (RelRef, RelRef)
precedenceFrom rl sets = concatMap (precedenceForProgram sets) rl.programs

||| The relation order every program's exposed row locks need, under the held locks.
export
precedence : RowLockers -> Holdings -> List (RelRef, RelRef)
precedence rl h = precedenceFrom rl (exposedSets rl h)

||| The relations of a cyclic component of the precedence graph, if any.
export
precedenceCycle : List (RelRef, RelRef) -> Lookup (NonEmpty RelRef)
precedenceCycle edges =
  let g = graphFromEdges [] edges
   in firstFound cyclic (scc g)
  where
    cyclic : Component RelRef -> Lookup (NonEmpty RelRef)
    cyclic (CyclicComponent ne) = Found ne
    cyclic (Acyclic _) = Missing

||| The relations of the exposed row locks ranked by a topological order of the precedence graph, or none where
||| the precedence graph has a cycle (no order ranks it).
public export
data RowRanking : Type where
  RanksRows : (ranks : List RelRef) -> RowRanking
  RowsCycle : RowRanking

export
rowRanksOf : List (RelRef, RelRef) -> RowRanking
rowRanksOf edges = case topoSort (graphFromEdges [] edges) of
  Ordered rs => RanksRows rs
  Cyclic _ => RowsCycle

||| Whether the precedence graph ranks.
export
ranks : RowRanking -> Bool
ranks (RanksRows _) = True
ranks RowsCycle = False

