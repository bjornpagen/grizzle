||| Join elimination by inclusion: the facts it rests on (the schema's inclusions, over the logical IR's headings, each
||| indexed by its enforcement and used at a statement only with the proof it holds there) and the evidence that a
||| semijoin reads its inner relation alone.
|||
||| A rule with a semijoin conjunct is built as `let b = (L ⋉ R) in σ π (b)` (Check.Program.regionRule): L one match
||| region over one relation, R one region over one relation under L's row. Where the schema declares an inclusion
||| R(c1..cn) ⊆ L(p1..pn) that holds at the statement (`HoldsAt`: a FOREIGN KEY checked at each statement, or one checked
||| at commit where the statement's transaction wrote neither side before it), the let is a read of R alone, its filters
||| and head read on R's row through the inclusion's column map, exactly when:
|||
||| - every column of L the read filters on or outputs (L's own selection, the let body's selection and head, through
|||   the binding's head) is a parent column of a pair, read as that pair's child column (`throughPairs`);
||| - every conjunct of R equating one of its columns with a column of L's row is one of the inclusion's pairs
|||   (`correlated`), and the L columns those conjuncts bind cover a key of L (`leftKeyed`): the one L row a row of R
|||   correlates with is the row the inclusion gives it, whose paired columns are R's;
||| - every other conjunct of R reads only R's row and the correlation rows above L's;
||| - R restricted by its conjuncts holds at most one row per L row (`innerUnique`): a key of R is covered by the
|||   correlated columns and the columns R's conjuncts pin to a value of no row. The semijoin keeps each L row once;
|||   the read of R keeps one row per R row, so without it a row would repeat.
|||
||| Then r ↦ the L row the inclusion gives r is a bijection from R's selected rows onto the semijoin's rows (onto: every
||| semijoin row has a correlated R row, whose inclusion row is it by L's key; one to one: two R rows of one L row
||| agree on R's key), so the bags are equal. Where a condition fails the semijoin stays as it was built: the evidence
||| has no value, so the rewrite does not exist.
module Grizzle.Opt.Inclusion

import Decidable.Equality
import Decidable.Decidable
import Data.List
import Data.List.Elem
import Data.Vect
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Ice
import Grizzle.Scalar.Registry
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Schema.Env
import Grizzle.Check.Catalogue
import Grizzle.Check.Schema.SetWise
import Grizzle.Logical.Build
import Grizzle.Logical.Definitions
import Grizzle.Logical.Write
import Grizzle.Analysis.Bounds.Term
import Grizzle.Access.Views

%default total

--------------------------------------------------------------------------------------------------------------------
-- The facts

||| A child column paired with the parent column its values land on, both of one type.
public export
data ColPair : Heading r -> Heading r -> Type where
  MkColPair : {tp : ScalarTy r} -> (child : ColIx hc tp) -> (parent : ColIx hp tp) -> ColPair {r} hc hp

||| A pair's (child, parent) positions.
public export
pairPositions : List (ColPair hc hp) -> List (Nat, Nat)
pairPositions [] = []
pairPositions (MkColPair c p :: ps) = (colPos c, colPos p) :: pairPositions ps

||| Why an inclusion checked at commit holds of every committed state under READ COMMITTED: of two transactions whose
||| writes would together break it, the later one's check sees the earlier's rows and refuses.
public export
data Serialized : Type where
  ||| Its parent's rows only arrive (an insert-only base relation): a parent row a check found never leaves.
  ParentOnlyGains : Serialized
  ||| Its probes lock each parent row they find (Check.Schema.SetWise.ParentLock, held to commit, AxLocksHeldToCommit):
  ||| a write moving that row away waits for the prober, then its own probe sees the prober's child rows.
  ParentRowsLocked : Serialized

||| When an inclusion holds, by what enforces it.
public export
data Enforced : Type where
  ||| A FOREIGN KEY PostgreSQL checks at every statement (AxForeignKey): it holds after every statement.
  EachStatement : Enforced
  ||| Checked at commit (a native inclusion no index carries, or a set-wise one), serialized (`why`): it holds of every
  ||| committed state. A statement reads the rows committed at its snapshot and its own transaction's earlier writes
  ||| (AxRcSingleStmtSnapshot, AxEarlierWritesVisible), so it holds at a statement whose transaction wrote none of
  ||| `reads` before it: both sides, and the relations each derived side's definition reads.
  AtCommit : (why : Serialized) -> (reads : List QualName) -> Enforced

||| An inclusion dependency, indexed by its enforcement: each row of `child` has a row of `parent` agreeing with it on
||| every pair. Minted from the checked schema's inclusions (`inclusionFacts`), over the headings the logical IR reads
||| the two relations at.
public export
data InclusionFact : (0 r : Roster) -> Enforced -> Type where
  MkInclusionFact : (enforced : Enforced) -> (child : QualName) -> (hc : Heading r) -> (parent : QualName) -> (hp : Heading r)
                 -> (pairs : NonEmpty (ColPair hc hp)) -> InclusionFact r enforced

||| An installation's inclusion, whatever its enforcement.
public export
data SomeFact : (0 r : Roster) -> Type where
  MkSomeFact : {0 e : Enforced} -> InclusionFact r e -> SomeFact r

-- An inclusion's pairs at its relations' headings, where each pair's two columns are of one type (an inclusion whose
-- check admitted columns of two types is no fact the column map can read; a position past a heading is the
-- catalogue's own error).
pairsAt : (hc, hp : Heading r) -> List (Nat, Nat) -> Outcome (Lookup (List (ColPair hc hp)))
pairsAt _ _ [] = Done (Found [])
pairsAt hc hp ((c, p) :: rest) = case (lookupColAt hc c, lookupColAt hp p) of
  (ColFound tc cc, ColFound tq cq) => case decEq tc tq of
    Yes Refl => mapOutcome (\more => case more of
                              Found ps => Found (MkColPair cc cq :: ps)
                              Missing => Missing) (pairsAt hc hp rest)
    No _ => Done Missing
  _ => Internal (MkIce InOptPasses (PastItsEnd MColumn WholeInstallation))

-- The installation's inclusions, each side's reads given (`sideReads`: the side and, for a derived one, what its
-- definition reads).
factsOf : (s : CheckedSchema) -> (sideReads : QualName -> List QualName) -> Outcome (List (SomeFact (rosterOf (envOf s))))
factsOf s sideReads = mapOutcome concat (gatherAll factOf (declarations (envOf s) KConstraint))
  where
    fact : Enforced -> (c, p : Decl (envOf s) KRelation) -> List (Nat, Nat) -> Outcome (List (SomeFact (rosterOf (envOf s))))
    fact e c p ps =
      let hc = heading (envOf s) c
          hp = heading (envOf s) p in
      mapOutcome (\found => case found of
                     Found (pr :: prs) => [MkSomeFact (MkInclusionFact e (declName (envOf s) c) hc (declName (envOf s) p) hp (MkNonEmpty pr prs))]
                     _ => [])
        (pairsAt hc hp ps)

    native : ResolvedInclusion s -> Outcome (List (SomeFact (rosterOf (envOf s))))
    native i =
      let e = case nativeEnforcement i of
                Immediate _ => EachStatement
                AtCommit => AtCommit ParentOnlyGains [declName (envOf s) (nativeChild i), declName (envOf s) (nativeParent i)] in
      fact e (nativeChild i) (nativeParent i)
        (map (\pr => (columnPos pr.childColumn, columnPos pr.parentColumn)) (neToList (nativePairs i)))

    serialized : SetWiseInclusion -> Lookup Serialized
    serialized sw = case (sw.childRows, sw.parentRows, sw.probes) of
      (EveryRowOf, EveryRowOf, ProbeArrivals _) => Found ParentOnlyGains
      (EveryRowOf, EveryRowOf, ProbeBothWays _ _ _) => Found ParentRowsLocked
      (EveryRowOf, EveryRowOf, ProbeDefinitions) => if sw.parentChange == OnlyArrive then Found ParentOnlyGains else Missing
      _ => Missing

    setWise : (c, p : Decl (envOf s) KRelation) -> SetWiseInclusion -> Outcome (List (SomeFact (rosterOf (envOf s))))
    setWise c p sw = case (serialized sw, sw.pairs) of
      (Found why, EqualPairs ps) => fact (AtCommit why (sideReads (declName (envOf s) c) ++ sideReads (declName (envOf s) p))) c p
                                      (map (\(a, b) => (cast a, cast b)) (neToList ps))
      -- a predecessor read is no equality of the sides' columns: no fact
      (Found _, ShiftedPairs) => Done []
      (Missing, _) => Done []

    factOf : Decl (envOf s) KConstraint -> Outcome (List (SomeFact (rosterOf (envOf s))))
    factOf d = case constraintRole s d of
      InclusionOf _ (NativeInclusion i) => native i
      InclusionOf c (SetWise {parent} sw) => setWise c parent sw
      SequenceOf q => native q.inclusion
      -- a hierarchy's laws, each a set-wise inclusion over its one relation
      HierarchyOf q => andThen (setWise q.relation q.relation q.parentLaw) (\pl => mapOutcome (pl ++) (setWise q.relation q.relation q.gapless))
      _ => Done []

||| The installation's inclusions, each with its enforcement, one walk of the constraints over the relations' headings
||| (`heading`, the one Check.Program.relRef gives the IR's atoms):
|||
||| - a native inclusion (a sequence's among them) a FOREIGN KEY enforces at each statement, `EachStatement`;
||| - one the catalogue checks at commit (no index its FOREIGN KEY could land on), whose parent is insert-only by
|||   construction (Logical.SetWiseCheck.atCommitCheck), `AtCommit ParentOnlyGains`;
||| - a set-wise one of plain sides (every row of each: a side's selection would make it an inclusion of the selected
|||   rows only), where its commit probes serialize: arrivals into an insert-only parent (ProbeArrivals, or a derived
|||   side's probes into one), or probes that lock the parent's rows (ProbeBothWays). A derived side's probes into a
|||   parent that can lose rows read it unlocked, so two writers can each pass and commit a violation: no fact.
|||   A predecessor read (ShiftedPairs) pairs no column with its equal: no fact.
|||
||| A commit-checked one's reads are both sides and, for a derived side, the relations its definition reads.
export
inclusionFacts : (ls : LogicalSet) -> Outcome (List (SomeFact (SetRoster ls)))
inclusionFacts ls = factsOf (schemaOf ls) (\q => q :: map fst (sideReadsOf (definitionsOf ls) q))

--------------------------------------------------------------------------------------------------------------------
-- The statement's facts

||| What a statement's transaction wrote before it, as the runtime runs each program in a transaction of its own
||| (packages/run run.ts, openCall: no program runs inside a caller's transaction).
public export
data Prior : Type where
  ||| A read call's statement: its transaction is READ ONLY (`BEGIN READ ONLY`; REPEATABLE READ READ ONLY for a
  ||| snapshot or a watch round) and holds the call's reads alone, so nothing was written before it.
  ReadCall : Prior
  ||| A write's read-back, after the write's call in its transaction: the call wrote at most these relations, each
  ||| change's target (a stored derived relation's rows move only with a relation its definition reads).
  AfterCall : (wrote : List QualName) -> Prior
  ||| A statement any transaction may run (a release, read in a login's own session): what it wrote is unknown.
  AnyTransaction : Prior

||| Whether none of `reads` is among `wrote`.
public export
unwritten : List QualName -> List QualName -> Bool
unwritten reads wrote = all (\q => not (elem q wrote)) reads

||| That an inclusion of enforcement `e` holds at a statement of prior writes `w`: at every statement for a FOREIGN KEY
||| checked at each; for one checked at commit, at a read call's, or after a call that wrote none of its reads. Nothing
||| else is a proof: a commit-checked inclusion is never read after a write of either side, nor where the writes are
||| unknown.
public export
data HoldsAt : Prior -> Enforced -> Type where
  AtEveryStatement : HoldsAt w EachStatement
  InReadCall : HoldsAt ReadCall (AtCommit why reads)
  Unwritten : (0 none : unwritten reads wrote = True) -> HoldsAt (AfterCall wrote) (AtCommit why reads)

||| An inclusion with the proof that it holds at the statement.
public export
data Holding : (0 r : Roster) -> Prior -> Type where
  MkHolding : {0 e : Enforced} -> (fact : InclusionFact r e) -> (0 holds : HoldsAt w e) -> Holding r w

-- The proof for one fact, decided by its enforcement.
holdsAt : (w : Prior) -> InclusionFact r e -> Lookup (HoldsAt w e)
holdsAt _ (MkInclusionFact EachStatement _ _ _ _ _) = Found AtEveryStatement
holdsAt ReadCall (MkInclusionFact (AtCommit _ _) _ _ _ _ _) = Found InReadCall
holdsAt (AfterCall wrote) (MkInclusionFact (AtCommit _ reads) _ _ _ _ _) = case decEq (unwritten reads wrote) True of
  Yes none => Found (Unwritten none)
  No _ => Missing
holdsAt AnyTransaction (MkInclusionFact (AtCommit _ _) _ _ _ _ _) = Missing

||| The installation's inclusions that hold at a statement of prior writes `w`, each with its proof: decided once per
||| statement, never per rule.
export
holdingAt : (w : Prior) -> List (SomeFact r) -> List (Holding r w)
holdingAt _ [] = []
holdingAt w (MkSomeFact f :: fs) = case holdsAt w f of
  Found holds => MkHolding f holds :: holdingAt w fs
  Missing => holdingAt w fs

||| The relations a write's call writes: each change's target.
export
writtenBy : WriteIR r -> List QualName
writtenBy w = map (\c => relRefName c.target) (writeChanges w)

||| The inclusion of `child` (at heading `hc`) in `parent` (at `hp`) the facts holding at the statement declare, with
||| its place among them.
public export
data DeclaredBetween : List (Holding r w) -> QualName -> Heading r -> QualName -> Heading r -> Type where
  IsDeclared : {0 e : Enforced} -> {0 holds : HoldsAt w e} -> (pairs : NonEmpty (ColPair hc hp))
            -> (0 declared : Elem (MkHolding (MkInclusionFact e nc hc np hp pairs) holds) incs)
            -> DeclaredBetween {r} {w} incs nc hc np hp

||| The first inclusion of `child` in `parent` the facts holding at the statement declare.
export
declaredBetween : (incs : List (Holding r w)) -> (nc : QualName) -> (hc : Heading r) -> (np : QualName) -> (hp : Heading r)
               -> Lookup (DeclaredBetween incs nc hc np hp)
declaredBetween [] _ _ _ _ = Missing
declaredBetween (MkHolding (MkInclusionFact _ c hc' p hp' ps) _ :: rest) nc hc np hp =
  case (decEq c nc, decEq hc' hc, decEq p np, decEq hp' hp) of
    (Yes Refl, Yes Refl, Yes Refl, Yes Refl) => Found (IsDeclared ps Here)
    _ => case declaredBetween rest nc hc np hp of
      Found (IsDeclared ps' e) => Found (IsDeclared ps' (There e))
      Missing => Missing

--------------------------------------------------------------------------------------------------------------------
-- The column map

||| A parent column carried to its child column by the first pair landing on it (every pair landing on one parent
||| column has a child column equal to it on every child row).
public export
throughPairs : List (ColPair hc hp) -> {0 tp : ScalarTy r} -> ColIx hp tp -> Lookup (ColIx hc tp)
throughPairs [] _ = Missing
throughPairs (MkColPair {tp = t} c p :: ps) (MkColIx pos t' prf) =
  if colPos p == pos
    then case decEq t t' of
      Yes Refl => Found c
      No _ => throughPairs ps (MkColIx pos t' prf)
    else throughPairs ps (MkColIx pos t' prf)

||| A binding-row column as the left relation's column the binding's head copies (Missing where the head computes it).
public export
leftCol : Proj (hL :: cenv) (attributes b) -> {0 tp : ScalarTy r} -> ColIx b tp -> Lookup (ColIx hL tp)
leftCol pb (MkColIx pos t prf) = case projAt pb pos prf of
  ECol (MkRowIx Z Refl) c => Found c
  _ => Missing

||| A binding-row column carried to the inner relation's column: the left column its head copies, through the pairs.
public export
viaBinding : List (ColPair hR hL) -> Proj (hL :: cenv) (attributes b) -> {0 tp : ScalarTy r} -> ColIx b tp -> Lookup (ColIx hR tp)
viaBinding ps pb c = case leftCol pb c of
  Found lc => throughPairs ps lc
  Missing => Missing

||| A conjunct of the inner region equating an inner column with a binding-row column its head copies from the left
||| relation: the (inner column, left column) positions.
public export
correlationOf : Proj (hL :: cenv) (attributes b) -> Expr (hR :: b :: cenv) tp -> Lookup (Nat, Nat)
correlationOf pb (EApply (FnCompare CmpEq _) (ArgCons x (ArgCons y ArgNil))) = case oriented x y of
    Found p => Found p
    Missing => oriented y x
  where
    oriented : Expr (hR :: b :: cenv) t -> Expr (hR :: b :: cenv) t -> Lookup (Nat, Nat)
    oriented (ECol (MkRowIx Z Refl) c) (ECol (MkRowIx (S Z) Refl) bc) = case leftCol pb bc of
      Found lc => Found (colPos c, colPos lc)
      Missing => Missing
    oriented _ _ = Missing
correlationOf _ _ = Missing

||| An inner conjunct pinning an inner column to a term of no row of the region (a parameter, a literal, a correlation
||| row above the left one): the column's position.
public export
pinnedCol : Expr (hR :: cenv) tp -> Lookup Nat
pinnedCol (EApply (FnCompare CmpEq _) (ArgCons x (ArgCons y ArgNil))) = case pinned x y of
    Found c => Found c
    Missing => pinned y x
  where
    pinned : Expr (hR :: cenv) t -> Expr (hR :: cenv) t -> Lookup Nat
    pinned (ECol (MkRowIx Z Refl) c) e = case strengthenExpr (Thinned (Drop ThinId)) e of
      Strong _ => Found (colPos c)
      ReadsDropped => Missing
    pinned _ _ = Missing
pinnedCol _ = Missing

public export
pinnedCols : List (Expr (hR :: cenv) TyBool) -> List Nat
pinnedCols [] = []
pinnedCols (c :: cs) = case pinnedCol c of
  Found p => p :: pinnedCols cs
  Missing => pinnedCols cs

||| The inner region's conjuncts split: its correlation (as `correlationOf` reads it) and the rest.
public export
splitCorrelation : Proj (hL :: cenv) (attributes b) -> List (Expr (hR :: b :: cenv) TyBool)
                -> (List (Nat, Nat), List (Expr (hR :: b :: cenv) TyBool))
splitCorrelation _ [] = ([], [])
splitCorrelation pb (c :: cs) = case (correlationOf pb c, splitCorrelation pb cs) of
  (Found p, (corr, rest)) => (p :: corr, rest)
  (Missing, (corr, rest)) => (corr, c :: rest)

||| Whether some key's columns are all among `cols`.
public export
keyWithin : List (NonEmpty Nat) -> List Nat -> Bool
keyWithin ks cols = any (\k => all (\c => elem c cols) (neToList k)) ks

--------------------------------------------------------------------------------------------------------------------
-- The read on the inner row

||| A semijoin's let read on its inner relation's row: its correlation ((inner column, left column) positions), the
||| inner columns its other conjuncts pin, and the read's filters (the left region's, the inner region's other
||| conjuncts, the body's) and head over the inner row.
public export
record OnInner (0 r : Roster) (hR : Heading r) (cenv : List (Heading r)) (hd : Heading r) where
  constructor MkOnInner
  correlation : List (Nat, Nat)
  pinned : List Nat
  sel : List (Expr (hR :: cenv) TyBool)
  proj : Proj (hR :: cenv) (attributes hd)

||| The let's parts moved onto the inner row through the pairs: Missing where a term reads a left column no pair
||| carries, or an inner conjunct other than a correlation reads the binding row.
public export
onInner : List (ColPair hR hL) -> Proj (hL :: cenv) (attributes b) -> List (Expr (hL :: cenv) TyBool)
       -> List (Expr (hR :: b :: cenv) TyBool) -> List (Expr (b :: cenv) TyBool) -> Proj (b :: cenv) (attributes hd)
       -> Lookup (OnInner r hR cenv hd)
onInner ps pb selL selR selB projB = case splitCorrelation pb selR of
  (corr, rest) => case ( strengthenList (Narrow (throughPairs ps) (Thinned ThinId)) selL
                       , strengthenList (NKeep (Thinned (Drop ThinId))) rest
                       , strengthenList (Narrow (viaBinding ps pb) (Thinned ThinId)) selB
                       , strengthenProj (Narrow (viaBinding ps pb) (Thinned ThinId)) projB ) of
    (StrongList l, StrongList rr, StrongList bb, StrongProj p) => Found (MkOnInner corr (pinnedCols rr) (l ++ rr ++ bb) p)
    _ => Missing

--------------------------------------------------------------------------------------------------------------------
-- The evidence

||| The proof that `let b = (L ⋉ R) in σ π (b)` is a read of R alone, indexed by that term: the inclusion of R in L
||| the facts holding at the statement declare (its place among them, beside the proof it holds there, `HoldsAt`), the
||| let read on R's row through its pairs (the equation `onInner` computed it by), and the three decided conditions on its correlation and keys (the module header). Nothing else
||| builds the contractum (`eliminated`), so no elimination stands without them.
public export
data Eliminates : List (Holding r w) -> Rel {r} renv cenv h -> Type where
  MkEliminates : {0 incs : List (Holding r w)} -> {0 e : Enforced} -> {0 holds : HoldsAt w e} -> {0 nL : QualName} -> {nR : QualName} -> {0 hL, b, rh : Heading r}
              -> {hR, hd : Heading r} -> {0 ksL : NonEmpty (NonEmpty Nat)} -> {ksR : NonEmpty (NonEmpty Nat)}
              -> {0 dsL : List (DigestOf hL)} -> {dsR : List (DigestOf hR)}
              -> {0 selL : List (Expr (hL :: cenv) TyBool)} -> {0 pb : Proj (hL :: cenv) (attributes b)}
              -> {0 selR : List (Expr (hR :: b :: cenv) TyBool)} -> {0 pR : Proj (hR :: b :: cenv) (attributes rh)}
              -> {0 selB : List (Expr (b :: cenv) TyBool)} -> {0 projB : Proj (b :: cenv) (attributes hd)}
              -> {0 sbR : SetOrBag} -> {sbB : SetOrBag}
              -> {0 lm : MaskOf (regionMask (AtomsSnoc {renv} {cenv} AtomsNil (AtomRel (MkRelRef nL hL ksL dsL))) selL pb)}
              -> {0 rm : MaskOf (regionMask (AtomsSnoc {renv} {cenv = b :: cenv} AtomsNil (AtomRel (MkRelRef nR hR ksR dsR))) selR pR)}
              -> {0 bm : MaskOf (regionMask (AtomsSnoc {renv = b :: renv} {cenv} AtomsNil (AtomLet b (MkLetIx Z Refl))) selB projB)}
              -> {0 dm : MaskOf (maskUnion lm.mask (maskUnion (maskDrop 1 rm.mask) (doutMask (the (DOut DSemi cenv b rh b) SemiOut))))}
              -> {0 m : MaskOf (maskUnion dm.mask bm.mask)}
              -> (pairs : NonEmpty (ColPair hR hL))
              -> (0 declared : Elem (MkHolding (MkInclusionFact e nR hR nL hL pairs) holds) incs)
              -> (inner : OnInner r hR cenv hd)
              -> (0 read : onInner (neToList pairs) pb selL selR selB projB = Found inner)
              -> (0 correlated : all (\c => elem c (pairPositions (neToList pairs))) inner.correlation = True)
              -> (0 leftKeyed : keyWithin (neToList ksL) (map snd inner.correlation) = True)
              -> (0 innerUnique : keyWithin (neToList ksR) (map fst inner.correlation ++ inner.pinned) = True)
              -> Eliminates incs
                   (Let (DJoin DSemi (Join b (AtomsSnoc AtomsNil (AtomRel (MkRelRef nL hL ksL dsL))) selL pb BagHead lm)
                                     (Join rh (AtomsSnoc AtomsNil (AtomRel (MkRelRef nR hR ksR dsR))) selR pR sbR rm) SemiOut dm)
                        (Join hd (AtomsSnoc AtomsNil (AtomLet b (MkLetIx Z Refl))) selB projB sbB bm) m)

||| The read of R alone the evidence proves the let equal to: one region over R, the let's filters and head on R's row,
||| its rows (set or bag) the let body's.
public export
eliminated : {0 q : Rel {r} renv cenv h} -> Eliminates incs q -> Rel renv cenv h
eliminated (MkEliminates {nR} {hR} {ksR} {dsR} {hd} {sbB} _ _ inner _ _ _ _) =
  mkJoin hd (AtomsSnoc AtomsNil (AtomRel (MkRelRef nR hR ksR dsR))) inner.sel inner.proj sbB

||| The read keeps the let's rows: a set stays a set, a bag a bag.
export
0 eliminatedRows : (ev : Eliminates incs q) -> rowsOf (eliminated ev) = rowsOf q
eliminatedRows (MkEliminates _ _ _ _ _ _ _) = Refl

-- A decision with its equation.
foundWith : (x : Lookup a) -> Lookup (v : a ** x = Found v)
foundWith (Found v) = Found (v ** Refl)
foundWith Missing = Missing

isTrue : (x : Bool) -> Lookup (x = True)
isTrue True = Found Refl
isTrue False = Missing

||| The evidence at a term, where it has the semijoin's let form and every condition holds.
export
eliminates : (incs : List (Holding r w)) -> (q : Rel {r} renv cenv h) -> Lookup (Eliminates incs q)
eliminates incs (Let (DJoin DSemi (Join b (AtomsSnoc AtomsNil (AtomRel (MkRelRef nL hL ksL dsL))) selL pb BagHead lm)
                                  (Join rh (AtomsSnoc AtomsNil (AtomRel (MkRelRef nR hR ksR dsR))) selR pR sbR rm) SemiOut dm)
                     (Join hd (AtomsSnoc AtomsNil (AtomLet _ (MkLetIx Z Refl))) selB projB sbB bm) m) =
  case declaredBetween incs nR hR nL hL of
    Missing => Missing
    Found (IsDeclared pairs declared) => case foundWith (onInner (neToList pairs) pb selL selR selB projB) of
      Missing => Missing
      Found (inner ** read) =>
        case ( isTrue (all (\c => elem c (pairPositions (neToList pairs))) inner.correlation)
             , isTrue (keyWithin (neToList ksL) (map snd inner.correlation))
             , isTrue (keyWithin (neToList ksR) (map fst inner.correlation ++ inner.pinned)) ) of
          (Found correlated, Found leftKeyed, Found innerUnique) =>
            Found (MkEliminates pairs declared inner read correlated leftKeyed innerUnique)
          _ => Missing
eliminates _ _ = Missing

--------------------------------------------------------------------------------------------------------------------
-- The optimizer's facts

||| What the optimizer reads besides the terms of one statement: the catalogue's sizes (Analysis.Bounds.Term), what its
||| transaction wrote before it, and the installation's inclusions that hold there, each with its proof.
public export
record OptFacts (0 r : Roster) where
  constructor MkOptFacts
  sizes : SizeEnv
  prior : Prior
  inclusions : List (Holding r prior)

||| What the optimizer reads of the installation, built once where the catalogue is planned: the sizes and every
||| inclusion with its enforcement.
public export
record InstallationFacts (0 r : Roster) where
  constructor MkInstallationFacts
  sizes : SizeEnv
  inclusions : List (SomeFact r)

||| The facts of a statement of prior writes `w`: the inclusions holding there decided once (`holdingAt`).
export
atStatement : InstallationFacts r -> (w : Prior) -> OptFacts r
atStatement inst w = MkOptFacts inst.sizes w (holdingAt w inst.inclusions)

||| Whether an inclusion `child ⊆ parent` is admissible for `SemijoinByInclusion` under every serving principal's
||| `PolicyViews`: every principal must hold a direct read policy on `child` (never `NoRead` or `ReadReleased`) whose
||| row bindings do not depend on `parent` as a scope mapping relation (`ViaMapping parent _ _`) and whose roster gates
||| read no roster that is `parent`; and no principal's read grant of `parent` may be `RosterBound`. A roster gate is
||| a condition of the principal's view of `parent` that no term states (Access.Terms asks a read for `viewBindings`
||| only), so the read rewritten onto `child` alone loses it: with the gate closed the authored read answers no row
||| and the rewritten one answers `child`'s. A `ClaimBound` or `ConstBound` parent keeps its conditions, which are
||| conditions of the term that `onInner` carries onto `child` through the pairs.
export
admittedByViews : PolicyViews r -> List DeclPath -> Holding r w -> Bool
admittedByViews views ps (MkHolding (MkInclusionFact _ child _ parent _ _) _) =
  all admissibleFor ps
  where
    rowSafe : ClaimBinding r -> Bool
    rowSafe b = case b.via of
      ViaClaim => True
      ViaMapping m _ _ => m /= parent
    gateSafe : RosterGate r -> Bool
    gateSafe g = g.roster /= parent && all rowSafe (neToList g.claims)
    parentUngated : ReadGrant r -> Bool
    parentUngated (ReadGranted (RosterBound _ _ _)) = False
    parentUngated _ = True
    admissibleFor : DeclPath -> Bool
    admissibleFor p = case viewsOf views p of
      NoViews => False
      ViewsFound vf => parentUngated (readGrant vf parent) && case readGrant vf child of
        NoRead => False
        ReadReleased _ => False
        ReadThroughBody => True
        ReadThroughImport => True
        ReadGranted EveryRow => True
        ReadGranted (ConstBound _) => True
        ReadGranted (ClaimBound bs _) => all rowSafe (neToList bs)
        ReadGranted (RosterBound gs bs _) => all rowSafe bs && all gateSafe (neToList gs)

||| The statement's optimizer facts narrowed to inclusions admitted by every serving principal's `PolicyViews`.
export
factsForPrincipals : PolicyViews r -> List DeclPath -> OptFacts r -> OptFacts r
factsForPrincipals views ps (MkOptFacts sz pr incs) =
  MkOptFacts sz pr (filter (admittedByViews views ps) incs)

||| The statement's optimizer facts with all inclusion eliminations disabled (used to forbid `SemijoinByInclusion` if a
||| rewritten term fails post-Opt access verification for any serving principal).
export
withoutInclusions : OptFacts r -> OptFacts r
withoutInclusions (MkOptFacts sz pr _) = MkOptFacts sz pr []
