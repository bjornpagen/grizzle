||| One checked set-wise check: an inclusion dependency child[cs] ⊆ parent[ps] that no native FOREIGN KEY checks at each
||| statement, as one value over one checked catalogue, the one value every later pass (the delta calculus, the
||| concurrency catalogue, the planner's commit probes) reads, never rebuilt from the description.
|||
||| - Admission is the checker's. Check.Schema.SetWise admits a set-wise inclusion (its sides resolved, a selected side
|||   through Side.checkSelection, its index demands and probes decided once) and the catalogue holds it
|||   (CheckedInclusion's SetWise arm); a native inclusion the catalogue enforces at commit (Enforcement AtCommit) is one
|||   too. This module reads those decisions over the catalogue's slots and decides nothing again.
||| - One position space. Each pair is the catalogue's `ColumnPair` (a child Column and a parent Column), and each side's
|||   selection reads Columns of its own relation, so every reader seeks, fixes and prints the same column
|||   (`columnPos`).
||| - The obligation is the checker's probes: arrivals sought in a parent whose rows only arrive; both ways, under the
|||   checker's parent lock, where they can leave.
||| - The `SetWiseCheck` record's constructor is private: `setWiseChecks` is the one way to make one.
module Grizzle.Logical.SetWiseCheck

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Check.Catalogue
import Grizzle.Check.Schema.Side
import Grizzle.Check.Schema.SetWise

%default total

export
childPos : ColumnPair s c p -> Nat
childPos pr = columnPos pr.childColumn

export
parentPos : ColumnPair s c p -> Nat
parentPos pr = columnPos pr.parentColumn

||| Which rows of its relation a side names: every one, or those the checker's admitted selection picks, with the
||| columns of the side's relation it reads (each once): a write of one moves a row into or out of the side, and every
||| probe of the side states the selection. Its constructors are private: rows are read off the checker's admission.
export
data CheckRows : (s : CheckedSchema) -> Decl s DeclRelation -> Type where
  EveryRow : CheckRows s r
  PickedRows : (selection : Selection) -> (reads : NonEmpty (Column s r)) -> CheckRows s r

||| A set-wise check's obligation, the checker's probes read over the slots: each arriving child row sought in a
||| parent whose rows only arrive, no lock; or, where they can leave, arrivals and leavers sought under `lock`; or,
||| where a side is derived, each write's violation delta over the sides' definitions (Analysis.Catalogue).
public export
data Obligation : Type where
  ProbeArrivals : Obligation
  ProbeBothWays : (lock : ParentLock) -> Obligation
  ProbeThroughDefinitions : Obligation

||| One checked set-wise check over one checked catalogue. Its constructor is private.
export
record SetWiseCheck (s : CheckedSchema) where
  constructor MkSetWiseCheck
  path : Decl s DeclConstraint
  child : Decl s DeclRelation
  childRows : CheckRows s child
  parent : Decl s DeclRelation
  parentRows : CheckRows s parent
  pairs : NonEmpty (ColumnPair s child parent)
  obligation : Obligation

export
checkPath : SetWiseCheck s -> Decl s DeclConstraint
checkPath = (.path)

export
checkChild : SetWiseCheck s -> Decl s DeclRelation
checkChild = (.child)

export
checkParent : SetWiseCheck s -> Decl s DeclRelation
checkParent = (.parent)

export
checkObligation : SetWiseCheck s -> Obligation
checkObligation = (.obligation)

export
checkChildRows : (c : SetWiseCheck s) -> CheckRows s (checkChild c)
checkChildRows c = c.childRows

export
checkParentRows : (c : SetWiseCheck s) -> CheckRows s (checkParent c)
checkParentRows c = c.parentRows

||| A set-wise check's pairs: each a child column and the parent column it lands on, in the constraint's order.
export
checkPairs : (k : SetWiseCheck s) -> NonEmpty (ColumnPair s (checkChild k) (checkParent k))
checkPairs k = k.pairs

||| The child's and the parent's paired positions in their headings, in the pairs' order.
export
pairedPositions : SetWiseCheck s -> NonEmpty (Nat, Nat)
pairedPositions c = neMap (\p => (childPos p, parentPos p)) c.pairs

||| The positions of its relation's heading a side's selection reads, without repeats: none where it names every row.
export
sideReads : CheckRows s r -> List Nat
sideReads EveryRow = []
sideReads (PickedRows _ cs) = nub (map columnPos (neToList cs))

-- Reading the checker's set-wise inclusion over the slots ------------------------------------------------------

ice : Fault -> Outcome a
ice f = Internal (MkIce InLogicalSetWise f)

-- A relation's column the checker named: a name the checker resolved in the relation's heading, so a miss is an
-- internal error.
columnNamed : (r : Decl s DeclRelation) -> String -> Outcome (Column s r)
columnNamed r n = case column r n of
  Found c => Done c
  Missing => ice (Missed (LookupMember MAttribute (SubjectRelation (declName r))))

neOutcome : (a -> Outcome b) -> NonEmpty a -> Outcome (NonEmpty b)
neOutcome f (MkNonEmpty x xs) = andThen (f x) (\y => mapOutcome (MkNonEmpty y) (gatherAll f xs))

-- A side's rows: every row, or the admitted selection with the columns it reads.
rowsOf : (r : Decl s DeclRelation) -> SideFilter -> Outcome (CheckRows s r)
rowsOf _ EveryRowOf = Done EveryRow
rowsOf r (Filtered sel reads) = mapOutcome (PickedRows sel) (neOutcome (\(n, _) => columnNamed r n) reads)

obligationOf : Probes -> Obligation
obligationOf (ProbeArrivals _) = ProbeArrivals
obligationOf (ProbeBothWays _ _ lock) = ProbeBothWays lock
obligationOf ProbeDefinitions = ProbeThroughDefinitions

-- The checker's set-wise inclusion of constraint `k` out of `c` as its one checked value.
fromSetWise : {s : CheckedSchema} -> (k : Decl s DeclConstraint) -> (c : Decl s DeclRelation) -> SetWiseInclusion
           -> Outcome (SetWiseCheck s)
fromSetWise k c sw = case relationEntry s sw.parent of
  Missing => ice (Missed (LookupDecl (MkDeclPath DeclRelation sw.parent)))
  Found p =>
    andThen (neOutcome (\(a, b) => andThen (columnNamed c a) (\ca => mapOutcome (MkColumnPair ca) (columnNamed p b)))
                       sw.columns) (\pairs =>
    andThen (rowsOf c sw.childRows) (\cr =>
    mapOutcome (\pr => MkSetWiseCheck k c cr p pr pairs (obligationOf sw.probes)) (rowsOf p sw.parentRows)))

||| A native inclusion's check at commit (one the catalogue enforces AtCommit): its arrivals probed, every row of both
||| sides. The one check setWiseChecks holds for it, and the one the catalogue's constraint facts read off its declaration.
export
atCommitCheck : ResolvedInclusion s -> SetWiseCheck s
atCommitCheck i = MkSetWiseCheck (nativePath i) (nativeChild i) EveryRow (nativeParent i) EveryRow (nativePairs i) ProbeArrivals

||| Every set-wise check of a checked catalogue: each set-wise inclusion the checker admitted, and each native one the
||| catalogue enforces at commit (no index its FOREIGN KEY could land on: arrivals probed, every row of both sides, its
||| parent insert-only). A native inclusion a FOREIGN KEY enforces at each statement, a key and a tuple constraint are
||| no set-wise check.
export
setWiseChecks : (s : CheckedSchema) -> Outcome (List (SetWiseCheck s))
setWiseChecks s = mapOutcome concat (gatherAll one (declarations s DeclConstraint))
  where
    one : Decl s DeclConstraint -> Outcome (List (SetWiseCheck s))
    one k = case constraintRole k of
      InclusionOf c (SetWise sw) => mapOutcome (\x => [x]) (fromSetWise k c sw)
      InclusionOf _ (NativeInclusion i) => case nativeEnforcement i of
        AtCommit => Done [atCommitCheck i]
        Immediate _ => Done []
      KeyOf _ _ => Done []
      OverlapKeyOf _ _ => Done []
      TupleOf _ _ => Done []
      DenseSequenceOf _ _ => Done []
      ProvedTupleOf _ => Done []
      SequenceOf q => case nativeEnforcement q.inclusion of
        AtCommit => Done [atCommitCheck q.inclusion]
        Immediate _ => Done []
      FoldOf _ => Done []
