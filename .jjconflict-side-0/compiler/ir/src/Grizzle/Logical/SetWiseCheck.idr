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
import Grizzle.Schema.Env
import Grizzle.Check.Schema.Side
import Grizzle.Check.Schema.SetWise
import public Grizzle.Check.Schema.Predecessor

%default total

export
childPos : ColumnPair s c p -> Nat
childPos pr = columnPos pr.childColumn

export
parentPos : ColumnPair s c p -> Nat
parentPos pr = columnPos pr.parentColumn

||| One pair of a set-wise check: a child column and the parent column it lands on, each read as its value or as its
||| predecessor (the checker's PairedAttributes over the slots). Each probe compares the two by their readings.
public export
record ReadPair (s : CheckedSchema) (child : Decl (envOf s) KRelation) (parent : Decl (envOf s) KRelation) where
  constructor MkReadPair
  columns : ColumnPair s child parent
  childRead : SideRead
  parentRead : SideRead

||| A pair as a probe reads it: the child's and the parent's heading positions, each with its reading.
public export
record ProbePair where
  constructor MkProbePair
  childAt : Nat
  childRead : SideRead
  parentAt : Nat
  parentRead : SideRead

-- A pair's heading positions, child then parent.
readPositions : ReadPair s c p -> (Nat, Nat)
readPositions (MkReadPair pr _ _) = (childPos pr, parentPos pr)

-- A pair as a probe reads it.
probePair : ReadPair s c p -> ProbePair
probePair (MkReadPair pr cr pr') = MkProbePair (childPos pr) cr (parentPos pr) pr'

||| Which rows of its relation a side names: every one, or those the checker's admitted selection picks, with the
||| columns of the side's relation it reads (each once): a write of one moves a row into or out of the side, and every
||| probe of the side states the selection. Its constructors are private: rows are read off the checker's admission.
export
data CheckRows : (s : CheckedSchema) -> Decl (envOf s) KRelation -> Type where
  EveryRow : CheckRows s r
  PickedRows : (selection : Selection) -> (reads : NonEmpty (Column s r)) -> CheckRows s r

||| A set-wise check's obligation, the checker's probes read over the slots: each arriving child row sought in a
||| parent whose rows only arrive, no lock; or, where they can leave, arrivals and leavers sought under `lock`; or,
||| where a side is derived, each write's violation delta over the sides' definitions (Analysis.Catalogue).
public export
data Obligation : Type where
  ProbeArrivals : Obligation
  ProbeBothWays : (lock : ParentLock) -> Obligation
  ||| An insert-only parent whose paired accumulator an append moves: arrivals sought plainly, and the child rows of each
  ||| owner the write's appends advanced sought again (Check.Schema.SetWise.ProbeAdvances).
  ProbeAdvances : Obligation
  ProbeThroughDefinitions : Obligation

||| One checked set-wise check over one checked catalogue. Its constructor is private.
export
record SetWiseCheck (s : CheckedSchema) where
  constructor MkSetWiseCheck
  path : Decl (envOf s) KConstraint
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
  law : SetWiseLaw
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  law : SetWiseLaw
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  law : SetWiseLaw
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  child : Decl (envOf s) KRelation
  childRows : CheckRows s child
  parent : Decl (envOf s) KRelation
  parentRows : CheckRows s parent
  pairs : NonEmpty (ReadPair s child parent)
  obligation : Obligation

export
checkPath : SetWiseCheck s -> Decl (envOf s) KConstraint
checkPath = (.path)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| Which of its constraint's set-wise laws the check is.
export
checkLaw : SetWiseCheck s -> SetWiseLaw
checkLaw = (.law)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
export
checkChild : SetWiseCheck s -> Decl (envOf s) KRelation
checkChild = (.child)

export
checkParent : SetWiseCheck s -> Decl (envOf s) KRelation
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

||| The child's and the parent's paired positions in their headings, in the pairs' order.
export
pairedPositions : SetWiseCheck s -> NonEmpty (Nat, Nat)
pairedPositions c = neMap readPositions c.pairs

||| Each pair as a probe reads it, in the pairs' order: its positions with how each side reads them.
export
probePairs : SetWiseCheck s -> NonEmpty ProbePair
probePairs c = neMap probePair c.pairs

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
columnNamed : (s : CheckedSchema) -> (r : Decl (envOf s) KRelation) -> String -> Outcome (Column s r)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
columnNamed s r n = case identName n of
  IsIdentName u => case column s r u of
    Found c => Done c
    Missing => ice (Missed (LookupMember MAttribute (SubjectRelation (declName (envOf s) r))))
  NotIdentName _ => ice (Unadmitted (AdmittedName (SubjectRelation (declName (envOf s) r))))
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
columnNamed s r n = case userName n of
  IsUserName u => case column s r u of
    Found c => Done c
    Missing => ice (Missed (LookupMember MAttribute (SubjectRelation (declName (envOf s) r))))
  NotUserName _ _ => ice (Unadmitted (AdmittedName (SubjectRelation (declName (envOf s) r))))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

neOutcome : (a -> Outcome b) -> NonEmpty a -> Outcome (NonEmpty b)
neOutcome f (MkNonEmpty x xs) = andThen (f x) (\y => mapOutcome (MkNonEmpty y) (gatherAll f xs))

-- A side's rows: every row, or the admitted selection with the columns it reads.
rowsOf : (s : CheckedSchema) -> (r : Decl (envOf s) KRelation) -> SideFilter -> Outcome (CheckRows s r)
rowsOf _ _ EveryRowOf = Done EveryRow
rowsOf s r (Filtered sel reads) = mapOutcome (PickedRows sel) (neOutcome (\(n, _) => columnNamed s r n) reads)

obligationOf : Probes -> Obligation
obligationOf (ProbeArrivals _) = ProbeArrivals
obligationOf (ProbeBothWays _ _ lock) = ProbeBothWays lock
obligationOf (ProbeAdvances _ _) = ProbeAdvances
obligationOf ProbeDefinitions = ProbeThroughDefinitions

-- The checker's set-wise inclusion of constraint `k` out of `c` onto `p` as its one checked value.
fromSetWise : (s : CheckedSchema) -> (k : Decl (envOf s) KConstraint) -> (c, p : Decl (envOf s) KRelation) -> SetWiseInclusion
           -> Outcome (SetWiseCheck s)
fromSetWise s k c p sw =
  andThen (neOutcome readPair sw.columns) (\pairs =>
  andThen (rowsOf s c sw.childRows) (\cr =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  mapOutcome (\pr => MkSetWiseCheck k c cr p pr pairs (obligationOf sw.probes)) (rowsOf s p sw.parentRows)))
=======
  mapOutcome (\pr => MkSetWiseCheck k sw.law c cr p pr pairs (obligationOf sw.probes)) (rowsOf s p sw.parentRows)))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  mapOutcome (\pr => MkSetWiseCheck k sw.law c cr p pr pairs (obligationOf sw.probes)) (rowsOf s p sw.parentRows)))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  mapOutcome (\pr => MkSetWiseCheck k sw.law c cr p pr pairs (obligationOf sw.probes)) (rowsOf s p sw.parentRows)))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  where
    -- a pair the checker named, as the columns of the sides' relations, each with its reading
    readPair : PairedAttributes -> Outcome (ReadPair s c p)
    readPair pa = andThen (columnNamed s c pa.childAttribute) (\ca =>
                  mapOutcome (\pc => MkReadPair (MkColumnPair ca pc) pa.childRead pa.parentRead) (columnNamed s p pa.parentAttribute))

||| A native inclusion's check at commit (one the catalogue enforces AtCommit): its arrivals probed, every row of both
||| sides. The one check setWiseChecks holds for it, and the one the catalogue's constraint facts read off its declaration.
export
atCommitCheck : ResolvedInclusion s -> SetWiseCheck s
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
atCommitCheck i = MkSetWiseCheck (nativePath i) (nativeChild i) EveryRow (nativeParent i) EveryRow
=======
atCommitCheck i = MkSetWiseCheck (nativePath i) SoleLaw (nativeChild i) EveryRow (nativeParent i) EveryRow
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
atCommitCheck i = MkSetWiseCheck (nativePath i) SoleLaw (nativeChild i) EveryRow (nativeParent i) EveryRow
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
atCommitCheck i = MkSetWiseCheck (nativePath i) SoleLaw (nativeChild i) EveryRow (nativeParent i) EveryRow
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
                   (neMap (\pr => MkReadPair pr AsValue AsValue) (nativePairs i)) ProbeArrivals

||| Every set-wise check of a checked catalogue: each set-wise inclusion the checker admitted, and each native one the
||| catalogue enforces at commit (no index its FOREIGN KEY could land on: arrivals probed, every row of both sides, its
||| parent insert-only). A native inclusion a FOREIGN KEY enforces at each statement, a key and a tuple constraint are
||| no set-wise check.
export
setWiseChecks : (s : CheckedSchema) -> Outcome (List (SetWiseCheck s))
setWiseChecks s = mapOutcome concat (gatherAll one (declarations (envOf s) KConstraint))
  where
    one : Decl (envOf s) KConstraint -> Outcome (List (SetWiseCheck s))
    one k = case constraintRole s k of
      InclusionOf c (SetWise {parent} sw) => mapOutcome (\x => [x]) (fromSetWise s k c parent sw)
      InclusionOf _ (NativeInclusion i) => case nativeEnforcement i of
        AtCommit => Done [atCommitCheck i]
        Immediate _ => Done []
      KeyOf _ _ => Done []
      OverlapKeyOf _ _ => Done []
      PartialKeyOf _ _ _ => Done []
      ProbedKeyOf _ _ => Done []
      TupleOf _ _ => Done []
      DenseSequenceOf _ _ => Done []
      ProvedTupleOf _ => Done []
      ProbedTupleOf _ _ => Done []
      SequenceOf q => case nativeEnforcement q.inclusion of
        AtCommit => Done [atCommitCheck q.inclusion]
        Immediate _ => Done []
      FoldOf _ => Done []
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
      -- a hierarchy's two laws, each over its one relation: its members' parents present, their positions gapless
      HierarchyOf q => andThen (fromSetWise s k q.relation q.relation q.parentLaw) (\pl =>
                         mapOutcome (\gl => [pl, gl]) (fromSetWise s k q.relation q.relation q.gapless))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
      -- a hierarchy's two laws, each over its one relation: its members' parents present, their positions gapless
      HierarchyOf q => andThen (fromSetWise s k q.relation q.relation q.parentLaw) (\pl =>
                         mapOutcome (\gl => [pl, gl]) (fromSetWise s k q.relation q.relation q.gapless))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      -- a hierarchy's two laws, each over its one relation: its members' parents present, their positions gapless
      HierarchyOf q => andThen (fromSetWise s k q.relation q.relation q.parentLaw) (\pl =>
                         mapOutcome (\gl => [pl, gl]) (fromSetWise s k q.relation q.relation q.gapless))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
