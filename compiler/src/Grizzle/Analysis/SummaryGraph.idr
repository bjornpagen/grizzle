||| The summary graph of the catalogue under a set of held locks.
|||
||| Architecture section 2.14; Vandevoort, Ketsman, Koch and Neven, "Detecting Robustness against MVRC for
||| Transaction Programs with Predicate Reads" (EDBT 2023; arXiv 2302.08789), sections 4 and 6. PostgreSQL's
||| READ COMMITTED is multiversion READ COMMITTED: a snapshot per statement, and EvalPlanQual re-reading the latest
||| version of a row a write waited for. Under it only rw-antidependencies can point against commit order (Lemma
||| 4.1): they are the counterflow edges. A schedule is not conflict serializable only if its serialization
||| graph has a cycle with a non-counterflow edge and an adjacent-counterflow or ordered-counterflow pair
||| (Theorem 4.2); the summary graph over-approximates every schedule's dependencies (Condition 6.2, Algorithm 1),
||| so a catalogue whose summary graph has no such cycle is robust (Theorem 6.4).
|||
||| grizzle adds one refinement, proved here (and used by `Grizzle.Analysis.Cycles`). Give each transaction a time: a write function its commit, a
||| single-snapshot read its snapshot. Every edge into a read is a wr-dependency on a transaction committed before
||| the read's snapshot; every edge out of it is an rw-antidependency on a write not yet committed at that
||| snapshot; an edge between two write functions moves forward in time unless it is counterflow. So the only
||| edges that move a cycle backward in time are counterflow edges between two write functions, and every cycle
||| of a schedule has one. A cycle is therefore dangerous only if it also holds such an edge, and every such edge
||| can be removed by a lock both write functions take: a read never needs a lock.
|||
|||
||| Edges never join single accesses: accesses alike in everything the graph reads form one class, and links
||| join classes (`ClassLink`), so the graph is the accesses plus the classes' pairs, not the square of a relation's
||| accesses.
module Grizzle.Analysis.SummaryGraph

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Analysis.Catalogue
import Grizzle.Analysis.Confluence
import Grizzle.Json

%default total

-- ===========================================================================================================
-- Statement types and the dependency tables (EDBT 2023, Table 1 and Figure 5)
-- ===========================================================================================================

||| EDBT 2023's seven statement types. A locking read is the read promotion of PVLDB 2021: an update of what it
||| reads.
public export
data StmtType : Type where
  TIns : StmtType
  TKeySel : StmtType
  TPredSel : StmtType
  TKeyUpd : StmtType
  TPredUpd : StmtType
  TKeyDel : StmtType
  TPredDel : StmtType

export
stmtType : AccessOp -> StmtType
stmtType (KeySel _) = TKeySel
stmtType (PredSel _ _) = TPredSel
stmtType (Ins _ _) = TIns
stmtType (KeyUpd _ _ _ _) = TKeyUpd
stmtType (PredUpd _ _ _ _ _) = TPredUpd
stmtType (KeyDel _) = TKeyDel
stmtType (PredDel _ _) = TPredDel
stmtType (KeyLock _ _ _) = TKeyUpd
stmtType (PredLock _ _ _) = TPredUpd

||| The statement types whose edge into a program makes any counterflow edge out of it an ordered-counterflow
||| pair (Theorem 6.4: key sel, pred sel, pred upd, pred del; a read the edge's source made before the target's
||| write).
readType : StmtType -> Bool
readType TKeySel = True
readType TPredSel = True
readType TPredUpd = True
readType TPredDel = True
readType TIns = False
readType TKeyUpd = False
readType TKeyDel = False

||| A write set the figure requires non-empty (an update's, a locking read's promoted one), every attribute where
||| the catalogue gives none: an empty set would silently drop every edge of the write.
nonEmptyOrAll : Attrs -> Attrs
nonEmptyOrAll a = if attrsEmpty a then allAttrs else a

||| Whether an access's statement type makes an edge out of it an ordered pair's in-edge (`readType`).
export
readTypeOf : AccessOp -> Bool
readTypeOf op = readType (stmtType op)

||| Whether a locking read's mode blocks a write (PostgreSQL's row lock matrix): `FOR KEY SHARE` lets an update
||| that changes no key column through (`FOR NO KEY UPDATE`); every mode blocks a delete and a key update, and
||| every other mode blocks every update. Read-only accesses (`KeySel`, `PredSel`, `KeyLock`, `PredLock`) never write
||| any tuple version and never conflict with a locking read, and inserts never wait on an existing row's share lock.
blocks : LockingRead -> AccessOp -> Bool
blocks _ (KeySel _) = False
blocks _ (PredSel _ _) = False
blocks _ (KeyLock _ _ _) = False
blocks _ (PredLock _ _ _) = False
blocks _ (Ins _ _) = False
blocks ForKeyShare (KeyUpd _ NonKeyColumns _ _) = False
blocks ForKeyShare (PredUpd _ NonKeyColumns _ _ _) = False
blocks _ _ = True

||| An access as another access sees it: a locking read is an update of what it reads (PVLDB 2021's read
||| promotion) only against a write its mode blocks; against one it lets through it is the plain read it is, so
||| the counterflow edge from it to that write stays in the graph.
seenBy : AccessOp -> AccessOp -> AccessOp
seenBy (KeyLock o m r) w = if blocks m w then KeyLock o m r else KeySel r
seenBy (PredLock o m p) w = if blocks m w then PredLock o m p else PredSel p noAttrs
seenBy op _ = op

||| Figure 5's sets; an empty set where the figure has none.
writeSet : AccessOp -> Attrs
writeSet (KeySel _) = noAttrs
writeSet (PredSel _ _) = noAttrs
writeSet (Ins _ _) = allAttrs
writeSet (KeyUpd _ _ _ w) = nonEmptyOrAll w
writeSet (PredUpd _ _ _ _ w) = nonEmptyOrAll w
writeSet (KeyDel _) = allAttrs
writeSet (PredDel _ _) = allAttrs
writeSet (KeyLock _ _ r) = nonEmptyOrAll r
writeSet (PredLock _ _ p) = nonEmptyOrAll p

readSet : AccessOp -> Attrs
readSet (KeySel r) = r
readSet (PredSel _ r) = r
readSet (Ins _ _) = noAttrs
readSet (KeyUpd _ _ r _) = r
readSet (PredUpd _ _ _ r _) = r
readSet (KeyDel _) = noAttrs
readSet (PredDel _ _) = noAttrs
readSet (KeyLock _ _ r) = nonEmptyOrAll r
readSet (PredLock _ _ _) = noAttrs

predSet : AccessOp -> Attrs
predSet (PredSel p _) = p
predSet (PredUpd _ _ p _ _) = p
predSet (PredDel _ p) = p
predSet (PredLock _ _ p) = p
predSet (KeySel _) = noAttrs
predSet (Ins _ _) = noAttrs
predSet (KeyUpd _ _ _ _) = noAttrs
predSet (KeyDel _) = noAttrs
predSet (KeyLock _ _ _) = noAttrs

data Cell : Type where
  Always : Cell
  Never : Cell
  ByAttrs : Cell

||| Table 1(a), ncDepTable: rows the source statement, columns the target.
ncCell : StmtType -> StmtType -> Cell
ncCell TIns TIns = Never
ncCell TIns TKeySel = ByAttrs
ncCell TIns TPredSel = Always
ncCell TIns TKeyUpd = ByAttrs
ncCell TIns TPredUpd = Always
ncCell TIns TKeyDel = ByAttrs
ncCell TIns TPredDel = Always
ncCell TKeySel TIns = Never
ncCell TKeySel TKeySel = Never
ncCell TKeySel TPredSel = Never
ncCell TKeySel TKeyUpd = ByAttrs
ncCell TKeySel TPredUpd = ByAttrs
ncCell TKeySel TKeyDel = ByAttrs
ncCell TKeySel TPredDel = ByAttrs
ncCell TPredSel TIns = Always
ncCell TPredSel TKeySel = Never
ncCell TPredSel TPredSel = Never
ncCell TPredSel TKeyUpd = ByAttrs
ncCell TPredSel TPredUpd = ByAttrs
ncCell TPredSel TKeyDel = Always
ncCell TPredSel TPredDel = Always
ncCell TKeyUpd TIns = Never
ncCell TKeyUpd _ = ByAttrs
ncCell TPredUpd TIns = Always
ncCell TPredUpd TKeySel = ByAttrs
ncCell TPredUpd TPredSel = ByAttrs
ncCell TPredUpd TKeyUpd = ByAttrs
ncCell TPredUpd TPredUpd = ByAttrs
ncCell TPredUpd TKeyDel = Always
ncCell TPredUpd TPredDel = Always
ncCell TKeyDel TIns = Never
ncCell TKeyDel TKeySel = Never
ncCell TKeyDel TPredSel = Always
ncCell TKeyDel TKeyUpd = Never
ncCell TKeyDel TPredUpd = Always
ncCell TKeyDel TKeyDel = Never
ncCell TKeyDel TPredDel = Always
ncCell TPredDel TIns = Always
ncCell TPredDel TKeySel = Never
ncCell TPredDel TPredSel = Always
ncCell TPredDel TKeyUpd = ByAttrs
ncCell TPredDel TPredUpd = Always
ncCell TPredDel TKeyDel = Always
ncCell TPredDel TPredDel = Always

||| Table 1(b)'s row for a predicate read (pred sel, pred upd and pred del share it).
predCfCell : StmtType -> Cell
predCfCell TIns = Always
predCfCell TKeyUpd = ByAttrs
predCfCell TPredUpd = ByAttrs
predCfCell TKeyDel = Always
predCfCell TPredDel = Always
predCfCell TKeySel = Never
predCfCell TPredSel = Never

||| Table 1(b), cDepTable: only a read can be the source of a counterflow edge, only a write its target.
cfCell : StmtType -> StmtType -> Cell
cfCell TKeySel TKeyUpd = ByAttrs
cfCell TKeySel TPredUpd = ByAttrs
cfCell TKeySel TKeyDel = ByAttrs
cfCell TKeySel TPredDel = ByAttrs
cfCell TKeySel _ = Never
cfCell TPredSel t = predCfCell t
cfCell TPredUpd t = predCfCell t
cfCell TPredDel t = predCfCell t
cfCell TIns _ = Never
cfCell TKeyUpd _ = Never
cfCell TKeyDel _ = Never

||| Algorithm 1's ncDepConds.
ncConds : AccessOp -> AccessOp -> Bool
ncConds a b =
  any id
    [ attrsMeet (writeSet a) (writeSet b), attrsMeet (writeSet a) (readSet b)
    , attrsMeet (writeSet a) (predSet b), attrsMeet (readSet a) (writeSet b)
    , attrsMeet (predSet a) (writeSet b) ]

||| Algorithm 1's cDepConds, without its foreign-key refinement (which only removes edges; held locks remove
||| them here, by the same argument at lock-group granularity).
cfConds : AccessOp -> AccessOp -> Bool
cfConds a b = orB (attrsMeet (predSet a) (writeSet b)) (attrsMeet (readSet a) (writeSet b))

cellHolds : Cell -> Bool -> Bool
cellHolds Always _ = True
cellHolds Never _ = False
cellHolds ByAttrs c = c

-- ===========================================================================================================
-- Effects
-- ===========================================================================================================

||| One access of a program as the analyses read it: its statement's position (0 for the first statement after
||| the lock statement), its index among that statement's accesses (the order it takes their row locks), whether
||| that statement writes, and whether the summary graph holds it (the row order holds every access).
public export
record Effect where
  constructor MkEffect
  pos : Nat
  sub : Nat
  stmtWrites : Bool
  inGraph : Bool
  access : Access

||| A program's effects after coordination (`Grizzle.Analysis.Confluence.graphAccess`): the reads of checks no
||| interleaving can change are out of the graph, promoted probes are locking reads.
public export
record EffectSet where
  constructor MkEffectSet
  program : Nat
  snapshotRead : Bool
  effects : List Effect

||| The order a statement takes its rows in: one row where every access that takes rows takes one, else the
||| order of its scan (a batch).
statementRows : Statement -> RowOrder
statementRows s = if all oneRow (neToList s.accesses) then OneRow else ScanOrder
  where
    oneRow : Access -> Bool
    oneRow a = case a.op of
      KeySel _ => True
      PredSel _ _ => True
      Ins OneRow _ => True
      KeyUpd OneRow _ _ _ => True
      PredUpd OneRow _ _ _ _ => True
      KeyDel OneRow => True
      PredDel OneRow _ => True
      KeyLock OneRow _ _ => True
      PredLock OneRow _ _ => True
      _ => False

||| A statement's effects after coordination. Whether the statement writes is read off the accesses as coordinated,
||| so a check statement whose probe became a locking read counts as writing (it row-locks).
statementEffects : Coordination cat -> Nat -> Statement -> List Effect
statementEffects co i s =
  let coordinated = map (graphAccess co (statementRows s)) (neToList s.accesses)
      writes = any (\g => opWrites (accessOf g).op) coordinated
   in go writes 0 coordinated
  where
    accessOf : GraphAccess -> Access
    accessOf (InGraph a) = a
    accessOf (OutOfGraph a) = a

    go : Bool -> Nat -> List GraphAccess -> List Effect
    go _ _ [] = []
    go w j (InGraph a :: as) = MkEffect i j w True a :: go w (S j) as
    go w j (OutOfGraph a :: as) = MkEffect i j w False a :: go w (S j) as

export
effectsOf : Coordination cat -> (ix : Nat) -> ProgramFacts -> EffectSet
effectsOf co ix p = MkEffectSet ix (isSnapshotRead p) (go 0 (neToList (programStatements p)))
  where
    go : Nat -> List Statement -> List Effect
    go _ [] = []
    go i (s :: ss) = statementEffects co i s ++ go (S i) ss

-- ===========================================================================================================
-- Held locks
-- ===========================================================================================================

public export
data LockMode : Type where
  SharedLock : LockMode
  ExclusiveLock : LockMode

export
Eq LockMode where
  SharedLock == SharedLock = True
  ExclusiveLock == ExclusiveLock = True
  _ == _ = False

export
Ord LockMode where
  compare SharedLock SharedLock = EQ
  compare SharedLock ExclusiveLock = LT
  compare ExclusiveLock SharedLock = GT
  compare ExclusiveLock ExclusiveLock = EQ

||| One lock: a keyed lock group at one key, or a whole relation (no key).
public export
data LockTarget : Type where
  GroupAt : (group : GroupId) -> (key : GroupKey) -> LockTarget
  RelationLock : (rel : RelRef) -> LockTarget

export
Eq LockTarget where
  GroupAt g k == GroupAt h l = andB (g == h) (k == l)
  RelationLock r == RelationLock q = r == q
  _ == _ = False

export
targetGroup : LockTarget -> LockGroupRef
targetGroup (GroupAt g _) = KeyedGroup g
targetGroup (RelationLock r) = WholeRelation r

||| A lock a program takes in its lock statement, before its first read, held until commit.
public export
record Held where
  constructor MkHeld
  target : LockTarget
  heldMode : LockMode

||| The locks every program holds, by program index.
public export
record Holdings where
  constructor MkHoldings
  held : TotalMap Nat (List Held)

export
noHoldings : Holdings
noHoldings = MkHoldings emptyMap

export
holdingsOf : Holdings -> Nat -> List Held
holdingsOf h p = entriesAt p h.held

||| Every whole-relation lock a program holds, sorted ascending by relation (strongest mode kept).
export
wholeHeldOf : Holdings -> Nat -> List (RelRef, LockMode)
wholeHeldOf h p =
  let m = foldl (\acc, x => case x.target of
            RelationLock r => insertWithMap stronger r x.heldMode acc
            GroupAt _ _ => acc) emptyMap (holdingsOf h p)
   in mapToList m
  where
    stronger : LockMode -> LockMode -> LockMode
    stronger ExclusiveLock _ = ExclusiveLock
    stronger _ ExclusiveLock = ExclusiveLock
    stronger SharedLock SharedLock = SharedLock

modeAt : Holdings -> Nat -> LockTarget -> Lookup LockMode
modeAt h p t = mapLookup heldMode (findFirst (\x => x.target == t) (holdingsOf h p))

||| A lock group (or conjunctive set of lock targets) that serializes two accesses when both programs hold their
||| side's targets. A whole-relation lock serializes any two accesses to its relation.
public export
data Serializer : Type where
  ByGroup : (group : GroupId) -> (srcKey : GroupKey) -> (dstKey : GroupKey) -> Serializer
  ByTargetSets : (fromLocks : NonEmpty LockTarget) -> (toLocks : NonEmpty LockTarget) -> Serializer
  ByRelation : (rel : RelRef) -> Serializer

export
serializerTargets : Serializer -> (LockTarget, LockTarget)
serializerTargets (ByGroup g k l) = (GroupAt g k, GroupAt g l)
serializerTargets (ByTargetSets (MkNonEmpty a _) (MkNonEmpty b _)) = (a, b)
serializerTargets (ByRelation r) = (RelationLock r, RelationLock r)

export
serializerLockSets : Serializer -> (NonEmpty LockTarget, NonEmpty LockTarget)
serializerLockSets (ByGroup g k l) = (MkNonEmpty (GroupAt g k) [], MkNonEmpty (GroupAt g l) [])
serializerLockSets (ByTargetSets fs ts) = (fs, ts)
serializerLockSets (ByRelation r) = (MkNonEmpty (RelationLock r) [], MkNonEmpty (RelationLock r) [])

-- Conjunctive secondary-unique serializers between a read/probe `a` binding `UniqueKey u` and a writer `b`:
-- - Against `Ins`: `UniqueKey u` on both sides.
-- - Against `KeyUpd`/`PredUpd` touching a cross-group unique (`KeyableUniqueColumns`/`KeyColumns`): `UniqueKey u` on
--   `a`, and ALL THREE of `(Declared g, UniqueKey u, UniqueExisting u r g)` on `b` (locking both old and new values).
-- - Against `KeyDel`/`PredDel`/`NonKeyColumns`/`GroupKeyColumns` updates: `UniqueKey u` on `a`, and
--   `(Declared g, UniqueExisting u r g)` on `b` (locking all existing values in the held declared group).
uniqueSerializers : Access -> Access -> List Serializer
uniqueSerializers a b =
  if opWrites a.op && not (isLockingRead a.op) then []
  else concatMap forA a.binds
  where
    isLockingRead : AccessOp -> Bool
    isLockingRead (KeyLock _ _ _) = True
    isLockingRead (PredLock _ _ _) = True
    isLockingRead _ = False

    declMatches : QualName -> GroupKey -> List GroupBinding -> Bool
    declMatches g k = any (\x => andB (x.bindGroup == Declared g) (x.bindKey == k))

    existingFor : ConstraintRef -> List (LockTarget, LockTarget)
    existingFor u =
      concatMap (\gb => case gb.bindGroup of
        UniqueExisting u' _ g =>
          if andB (u' == u) (declMatches g gb.bindKey b.binds)
            then [(GroupAt (Declared g) gb.bindKey, GroupAt gb.bindGroup gb.bindKey)]
            else []
        _ => []) b.binds

    forA : GroupBinding -> List Serializer
    forA ga = case ga.bindGroup of
      UniqueKey u =>
        let fromSet = MkNonEmpty (GroupAt (UniqueKey u) ga.bindKey) [] in
        case b.op of
          Ins _ _ =>
            [ ByTargetSets fromSet (MkNonEmpty (GroupAt (UniqueKey u) gb.bindKey) [])
            | gb <- b.binds, gb.bindGroup == UniqueKey u ]
          KeyUpd _ (KeyableUniqueColumns _) _ _ =>
            [ ByTargetSets fromSet (MkNonEmpty declT [GroupAt (UniqueKey u) gbNew.bindKey, existT])
            | gbNew <- b.binds, gbNew.bindGroup == UniqueKey u, (declT, existT) <- existingFor u ]
          KeyUpd _ KeyColumns _ _ =>
            [ ByTargetSets fromSet (MkNonEmpty declT [GroupAt (UniqueKey u) gbNew.bindKey, existT])
            | gbNew <- b.binds, gbNew.bindGroup == UniqueKey u, (declT, existT) <- existingFor u ]
          PredUpd _ (KeyableUniqueColumns _) _ _ _ =>
            [ ByTargetSets fromSet (MkNonEmpty declT [GroupAt (UniqueKey u) gbNew.bindKey, existT])
            | gbNew <- b.binds, gbNew.bindGroup == UniqueKey u, (declT, existT) <- existingFor u ]
          PredUpd _ KeyColumns _ _ _ =>
            [ ByTargetSets fromSet (MkNonEmpty declT [GroupAt (UniqueKey u) gbNew.bindKey, existT])
            | gbNew <- b.binds, gbNew.bindGroup == UniqueKey u, (declT, existT) <- existingFor u ]
          _ =>
            [ ByTargetSets fromSet (MkNonEmpty declT [existT])
            | (declT, existT) <- existingFor u ]
      _ => []

||| The serializers of two accesses to one relation: each non-unique keyed group both bind, then conjunctive
||| secondary-unique serializers, then the relation's own.
export
serializersOf : Access -> Access -> NonEmpty Serializer
serializersOf a b =
  let plain = [ ByGroup ga.bindGroup ga.bindKey gb.bindKey
              | ga <- a.binds, not (isUniqueTierGroup ga.bindGroup)
              , gb <- b.binds, ga.bindGroup == gb.bindGroup ]
   in neSnoc' (plain ++ uniqueSerializers a b)
  where
    neSnoc' : List Serializer -> NonEmpty Serializer
    neSnoc' [] = MkNonEmpty (ByRelation a.rel) []
    neSnoc' (x :: xs) = MkNonEmpty x (xs ++ [ByRelation a.rel])

||| Whether held locks serialize a call of `p` and a call of `q` through this serializer: both hold every target on
||| their side, and at least one side holds all its targets exclusively (`AxLockStatementOrder`: the lock statement
||| precedes every read; `AxRcSingleStmtSnapshot`: a statement after the wait sees the earlier call's commit).
export
serializes : Holdings -> (p : Nat) -> (q : Nat) -> Serializer -> Bool
serializes h p q s =
  let (fps, tps) = serializerLockSets s
      msP = map (modeAt h p) (neToList fps)
      msQ = map (modeAt h q) (neToList tps)
      isHeld : Lookup LockMode -> Bool
      isHeld (Found _) = True
      isHeld Missing = False
      isExcl : Lookup LockMode -> Bool
      isExcl (Found ExclusiveLock) = True
      isExcl _ = False
   in all isHeld msP && all isHeld msQ && (all isExcl msP || all isExcl msQ)

-- ===========================================================================================================
-- Access classes and the links between them
-- ===========================================================================================================

||| The locks that can serialize a class's accesses: none before its program's lock point; after it, each bound
||| group whose key is known there, at that key, and always the relation's own lock, last.
public export
data ClassTargets : Type where
  BeforeLockPoint : ClassTargets
  AfterLockPoint : (groups : List (GroupId, GroupKey)) -> (rel : RelRef) -> ClassTargets

export
isAfterLockPoint : ClassTargets -> Bool
isAfterLockPoint BeforeLockPoint = False
isAfterLockPoint (AfterLockPoint _ _) = True

||| The targets in their order: the groups, then the relation's lock (at index `length groups`).
export
targetList : ClassTargets -> List LockTarget
targetList BeforeLockPoint = []
targetList (AfterLockPoint gs r) = map (\(g, k) => GroupAt g k) gs ++ [RelationLock r]

||| An access class: the accesses alike in everything the analyses read (`accessShape`: relation, statement type
||| and attribute sets, bound groups), whether the summary graph holds them, and whether their programs are
||| single-snapshot reads. Edges join classes, never single accesses, so the graph is the accesses
||| plus the classes' pairs, the pairs bounded by the schema's shapes.
public export
record AccessClass where
  constructor MkAccessClass
  classId : Nat
  sample : Access
  graphed : Bool
  fromRead : Bool
  ||| The locks that can serialize the class's accesses.
  lockable : ClassTargets
  ||| Every member: its program, and the access there.
  members : List (Nat, Effect)

||| Where a write function can take its locks at the latest: right after its first stratum's split reads, which lock
||| nothing by their type, when some lock key draws on one of them (else before its first statement, 0). A key naming a
||| read past them (a later stratum's, which runs after the lock) is unusable at any point, and leaves the other keys' lock point as it is. No lock serializes an access before the lock point.
export
lateLockPoint : ProgramFacts -> Nat
lateLockPoint p = case p.body of
  SnapshotRead _ => 0
  WriteBody strata _ =>
    let rs = leadingSplitReads strata
        needs = [ keyNeedsRead b.bindKey | st <- neToList (programStatements p), a <- neToList st.accesses, b <- a.binds ]
     in if any (\n => andB (n > 0) (n <= length rs)) needs then length rs else 0

||| A class's targets, indexed as `SerializerAt` and `LockNeed` index them.
export
targets : AccessClass -> List LockTarget
targets c = targetList c.lockable

||| Where a write function's lock statement stands: before its first statement, or right after its split reads
||| (that many). A plan's points hold the late ones only.
public export
data LockPlacement : Type where
  BeforeFirstStatement : LockPlacement
  AfterSplitReads : (count : Nat) -> LockPlacement

||| The statement position a placement locks at.
export
pointOf : LockPlacement -> Nat
pointOf BeforeFirstStatement = 0
pointOf (AfterSplitReads n) = n

||| A program's placement under a plan's points, which name the late ones.
export
placementOf : TotalMap Nat Nat -> Nat -> LockPlacement
placementOf lps p = case lookupMap p lps of
  Found n => AfterSplitReads n
  Missing => BeforeFirstStatement

||| A binding usable at a lock point: every column of its key is known there.
usableAt : Nat -> GroupBinding -> Bool
usableAt lp b = keyNeedsRead b.bindKey <= lp

||| The locks that can serialize an access at a program with this lock point: none before it; after it, each
||| bound group whose key is known at the lock point, at that key, then the relation's own.
targetsOf : Nat -> Effect -> ClassTargets
targetsOf lp e =
  if e.pos < lp then BeforeLockPoint
  else AfterLockPoint (map (\b => (b.bindGroup, b.bindKey)) (filter (usableAt lp) e.access.binds)) e.access.rel

||| A serializer of a link, as the non-empty conjunctive sets of target indexes and lock targets on both classes.
public export
record SerializerAt where
  constructor MkSerializerAt
  fromTargets : NonEmpty (Nat, LockTarget)
  toTargets : NonEmpty (Nat, LockTarget)

||| Whether a link offers at least one keyed (`GroupAt`) serializer (as opposed to whole-relation `RelationLock` alone).
export
hasKeyedSerializer : List SerializerAt -> Bool
hasKeyedSerializer =
  any (\s => any (\(_, t) => case t of { GroupAt _ _ => True; RelationLock _ => False }) (neToList s.fromTargets))

||| Whether two sorted whole-relation lock lists share a relation that serializes a link with serializers `ss`:
||| - Opposite modes (`SharedLock` vs `ExclusiveLock`, such as Den's `Shared(Admission)` callers against
|||   `Exclusive(Admission)` drain/admit workers) serialize every post-lock-point counterflow edge and row-lock wait.
||| - Matching `ExclusiveLock` vs `ExclusiveLock` also serializes links that offer a keyed (`GroupAt`) serializer
|||   (allowing callers already serialized by a whole-relation exclusive lock, such as Canon's `SpecHead` or
|||   `ActivePangramFlagWindow`, to drop unbounded `perRow` `KeyBatchField` locks), while never using an unrelated
|||   table's `ExclusiveLock` to drop a whole-table-only relation's own `ExclusiveLock` (preserving `checkAcross`
|||   generation-to-generation online compatibility).
export
globalSerializedFor : List SerializerAt -> List (RelRef, LockMode) -> List (RelRef, LockMode) -> Bool
globalSerializedFor ss xs ys = go (hasKeyedSerializer ss) xs ys
  where
    go : Bool -> List (RelRef, LockMode) -> List (RelRef, LockMode) -> Bool
    go _ [] _ = False
    go _ _ [] = False
    go bothExcl ((r1, m1) :: rxs) ((r2, m2) :: rys) =
      case compare r1 r2 of
        LT => go bothExcl rxs ((r2, m2) :: rys)
        GT => go bothExcl ((r1, m1) :: rxs) rys
        EQ =>
          let ok = if bothExcl then orB (m1 == ExclusiveLock) (m2 == ExclusiveLock) else m1 /= m2
           in if ok then True else go bothExcl rxs rys

||| An edge kind of the summary graph at class granularity: from every member of `fromClass` to every member of
||| `toClass` (a member paired with itself included: two calls of its program). A counterflow link carries the
||| serializers that remove it for a pair of members holding them.
public export
data LinkFlow : Type where
  NonCounterflowLink : LinkFlow
  CounterflowLink : (serializers : List SerializerAt) -> LinkFlow

public export
record ClassLink where
  constructor MkClassLink
  fromClass : AccessClass
  toClass : AccessClass
  ||| Whether the link's source is a read as its target sees it (`readTypeOf` of `seenBy`): a `FOR KEY SHARE`
  ||| locking read is one against an update it lets through, an update against every other write.
  sourceReads : Bool
  linkFlow : LinkFlow

||| A conjunctive serializer of two classes by their target lock sets, where every target on each side stands among
||| that class's targets (a class before its program's lock point has none).
export
serializerOfLockSets : AccessClass -> AccessClass -> NonEmpty LockTarget -> NonEmpty LockTarget -> List SerializerAt
serializerOfLockSets c d fs ts = case (resolve (targets c) fs, resolve (targets d) ts) of
  (Found fp, Found tp) => [MkSerializerAt fp tp]
  _ => []
  where
    findAll : List LockTarget -> List LockTarget -> Lookup (List (Nat, LockTarget))
    findAll _ [] = Found []
    findAll avail (x :: xs) = case (indexWhere (== x) avail, findAll avail xs) of
      (Found i, Found rest) => Found ((i, x) :: rest)
      _ => Missing

    resolve : List LockTarget -> NonEmpty LockTarget -> Lookup (NonEmpty (Nat, LockTarget))
    resolve avail (MkNonEmpty x xs) = case (indexWhere (== x) avail, findAll avail xs) of
      (Found i, Found rest) => Found (MkNonEmpty (i, x) rest)
      _ => Missing

||| A single-target serializer of two classes by its two locks.
export
serializerOfLocks : AccessClass -> AccessClass -> LockTarget -> LockTarget -> List SerializerAt
serializerOfLocks c d tc td = serializerOfLockSets c d (MkNonEmpty tc []) (MkNonEmpty td [])

serializerAt : AccessClass -> AccessClass -> Serializer -> List SerializerAt
serializerAt c d s = let (fs, ts) = serializerLockSets s in serializerOfLockSets c d fs ts

||| Algorithm 1 between two classes of one relation.
linksBetween : AccessClass -> AccessClass -> List ClassLink
linksBetween c d =
  let a = seenBy c.sample.op d.sample.op
      b = seenBy d.sample.op c.sample.op
      ta = stmtType a
      tb = stmtType b
      nc = if cellHolds (ncCell ta tb) (ncConds a b) then [MkClassLink c d (readTypeOf a) NonCounterflowLink] else []
      cf = if cellHolds (cfCell ta tb) (cfConds a b)
             then [MkClassLink c d (readTypeOf a) (CounterflowLink (concatMap (serializerAt c d) (neToList (serializersOf c.sample d.sample))))]
             else []
   in nc ++ cf

||| The summary graph: every program's effects, their classes, and the links between graphed classes of one
||| relation (Algorithm 1). O(A log K) for A accesses in K classes, plus the pairs of classes of a relation.
public export
record SummaryGraph where
  constructor MkSummaryGraph
  programCount : Nat
  ||| Each write function's lock point (absent: 0).
  lockPoints : TotalMap Nat Nat
  effectSets : List EffectSet
  classes : List AccessClass
  links : List ClassLink

export
byRelation : (Effect -> Bool) -> List EffectSet -> TotalMap RelRef (List (Nat, Bool, Effect))
byRelation keep sets = foldl addSet emptyMap sets
  where
    addSet : TotalMap RelRef (List (Nat, Bool, Effect)) -> EffectSet -> TotalMap RelRef (List (Nat, Bool, Effect))
    addSet m s =
      foldl (\acc, e => if keep e then insertWithMap (++) e.access.rel [(s.program, s.snapshotRead, e)] acc else acc)
        m s.effects

record Classing where
  constructor MkClassing
  ids : TotalMap String Nat
  found : TotalMap Nat AccessClass

classify : TotalMap Nat Nat -> List EffectSet -> List AccessClass
classify lps sets = map snd (mapToList (foldl addSet (MkClassing emptyMap emptyMap) sets).found)
  where
    keyOf : Bool -> Nat -> Effect -> String
    keyOf r lp e =
      printJson (accessShape e.access) ++ (if e.inGraph then "|g" else "|o") ++ (if r then "|r" else "|w")
        ++ (if e.pos < lp then "|pre" else "|" ++ pack (map (\b => if usableAt lp b then '1' else '0') e.access.binds))

    addOne : Bool -> Nat -> Nat -> Classing -> Effect -> Classing
    addOne r lp p st e =
      let k = keyOf r lp e
          fresh = \i => MkAccessClass i e.access e.inGraph r (targetsOf lp e) [(p, e)]
       in case lookupMap k st.ids of
            Found i => { found $= insertWithMap (\_, c => { members $= ((p, e) ::) } c) i (fresh i) } st
            Missing => let i = mapSize st.ids in { ids $= insertMap k i, found $= insertMap i (fresh i) } st

    addSet : Classing -> EffectSet -> Classing
    addSet st s = foldl (addOne s.snapshotRead (pointOf (placementOf lps s.program)) s.program) st s.effects

||| Every program's effects under its catalogue's coordination, numbered from `start` (a second generation's
||| programs follow the first's).
export
effectSetsFrom : Coordination cat -> (start : Nat) -> List ProgramFacts -> List EffectSet
effectSetsFrom _ _ [] = []
effectSetsFrom co i (p :: ps) = effectsOf co i p :: effectSetsFrom co (S i) ps

||| The summary graph of programs' effects: their classes, and the links between graphed classes of one relation.
export
graphOfEffects : (programCount : Nat) -> TotalMap Nat Nat -> List EffectSet -> SummaryGraph
graphOfEffects n lps sets =
  let cls = classify lps sets
      graphed = foldl (\m, c => if c.graphed then insertWithMap (++) c.sample.rel [c] m else m) emptyMap cls
      ls = concatMap (\(_, g) => [ l | c <- g, d <- g, l <- linksBetween c d ]) (mapToList graphed)
   in MkSummaryGraph n lps sets cls ls

||| The summary graph with every write function locking at its lock point.
export
buildSummaryGraph : (cat : Catalogue) -> Coordination cat -> TotalMap Nat Nat -> SummaryGraph
buildSummaryGraph cat co lps = graphOfEffects (length cat.programs) lps (effectSetsFrom co 0 cat.programs)

||| How a program holds one of a class's targets.
public export
data TargetMode : Type where
  Unheld : TargetMode
  HeldShared : TargetMode
  HeldExclusive : TargetMode

modeRank : TargetMode -> Nat
modeRank Unheld = 0
modeRank HeldShared = 1
modeRank HeldExclusive = 2

export
Eq TargetMode where
  a == b = modeRank a == modeRank b

export
Ord TargetMode where
  compare a b = compare (modeRank a) (modeRank b)

||| A class's lock status at one program: how it holds each of the class's targets, in the targets' order. Members
||| of one class with one status are alike under the held locks.
export
statusOf : Holdings -> Nat -> AccessClass -> List TargetMode
statusOf h p c = map (\t => targetMode (modeAt h p t)) (targets c)
  where
    targetMode : Lookup LockMode -> TargetMode
    targetMode Missing = Unheld
    targetMode (Found SharedLock) = HeldShared
    targetMode (Found ExclusiveLock) = HeldExclusive

||| The mode at a target's index: a status holds one per target of its class, and an index past them names no
||| target of the class, which no member holds.
statusAt : List TargetMode -> Nat -> TargetMode
statusAt [] _ = Unheld
statusAt (m :: _) Z = m
statusAt (_ :: ms) (S i) = statusAt ms i

||| Whether a link's serializers hold for two statuses: both ends hold every target of some serializer, and at least
||| one end holds every one of its targets exclusively (`AxLockStatementOrder`, `AxRcSingleStmtSnapshot`: the later
||| caller's first read follows the earlier one's commit).
export
linkSerialized : List TargetMode -> List TargetMode -> List SerializerAt -> Bool
linkSerialized sa sb ss = any holds ss
  where
    holds : SerializerAt -> Bool
    holds s =
      let xs = map (\(i, _) => statusAt sa i) (neToList s.fromTargets)
          ys = map (\(j, _) => statusAt sb j) (neToList s.toTargets)
       in all (/= Unheld) xs && all (/= Unheld) ys && (all (== HeldExclusive) xs || all (== HeldExclusive) ys)
