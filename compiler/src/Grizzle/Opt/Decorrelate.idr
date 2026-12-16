||| Decorrelation: a dependent join whose right side reads nothing of the left row is an ordinary join, and one over a
||| left side with no proved cap whose right side is a region is unnested by lateral region fusion, so no right side is
||| evaluated once per row of an unbounded left side (architecture v6 section 2.1 "Optimizer": a correlated evaluation
||| is kept only under a proved outer cap, where every inner probe is planned as an indexed seek). Lateral region fusion
||| is not Neumann's domain rule (Neumann and Kemper, BTW 2015: the right side over D = the distinct left columns it
||| reads, joined back): it needs no domain, and for bags m(x) = sum over left rows l of m_left(l) * m_R[l](x), given R
||| has one row per binding (`oneRowPerBinding`).
|||
||| The left side becomes one more atom of the right side's region, first in rule order. A region's row context ends with its correlation context,
||| so the left row, correlation row 0 of the right side, is at the same position of the new region's row context as the
||| new atom: the selection and the head are read unchanged, and only the atoms move to the let's environment.
|||
||| Left as it is, for the plan to decide: a dependent semijoin or antijoin (PostgreSQL unnests an EXISTS whose right side
||| is a join into a hash semi- or antijoin itself, and runs an uncorrelated one once), a dependent join under a proved
||| cap (a correlated loop of a constant number of indexed probes), and one whose right side is not a region (an
||| aggregation per left row, a limit per left row). Plan selection refuses a correlated loop over an unbounded side.
|||
||| Measure (pass `Decorrelation`, `Opt.Passes`): the number of dependent joins; each rule removes one.
module Grizzle.Opt.Decorrelate

import Decidable.Equality
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Refusal
import Grizzle.Analysis.Closure
import Grizzle.Analysis.Bounds
import Grizzle.Analysis.Bounds.Term
import Grizzle.Opt.Rewrite
import Grizzle.Opt.Rules.Region
import Grizzle.Opt.Rules.Simplify

%default total

--------------------------------------------------------------------------------------------------------------------
-- Independent right sides

||| The pair of a left side and an independent right side, projected: both let-bound, read by a region of two atoms
||| whose row context is exactly the dependent join's output context (right row 0, left row 1), so its head is the
||| dependent join's projection itself. A bag head keeps one row per pair.
independentPair : (hd : (Heading r)) -> HeadingOf {r} l -> HeadingOf rh -> Rel renv cenv l -> Rel renv cenv rh
               -> Proj (rh :: l :: cenv) (attributes hd) -> Rel renv cenv hd
independentPair hd (MkHeadingOf l) (MkHeadingOf rh) left right p =
  mkLet left (mkLet (weakenLets right)
    (mkJoin hd (AtomsSnoc (AtomsSnoc AtomsNil (AtomLet l (MkLetIx 1 Refl))) (AtomLet rh (MkLetIx 0 Refl))) [] p BagHead))

||| The independent pair is a bag, whatever its sides' headings.
0 pairIsBag : (hd : (Heading r)) -> (hl : HeadingOf l) -> (hr : HeadingOf rh) -> (left : Rel renv cenv l)
           -> (right : Rel renv cenv rh) -> (p : Proj (rh :: l :: cenv) (attributes hd))
           -> rowsOf (independentPair hd hl hr left right p) = BagHead
pairIsBag _ (MkHeadingOf _) (MkHeadingOf _) _ _ _ = Refl

||| DecorrelateIndependent: an inner dependent join whose right side reads no left row (`strengthenRel` moves the right
||| side out of the left row's context; it re-reads every term, so it alone decides) is the projected product of the
||| two, where both sides are total (`IndependentSidesTotal`): over an empty left side the join evaluated the right side
||| at no row, the product may evaluate it once; and the product may skip the left side where the right one is empty,
||| where the join evaluated it whole. A dependent semijoin or antijoin over an independent right side is left: the
||| lowering prints it as an uncorrelated EXISTS, which PostgreSQL evaluates once, as a one-time filter (an InitPlan).
export
decorrelateIndependent : (q : Rel {r} renv cenv h) -> Contract DecorrelateIndependent q
decorrelateIndependent (DJoin DInner (Join _ AtomsNil _ _ _ _) _ (InnerOut _ _) _) = NoRedex
decorrelateIndependent (DJoin DInner (DJoin _ _ _ _ _) _ (InnerOut _ _) _) = NoRedex
decorrelateIndependent (DJoin DInner left right (InnerOut hd p) _) =
  case (graded (relGrade left), graded (relGrade right)) of
    (IsTotal l, IsTotal rt) => case strengthenRel (Thinned (Drop ThinId)) right of
      StrongRel right' =>
        linked (independentPair hd (headingOfRel left) (headingOfRel right') left right' p) (IndependentSidesTotal l rt)
                   (SameRows (pairIsBag hd (headingOfRel left) (headingOfRel right') left right' p)) (EntailedKeys Refl)
      RelReadsDropped  => NoRedex
    _ => NoRedex
decorrelateIndependent _ = NoRedex

--------------------------------------------------------------------------------------------------------------------
-- Lateral region fusion

||| The right side's atoms with the left side as their first atom, in the let's environment: the left row moves from
||| correlation row 0 to an atom row at the same position of the row context, so the row context is unchanged. An atom
||| that is a call reading the left row has no image (a call's arguments are over the correlation context, and the left
||| row is no longer in it).
data Lifted : Type -> Type where
  LiftedTo      : t -> Lifted t
  CallReadsLeft : Lifted t

liftAtom : Atom {r} renv (l :: cenv) x -> Lifted (Atom (l :: renv) cenv x)
liftAtom (AtomRel ref)         = LiftedTo (AtomRel ref)
liftAtom (AtomDerived ref)     = LiftedTo (AtomDerived ref)
liftAtom (AtomLet hd ix)       = LiftedTo (AtomLet hd (letThin (Drop ThinId) ix))
liftAtom (AtomRows p hd)       = LiftedTo (AtomRows p hd)
liftAtom (AtomValues hd rows)  = LiftedTo (AtomValues hd rows)
liftAtom (AtomCall fn hd args) = case strengthenNamed (Thinned (Drop ThinId)) args of
  StrongNamed args' => LiftedTo (AtomCall fn hd args')
  NamedReadDropped  => CallReadsLeft

liftAtoms : HeadingOf {r} l -> Atoms renv (l :: cenv) out -> Lifted (Atoms (l :: renv) cenv out)
liftAtoms (MkHeadingOf l) AtomsNil = LiftedTo (AtomsSnoc AtomsNil (AtomLet l (MkLetIx 0 Refl)))
liftAtoms hl (AtomsSnoc rest a) = case (liftAtoms hl rest, liftAtom a) of
  (LiftedTo rest', LiftedTo a') => LiftedTo (AtomsSnoc rest' a')
  _                             => CallReadsLeft
-- a builtin's arguments read the rows below it, where the left row is now the first atom at the same position
liftAtoms hl (AtomsBuiltin rest b hd) = case liftAtoms hl rest of
  LiftedTo rest' => LiftedTo (AtomsBuiltin rest' b hd)
  CallReadsLeft  => CallReadsLeft

||| Whether a region's rows are one per binding: a bag head, or a set head whose terms determine every atom (no two
||| bindings give one row, so removing duplicates removes none; the closure's `uniqueOutput`, resting on `AxUniqueKey`).
data RowsPerBinding : Type where
  OneRowPerBinding : RowsPerBinding
  ||| Two bindings may give one row (or the region is proved empty: nothing to fuse).
  MayRepeat : RowsPerBinding
  ||| The closure refused a region Logical.Rel built: an internal error, never a decline.
  Broken : Ice -> RowsPerBinding

oneRowPerBinding : (hd : (Heading r)) -> (atoms : Atoms {r} renv cenv out) -> (sel : List (Expr out TyBool))
                -> (p : Proj out (attributes hd)) -> SetOrBag -> MaskOf (regionMask atoms sel p) -> RowsPerBinding
oneRowPerBinding _ _ _ _ BagHead _ = OneRowPerBinding
oneRowPerBinding hd atoms sel p SetHead m =
  case closureAt hd atoms sel p SetHead m AtRoot of
    Done (Consistent f) => case uniqueOutput f (headTerms f) of
      IsUnique _  => OneRowPerBinding
      NotUnique _ => MayRepeat
    Done (EmptyRegion _) => MayRepeat
    Refused _ => Broken (MkIce InOptDecorrelate (Rejected RegionRefused WholeInstallation))
    Internal i => Broken i

||| `left djoin R(left)` as the body of a let of its left side, where that is exact: R a region of one row per binding
||| (`oneRowPerBinding`; a set-headed R that could merge two bindings has none), both sides total, and no call of R
||| reading the left row. The body is one region over the left side (its first atom, the let) and R's atoms, R's
||| selection, and the dependent join's projection read through R's head; a bag, one row per binding.
public export
data Lifting : {0 r : Roster} -> {0 renv, cenv : List (Heading r)} -> {0 l, rh : Heading r}
            -> Rel {r} renv cenv l -> Rel {r} renv (l :: cenv) rh -> (hd : Heading r) -> Type where
  LiftsTo : {0 r : Roster} -> {0 renv, cenv : List (Heading r)} -> {0 l, rh, hd : Heading r}
         -> {0 left : Rel {r} renv cenv l} -> {0 right : Rel {r} renv (l :: cenv) rh}
         -> (0 lt : relGrade left = Total) -> (0 rt : relGrade right = Total) -> (body : Rel {r} (l :: renv) cenv hd)
         -> (0 bag : rowsOf body = BagHead) -> Lifting left right hd
  NoLift : {0 r : Roster} -> {0 renv, cenv : List (Heading r)} -> {0 l, rh, hd : Heading r}
        -> {0 left : Rel {r} renv cenv l} -> {0 right : Rel {r} renv (l :: cenv) rh} -> Lifting left right hd
  ||| The closure refused a region Logical.Rel built: an internal error.
  LiftBroken : {0 r : Roster} -> {0 renv, cenv : List (Heading r)} -> {0 l, rh, hd : Heading r}
            -> {0 left : Rel {r} renv cenv l} -> {0 right : Rel {r} renv (l :: cenv) rh} -> Ice -> Lifting left right hd

-- Whether `left` is a child's parent rows (`Plan.Catalogue.parentRowsRel`: one `AtomRows RowsOfParent l`, empty
-- selection, identity projection, bag head). Lifting under `parentRowsRel` places `AtomRows RowsOfParent l` directly
-- in the lifted binding region so the parent-rows occurrence stays in the top FROM (`UnderParents`), and `Simplify`'s
-- `letDead` drops the unused outer `Let left`.
isIdProj : (l : Heading r) -> Proj {r} (l :: cenv) (attributes l) -> Bool
isIdProj l p = go 0 (attributes l) p
  where
    go : Nat -> (fs : List (Attribute r)) -> Proj {r} (l :: cenv) fs -> Bool
    go _ [] ProjNil = True
    go k (_ :: fs) (ProjCons (ECol (MkRowIx Z _) (MkColIx pos _ _)) rest) = k == pos && go (S k) fs rest
    go _ (_ :: _) (ProjCons _ _) = False

isParentRows : Rel {r} renv cenv l -> Lookup (HeadingOf {r} l)
isParentRows (Join l (AtomsSnoc AtomsNil (AtomRows RowsOfParent lp)) [] lhead BagHead _) =
  case decEq lp l of
    Yes Refl => if isIdProj l lhead then Found (MkHeadingOf l) else Missing
    No _ => Missing
isParentRows _ = Missing

-- The right side's atoms with `AtomRows RowsOfParent l` as their first atom (in `(l :: renv)`, reading no let 0).
liftAtomsParent : (l : Heading r) -> Atoms {r} renv (l :: cenv) out -> Lifted (Atoms (l :: renv) cenv out)
liftAtomsParent l AtomsNil = LiftedTo (AtomsSnoc AtomsNil (AtomRows RowsOfParent l))
liftAtomsParent l (AtomsSnoc rest a) = case (liftAtomsParent l rest, liftAtom a) of
  (LiftedTo rest', LiftedTo a') => LiftedTo (AtomsSnoc rest' a')
  _                             => CallReadsLeft
liftAtomsParent l (AtomsBuiltin rest b hd) = case liftAtomsParent l rest of
  LiftedTo rest' => LiftedTo (AtomsBuiltin rest' b hd)
  CallReadsLeft  => CallReadsLeft

-- Positional attributes of an atom: distinct by construction across atom 0 (`b`) and atom 1 (`l`).
posAttrs : Nat -> Nat -> List (Attribute r) -> List (Attribute r)
posAttrs _ _ [] = []
posAttrs atom j (MkAttribute _ t :: fs) = MkAttribute (Positional atom j) t :: posAttrs atom (S j) fs

-- A projection reading each attribute of `fs` from row 0 (`bl`) at `Positional atom j`.
readPosProj : {0 cenv : List (Heading r)} -> (bl : Heading r) -> (atom, j : Nat) -> (fs : List (Attribute r))
           -> Lookup (Proj {r} (bl :: cenv) fs)
readPosProj _ _ _ [] = Found ProjNil
readPosProj bl atom j (MkAttribute _ t :: fs) = case lookupColNamed bl (Positional atom j) of
  ColFound t' col => case decEq t' t of
    Yes Refl => mapLookup (ProjCons (ECol (MkRowIx Z Refl) col)) (readPosProj bl atom (S j) fs)
    No _ => Missing
  ColMissing => Missing

-- The `j`-th term of a projection, at expected type `t`.
projAtTy : (fs : List (Attribute r)) -> (j : Nat) -> (t : ScalarTy r) -> Proj {r} ctx fs -> Lookup (Expr {r} ctx t)
projAtTy (f :: _) Z t (ProjCons e _) = case decEq (attributeTy f) t of
  Yes Refl => Found e
  No _ => Missing
projAtTy (_ :: fs) (S k) t (ProjCons _ rest) = projAtTy fs k t rest
projAtTy _ _ _ ProjNil = Missing

-- Combine `pb : Proj out fb` (atom 0) and `pl : Proj out fl` (atom 1) into `bl`'s heading.
combineProj : {0 out : List (Heading r)} -> (fs : List (Attribute r))
           -> (fb : List (Attribute r)) -> Proj {r} out fb
           -> (fl : List (Attribute r)) -> Proj {r} out fl
           -> Lookup (Proj {r} out fs)
combineProj [] _ _ _ _ = Found ProjNil
combineProj (MkAttribute (Positional Z j) t :: fs) fb pb fl pl = case projAtTy fb j t pb of
  Found e => mapLookup (ProjCons e) (combineProj fs fb pb fl pl)
  Missing => Missing
combineProj (MkAttribute (Positional (S Z) j) t :: fs) fb pb fl pl = case projAtTy fl j t pl of
  Found e => mapLookup (ProjCons e) (combineProj fs fb pb fl pl)
  Missing => Missing
combineProj (_ :: _) _ _ _ _ = Missing

-- Combined heading carrying `b`'s columns (atom 0) and `l`'s columns (atom 1), with projections back to each.
record CombinedHeading (0 r : Roster) (0 cenv : List (Heading r)) (b, l : Heading r) where
  constructor MkCombined
  heading : Heading r
  projB   : Proj {r} (heading :: cenv) (attributes b)
  projL   : Proj {r} (heading :: cenv) (attributes l)

combinedHeading : {0 cenv : List (Heading r)} -> (b, l : Heading r) -> Lookup (CombinedHeading r cenv b l)
combinedHeading b l = case mkHeading (posAttrs 0 0 (attributes b) ++ posAttrs 1 0 (attributes l)) of
  HeadingOk bl _ => case (readPosProj {cenv} bl 0 0 (attributes b), readPosProj {cenv} bl 1 0 (attributes l)) of
    (Found pb, Found pl) => Found (MkCombined bl pb pl)
    _ => Missing
  AttributeTwice _ => Missing

-- Keys equated to an outer expression (one strengthening past `th`), closed transitively through inner equalities.
outerEquated : {0 r : Roster} -> {0 outer, ctx : List (Heading r)} -> Thin {r} outer ctx -> List (Expr {r} ctx TyBool) -> List (ExprKey r, ExprKey r)
outerEquated th sel =
  let flat = concatMap conjuncts sel
      (direct, inner) = splitEqs flat
   in close (length inner) direct inner
  where
    splitEqs : List (Expr {r} ctx TyBool) -> (List (ExprKey r, ExprKey r), List (ExprKey r, ExprKey r))
    splitEqs [] = ([], [])
    splitEqs (c :: cs) =
      let (ds, is) = splitEqs cs in
      case equalityRead c of
        NotAnEquality => (ds, is)
        EqualityOf a b => case (strengthenExpr (Thinned th) a, strengthenExpr (Thinned th) b) of
          (Strong a', Strong _) => ((exprKey b, exprKey a') :: ds, is)
          (Strong a', ReadsDropped) => ((exprKey b, exprKey a') :: ds, is)
          (ReadsDropped, Strong b') => ((exprKey a, exprKey b') :: ds, is)
          (ReadsDropped, ReadsDropped) => (ds, (exprKey a, exprKey b) :: (exprKey b, exprKey a) :: is)

    lookupKey : ExprKey r -> List (ExprKey r, ExprKey r) -> Lookup (ExprKey r)
    lookupKey _ [] = Missing
    lookupKey k ((x, v) :: xs) = if k == x then Found v else lookupKey k xs

    close : Nat -> List (ExprKey r, ExprKey r) -> List (ExprKey r, ExprKey r) -> List (ExprKey r, ExprKey r)
    close Z known _ = known
    close (S n) known edges =
      let added = concatMap (\(a, b) => case (lookupKey a known, lookupKey b known) of
                                          (Found v, Missing) => [(b, v)]
                                          _ => []) edges in
      case added of
        [] => known
        _ => close n (added ++ known) edges

-- Columns of a projection fixed to an outer expression (directly or via `outerEquated`).
fixedProjCols : {0 r : Roster} -> {0 outer, ctx : List (Heading r)} -> {0 fs : List (Attribute r)}
             -> Thin {r} outer ctx -> List (ExprKey r, ExprKey r)
             -> Nat -> Proj {r} ctx fs -> List (Nat, ExprKey r)
fixedProjCols _ _ _ ProjNil = []
fixedProjCols th eqs j (ProjCons e rest) =
  let more = fixedProjCols th eqs (S j) rest in
  case strengthenExpr (Thinned th) e of
    Strong e' => (j, exprKey e') :: more
    ReadsDropped => case findEq (exprKey e) eqs of
      Found ok => (j, ok) :: more
      Missing => more
  where
    findEq : ExprKey r -> List (ExprKey r, ExprKey r) -> Lookup (ExprKey r)
    findEq _ [] = Missing
    findEq k ((x, v) :: xs) = if k == x then Found v else findEq k xs

-- Intersect two lists of `(colIdx, outerExprKey)` keeping only columns fixed to the exact same outer expression.
intersectFixed : List (Nat, ExprKey r) -> List (Nat, ExprKey r) -> List (Nat, ExprKey r)
intersectFixed xs ys = filter (\(j, k) => any (\(j', k') => j == j' && k == k') ys) xs

-- Columns of `rel`'s output heading guaranteed equal to a single expression over `cenv` across every output row.
mutual
  fixedRelCols : {0 r : Roster} -> {0 renv, cenv : List (Heading r)} -> {0 h : Heading r} -> Rel {r} renv cenv h -> List (Nat, ExprKey r)
  fixedRelCols (Join _ atoms sel proj _ _) =
    let th = atomsThin atoms in
    fixedProjCols th (outerEquated th sel) 0 proj
  fixedRelCols (FacetUnion a b rest _) =
    fixedArms (intersectFixed (fixedRelCols a) (fixedRelCols b)) rest
  fixedRelCols (Let bound (Join _ (AtomsSnoc AtomsNil (AtomLet _ (MkLetIx Z Refl))) selB projB _ _) _) =
    let th = Drop ThinId
        eqs = outerEquated th selB
        bf = fixedRelCols bound in
    fromLet th eqs bf 0 projB
    where
      lookupNat : Nat -> List (Nat, ExprKey r) -> Lookup (ExprKey r)
      lookupNat _ [] = Missing
      lookupNat k ((x, v) :: xs) = if k == x then Found v else lookupNat k xs

      findEq : ExprKey r -> List (ExprKey r, ExprKey r) -> Lookup (ExprKey r)
      findEq _ [] = Missing
      findEq k ((x, v) :: xs) = if k == x then Found v else findEq k xs

      fromLet : {0 b : Heading r} -> {0 fs : List (Attribute r)} -> Thin {r} cenv (b :: cenv) -> List (ExprKey r, ExprKey r) -> List (Nat, ExprKey r)
             -> Nat -> Proj {r} (b :: cenv) fs -> List (Nat, ExprKey r)
      fromLet _ _ _ _ ProjNil = []
      fromLet th eqs bf j (ProjCons e rest) =
        let more = fromLet th eqs bf (S j) rest in
        case strengthenExpr (Thinned th) e of
          Strong e' => (j, exprKey e') :: more
          ReadsDropped => case findEq (exprKey e) eqs of
            Found ok => (j, ok) :: more
            Missing => case e of
              ECol (MkRowIx Z _) col => case lookupNat (colPos col) bf of
                Found ok => (j, ok) :: more
                Missing => more
              _ => more
  fixedRelCols (Let _ body _) = fixedRelCols body
  fixedRelCols (DJoin DSemi l _ SemiOut _) = fixedRelCols l
  fixedRelCols (DJoin DAnti l _ AntiOut _) = fixedRelCols l
  fixedRelCols (OrderLimit input _ _) = fixedRelCols input
  fixedRelCols _ = []

  fixedArms : {0 r : Roster} -> {0 renv, cenv : List (Heading r)} -> {0 h : Heading r} -> List (Nat, ExprKey r) -> List (Rel {r} renv cenv h) -> List (Nat, ExprKey r)
  fixedArms acc [] = acc
  fixedArms [] _ = []
  fixedArms acc (a :: as) = fixedArms (intersectFixed acc (fixedRelCols a)) as

-- Whether an `ExprKey` over `(b0 :: l :: cenv)` reads only `(l :: cenv)` (row >= 1) and columns of `b0` (row 0) in `fixed0`.
mutual
  keyOnlyFixed0 : List Nat -> ExprKey r -> Bool
  keyOnlyFixed0 fixed0 (KCol Z col) = elem col fixed0
  keyOnlyFixed0 _ (KCol (S _) _) = True
  keyOnlyFixed0 _ (KParam _ _) = True
  keyOnlyFixed0 _ (KClaim _ _ _) = True
  keyOnlyFixed0 _ (KLit _ _) = True
  keyOnlyFixed0 _ KTransactionTime = True
  keyOnlyFixed0 fixed0 (KStamp _ _ xs) = keysOnlyFixed0 fixed0 xs
  keyOnlyFixed0 fixed0 (KApply _ xs) = keysOnlyFixed0 fixed0 xs
  keyOnlyFixed0 fixed0 (KCall _ _ ns) = namedOnlyFixed0 fixed0 ns
  keyOnlyFixed0 fixed0 (KAnd a b cs) = keyOnlyFixed0 fixed0 a && keyOnlyFixed0 fixed0 b && keysOnlyFixed0 fixed0 cs
  keyOnlyFixed0 fixed0 (KOr a b cs) = keyOnlyFixed0 fixed0 a && keyOnlyFixed0 fixed0 b && keysOnlyFixed0 fixed0 cs
  keyOnlyFixed0 fixed0 (KNot x) = keyOnlyFixed0 fixed0 x
  keyOnlyFixed0 fixed0 (KCond c a b) = keyOnlyFixed0 fixed0 c && keyOnlyFixed0 fixed0 a && keyOnlyFixed0 fixed0 b
  keyOnlyFixed0 fixed0 (KIn x _ _) = keyOnlyFixed0 fixed0 x
  keyOnlyFixed0 fixed0 (KSumTag _ x) = keyOnlyFixed0 fixed0 x
  keyOnlyFixed0 fixed0 (KSumField x _ _ _) = keyOnlyFixed0 fixed0 x
  keyOnlyFixed0 fixed0 (KSumMake _ _ ns) = namedOnlyFixed0 fixed0 ns
  keyOnlyFixed0 fixed0 (KCases x arms) = keyOnlyFixed0 fixed0 x && armsOnlyFixed0 fixed0 arms

  keysOnlyFixed0 : List Nat -> List (ExprKey r) -> Bool
  keysOnlyFixed0 _ [] = True
  keysOnlyFixed0 fixed0 (x :: xs) = keyOnlyFixed0 fixed0 x && keysOnlyFixed0 fixed0 xs

  namedOnlyFixed0 : List Nat -> List (NamedKey r) -> Bool
  namedOnlyFixed0 _ [] = True
  namedOnlyFixed0 fixed0 (MkNamedKey _ _ x :: xs) = keyOnlyFixed0 fixed0 x && namedOnlyFixed0 fixed0 xs

  armsOnlyFixed0 : List Nat -> List (ArmKey r) -> Bool
  armsOnlyFixed0 _ [] = True
  armsOnlyFixed0 fixed0 (MkArmKey _ x :: xs) = keyOnlyFixed0 fixed0 x && armsOnlyFixed0 fixed0 xs

-- Column indices of row `targetRow` projected verbatim by `p`.
directRowCols : {0 r : Roster} -> {0 ctx : List (Heading r)} -> {0 fs : List (Attribute r)} -> Nat -> Proj {r} ctx fs -> List Nat
directRowCols _ ProjNil = []
directRowCols targetRow (ProjCons e rest) = case e of
  ECol r c => if rowPos r == targetRow then colPos c :: directRowCols targetRow rest else directRowCols targetRow rest
  _ => directRowCols targetRow rest

-- Whether every column index `0 .. n-1` is covered by `covered`.
allColsBelow : Nat -> List Nat -> Bool
allColsBelow Z _ = True
allColsBelow (S k) covered = elem k covered && allColsBelow k covered

-- Columns of `p1 : Proj (rh :: b0 :: l :: cenv) fs` determined solely by `(l :: cenv)`.
fixedAfterStep : {0 r : Roster} -> {0 rh, b0, l : Heading r} -> {0 cenv : List (Heading r)} -> {0 fs : List (Attribute r)}
              -> List Nat -> List Nat -> Nat -> Proj {r} (rh :: b0 :: l :: cenv) fs -> List Nat
fixedAfterStep _ _ _ ProjNil = []
fixedAfterStep fixed0 rFixedByL j (ProjCons e rest) =
  let more = fixedAfterStep fixed0 rFixedByL (S j) rest in
  case strengthenExpr (Thinned (Drop (Drop ThinId))) e of
    Strong _ => j :: more
    ReadsDropped => case e of
      ECol (MkRowIx (S Z) _) col => if elem (colPos col) fixed0 then j :: more else more
      ECol (MkRowIx Z _) col => if elem (colPos col) rFixedByL then j :: more else more
      _ => more

-- Columns of row 0 in `(b :: l :: cenv)` fixed by `selB` to an expression over `(l :: cenv)`.
fixedRow0BySel : {0 r : Roster} -> {0 b, l : Heading r} -> {0 cenv : List (Heading r)}
              -> List (Expr {r} (b :: l :: cenv) TyBool) -> List Nat
fixedRow0BySel selB =
  concatMap (\(k, _) => case k of { KCol Z c => [c]; _ => [] }) (outerEquated (Drop ThinId) selB)

-- A tested binding (`Join` under zero or more `DJoin DSemi/DAnti/DInner`) lifted under `AtomRows RowsOfParent l`: its
-- combined binding heading `bl` carries both `b` and `l` so nested existence tests and lateral steps reading both `b`
-- (row 0) and `l` (row 1) read both from `bl` (row 0). Plain `Join`/`DSemi`/`DAnti` chains keep their base region's
-- atoms/selection/head (`TestedLifted`) for `oneRowPerBinding`; chains with `DJoin DInner` steps track per-parent row
-- uniqueness and fixed columns (`LateralLifted`) so `SetHead` lifts only when every binding yields at most one row.
data LiftedTested : {0 r : Roster} -> (0 renv, cenv : List (Heading r)) -> (0 l, b : Heading r) -> Type where
  TestedLifted : {0 r : Roster} -> {0 renv, cenv : List (Heading r)} -> {0 l : Heading r}
              -> (b, bl : Heading r) -> (bound' : Rel {r} (l :: renv) cenv bl)
              -> (projB : Proj {r} (bl :: cenv) (attributes b))
              -> (projL : Proj {r} (bl :: cenv) (attributes l))
              -> {0 out : List (Heading r)} -> (atoms : Atoms {r} renv (l :: cenv) out)
              -> (sel : List (Expr {r} out TyBool)) -> (pb : Proj {r} out (attributes b)) -> (sb : SetOrBag)
              -> LiftedTested {r} renv cenv l b
  LateralLifted : {0 r : Roster} -> {0 renv, cenv : List (Heading r)} -> {0 l : Heading r}
               -> (b, bl : Heading r) -> (bound' : Rel {r} (l :: renv) cenv bl)
               -> (projB : Proj {r} (bl :: cenv) (attributes b))
               -> (projL : Proj {r} (bl :: cenv) (attributes l))
               -> (uniquePerParent : Bool) -> (fixedCols : List Nat)
               -> LiftedTested {r} renv cenv l b
  NotTested : {0 r : Roster} -> {0 renv, cenv : List (Heading r)} -> {0 l, b : Heading r}
           -> LiftedTested {r} renv cenv l b

liftTested : {0 renv, cenv : List (Heading r)} -> (l : Heading r) -> Rel {r} renv (l :: cenv) b -> LiftedTested {r} renv cenv l b
liftTested l (Join b atoms sel pb sb _) = case liftAtomsParent l atoms of
  CallReadsLeft => NotTested
  LiftedTo atoms' => case combinedHeading {cenv} b l of
    Missing => NotTested
    Found (MkCombined bl pB pL) =>
      case combineProj (attributes bl) (attributes b) pb (attributes l) (thinProj (atomsThin atoms) (identityProj {ctx = cenv} l)) of
        Missing => NotTested
        Found pbl => TestedLifted b bl (mkJoin bl atoms' sel pbl BagHead) pB pL atoms sel pb sb
liftTested l (DJoin DSemi cur inner SemiOut _) = case liftTested l cur of
  NotTested => NotTested
  TestedLifted b bl cur' pB pL atoms sel pb sb =>
    let fromBL = SubstRow pB (SubstRow pL (SubstThin (Drop ThinId)))
        inner' = instRel (Drop ThinId) fromBL NoParams NoRows inner in
    TestedLifted b bl (mkDJoin DSemi cur' inner' SemiOut) pB pL atoms sel pb sb
  LateralLifted b bl cur' pB pL uniq fixed =>
    let fromBL = SubstRow pB (SubstRow pL (SubstThin (Drop ThinId)))
        inner' = instRel (Drop ThinId) fromBL NoParams NoRows inner in
    LateralLifted b bl (mkDJoin DSemi cur' inner' SemiOut) pB pL uniq fixed
liftTested l (DJoin DAnti cur inner AntiOut _) = case liftTested l cur of
  NotTested => NotTested
  TestedLifted b bl cur' pB pL atoms sel pb sb =>
    let fromBL = SubstRow pB (SubstRow pL (SubstThin (Drop ThinId)))
        inner' = instRel (Drop ThinId) fromBL NoParams NoRows inner in
    TestedLifted b bl (mkDJoin DAnti cur' inner' AntiOut) pB pL atoms sel pb sb
  LateralLifted b bl cur' pB pL uniq fixed =>
    let fromBL = SubstRow pB (SubstRow pL (SubstThin (Drop ThinId)))
        inner' = instRel (Drop ThinId) fromBL NoParams NoRows inner in
    LateralLifted b bl (mkDJoin DAnti cur' inner' AntiOut) pB pL uniq fixed
liftTested l (DJoin DInner {l = b0} cur right (InnerOut b1 p1) _) = case (headingOfRel cur, liftTested l cur) of
  (MkHeadingOf b0Val, TestedLifted _ bl0 cur' pB0 pL0 atoms0 sel0 pb0 BagHead) =>
    let uniq0 = case atoms0 of
                  AtomsNil => True
                  _ => case oneRowPerBinding b0Val atoms0 sel0 pb0 SetHead (freshMask _) of
                         OneRowPerBinding => True
                         _ => False
        th0 = atomsThin atoms0
        fixed0 = map fst (fixedProjCols th0 (outerEquated th0 sel0) 0 pb0) in
    stepInner b0Val bl0 cur' pB0 pL0 uniq0 fixed0
  (MkHeadingOf b0Val, LateralLifted _ bl0 cur' pB0 pL0 uniq0 fixed0) =>
    stepInner b0Val bl0 cur' pB0 pL0 uniq0 fixed0
  _ => NotTested
  where
    stepInner : (b0Val : Heading r) -> (bl0 : Heading r) -> Rel {r} (l :: renv) cenv bl0
             -> Proj {r} (bl0 :: cenv) (attributes b0) -> Proj {r} (bl0 :: cenv) (attributes l)
             -> Bool -> List Nat -> LiftedTested {r} renv cenv l b1
    stepInner b0Val bl0 cur' pB0 pL0 uniq0 fixed0 = case headingOfRel right of
      MkHeadingOf rh => case combinedHeading {cenv} b1 l of
        Missing => NotTested
        Found (MkCombined bl1 pB1 pL1) =>
          let fromBL0 = SubstRow pB0 (SubstRow pL0 (SubstThin (Drop ThinId)))
              right' = instRel (Drop ThinId) fromBL0 NoParams NoRows right
              p1OnBL0 = substProj (SubstKeep fromBL0) p1
              pL0UnderRh = thinProj (Drop ThinId) pL0 in
          case combineProj (attributes bl1) (attributes b1) p1OnBL0 (attributes l) pL0UnderRh of
            Missing => NotTested
            Found pbl1 =>
              let rIsSet = case rowsOf right of { SetHead => True; BagHead => False }
                  rFixedPairs = fixedRelCols right
                  rFixedInParent = map fst rFixedPairs
                  rFixedByL = map fst (filter (\(_, k) => keyOnlyFixed0 fixed0 k) rFixedPairs)
                  b0Covered = allColsBelow (length (attributes b0Val)) (directRowCols 1 p1 ++ fixed0)
                  rhCovered = allColsBelow (length (attributes rh)) (directRowCols 0 p1 ++ rFixedInParent)
                  uniq1 = uniq0 && rIsSet && b0Covered && rhCovered
                  fixed1 = fixedAfterStep fixed0 rFixedByL 0 p1 in
              LateralLifted b1 bl1 (mkDJoin DInner cur' right' (InnerOut bl1 pbl1)) pB1 pL1 uniq1 fixed1
liftTested _ _ = NotTested

liftBareTested : (left : Rel {r} renv cenv l) -> (orig : Rel renv (l :: cenv) rh) -> (hd : Heading r)
              -> Proj (rh :: l :: cenv) (attributes hd) -> Lifting left orig hd
liftBareTested left orig hd p =
  case (isParentRows left, graded (relGrade left), graded (relGrade orig)) of
    (Found (MkHeadingOf l), IsTotal lt, IsTotal rt) => case liftTested {cenv} l orig of
      NotTested => NoLift
      TestedLifted b bl bound' pB pL atoms sel pb sb =>
        case oneRowPerBinding b atoms sel pb sb (freshMask _) of
          MayRepeat => NoLift
          Broken i => LiftBroken i
          OneRowPerBinding =>
            let fromBL = SubstRow pB (SubstRow pL (SubstThin (Drop ThinId)))
                p' = substProj fromBL p in
            LiftsTo lt rt (mkLet bound' (mkJoin hd (AtomsSnoc AtomsNil (AtomLet bl (MkLetIx 0 Refl))) [] p' BagHead)) Refl
      LateralLifted _ bl bound' pB pL _ _ =>
        let fromBL = SubstRow pB (SubstRow pL (SubstThin (Drop ThinId)))
            p' = substProj fromBL p in
        LiftsTo lt rt (mkLet bound' (mkJoin hd (AtomsSnoc AtomsNil (AtomLet bl (MkLetIx 0 Refl))) [] p' BagHead)) Refl
    _ => NoLift

export
lateralLift : (left : Rel {r} renv cenv l) -> (right : Rel renv (l :: cenv) rh) -> (hd : Heading r)
           -> Proj (rh :: l :: cenv) (attributes hd) -> Lifting left right hd
-- (a) An unlimited order on the inner side changes neither its rows nor their multiplicities (when total); strip it
-- and lift its input (the outer order on the dependent join carries the child's contract order).
lateralLift left orig@(OrderLimit inner (ExactOrder _ Unlimited) _) hd p =
  case graded (relGrade orig) of
    IsTotal rt => case lateralLift left inner hd p of
      LiftsTo lt _ body bag => LiftsTo lt rt body bag
      NoLift => NoLift
      LiftBroken i => LiftBroken i
    MayRaises => NoLift
lateralLift left@(DJoin _ _ _ _ _) (Join _ _ _ _ _ _) _ _ = NoLift
lateralLift left (Join rh atoms sel rhead sb m) hd p =
  case (graded (relGrade left), graded (relGrade (Join rh atoms sel rhead sb m))) of
    (IsTotal lt, IsTotal rt) => case oneRowPerBinding rh atoms sel rhead sb m of
      MayRepeat => NoLift
      Broken i => LiftBroken i
      OneRowPerBinding => case liftAtoms (headingOfRel left) atoms of
        LiftedTo atoms' =>
          LiftsTo lt rt (mkJoin hd atoms' sel (substProj (SubstRow rhead (SubstThin (atomsThin atoms))) p) BagHead) Refl
        CallReadsLeft => NoLift
    _ => NoLift
-- (b1) Let-of-tested under total `parentRowsRel`: lift the tested binding directly over `AtomRows RowsOfParent l`,
-- preserving `SetHead` DISTINCT semantics via `oneRowPerBinding` on the base region + outer projection.
lateralLift left orig@(Let bound (Join rh (AtomsSnoc AtomsNil (AtomLet b (MkLetIx Z Refl))) selB projB sb _) _) hd p =
  case (isParentRows left, graded (relGrade left), graded (relGrade orig)) of
    (Found (MkHeadingOf l), IsTotal lt, IsTotal rt) => case liftTested {cenv} l bound of
      NotTested => NoLift
      TestedLifted _ bl bound' pB pL atoms sel pb BagHead =>
        let s = throughHead atoms pb
            rsel = sel ++ substList s selB
            rhead = substProj s projB in
        case oneRowPerBinding rh atoms rsel rhead sb (freshMask _) of
          MayRepeat => NoLift
          Broken i => LiftBroken i
          OneRowPerBinding =>
            let fromBL = SubstRow pB (SubstRow pL (SubstThin (Drop ThinId)))
                selB' = substList fromBL selB
                projB' = substProj fromBL projB
                p' = substProj (SubstRow projB' (SubstRow pL (SubstThin (Drop ThinId)))) p in
            LiftsTo lt rt (mkLet bound' (mkJoin hd (AtomsSnoc AtomsNil (AtomLet bl (MkLetIx 0 Refl))) selB' p' BagHead)) Refl
      TestedLifted _ _ _ _ _ _ _ _ SetHead => NoLift
      LateralLifted _ bl bound' pB pL uniq fixed =>
        let canLift = case sb of
              BagHead => True
              SetHead => uniq && allColsBelow (length (attributes b)) (directRowCols 0 projB ++ fixed ++ fixedRow0BySel selB) in
        if canLift
          then let fromBL = SubstRow pB (SubstRow pL (SubstThin (Drop ThinId)))
                   selB' = substList fromBL selB
                   projB' = substProj fromBL projB
                   p' = substProj (SubstRow projB' (SubstRow pL (SubstThin (Drop ThinId)))) p in
               LiftsTo lt rt (mkLet bound' (mkJoin hd (AtomsSnoc AtomsNil (AtomLet bl (MkLetIx 0 Refl))) selB' p' BagHead)) Refl
          else NoLift
    _ => NoLift
-- (b2) Bare `DJoin DSemi/DAnti` under total `parentRowsRel`: lift directly over `AtomRows RowsOfParent l`,
-- preserving `SetHead` DISTINCT semantics via `oneRowPerBinding` on the base region.
lateralLift left orig@(DJoin DSemi _ _ SemiOut _) hd p = liftBareTested left orig hd p
lateralLift left orig@(DJoin DAnti _ _ AntiOut _) hd p = liftBareTested left orig hd p
lateralLift _ _ _ _ = NoLift

||| Lateral region fusion: left djoin R(left) = one region over the left side and R's atoms (`lateralLift`). For each
||| left row the region's bindings with that row are R's bindings under it, so the bag of projected rows is the same,
||| given R has one row per binding and both sides are total (`LateralSidesTotal`: over an empty left side the
||| dependent join evaluated R at no row, the region may evaluate its atoms; and the region may skip the left side
||| where R's atoms are empty). Left under a proved outer cap (a correlated loop of indexed probes).
export
decorrelateLateral : (sizes : SizeEnv) -> (lets : Bindings {r} renv) -> (q : Rel renv cenv h)
                  -> Contract DecorrelateLateral q
decorrelateLateral sizes lets (DJoin DInner left right (InnerOut hd p) _) =
  case outerCap sizes lets left of
    ProvedCap _ => NoRedex
    NoCap => case lateralLift left right hd p of
      LiftsTo lt rt body bag =>
        linked (mkLet left body) (LateralSidesTotal lt rt) (SameRows bag) (EntailedKeys Refl)
      NoLift => NoRedex
      LiftBroken i => Inconsistent i
decorrelateLateral _ _ _ = NoRedex
