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
programAccesses p = concatMap (\s => neToList s.accesses) (programStatements p)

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
||| - `ProvedEmpty`: implied by the schema; nothing is checked, nothing can break it.
||| - `NativePgLocked`: PostgreSQL enforces it with its own locks (a unique index's insert wait, a foreign key's
|||   `FOR KEY SHARE`, a CHECK on the row's final version), each held by an axiom.
||| - `IConfluent`: no cross term; its check's reads leave the summary graph, since no interleaving changes the
|||   check's outcome from the outcome of some serial order.
||| - `RowLockEPQ`: a keyed inclusion dependency whose referenced side is deleted or updated concurrently; the
|||   check's probe of the referenced row becomes `FOR KEY SHARE`, which serializes it against every delete or
|||   key update of that row (`AxFkImplicitLockMode`'s mode, `AxEpqRecheckQuals` rechecking the probe).
||| - `LockGroupBarrier`: any other cross term; the check's reads stay in the summary graph as reads, and the
|||   robustness proof's lock plan serializes the programs that form it.
public export
data ConcurrencyEnforcement : Type where
  ProvedEmpty : ConcurrencyEnforcement
  NativePgLocked : ConcurrencyEnforcement
  IConfluent : ConcurrencyEnforcement
  RowLockEPQ : (crossTerms : NonEmpty CrossTerm) -> ConcurrencyEnforcement
  LockGroupBarrier : (crossTerms : NonEmpty CrossTerm) -> ConcurrencyEnforcement

||| Proof term: the constraint has no cross term in this catalogue. Minted only by `decideConstraint`.
export
data IsIConfluent : (cat : Catalogue) -> (c : ConstraintRef) -> Type where
  MkIsIConfluent : IsIConfluent cat c

||| How a constraint that has a cross term, or none to check, is held: every arm but `IConfluent`, which only a
||| proof term grants (`DecidedConfluent`).
public export
data ConstraintHold : Type where
  HeldProved : ConstraintHold
  HeldNatively : ConstraintHold
  HeldByRowLock : (crossTerms : NonEmpty CrossTerm) -> ConstraintHold
  HeldByLockGroup : (crossTerms : NonEmpty CrossTerm) -> ConstraintHold

heldEnforcement : ConstraintHold -> ConcurrencyEnforcement
heldEnforcement HeldProved = ProvedEmpty
heldEnforcement HeldNatively = NativePgLocked
heldEnforcement (HeldByRowLock ts) = RowLockEPQ ts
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

||| Whether every cross term of a keyed inclusion dependency pairs its child atom with its parent atom (a child
||| insert against a parent delete or key update), the shape a row lock on the parent serializes. An aggregate
||| or a third atom's cross term needs the lock group.
rowLockServes : CheckShape -> List CrossTerm -> Bool
rowLockServes Denial _ = False
rowLockServes (KeyedInclusion child parent) ts = all childParent ts
  where
    childParent : CrossTerm -> Bool
    childParent t =
      orB (andB (t.leftAtom == child) (t.rightAtom == parent)) (andB (t.leftAtom == parent) (t.rightAtom == child))

||| Decide one constraint over the catalogue. O(P x A x S) for P programs of S accesses and A atoms, plus the
||| cross terms it reports. Private: `decideCoordination` feeds it the catalogue's own constraints only.
decideConstraint : (cat : Catalogue) -> ConstraintFacts -> ConstraintDecision cat
decideConstraint cat (MkConstraintFacts c cls) = case cls of
  NativeKey => Decided c HeldNatively
  NativeInclusion => Decided c HeldNatively
  NativeTuple => Decided c HeldNatively
  Implied => Decided c HeldProved
  SetWise (MkNonEmpty a as) shape =>
    let atoms = a :: as
        ts = crossTerms cat.programs atoms
     in case ts of
          [] => DecidedConfluent c MkIsIConfluent
          (t :: rest) =>
            if rowLockServes shape ts then Decided c (HeldByRowLock (MkNonEmpty t rest))
            else Decided c (HeldByLockGroup (MkNonEmpty t rest))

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
  HeldByRowLock ts => inTerms ByRowLock ts
  HeldByLockGroup ts => inTerms ByLockGroup ts
  HeldProved => Uncoordinated
  HeldNatively => Uncoordinated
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

promote : AccessOp -> AccessOp
promote (KeySel r) = KeyLock OneRow ForKeyShare r
promote op = op

||| What becomes of one access in the summary graph: out of it (a read of a check no interleaving can change,
||| whose row locks, a foreign key's among them, still count for the row order), promoted to a locking read (the
||| probe of a `RowLockEPQ` constraint), or in it. A check read naming a constraint the catalogue does not hold
||| stays in the graph, never out.
public export
data GraphAccess : Type where
  OutOfGraph : Access -> GraphAccess
  InGraph : Access -> GraphAccess

export
graphAccess : Coordination cat -> Access -> GraphAccess
graphAccess co a = case a.origin of
  ProgramAccess => InGraph a
  CheckAccess c role => case enforcementOf co c of
    Missing => InGraph a
    Found ProvedEmpty => OutOfGraph a
    Found NativePgLocked => OutOfGraph a
    Found IConfluent => OutOfGraph a
    Found (RowLockEPQ _) => case role of
      ParentProbe => InGraph ({ op := promote a.op } a)
      ViolationRead => InGraph a
    Found (LockGroupBarrier _) => InGraph a
