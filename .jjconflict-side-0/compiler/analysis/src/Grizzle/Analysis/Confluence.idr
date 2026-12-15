||| Coordination per integrity constraint.
|||
||| Architecture section 2.13 and 2.14; Bailis et al., "Coordination Avoidance in Database Systems" (VLDB 2015).
||| A constraint is an empty violation query checked on the write's delta. Each write function checks its own
||| delta against the state its check statement sees, so a constraint can only break under concurrency through a
||| cross term: a violation whose atoms come from two transactions, neither of which saw the other's rows. This
||| module decides, per constraint, whether such a cross term can exist (`IConfluent` when it cannot), and how a
||| constraint that needs coordination gets it (`ConcurrencyEnforcement`). The robustness proof
||| (`Grizzle.Analysis.SummaryGraph`, `Grizzle.Analysis.Robust`) reads the result: the reads of a check whose
||| outcome no interleaving can change leave the summary graph, a key probe that a row lock serializes becomes a
||| locking read, and every other check read stays in the graph, where the lock plan serializes it.
module Grizzle.Analysis.Confluence

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Analysis.Catalogue

%default total

-- ===========================================================================================================
-- Which programs can introduce violations
-- ===========================================================================================================

opUpdates : AccessOp -> Attrs -> Bool
opUpdates (KeyUpd _ _ _ w) cols = attrsMeet w cols
opUpdates (PredUpd _ _ _ _ w) cols = attrsMeet w cols
opUpdates (KeySel _) _ = False
opUpdates (PredSel _ _) _ = False
opUpdates (Ins _ _) _ = False
opUpdates (KeyDel _) _ = False
opUpdates (PredDel _ _) _ = False
opUpdates (KeyLock _ _ _) _ = False
opUpdates (PredLock _ _ _) _ = False

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
opInserts : AccessOp -> Bool
opInserts (Ins _ _) = True
opInserts (KeySel _) = False
opInserts (PredSel _ _) = False
opInserts (KeyUpd _ _ _ _) = False
opInserts (PredUpd _ _ _ _ _) = False
opInserts (KeyDel _) = False
opInserts (PredDel _ _) = False
opInserts (KeyLock _ _ _) = False
opInserts (PredLock _ _ _) = False

opDeletes : AccessOp -> Bool
opDeletes (KeyDel _) = True
opDeletes (PredDel _ _) = True
opDeletes (KeySel _) = False
opDeletes (PredSel _ _) = False
opDeletes (Ins _ _) = False
opDeletes (KeyUpd _ _ _ _) = False
opDeletes (PredUpd _ _ _ _ _) = False
opDeletes (KeyLock _ _ _) = False
opDeletes (PredLock _ _ _) = False

=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| Whether an access can add a violation through this atom (a write that moves rows into the atom's side).
introducesAt : Atom -> Access -> Bool
introducesAt atom a =
  if not (a.rel == atom.atomRel) then False
  else case atom.role of
    PositiveAtom => orB (opInserts a.op) (opUpdates a.op atom.atomAttrs)
    NegativeAtom _ => orB (opDeletes a.op) (opUpdates a.op atom.atomAttrs)
    AggregateGrows => orB (opInserts a.op) (opUpdates a.op atom.atomAttrs)
    AggregateShrinks => orB (opDeletes a.op) (opUpdates a.op atom.atomAttrs)
    AggregateEither => orB (opInserts a.op) (orB (opDeletes a.op) (opUpdates a.op atom.atomAttrs))

programAccesses : ProgramFacts -> List Access
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
programAccesses p = concatMap (\s => neToList s.accesses) (programStatements p)
=======
programAccesses p = concatMap (\s => neToList s.accesses) (neToList (programStatements p))
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
programAccesses p = concatMap (\s => neToList s.accesses) (neToList (programStatements p))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
programAccesses p = concatMap (\s => neToList s.accesses) (neToList (programStatements p))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
programAccesses p = concatMap (\s => neToList s.accesses) (neToList (programStatements p))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

programIntroducesAt : Atom -> ProgramFacts -> Bool
programIntroducesAt atom p = any (introducesAt atom) (programAccesses p)

-- ===========================================================================================================
-- The decision
-- ===========================================================================================================

||| A cross term the catalogue admits: programs `left` and `right` (possibly one program twice, two calls) can
||| each introduce violations at atoms `leftAtom` and `rightAtom` of the constraint, so a violation can need rows of
||| both, which neither check sees. For an aggregate atom both indices name the same atom.
public export
record CrossTerm where
  constructor MkCrossTerm
  left : Nat
  leftAtom : Nat
  right : Nat
  rightAtom : Nat

||| Every cross term of a constraint over its atoms' introducers: a pair of distinct atoms both introduced (by
||| any programs, one program counting twice), or an atom that alone holds one (an aggregate, a negative atom
||| several rows answer) introduced at all. Bailis et al.: a constraint
||| with no cross term is invariant-confluent for the catalogue (merging two valid divergent states stays valid),
||| since each new violation then lies within one transaction's delta, which that transaction's own check reads.
crossTerms : List ProgramFacts -> List Atom -> List CrossTerm
crossTerms ps atoms =
  let indexed = numbered 0 atoms
      pairs = [ MkCrossTerm l i r j
              | (i, _, ls) <- indexed, (j, _, rs) <- indexed, i < j, l <- ls, r <- rs ]
      aggs = [ MkCrossTerm l i r i
             | (i, atom, ls) <- indexed, isAggregate atom.role, l <- ls, r <- ls ]
   in pairs ++ aggs
  where
    -- each atom with its index and its introducers, made together, so no list can be shorter than another
    numbered : Nat -> List Atom -> List (Nat, Atom, List Nat)
    numbered _ [] = []
    numbered n (x :: xs) = (n, x, indicesWhere (programIntroducesAt x) ps) :: numbered (S n) xs
      where
        indicesWhere : (ProgramFacts -> Bool) -> List ProgramFacts -> List Nat
        indicesWhere f qs = go 0 qs
          where
            go : Nat -> List ProgramFacts -> List Nat
            go _ [] = []
            go i (q :: rest) = if f q then i :: go (S i) rest else go (S i) rest

||| How a constraint is held against concurrent writes (architecture section 3.2's `ConcurrencyEnforcement`):
||| - `NativePgLocked`: PostgreSQL enforces it by one of its own mechanisms (`NativeMechanism`), held by an axiom.
||| - `IConfluent`: no cross term, so no interleaving breaks the constraint (Bailis et al.: invariant safety). Its
|||   check's reads still stay in the summary graph: invariant safety is not serializability, and a check read
|||   orders schedules like any read.
||| - `RowLockEPQ`: a keyed inclusion dependency whose referenced side is deleted or updated concurrently; the
|||   check's probe of the referenced row becomes a locking read in the mode that blocks every write introducing
|||   a violation there (`probeMode`), `AxEpqRecheckQuals` rechecking the probe's predicate on the latest version.
||| - `LockGroupBarrier`: any other cross term; the check's reads stay in the summary graph as reads, and the
|||   robustness proof's lock plan serializes the programs that form it.
||| PostgreSQL's own enforcement of a native constraint: a unique index (an insert waits on a concurrent insert of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| its key, `_bt_check_unique`), a foreign key (its RI trigger's probe `FOR KEY SHARE` on the referenced row), or
||| a CHECK (tuple-local: it reads the row's final version alone).
public export
data NativeMechanism : Type where
  UniqueIndexWait : NativeMechanism
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| its key, `_bt_check_unique`), an exclusion (a WITHOUT OVERLAPS key's GiST index: an insert waits on a concurrent
||| insert overlapping it, `check_exclusion_or_unique_constraint`, AxExclusionArbitration), a foreign key (its RI
||| trigger's probe `FOR KEY SHARE` on the referenced row), or a CHECK (tuple-local: it reads the row's final version
||| alone).
public export
data NativeMechanism : Type where
  UniqueIndexWait : NativeMechanism
  ExclusionWait : NativeMechanism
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
  ForeignKeyProbe : NativeMechanism
  TupleCheck : NativeMechanism

public export
data ConcurrencyEnforcement : Type where
  NativePgLocked : (by : NativeMechanism) -> ConcurrencyEnforcement
  IConfluent : ConcurrencyEnforcement
  RowLockEPQ : (probe : LockingRead) -> (crossTerms : NonEmpty CrossTerm) -> ConcurrencyEnforcement
  LockGroupBarrier : (crossTerms : NonEmpty CrossTerm) -> ConcurrencyEnforcement

||| Proof term: the constraint has no cross term in this catalogue. Minted only by `decideConstraint`.
export
data IsIConfluent : (cat : Catalogue) -> (c : ConstraintRef) -> Type where
  MkIsIConfluent : IsIConfluent cat c

||| How a constraint that has a cross term, or none to check, is held: every arm but `IConfluent`, which only a
||| proof term grants (`DecidedConfluent`).
public export
data ConstraintHold : Type where
  HeldNatively : (by : NativeMechanism) -> ConstraintHold
  HeldByRowLock : (probe : LockingRead) -> (crossTerms : NonEmpty CrossTerm) -> ConstraintHold
  HeldByLockGroup : (crossTerms : NonEmpty CrossTerm) -> ConstraintHold

heldEnforcement : ConstraintHold -> ConcurrencyEnforcement
heldEnforcement (HeldNatively m) = NativePgLocked m
heldEnforcement (HeldByRowLock m ts) = RowLockEPQ m ts
heldEnforcement (HeldByLockGroup ts) = LockGroupBarrier ts

||| The decision for one constraint of the catalogue: built only by `decideCoordination`, from the catalogue's own
||| constraints, so neither a decision nor its confluence can be forged.
export
data ConstraintDecision : (cat : Catalogue) -> Type where
  Decided : (c : ConstraintRef) -> (held : ConstraintHold) -> ConstraintDecision cat
  DecidedConfluent : (c : ConstraintRef) -> (0 confluent : IsIConfluent cat c) -> ConstraintDecision cat

export
decisionRef : ConstraintDecision cat -> ConstraintRef
decisionRef (Decided c _) = c
decisionRef (DecidedConfluent c _) = c

export
decisionEnforcement : ConstraintDecision cat -> ConcurrencyEnforcement
decisionEnforcement (Decided _ e) = heldEnforcement e
decisionEnforcement (DecidedConfluent _ _) = IConfluent

||| Whether a row lock on the referenced row serializes a keyed inclusion dependency, and in which mode: every
||| cross term pairs its child atom with its parent atom (a child insert against a parent delete or update), and
||| the probe's mode blocks every write that introduces a violation at the parent. `FOR KEY SHARE` blocks a
||| delete and an update that changes a key column, never an update that changes none (`FOR NO KEY UPDATE`, which
||| PostgreSQL's lock matrix lets through), so a parent atom such an update introduces at takes `FOR SHARE`. An
||| aggregate, a third atom's cross term, or a parent index outside the atoms needs the lock group.
data RowLockFit : Type where
  RowLockFits : (probe : LockingRead) -> RowLockFit
  NeedsLockGroup : RowLockFit

rowLockFit : List ProgramFacts -> ConstraintRef -> List Atom -> CheckShape -> List CrossTerm -> RowLockFit
rowLockFit _ _ _ Denial _ = NeedsLockGroup
rowLockFit ps c atoms (KeyedInclusion child parent) ts =
  if all id [not (child == parent), all childParent ts, all keyedProbe (concatMap programAccesses ps)]
    then case indexList parent atoms of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
      Found atom => RowLockFits (probeMode atom)
=======
      Found atom =>
        let need = probeMode atom in
        if all (\m => strongEnough m need) stated then RowLockFits (strongest need stated) else NeedsLockGroup
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
      Found atom =>
        let need = probeMode atom in
        if all (\m => strongEnough m need) stated then RowLockFits (strongest need stated) else NeedsLockGroup
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
      Found atom =>
        let need = probeMode atom in
        if all (\m => strongEnough m need) stated then RowLockFits (strongest need stated) else NeedsLockGroup
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      Found atom =>
        let need = probeMode atom in
        if all (\m => strongEnough m need) stated then RowLockFits (strongest need stated) else NeedsLockGroup
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      Missing => NeedsLockGroup
    else NeedsLockGroup
  where
    childParent : CrossTerm -> Bool
    childParent t =
      orB (andB (t.leftAtom == child) (t.rightAtom == parent)) (andB (t.leftAtom == parent) (t.rightAtom == child))

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    -- a probe only a key lookup makes locks one row; a predicate probe needs the lock group
    keyedProbe : Access -> Bool
    keyedProbe a = case (a.origin, a.op) of
      (CheckAccess d ParentProbe, KeySel _) => True
      (CheckAccess d ParentProbe, _) => not (d == c)
      _ => True

=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    -- a probe only a key lookup makes locks one row, whether the catalogue states it a plain read (the decision
    -- promotes it) or a locking read already (Plan.Catalogue's locking probe of a parent that may lose rows); a
    -- predicate probe needs the lock group
    keyedProbe : Access -> Bool
    keyedProbe a = case (a.origin, a.op) of
      (CheckAccess d ParentProbe, KeySel _) => True
      (CheckAccess d ParentProbe, KeyLock _ _ _) => True
      (CheckAccess d ParentProbe, _) => not (d == c)
      _ => True

    -- the modes the catalogue states this constraint's probes lock in (a locking probe's, chosen at the check)
    stated : List LockingRead
    stated = concatMap (\a => case (a.origin, a.op) of
                               (CheckAccess d ParentProbe, KeyLock _ m _) => if d == c then [m] else []
                               _ => []) (concatMap programAccesses ps)

    -- a stated mode serves where it blocks every write the needed mode blocks: FOR SHARE all of them
    strongEnough : LockingRead -> LockingRead -> Bool
    strongEnough ForShare _ = True
    strongEnough ForKeyShare ForKeyShare = True
    strongEnough ForKeyShare ForShare = False

    -- the mode the probe takes: the stronger of what the cross terms need and what the catalogue states
    strongest : LockingRead -> List LockingRead -> LockingRead
    strongest need ms = if any (\m => case m of { ForShare => True; ForKeyShare => False }) (need :: ms) then ForShare else ForKeyShare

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
    keyShareLetsThrough : AccessOp -> Bool
    keyShareLetsThrough (KeyUpd _ NonKeyColumns _ _) = True
    keyShareLetsThrough (PredUpd _ NonKeyColumns _ _ _) = True
    keyShareLetsThrough _ = False

    probeMode : Atom -> LockingRead
    probeMode atom =
      if any (\a => andB (introducesAt atom a) (keyShareLetsThrough a.op)) (concatMap programAccesses ps)
        then ForShare else ForKeyShare

||| Decide one constraint over the catalogue. O(P x A x S) for P programs of S accesses and A atoms, plus the
||| cross terms it reports. Private: `decideCoordination` feeds it the catalogue's own constraints only.
decideConstraint : (cat : Catalogue) -> ConstraintFacts -> ConstraintDecision cat
decideConstraint cat (MkConstraintFacts c cls) = case cls of
  NativeKey => Decided c (HeldNatively UniqueIndexWait)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
  NativeExclusion => Decided c (HeldNatively ExclusionWait)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  NativeExclusion => Decided c (HeldNatively ExclusionWait)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  NativeExclusion => Decided c (HeldNatively ExclusionWait)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  NativeExclusion => Decided c (HeldNatively ExclusionWait)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  NativeInclusion => Decided c (HeldNatively ForeignKeyProbe)
  NativeTuple => Decided c (HeldNatively TupleCheck)
  SetWise (MkNonEmpty a as) shape =>
    let atoms = a :: as
        ts = crossTerms cat.programs atoms
     in case ts of
          [] => DecidedConfluent c MkIsIConfluent
          (t :: rest) =>
            case rowLockFit cat.programs c atoms shape ts of
              RowLockFits m => Decided c (HeldByRowLock m (MkNonEmpty t rest))
              NeedsLockGroup => Decided c (HeldByLockGroup (MkNonEmpty t rest))

||| Per (constraint, program): whether the program takes part in a cross term of the constraint, and so needs
||| coordination for it (`NeedsCoordination`), or none (`Uncoordinated`).
||| How a program takes part in a constraint's coordination: a row lock on the probed row, or the lock group's barrier.
public export
data Coordinates : Type where
  ByRowLock : Coordinates
  ByLockGroup : Coordinates

public export
data ProgramCoordination : Type where
  Uncoordinated : ProgramCoordination
  NeedsCoordination : (by : Coordinates) -> ProgramCoordination

export
coordinationOf : ConstraintDecision cat -> (program : Nat) -> ProgramCoordination
coordinationOf (DecidedConfluent _ _) _ = Uncoordinated
coordinationOf (Decided _ e) p = case e of
  HeldByRowLock _ ts => inTerms ByRowLock ts
  HeldByLockGroup ts => inTerms ByLockGroup ts
  HeldNatively _ => Uncoordinated
  where
    inTerms : Coordinates -> NonEmpty CrossTerm -> ProgramCoordination
    inTerms by (MkNonEmpty t ts) =
      if any (\x => orB (x.left == p) (x.right == p)) (t :: ts) then NeedsCoordination by else Uncoordinated

-- ===========================================================================================================
-- What the summary graph reads
-- ===========================================================================================================

||| Every constraint decided, in the catalogue's order.
export
record Coordination (cat : Catalogue) where
  constructor MkCoordination
  decisions : List (ConstraintDecision cat)

export
decideCoordination : (cat : Catalogue) -> Coordination cat
decideCoordination cat = MkCoordination (map (decideConstraint cat) cat.constraints)

||| The enforcement decided for a constraint.
export
enforcementOf : Coordination cat -> ConstraintRef -> Lookup ConcurrencyEnforcement
enforcementOf (MkCoordination ds) c = mapLookup decisionEnforcement (findFirst (\d => decisionRef d == c) ds)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
promote : RowOrder -> LockingRead -> AccessOp -> AccessOp
promote o m (KeySel r) = KeyLock o m r
promote _ _ op = op

=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
||| What becomes of one access in the summary graph: out of it (a CHECK on the row's own version, which reads
||| no other row), promoted to a locking read (the probe of a `RowLockEPQ`
||| constraint), or in it. Every other check read stays in the graph, an I-confluent constraint's and a foreign
||| key's among them: a read orders schedules whatever the invariant it guards, and RobustRC is serializability.
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| What becomes of one access in the summary graph: out of it (a CHECK on the row's own version, which reads
||| no other row; a `RowLockEPQ` constraint's violation read, the leavers' read of the children of the parent rows a
||| write removes), promoted to a locking read (the probe of a `RowLockEPQ` constraint), or in it. A `RowLockEPQ`
||| constraint's violation read answers nothing but its check's refusal, and the row lock already serializes that
||| answer against every write that could change it: the removing write holds the parent row's FOR UPDATE before it
||| reads the children, at a snapshot taken after it, and a child's arrival locks the same row FOR KEY SHARE before its
||| probe answers, so either the arrival waits and finds the row gone, or the removal waits and reads the arrived
||| child. Ordering it again by the lock plan locks a second time what the row lock holds. Every other check read stays
||| in the graph, an I-confluent constraint's and a foreign key's among them: a read orders schedules whatever the
||| invariant it guards, and RobustRC is serializability.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| A check read naming a constraint the catalogue does not hold stays in the graph, never out.
public export
data GraphAccess : Type where
  OutOfGraph : Access -> GraphAccess
  InGraph : Access -> GraphAccess

||| `probeRows` is the order the probe's statement takes its rows in: a probe of a batch write locks one referenced
||| row per row of the batch, in that order.
export
graphAccess : Coordination cat -> (probeRows : RowOrder) -> Access -> GraphAccess
graphAccess co probeRows a = case a.origin of
  ProgramAccess => InGraph a
  CheckAccess c role => case enforcementOf co c of
    Missing => InGraph a
    Found (NativePgLocked TupleCheck) => OutOfGraph a
    Found (NativePgLocked UniqueIndexWait) => InGraph a
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    Found (NativePgLocked ForeignKeyProbe) => InGraph a
    Found IConfluent => InGraph a
    Found (RowLockEPQ m _) => case role of
      ParentProbe => InGraph ({ op := promote probeRows m a.op } a)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    Found (NativePgLocked ExclusionWait) => InGraph a
    Found (NativePgLocked ForeignKeyProbe) => InGraph a
    Found IConfluent => InGraph a
    Found (RowLockEPQ m _) => case role of
      ParentProbe => InGraph (lockingProbe probeRows m a)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
      ViolationRead => InGraph a
=======
      ViolationRead => OutOfGraph a
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
      ViolationRead => OutOfGraph a
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      ViolationRead => OutOfGraph a
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    Found (LockGroupBarrier _) => InGraph a
