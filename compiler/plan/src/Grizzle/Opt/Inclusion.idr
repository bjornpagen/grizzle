||| Join elimination by inclusion: the facts it rests on (the schema's native inclusions, over the logical IR's
||| headings) and the evidence that a semijoin reads its inner relation alone.
|||
||| A rule with a semijoin conjunct is built as `let b = (L ⋉ R) in σ π (b)` (Check.Program.regionRule): L one match
||| region over one relation, R one region over one relation under L's row. Where the schema declares an inclusion
||| R(c1..cn) ⊆ L(p1..pn) that every statement leaves holding (a native FOREIGN KEY, `Immediate`), the let is a read of
||| R alone, its filters and head read on R's row through the inclusion's column map, exactly when:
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
import Grizzle.Analysis.Bounds.Term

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

||| An inclusion dependency every statement leaves holding: each row of `child` has a row of `parent` agreeing with it on
||| every pair. Minted from the checked schema's native inclusions enforced at each statement (`inclusionFacts`), over
||| the headings the logical IR reads the two relations at.
public export
data InclusionFact : (0 r : Roster) -> Type where
  MkInclusionFact : (child : QualName) -> (hc : Heading r) -> (parent : QualName) -> (hp : Heading r)
                 -> (pairs : NonEmpty (ColPair hc hp)) -> InclusionFact r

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

||| The schema's inclusions every statement leaves holding: each native inclusion (a sequence's among them) PostgreSQL
||| enforces as a FOREIGN KEY at every statement (`Immediate`; one checked at commit can be broken between statements),
||| over its relations' headings (`heading`, the one Check.Program.relRef gives the IR's atoms). One walk of the
||| constraints.
export
inclusionFacts : (s : CheckedSchema) -> Outcome (List (InclusionFact (rosterOf (envOf s))))
inclusionFacts s = mapOutcome concat (gatherAll factOf (declarations (envOf s) KConstraint))
  where
    native : ResolvedInclusion s -> Outcome (List (InclusionFact (rosterOf (envOf s))))
    native i = case nativeEnforcement i of
      AtCommit => Done []
      Immediate _ =>
        let hc = heading (envOf s) (nativeChild i)
            hp = heading (envOf s) (nativeParent i) in
        mapOutcome (\found => case found of
                       Found (p :: ps) => [MkInclusionFact (declName (envOf s) (nativeChild i)) hc
                                             (declName (envOf s) (nativeParent i)) hp (MkNonEmpty p ps)]
                       _ => [])
          (pairsAt hc hp (map (\pr => (columnPos pr.childColumn, columnPos pr.parentColumn)) (neToList (nativePairs i))))

    factOf : Decl (envOf s) KConstraint -> Outcome (List (InclusionFact (rosterOf (envOf s))))
    factOf d = case constraintRole s d of
      InclusionOf _ (NativeInclusion i) => native i
      SequenceOf q => native q.inclusion
      _ => Done []

||| The inclusion of `child` (at heading `hc`) in `parent` (at `hp`) the facts declare, with its place among them.
public export
data DeclaredBetween : List (InclusionFact r) -> QualName -> Heading r -> QualName -> Heading r -> Type where
  IsDeclared : (pairs : NonEmpty (ColPair hc hp)) -> (0 declared : Elem (MkInclusionFact nc hc np hp pairs) incs)
            -> DeclaredBetween {r} incs nc hc np hp

||| The first inclusion of `child` in `parent` the facts declare.
export
declaredBetween : (incs : List (InclusionFact r)) -> (nc : QualName) -> (hc : Heading r) -> (np : QualName) -> (hp : Heading r)
               -> Lookup (DeclaredBetween incs nc hc np hp)
declaredBetween [] _ _ _ _ = Missing
declaredBetween (MkInclusionFact c hc' p hp' ps :: rest) nc hc np hp =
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
||| the facts declare (its place among them), the let read on R's row through its pairs (the equation `onInner`
||| computed it by), and the three decided conditions on its correlation and keys (the module header). Nothing else
||| builds the contractum (`eliminated`), so no elimination stands without them.
public export
data Eliminates : List (InclusionFact r) -> Rel {r} renv cenv h -> Type where
  MkEliminates : {0 incs : List (InclusionFact r)} -> {0 nL : QualName} -> {nR : QualName} -> {0 hL, b, rh : Heading r}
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
              -> (0 declared : Elem (MkInclusionFact nR hR nL hL pairs) incs)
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
eliminates : (incs : List (InclusionFact r)) -> (q : Rel {r} renv cenv h) -> Lookup (Eliminates incs q)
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

||| What the optimizer reads besides the terms, one per installation: the catalogue's sizes (Analysis.Bounds.Term) and
||| the inclusions every statement leaves holding (`inclusionFacts`).
public export
record OptFacts (0 r : Roster) where
  constructor MkOptFacts
  sizes : SizeEnv
  inclusions : List (InclusionFact r)
