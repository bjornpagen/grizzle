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
rowLockOf (KeyUpd o (KeyableUniqueColumns _) _ _) = TakesRows UpdateRow o
rowLockOf (KeyUpd o KeyColumns _ _) = TakesRows UpdateRow o
rowLockOf (PredUpd o NonKeyColumns _ _ _) = TakesRows NoKeyUpdateRow o
rowLockOf (PredUpd o GroupKeyColumns _ _ _) = TakesRows UpdateRow o
rowLockOf (PredUpd o (KeyableUniqueColumns _) _ _ _) = TakesRows UpdateRow o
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
entersSecondaryUnique (Ins _ (KeyableSecondaryUnique _)) = True
entersSecondaryUnique (KeyUpd _ KeyColumns _ _) = True
entersSecondaryUnique (KeyUpd _ (KeyableUniqueColumns _) _ _) = True
entersSecondaryUnique (PredUpd _ KeyColumns _ _ _) = True
entersSecondaryUnique (PredUpd _ (KeyableUniqueColumns _) _ _ _) = True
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

||| If `op` enters only plain-column cross-group secondary unique indexes, return all of their constraint refs.
export
keyableUniqueRefs : AccessOp -> Lookup (NonEmpty ConstraintRef)
keyableUniqueRefs (Ins _ (KeyableSecondaryUnique refs)) = Found refs
keyableUniqueRefs (KeyUpd _ (KeyableUniqueColumns refs) _ _) = Found refs
keyableUniqueRefs (PredUpd _ (KeyableUniqueColumns refs) _ _ _) = Found refs
keyableUniqueRefs _ = Missing

||| Whether an access enters an unkeyable cross-group secondary/overlap unique index (requiring `RelationLock`).
export
entersUnkeyableSecondary : AccessOp -> Bool
entersUnkeyableSecondary (Ins _ WithSecondaryUnique) = True
entersUnkeyableSecondary (KeyUpd _ KeyColumns _ _) = True
entersUnkeyableSecondary (PredUpd _ KeyColumns _ _ _) = True
entersUnkeyableSecondary _ = False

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
keyWaitServes False (ByTargetSets _ _) = False
keyWaitServes False _ = True
keyWaitServes True (ByGroup (Declared _) _ _) = True
keyWaitServes True (ByGroup (ConstraintKey _) _ _) = False
-- a grain is a projection of a group's key, which leads the relation's: two inserts of one key share its grain value
keyWaitServes True (ByGroup (GrainOf _ _) _ _) = True
-- a stored derived relation's key IS its primary key: two inserts of one key share its StoredKey lock
keyWaitServes True (ByGroup (StoredKey _) _ _) = True
keyWaitServes True (ByGroup (UniqueKey _) _ _) = False
keyWaitServes True (ByGroup (UniqueExisting _ _ _) _ _) = False
keyWaitServes True (ByTargetSets _ _) = False
keyWaitServes True (ByRelation _) = True

inserts : RowMode -> Bool
inserts InsertKeyRow = True
inserts _ = False

||| Whether an access writes a tuple version (`xmin` / non-lock-only `xmax`): pure locking reads (`KeyLock`, `PredLock`)
||| set `HEAP_XMAX_IS_LOCKED_ONLY`, so PostgreSQL's `HeapTupleSatisfiesDirty` never makes a cross-group secondary unique
||| (`_bt_check_unique`) or exclusion check wait on them.
export
modifiesTuple : AccessOp -> Bool
modifiesTuple (Ins _ _) = True
modifiesTuple (KeyUpd _ _ _ _) = True
modifiesTuple (PredUpd _ _ _ _ _) = True
modifiesTuple (KeyDel _) = True
modifiesTuple (PredDel _ _) = True
modifiesTuple _ = False

-- The Tier-2 lock targets an access `a` must hold to cover every value of cross-group secondary unique `u` it touches:
-- - `Ins`: `UniqueKey u` (the newly inserted key value);
-- - `KeyUpd`/`PredUpd` touching `u`: BOTH `UniqueKey u` (new value) AND `UniqueExisting u rel g` (old value, plus `Declared g`);
-- - `KeyUpd(NonKeyColumns/GroupKeyColumns/other unique)` / `KeyDel` / `PredDel`: `UniqueExisting u rel g` (old value, plus `Declared g`).
uniqueTargetsFor : Access -> ConstraintRef -> Lookup (List LockTarget)
uniqueTargetsFor a u =
  let newT = mapLookup (\b => GroupAt b.bindGroup b.bindKey) (findFirst (\b => b.bindGroup == UniqueKey u) a.binds)
      existPair = firstFound (\b => case b.bindGroup of
                    UniqueExisting u' _ g =>
                      if u' == u && any (\d => andB (d.bindGroup == Declared g) (d.bindKey == b.bindKey)) a.binds
                        then Found [GroupAt (Declared g) b.bindKey, GroupAt b.bindGroup b.bindKey]
                        else Missing
                    _ => Missing) a.binds
      mutatesU = case a.op of
        KeyUpd _ (KeyableUniqueColumns refs) _ _ => elem u (neToList refs)
        KeyUpd _ KeyColumns _ _ => True
        PredUpd _ (KeyableUniqueColumns refs) _ _ _ => elem u (neToList refs)
        PredUpd _ KeyColumns _ _ _ => True
        _ => False
   in case a.op of
        Ins _ _ => mapLookup (\t => [t]) newT
        KeyUpd _ _ _ _ =>
          if mutatesU
            then case (newT, existPair) of
              (Found nt, Found ep) => Found (nt :: ep)
              _ => Missing
            else existPair
        PredUpd _ _ _ _ _ =>
          if mutatesU
            then case (newT, existPair) of
              (Found nt, Found ep) => Found (nt :: ep)
              _ => Missing
            else existPair
        KeyDel _ => existPair
        PredDel _ _ => existPair
        _ => Missing

export
allUniqueTargetsFor : Access -> List ConstraintRef -> Lookup (List LockTarget)
allUniqueTargetsFor _ [] = Found []
allUniqueTargetsFor a (u :: us) = case (uniqueTargetsFor a u, allUniqueTargetsFor a us) of
  (Found ts, Found more) => Found (ts ++ more)
  _ => Missing

dedupTargets : List LockTarget -> List LockTarget
dedupTargets = go []
  where
    go : List LockTarget -> List LockTarget -> List LockTarget
    go acc [] = reverse acc
    go acc (x :: xs) = if elem x acc then go acc xs else go (x :: acc) xs

||| A directed wait link between two row-locking classes of one relation: a member of `fromClass` (the waiter) can wait
||| on a lock held by a member of `toClass` (the holder), with the serializers that prevent that wait.
|||
||| Cross-group secondary unique/exclusion waits occur when `fromClass` `entersSecondaryUnique` AND `toClass`
||| `modifiesTuple`. For plain-column cross-group unique indexes (`KeyableSecondaryUnique` / `KeyableUniqueColumns`),
||| the wait is serialized EITHER by the whole-relation lock OR by the conjunction of a shared PK-leading lock group
||| (`Declared`/`GrainOf`/`StoredKey`) AND Tier-2 `UniqueKey`/`UniqueExisting` locks covering every unique index `c`
||| enters (locking both old and new values on mutating updates/puts, and existing values on non-key updates/deletes).
||| Every unkeyable secondary/exclusion wait is serialized only by `RelationLock`.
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
      then
        let wholeS = serializerOfLocks c d (RelationLock c.sample.rel) (RelationLock d.sample.rel)
            keyedS = case keyableUniqueRefs c.sample.op of
              Missing => []
              Found refs => case (allUniqueTargetsFor c.sample (neToList refs), allUniqueTargetsFor d.sample (neToList refs)) of
                (Found uc, Found ud) =>
                  let declPairs = concatMap (\s => case s of
                                    ByGroup g kc kd => if keyWaitServes True s then [(GroupAt g kc, GroupAt g kd)] else []
                                    _ => []) (neToList (serializersOf c.sample d.sample)) in
                  concatMap (\(dc, dd) =>
                    serializerOfLockSets c d
                      (MkNonEmpty dc (dedupTargets (filter (/= dc) uc)))
                      (MkNonEmpty dd (dedupTargets (filter (/= dd) ud)))) declPairs
                _ => []
         in [MkRowLink c.classId d.classId (keyedS ++ wholeS)]
      else if not (rowConflict mc md) then []
      else
        let needsDeclared = orB (orB (inserts mc) (inserts md))
                                (orB (orB (entersGroupScopedUnique c.sample.op) (entersGroupScopedUnique d.sample.op))
                                     (orB (entersSecondaryUnique c.sample.op) (entersSecondaryUnique d.sample.op)))
            ss = concatMap (\s => let (fs, ts) = serializerLockSets s in serializerOfLockSets c d fs ts)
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
  let excl = foldl (\m, (_, xs) =>
               foldl (\acc, x => case (x.heldMode, x.target) of
                 (ExclusiveLock, RelationLock r) => insertMap r () acc
                 _ => acc) m xs) emptyMap (mapToList h.held)
      wholes = if mapSize excl == 0 then emptyMap
               else foldl (\m, (p, _) =>
                 let ws = filter (\(r, _) => memberMap r excl) (wholeHeldOf h p) in
                 if isNil ws then m else insertMap p ws m) emptyMap (mapToList h.held)
      relWholes : TotalMap RelRef (TotalMap RelRef ())
      relWholes = if mapSize wholes == 0 then emptyMap
                  else mapValues (\cs =>
                         let ps = mapKeys (foldl (\m, c =>
                                    if isAfterLockPoint c.lockable
                                      then foldl (\acc, (p, _) => insertMap p () acc) m c.members
                                      else m) emptyMap cs) in
                         foldl (\acc, p => foldl (\a, (r, md) => case md of { ExclusiveLock => insertMap r () a; SharedLock => a })
                                                 acc (entriesAt p wholes)) emptyMap ps) rl.byRel
      subs = foldl (\m, c => insertMap c.classId (subStatuses wholes relWholes c) m) emptyMap rl.rowClasses
   in foldl (markLink subs) (MkExposedSets emptyMap emptyMap) rl.rowLinks
  where
    subStatuses : TotalMap Nat (List (RelRef, LockMode)) -> TotalMap RelRef (TotalMap RelRef ()) -> AccessClass -> List ((List TargetMode, List (RelRef, LockMode)), List (Nat, Effect))
    subStatuses wholes relWholes c =
      let canGlobal = isAfterLockPoint c.lockable
          relSet = case lookupMap c.sample.rel relWholes of { Found m => m; Missing => emptyMap }
          hasRel = mapSize relSet > 0
          keyFor : Nat -> (List TargetMode, List (RelRef, LockMode))
          keyFor p = (statusOf h p c, if andB canGlobal hasRel then filter (\(r, _) => memberMap r relSet) (entriesAt p wholes) else [])
       in mapToList (foldl (\m, (p, e) => insertWithMap (++) (keyFor p) [(p, e)] m) emptyMap c.members)

    markAll : List (Nat, Effect) -> TotalMap (Nat, Nat, Nat) () -> TotalMap (Nat, Nat, Nat) ()
    markAll ms m = foldl (\acc, (p, e) => insertMap (p, e.pos, e.sub) () acc) m ms

    markLink : TotalMap Nat (List ((List TargetMode, List (RelRef, LockMode)), List (Nat, Effect))) -> ExposedSets -> RowLink -> ExposedSets
    markLink subs st l =
      let froms = entriesAt l.fromClass subs
          tos = entriesAt l.toClass subs
          ser : (List TargetMode, List (RelRef, LockMode)) -> (List TargetMode, List (RelRef, LockMode)) -> Bool
          ser (sa, wa) (sb, wb) = orB (linkSerialized sa sb l.rowSerializers) (globalSerializedFor l.rowSerializers wa wb)
          wait' = foldl (\acc, (sa, ma) =>
                    if any (\(sb, _) => not (ser sa sb)) tos then markAll ma acc else acc)
                  st.canWait froms
          block' = foldl (\acc, (sb, mb) =>
                     if any (\(sa, _) => not (ser sa sb)) froms then markAll mb acc else acc)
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

