||| What a program's terms read, checked against its principal's views: the one read check every proof of
||| Access.ReadWrite rests on, over every term the program evaluates (a read's plan at every nesting depth, a write's
||| inputs, guards and read-backs).
|||
||| The theorem it decides (grade 2 of the directive's four, a checked derivation per term; the finite check is
||| compiler/test/analysis AccessTest). Let V_p(D) be the bag `π_cols σ_rows R` of every relation R the principal p has
||| a Read grant on, at database D and p's claims. If every match region reading an occurrence of R
|||
||| 1. reads (in its selection and projection) only columns of R in the grant's columns or bound to a claim, and
||| 2. for a claim-bound grant, states each binding `R.a = claims.f` among its selection's conjuncts,
|||
||| then that region equals the same region over σ_rows R (each surviving row satisfies the selection, which implies
||| the binding) and reads only the view's columns, so it is a function of V_p(D); by induction over the term (every
||| other node reads only its children's rows, its own terms and the correlation rows its children export) the
||| program's rows, multiplicities and order are a function of V_p(D). Errors are part of the observation: a condition
||| PostgreSQL may evaluate on a hidden row before a row-level binding (it orders a scan's quals by cost, and pushes
||| quals into subqueries) could raise there, and an undecided order breaks ties by physical layout which hidden rows
||| change, so a program reading a row-filtered relation (ClaimBound, ConstBound, or a RosterBound carrying row-level
||| claim or constant equalities) must have only leakproof conditions (AxLeakproofCatalog) and decided orders; one that
||| may raise or tie is refused. A gate-only RosterBound (no row-level equalities) is all-or-nothing: when every gate
||| is open V_p(D) = R (zero hidden rows, identical to EveryRow), and when any gate is closed PostgreSQL evaluates the
||| RLS `USING ((SELECT pr__()))` clause at security_level = 0 strictly before any security_level >= 1 non-leakproof
||| expression, join condition, aggregate, ORDER BY or LIMIT, yielding zero rows and zero errors. A function call's
||| reads are not known to this check, so a call is refused wherever it stands. Permitted disclosures: none beyond
||| V_p(D) (timing excluded).
module Grizzle.Access.Terms

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Scalar.Registry
import Grizzle.Scalar.Interval
import Grizzle.Logical.Expr
import Grizzle.Logical.Computed as Computed
import Grizzle.Logical.Rel
import Grizzle.Logical.Write
import Grizzle.Access.Views
import Grizzle.Logical.Build
import Grizzle.Analysis.Closure as Closure

%hide Grizzle.Analysis.Closure.Bound
%hide Grizzle.Analysis.Closure.RegionFacts
%hide Grizzle.Analysis.Closure.MkRegionFacts

%default total

||| Where a program's refusals point: its principal, its path and its node in the description.
public export
record Site where
  constructor MkSite
  sitePrincipal : DeclPath
  siteProgram : DeclPath
  siteAt : JsonPath

export
refuse : Site -> AccessReason -> Outcome a
refuse s why = Refused (MkNonEmpty (MkRefusal (InDescription s.siteAt) (AccessRefused s.sitePrincipal s.siteProgram why)) [])

export
notYet : Site -> Unimplemented -> Outcome a
notYet s what = Refused (MkNonEmpty (MkRefusal (InDescription s.siteAt) (NotImplemented what)) [])

export
allOf : List (Outcome ()) -> Outcome ()
allOf xs = mapOutcome (const ()) (gatherAll id xs)

-- ---------------------------------------------------------------------------------------------------------------
-- Scalar terms: a call, or a term that can raise an error on a value

||| What a scalar term may do beyond computing a value.
public export
data Effects = Pure | MayRaise | CallsFunction

joinEffects : Effects -> Effects -> Effects
joinEffects CallsFunction _ = CallsFunction
joinEffects _ CallsFunction = CallsFunction
joinEffects MayRaise _ = MayRaise
joinEffects _ MayRaise = MayRaise
joinEffects Pure Pure = Pure

raisesUnless : Bool -> Effects
raisesUnless True = Pure
raisesUnless False = MayRaise

-- Whether applying `f` to valid row values cannot raise an error: `fnLeakproof` plus `numeric` comparisons and
-- `LEAST`/`GREATEST`, whose PostgreSQL `cmp_numerics` never raises (kept out of `Scalar.Registry.leakproofCmp` so
-- claim-policy equality checks still follow `pg_proc.proleakproof`).
leakproofFn : RefinementEq r -> (ScalarFn r) -> Bool
leakproofFn _ (FnCompare _ (TyNumeric _)) = True
leakproofFn _ (FnLeast (TyNumeric _)) = True
leakproofFn _ (FnGreatest (TyNumeric _)) = True
leakproofFn eq f = case fnLeakproof eq f of
  IsLeakproof => True
  NotLeakproof => False

-- Functions whose only failure modes on valid row values are tracked in `Scalar.Registry.fnPreconditions`, so
-- `Logical.Computed.fnProvedUnder` proving every precondition establishes that the application cannot raise.
-- Never includes `FnMatches`, `FnText`, `FnSearch`, `FnCosineDistance`, etc.: those stay gated by `leakproofFn`.
preconditionTracked : ScalarFn r -> Bool
preconditionTracked (FnArith _ _) = True
preconditionTracked (FnCast _ _) = True
preconditionTracked (FnRange (Width _) _) = True
preconditionTracked (FnTime _) = True
preconditionTracked _ = False

isFixed32Digest : {0 r : Roster} -> ScalarFn r -> Bool
isFixed32Digest (FnHmacSha256 _ _) = True
isFixed32Digest _ = False

isFixed32Arg : {0 r : Roster} -> {0 ctx : List (Heading r)} -> {0 ts : List (ScalarTy r)} -> Args {r} ctx ts -> Bool
isFixed32Arg (ArgCons (EApply g _) ArgNil) = isFixed32Digest g
isFixed32Arg _ = False

mutual
  export
  effectsOfWith : RefinementEq r -> Computed.Guards r -> Expr {r} ctx t -> Effects
  effectsOfWith _ _ (ECol _ _) = Pure
  effectsOfWith _ _ (EParam _ _) = Pure
  effectsOfWith _ _ (EClaim _) = Pure
  effectsOfWith _ _ (ELit _ _) = Pure
  effectsOfWith _ _ ETransactionTime = Pure
  effectsOfWith _ _ (EStamp _ _ _) = CallsFunction
  -- a term reading no row (a function of claims, parameters and literals) evaluates alike on every row, so whether it
  -- raises reveals nothing of a hidden one: `folded = lowerAscii(Session.email)` is pure for the reading's purpose; its
  -- arguments keep their own effects (a call among them still calls).
  -- `FnRange Make _` is proved non-empty at typing (`EndsOrdered`, `rangePre Make _ = []`) so it never raises.
  -- Functions whose only failure modes are in `fnPreconditions` are pure when `Logical.Computed.fnProvedUnder` proves
  -- every precondition under the enclosing `ECond` guards.
  effectsOfWith eq env e@(EApply f as) =
    let argEff = argsEffectsWith eq env as in
    if null (exprCols e) then argEff
    else if leakproofFn eq f then argEff
    else case f of
      FnRange Make _ => argEff
      -- RFC 2104 HMAC-SHA-256 always produces exactly 32 bytes, so casting its bytea output to sha256 never fails the
      -- 32-byte length invariant.
      FnCast TyBytea TySha256 =>
        if isFixed32Arg as || (preconditionTracked f && Computed.fnProvedUnder env f as)
          then argEff
          else joinEffects MayRaise argEff
      _ =>
        if preconditionTracked f && Computed.fnProvedUnder env f as
          then argEff
          else joinEffects MayRaise argEff
  effectsOfWith _ _ (ECall _ _ _) = CallsFunction
  effectsOfWith eq env (EAnd x y ys) =
    joinEffects (effectsOfWith eq env x) (joinEffects (effectsOfWith eq env y) (listEffectsWith eq env ys))
  effectsOfWith eq env (EOr x y ys) =
    joinEffects (effectsOfWith eq env x) (joinEffects (effectsOfWith eq env y) (listEffectsWith eq env ys))
  effectsOfWith eq env (ENot x) = effectsOfWith eq env x
  effectsOfWith eq env (ECond c a b) =
    let (holds, fails) = Computed.guardsOf c in
    joinEffects (effectsOfWith eq env c)
      (joinEffects (effectsOfWith eq (holds ++ env) a) (effectsOfWith eq (fails ++ env) b))
  effectsOfWith eq env (EIn x _ _) =
    joinEffects (raisesUnless (leakproofFn eq (FnCompare CmpEq (exprTy x)))) (effectsOfWith eq env x)
  -- Sum tags, fields, constructors and exhaustive cases read composite slots and tags without raising (their inputs
  -- keep their own effects).
  effectsOfWith eq env (ESumTag _ x) = effectsOfWith eq env x
  effectsOfWith eq env (ESumField x _ _ _) = effectsOfWith eq env x
  effectsOfWith eq env (ESumMake _ _ as) = namedEffectsWith eq env as
  effectsOfWith eq env (ECases x (MkCaseArm _ y) as) =
    joinEffects (effectsOfWith eq env x) (joinEffects (effectsOfWith eq env y) (armsEffectsWith eq env as))

  argsEffectsWith : RefinementEq r -> Computed.Guards r -> Args {r} ctx ts -> Effects
  argsEffectsWith _ _ ArgNil = Pure
  argsEffectsWith eq env (ArgCons x xs) = joinEffects (effectsOfWith eq env x) (argsEffectsWith eq env xs)

  namedEffectsWith : RefinementEq r -> Computed.Guards r -> NamedArgs {r} ctx -> Effects
  namedEffectsWith _ _ NamedNil = Pure
  namedEffectsWith eq env (NamedCons _ _ x xs) = joinEffects (effectsOfWith eq env x) (namedEffectsWith eq env xs)

  listEffectsWith : RefinementEq r -> Computed.Guards r -> List (Expr {r} ctx t) -> Effects
  listEffectsWith _ _ [] = Pure
  listEffectsWith eq env (x :: xs) = joinEffects (effectsOfWith eq env x) (listEffectsWith eq env xs)

  armsEffectsWith : RefinementEq r -> Computed.Guards r -> List (CaseArm {r} ctx t) -> Effects
  armsEffectsWith _ _ [] = Pure
  armsEffectsWith eq env (MkCaseArm _ x :: rest) = joinEffects (effectsOfWith eq env x) (armsEffectsWith eq env rest)

export
effectsOf : RefinementEq r -> Expr {r} ctx t -> Effects
effectsOf eq = effectsOfWith eq []

projCols : Proj {r} ctx fs -> List (Nat, Nat)
projCols ProjNil = []
projCols (ProjCons e rest) = exprCols e ++ projCols rest

-- ---------------------------------------------------------------------------------------------------------------
-- What the terms read

||| Whether every condition of the terms is leakproof.
public export
data Conditions = AllLeakproof | SomeMayRaise

||| Whether every order of the terms decides every row: an exact order over every column of the ordered relation (two
||| rows it ties are equal, so their order is unobservable), or an order that may leave ties, which PostgreSQL breaks by
||| the rows' physical layout, and a hidden row changes that layout (an update that cannot stay on its page moves its
||| row), so a tie's order and a LIMIT's chosen rows are not a function of the view.
public export
data RowOrdering = OrdersDecided | TiesByLayout

||| What a program's terms read: each relation with the columns read of it, the claim-bound relations among them, and
||| whether every condition is leakproof.
public export
record Reading where
  constructor MkReading
  readColumns : TotalMap QualName (List AttrName)
  claimBound : List QualName
  conditions : Conditions
  ordering : RowOrdering

export
nothingRead : Reading
nothingRead = MkReading emptyMap [] AllLeakproof OrdersDecided

joinConditions : Conditions -> Conditions -> Conditions
joinConditions AllLeakproof AllLeakproof = AllLeakproof
joinConditions _ _ = SomeMayRaise

joinOrdering : RowOrdering -> RowOrdering -> RowOrdering
joinOrdering OrdersDecided OrdersDecided = OrdersDecided
joinOrdering _ _ = TiesByLayout

export
joinReading : Reading -> Reading -> Reading
joinReading a b =
  MkReading (unionMapWith unionInto a.readColumns b.readColumns) (unionInto a.claimBound b.claimBound)
            (joinConditions a.conditions b.conditions) (joinOrdering a.ordering b.ordering)

withConditions : Conditions -> Reading -> Reading
withConditions c r = { conditions := joinConditions c r.conditions } r

export
joinAll : List Reading -> Reading
joinAll = foldl joinReading nothingRead

||| A binding's condition as the refusal names it.
export
bindingText : (ClaimBinding r) -> String
bindingText b = attrNameText b.attribute ++ " = " ++ via b.via
  where
    claimText : String
    claimText = foldr (\f, inner => (case f of { FoldLowerAscii => "lowerAscii("; FoldLowercase => "lowercase(" }) ++ inner ++ ")")
                  (claimsText b.claim ++ "." ++ fieldText b.claim) b.folds
    via : ClaimVia -> String
    via ViaClaim = claimText
    via (ViaMapping m src tgt) = qualText m ++ "." ++ attrNameText tgt ++ " where " ++ attrNameText src ++ " = " ++ claimText

litText : Literal -> String
litText (LitText s) = "'" ++ s ++ "'"
litText (LitInteger i) = show i
litText (LitDecimal d) = d
litText (LitBool True) = "true"
litText (LitBool False) = "false"
litText (LitTyped s) = "'" ++ s ++ "'"
litText (LitSet _ hs) = "{" ++ concat (intersperse "," hs) ++ "}"

||| A constant binding's condition as the refusal names it.
export
constBindingText : ConstBinding r -> String
constBindingText c = attrNameText c.attribute ++ " = " ++ litText c.value

||| Any view row binding's condition as the refusal names it.
export
rowBindingText : RowBinding r -> String
rowBindingText (ByClaim b) = bindingText b
rowBindingText (ByConst c) = constBindingText c

||| What a column of a region equals in every row it yields: a claim (directly or through a mapping) or a constant
||| literal (at a leakproof, non-float type).
public export
data Bound : (0 r : Roster) -> Type where
  ClaimVal : (ClaimSpec r) -> ClaimVia -> Bound r
  ConstVal : (ScalarTy r) -> Literal -> Bound r

export
Eq (Bound r) where
  ClaimVal c v == ClaimVal c' v' = andB (c == c') (v == v')
  ConstVal t l == ConstVal t' l' = andB (constTyMatch t t') (sameConstLit l l')
  _ == _ = False

||| What a region's selection states, as the bindings are read against it: its claim equalities, its column equalities
||| (`(row, column) = (row', column')`), each catalogue relation it reads with its row and heading, and the column
||| bounds already known for its atoms and outer rows (`AtomLet`, outer correlation rows, proved `RowsAdded`, and
||| scoped derived output pins).
public export
record RegionFacts (0 r : Roster) where
  constructor MkRegionFacts
  claimFacts : List (ClaimEq r)
  colFacts : List ((Nat, Nat), (Nat, Nat))
  relFacts : List (Nat, QualName, List (Attribute r))
  known : List ((Nat, Nat), Bound r)

-- A call's argument, its type erased (only its shape is read).
data AnyTerm : List (Heading r) -> Type where
  MkAnyTerm : {0 t : ScalarTy r} -> Expr {r} ctx t -> AnyTerm ctx

-- A projected term, its type erased (only its shape is read).
data Projected : List (Heading r) -> Type where
  MkProjected : {0 t : (ScalarTy r)} -> Expr {r} ctx t -> Projected ctx

-- A projection's terms with their output positions.
projTerms : Nat -> Proj {r} ctx fs -> List (Nat, Projected ctx)
projTerms _ ProjNil = []
projTerms i (ProjCons e rest) = (i, MkProjected e) :: projTerms (S i) rest

notFloat : ScalarTy r -> Bool
notFloat TyFloat4 = False
notFloat TyFloat8 = False
notFloat _ = True

-- Unwraps strictly value-preserving conversions: refinement <-> base (`FnAtBase`, `FnAsRefinement`) and
-- identity/relabel casts (`a == b || relabels a b`).
mutual
  unwrapRelabel : Expr {r} ctx t -> AnyTerm ctx
  unwrapRelabel e@(EApply (FnAtBase _ _ _) args) = unwrapArg e args
  unwrapRelabel e@(EApply (FnAsRefinement _ _) args) = unwrapArg e args
  unwrapRelabel e@(EApply (FnCast a b) args) =
    if a == b || relabels a b then unwrapArg e args else MkAnyTerm e
  unwrapRelabel e = MkAnyTerm e

  unwrapArg : Expr {r} ctx t -> Args {r} ctx ts -> AnyTerm ctx
  unwrapArg _ (ArgCons x ArgNil) = unwrapRelabel x
  unwrapArg e _ = MkAnyTerm e

retagConst : RefinementEq r -> ScalarTy r -> List (Bound r) -> List (Bound r)
retagConst eq target = concatMap (\bnd => case bnd of
  ConstVal _ v => if isConstBindableTy eq target && isConstLit v then [ConstVal target v] else []
  other => [other])

mutual
  ||| The claims and constant literals a scalar term equals in every row of its context, given the known bounds of its
  ||| rows' columns. Unwraps strictly value-preserving conversions: refinement <-> base (`FnAtBase`, `FnAsRefinement`),
  ||| identity/relabel casts (`a == b || relabels a b`), and casts between a direct claim's own refinement and base types.
  termBounds : RefinementEq r -> ((Nat, Nat) -> List (Bound r)) -> Expr {r} ctx t -> List (Bound r)
  termBounds _ _ (EClaim k) = [ClaimVal k ViaClaim]
  termBounds eq _ (ELit t v) = if isConstBindableTy eq t && isConstLit v then [ConstVal t v] else []
  termBounds _ lookupCol (ECol r c) = lookupCol (rowPos r, colPos c)
  termBounds eq lookupCol (EApply (FnAtBase _ b _) args) = retagConst eq b (soleBounds eq lookupCol args)
  termBounds eq lookupCol (EApply (FnAsRefinement q _) args) = retagConst eq (TyRefinement q) (soleBounds eq lookupCol args)
  termBounds eq lookupCol (EApply (FnCast a b) args) =
    let bs = soleBounds eq lookupCol args in
    if a == b || relabels a b then retagConst eq b bs
    else concatMap (\bnd => case bnd of
      ClaimVal k ViaClaim =>
        if (a == claimType k && b == claimBase k) || (a == claimBase k && b == claimType k) then [bnd] else []
      _ => []) bs
  termBounds _ _ _ = []

  soleBounds : RefinementEq r -> ((Nat, Nat) -> List (Bound r)) -> Args {r} ctx ts -> List (Bound r)
  soleBounds eq lookupCol (ArgCons x ArgNil) = termBounds eq lookupCol x
  soleBounds _ _ _ = []

termsOf : Args {r} ctx ts -> List (AnyTerm ctx)
termsOf ArgNil = []
termsOf (ArgCons x xs) = MkAnyTerm x :: termsOf xs

||| The column equalities among a selection's conjuncts (through value-preserving relabels).
colEqsOf : List (Expr {r} ctx TyBool) -> List ((Nat, Nat), (Nat, Nat))
colEqsOf sel = concatMap one (conjuncts sel)
  where
    pair : List (AnyTerm ctx) -> List ((Nat, Nat), (Nat, Nat))
    pair [MkAnyTerm a, MkAnyTerm b] = case (unwrapRelabel a, unwrapRelabel b) of
      (MkAnyTerm (ECol r1 c1), MkAnyTerm (ECol r2 c2)) => [((rowPos r1, colPos c1), (rowPos r2, colPos c2))]
      _ => []
    pair _ = []
    one : Expr {r} ctx TyBool -> List ((Nat, Nat), (Nat, Nat))
    one (EApply (FnCompare CmpEq t) args) = if notFloat t then pair (termsOf args) else []
    one _ = []

-- Column-to-claim equalities stated through value-preserving casts (`FnAtBase`, `FnAsRefinement`, identity/relabel
-- `FnCast`), where `claimEqs` only reads bare `ECol = EClaim`.
castClaimFacts : RefinementEq r -> List (Expr {r} ctx TyBool) -> List ((Nat, Nat), Bound r)
castClaimFacts eq sel = concatMap one (conjuncts sel)
  where
    mutual
      colForClaim : ClaimSpec r -> Expr {r} ctx u -> Lookup (Nat, Nat)
      colForClaim _ (ECol r c) = Found (rowPos r, colPos c)
      colForClaim k (EApply (FnAtBase _ _ _) args) = colForClaimArg k args
      colForClaim k (EApply (FnAsRefinement _ _) args) = colForClaimArg k args
      colForClaim k (EApply (FnCast a b) args) =
        if a == b || relabels a b || (a == claimType k && b == claimBase k) || (a == claimBase k && b == claimType k)
          then colForClaimArg k args else Missing
      colForClaim _ _ = Missing

      colForClaimArg : ClaimSpec r -> Args {r} ctx ts -> Lookup (Nat, Nat)
      colForClaimArg k (ArgCons x ArgNil) = colForClaim k x
      colForClaimArg _ _ = Missing
    side : ScalarTy r -> Expr {r} ctx u -> Expr {r} ctx v -> List ((Nat, Nat), Bound r)
    side t lhs rhs = concatMap (\bnd => case bnd of
        ClaimVal k ViaClaim =>
          let cmpTy = if t == claimType k then claimBase k else t in
          if not (leakproofCmp cmpTy) then [] else case colForClaim k lhs of
            Found cell => [(cell, bnd)]
            Missing => []
        _ => []) (termBounds eq (\_ => []) rhs)
    pair : ScalarTy r -> List (AnyTerm ctx) -> List ((Nat, Nat), Bound r)
    pair t [MkAnyTerm a, MkAnyTerm b] = side t a b ++ side t b a
    pair _ _ = []
    one : Expr {r} ctx TyBool -> List ((Nat, Nat), Bound r)
    one (EApply (FnCompare CmpEq t) args) = if notFloat t then pair t (termsOf args) else []
    one _ = []

-- Column-to-constant equalities among a selection's conjuncts: `col = lit` (through value-preserving relabels, either
-- order), bare boolean column (`r.active` -> `true`), negated boolean column (`not r.archived` -> `false`), and
-- singleton `col IN (lit)`.
constFactsOf : RefinementEq r -> List (Expr {r} ctx TyBool) -> List ((Nat, Nat), Bound r)
constFactsOf eq sel = concatMap one (conjuncts sel)
  where
    side : Expr {r} ctx u -> Expr {r} ctx v -> List ((Nat, Nat), Bound r)
    side lhs rhs = case unwrapRelabel lhs of
      MkAnyTerm (ECol rw cl) =>
        let ct = colTy cl in
        if not (isConstBindableTy eq ct) then []
        else concatMap (\bnd => case bnd of
          ConstVal _ v => if isConstLit v then [((rowPos rw, colPos cl), ConstVal ct v)] else []
          ClaimVal _ _ => []) (termBounds eq (\_ => []) rhs)
      _ => []
    pair : List (AnyTerm ctx) -> List ((Nat, Nat), Bound r)
    pair [MkAnyTerm a, MkAnyTerm b] = side a b ++ side b a
    pair _ = []
    one : Expr {r} ctx TyBool -> List ((Nat, Nat), Bound r)
    one (ECol rw cl) = [((rowPos rw, colPos cl), ConstVal TyBool (LitBool True))]
    one (ENot (ECol rw cl)) = [((rowPos rw, colPos cl), ConstVal TyBool (LitBool False))]
    one (EIn x v []) = case unwrapRelabel x of
      MkAnyTerm (ECol rw cl) =>
        let ct = colTy cl in
        if isConstBindableTy eq ct && isConstLit v then [((rowPos rw, colPos cl), ConstVal ct v)] else []
      _ => []
    one (EApply (FnCompare CmpEq t) args) = if isConstBindableTy eq t then pair (termsOf args) else []
    one _ = []

||| A region's catalogue relations, each with its row (the last atom is row 0, a builtin taking a row of its own).
relsOf : Nat -> Atoms {r} renv cenv out -> List (Nat, QualName, List (Attribute r))
relsOf _ AtomsNil = []
relsOf i (AtomsSnoc rest (AtomRel (MkRelRef q hd _ _))) = (i, q, attributes hd) :: relsOf (S i) rest
relsOf i (AtomsSnoc rest (AtomDerived (MkDerivedRef q hd _))) = (i, q, attributes hd) :: relsOf (S i) rest
relsOf i (AtomsSnoc rest _) = relsOf (S i) rest
relsOf i (AtomsBuiltin rest _ _) = relsOf (S i) rest

positionOf : AttrName -> List (Attribute r) -> Lookup Nat
positionOf n as = indexWhere (\a => attributeName a == n) as

sameBinding : ClaimBinding r -> ClaimBinding r -> Bool
sameBinding a b =
  andB (a.attribute == b.attribute)
    (andB (a.claim == b.claim)
      (andB (a.folds == b.folds) (a.via == b.via)))

sameRowBinding : RowBinding r -> RowBinding r -> Bool
sameRowBinding (ByClaim a) (ByClaim b) = sameBinding a b
sameRowBinding (ByConst a) (ByConst b) = sameConstBinding a b
sameRowBinding _ _ = False

-- Whether every row admitted by `ins` satisfies every condition of `rd` (both roster gates and row bindings).
viewRowsCovers : ViewRows r -> ViewRows r -> Bool
viewRowsCovers _ EveryRow = True
viewRowsCovers EveryRow _ = False
viewRowsCovers ins rd =
  all (\g => any (sameRosterGate g) (rosterGates ins)) (rosterGates rd)
    && all (\rb => any (sameRowBinding rb) (viewBindings ins)) (viewBindings rd)

-- Unfolded claim and constant bindings of a view, positioned on a heading at row `row`.
rowsBindings : List (Attribute r) -> ViewRows r -> Nat -> List ((Nat, Nat), Bound r)
rowsBindings hd rows row = concatMap one (viewBindings rows)
  where
    one : RowBinding r -> List ((Nat, Nat), Bound r)
    one (ByClaim b) = if not (null b.folds) then [] else case positionOf b.attribute hd of
      Found ci => [((row, ci), ClaimVal b.claim b.via)]
      Missing => []
    one (ByConst c) = case positionOf c.attribute hd of
      Found ci => [((row, ci), ConstVal c.ty c.value)]
      Missing => []

-- Known bounds for a region's atoms (`AtomLet` from `renvClaims`, proved `RowsAdded` from `ins`, and any extra row-source
-- bounds supplied by `rowsKnown`, such as parent rows of a nested child or split-read lets) and its outer correlation
-- rows (`cenvClaims`, starting at `atomsCount atoms`).
atomsKnown : (QualName -> InsertGrant r) -> (RowsSource -> List (Nat, Bound r)) -> List (List (Nat, Bound r)) -> List (List (Nat, Bound r))
          -> Nat -> Atoms {r} renv cenv out -> List ((Nat, Nat), Bound r)
atomsKnown _ _ _ cenvClaims i AtomsNil =
  concatMap (\(k, ps) => map (\(col, b) => ((i + k, col), b)) ps) (indexed cenvClaims)
atomsKnown ins rowsKnown renvClaims cenvClaims i (AtomsSnoc rest (AtomLet _ ix)) =
  let mine = case indexList (letPos ix) renvClaims of
               Found ps => map (\(col, b) => ((i, col), b)) ps
               Missing => [] in
  mine ++ atomsKnown ins rowsKnown renvClaims cenvClaims (S i) rest
atomsKnown ins rowsKnown renvClaims cenvClaims i (AtomsSnoc rest (AtomRows src@(RowsAdded q) hd)) =
  let mine = case ins q of
               InsertGranted rows => rowsBindings (attributes hd) rows i
               NoInsert => []
      extra = map (\(col, b) => ((i, col), b)) (rowsKnown src) in
  mine ++ extra ++ atomsKnown ins rowsKnown renvClaims cenvClaims (S i) rest
atomsKnown ins rowsKnown renvClaims cenvClaims i (AtomsSnoc rest (AtomRows src _)) =
  let mine = map (\(col, b) => ((i, col), b)) (rowsKnown src) in
  mine ++ atomsKnown ins rowsKnown renvClaims cenvClaims (S i) rest
atomsKnown ins rowsKnown renvClaims cenvClaims i (AtomsSnoc rest _) =
  atomsKnown ins rowsKnown renvClaims cenvClaims (S i) rest
atomsKnown ins rowsKnown renvClaims cenvClaims i (AtomsBuiltin rest _ _) =
  atomsKnown ins rowsKnown renvClaims cenvClaims (S i) rest

regionFactsWithOut : RefinementEq r -> (QualName -> InsertGrant r) -> (RowsSource -> List (Nat, Bound r)) -> List (List (Nat, Bound r)) -> List (List (Nat, Bound r))
                  -> Atoms {r} renv cenv out -> List (Expr {r} out TyBool) -> List ((Nat, Nat), Bound r) -> RegionFacts r
regionFactsWithOut eq ins rowsKnown renvClaims cenvClaims atoms sel extra =
  MkRegionFacts (claimEqs sel) (colEqsOf sel) (relsOf Z atoms)
    (atomsKnown ins rowsKnown renvClaims cenvClaims Z atoms ++ castClaimFacts eq sel ++ constFactsOf eq sel ++ extra)

regionFacts : RefinementEq r -> (QualName -> InsertGrant r) -> List (List (Nat, Bound r)) -> List (List (Nat, Bound r))
           -> Atoms {r} renv cenv out -> List (Expr {r} out TyBool) -> RegionFacts r
regionFacts eq ins renvClaims cenvClaims atoms sel = regionFactsWithOut eq ins (\_ => []) renvClaims cenvClaims atoms sel []

-- The columns a column equals through a region's column equalities (its class, itself included).
classOf : List ((Nat, Nat), (Nat, Nat)) -> (Nat, Nat) -> List (Nat, Nat)
classOf eqs c = if any (\(a, b) => a == c || b == c) eqs then go (S (length eqs)) [c] (singletonMap c ()) else [c]
  where
    addNew : (List (Nat, Nat), TotalMap (Nat, Nat) ()) -> (Nat, Nat) -> (List (Nat, Nat), TotalMap (Nat, Nat) ())
    addNew st@(xs, seen) x = if memberMap x seen then st else (x :: xs, insertMap x () seen)
    step : TotalMap (Nat, Nat) () -> (List (Nat, Nat), TotalMap (Nat, Nat) ()) -> List ((Nat, Nat), (Nat, Nat)) -> (List (Nat, Nat), TotalMap (Nat, Nat) ())
    step _ acc [] = acc
    step seen acc ((a, b) :: rest) =
      let acc1 = if memberMap a seen then addNew acc b else acc
          acc2 = if memberMap b seen then addNew acc1 a else acc1 in
      step seen acc2 rest
    go : Nat -> List (Nat, Nat) -> TotalMap (Nat, Nat) () -> List (Nat, Nat)
    go Z cs _ = cs
    go (S k) cs seen =
      let (added, seen') = step seen ([], seen) eqs in
      if null added then cs else go k (added ++ cs) seen'

-- Precomputed bounds for every constrained cell `(row, col)` of a region: propagates `reg.claimFacts` and `reg.known`
-- forward across `reg.colFacts`, then (only where a catalogue relation in `reg.relFacts` holds a `ViaClaim` column)
-- derives its `ViaMapping` targets and propagates them across `reg.colFacts`. O(1) when a region has no seeds.
buildBoundsMap : RegionFacts r -> TotalMap (Nat, Nat) (List (Bound r))
buildBoundsMap reg =
  let directSeeds : List ((Nat, Nat), Bound r)
      directSeeds =
        map (\q => ((q.eqRow, q.eqCol), ClaimVal q.eqClaim ViaClaim)) (filter (\q => null q.eqFolds) reg.claimFacts)
        ++ reg.known in
  if null directSeeds then emptyMap
  else
    let phase1 = propagate emptyMap directSeeds
        mappedSeeds = concatMap (mappedForRel phase1) reg.relFacts in
    if null mappedSeeds then phase1 else propagate phase1 mappedSeeds
  where
    addBounds : TotalMap (Nat, Nat) (List (Bound r)) -> (Nat, Nat) -> List (Bound r) -> TotalMap (Nat, Nat) (List (Bound r))
    addBounds m cell bs = insertWithMap (\x, y => nub (x ++ y)) cell bs m
    propagate : TotalMap (Nat, Nat) (List (Bound r)) -> List ((Nat, Nat), Bound r) -> TotalMap (Nat, Nat) (List (Bound r))
    propagate base seeds =
      let byCell = foldl (\m, (cell, b) => addBounds m cell [b]) emptyMap seeds in
      foldl (\m, (cell, bs) => foldl (\acc, c' => addBounds acc c' bs) m (classOf reg.colFacts cell))
            base (mapToList byCell)
    mappedForRel : TotalMap (Nat, Nat) (List (Bound r)) -> (Nat, QualName, List (Attribute r)) -> List ((Nat, Nat), Bound r)
    mappedForRel phase1 (j, m, hj) =
      let cols = zip [0 .. length hj] hj
          viaClaims = concatMap (\(s, a) => case lookupMap (j, s) phase1 of
                        Missing => []
                        Found bs => concatMap (\bnd => case bnd of
                                      ClaimVal k ViaClaim => [(s, attributeName a, k)]
                                      _ => []) bs) cols in
      if null viaClaims then []
      else concatMap (\(t, ta) =>
             concatMap (\(s, srcName, k) => if s == t then [] else [((j, t), ClaimVal k (ViaMapping m srcName (attributeName ta)))]) viaClaims) cols

lookupBounds : TotalMap (Nat, Nat) (List (Bound r)) -> (Nat, Nat) -> List (Bound r)
lookupBounds bmap cell = case lookupMap cell bmap of
  Found bs => bs
  Missing => []

||| Whether a selection states the binding of the atom at row `i` (heading `hd`): the column is named by the
||| occurrence's own heading, so the binding and the occurrence agree by attribute name, never by a position. A binding
||| is stated where the bound column equals, in every row, the claim (directly or through `bmap` when unfolded) or the
||| mapping's target for the claim (`bmap`), the one recognition the write pins (`newRowPins`) read too.
statesBinding : List (Attribute r) -> RegionFacts r -> TotalMap (Nat, Nat) (List (Bound r)) -> Nat -> (ClaimBinding r) -> Bool
statesBinding hd reg bmap i b = case b.via of
  ViaClaim =>
    any (\q => andB (q.eqRow == i) (andB (nameAt hd q.eqCol == Found b.attribute)
                   (andB (q.eqClaim == b.claim) (andB (q.eqFolds == b.folds) (q.eqTy == b.ty))))) reg.claimFacts
    || (null b.folds && case positionOf b.attribute hd of
          Found ci => any (\bnd => case bnd of
                        ClaimVal k ViaClaim => k == b.claim
                        _ => False) (lookupBounds bmap (i, ci))
          Missing => False)
  ViaMapping _ _ _ => case positionOf b.attribute hd of
    Found ci => andB (null b.folds) (any (\bnd => case bnd of
                  ClaimVal k via => andB (k == b.claim) (via == b.via)
                  _ => False) (lookupBounds bmap (i, ci)))
    Missing => False
  where
    nameAt : List (Attribute r) -> Nat -> Lookup AttrName
    nameAt as n = mapLookup attributeName (indexList n as)

statesConstBinding : List (Attribute r) -> TotalMap (Nat, Nat) (List (Bound r)) -> Nat -> ConstBinding r -> Bool
statesConstBinding hd bmap i c = case positionOf c.attribute hd of
  Found ci => any (\bnd => case bnd of
                ConstVal t v => andB (constTyMatch t c.ty) (sameConstLit v c.value)
                ClaimVal _ _ => False) (lookupBounds bmap (i, ci))
  Missing => False

statesRowBinding : List (Attribute r) -> RegionFacts r -> TotalMap (Nat, Nat) (List (Bound r)) -> Nat -> RowBinding r -> Bool
statesRowBinding hd reg bmap i (ByClaim b) = statesBinding hd reg bmap i b
statesRowBinding hd _ bmap i (ByConst c) = statesConstBinding hd bmap i c

namesAt : List (Attribute r) -> List Nat -> List AttrName
namesAt as ps = go Z as
  where
    go : Nat -> List (Attribute r) -> List AttrName
    go _ [] = []
    go n (a :: rest) = if elem n ps then attributeName a :: go (S n) rest else go (S n) rest

||| One occurrence of a catalogue relation at row `i` of its region, against the principal's Read grant.
occurrence : Site -> MissingPinSite -> (QualName -> (ReadGrant r)) -> RegionFacts r -> TotalMap (Nat, Nat) (List (Bound r)) -> List (Nat, Nat) -> Nat -> QualName -> (Heading r) -> Outcome Reading
occurrence s pinSite v eqs bmap used i q hd =
  let cols = namesAt (attributes hd) (map snd (filter (\(r, _) => r == i) used)) in
  case v q of
    NoRead => refuse s (NoReadPolicy q)
    ReadThroughBody => Done (MkReading (singletonMap q cols) [] AllLeakproof OrdersDecided)
    -- a released relation is read only through the reader owner's entry, which runs its body as the owner
    -- (Access.Views.Released, Plan.Catalogue's derived reads): a program runs as the principal's role, which holds no
    -- grant of the base relations the body reads, so no program proof admits it
    ReadReleased _ => refuse s (NoReadPolicy q)
    -- an import read through the principal's barrier view
    ReadThroughImport => Done (MkReading (singletonMap q cols) [] AllLeakproof OrdersDecided)
    ReadGranted EveryRow => Done (MkReading (singletonMap q cols) [] AllLeakproof OrdersDecided)
    -- A gate-only RosterBound (`bs = []`, `cs = []`) is all-or-nothing: when every gate is open, every row of `q` is
    -- visible (zero hidden rows exist, identical to EveryRow); when any gate is closed, PostgreSQL enforces RLS
    -- `USING ((SELECT pr__()))` at security_level = 0 before any security_level >= 1 non-leakproof expression, ORDER BY,
    -- LIMIT or aggregate. A RosterBound combined with row-level claim/const equalities still has hidden rows when open
    -- and stays in claimBound.
    ReadGranted (RosterBound _ [] []) => Done (MkReading (singletonMap q cols) [] AllLeakproof OrdersDecided)
    ReadGranted rows =>
      case map rowBindingText (filter (not . statesRowBinding (attributes hd) eqs bmap i) (viewBindings rows)) of
        [] => Done (MkReading (singletonMap q cols) [q] AllLeakproof OrdersDecided)
        (c :: cs) => refuse s (ReadOutsideView q (MissingConditions pinSite (MkNonEmpty c cs)) 0)

||| A region's atoms, each with its row (the last atom is row 0).
atomsAt : Site -> MissingPinSite -> (QualName -> (ReadGrant r)) -> (QualName -> InsertGrant r) -> RegionFacts r -> TotalMap (Nat, Nat) (List (Bound r)) -> List (Nat, Nat) -> Nat -> Atoms {r} renv cenv out -> Outcome Reading
atomsAt _ _ _ _ _ _ _ _ AtomsNil = Done nothingRead
atomsAt s pinSite v ins eqs bmap used i (AtomsSnoc rest a) =
  mapOutcome (\(x, y) => joinReading x y) (both (one a) (atomsAt s pinSite v ins eqs bmap used (S i) rest))
  where
    one : Atom {r} renv cenv h -> Outcome Reading
    one (AtomRel (MkRelRef q hd _ _)) = occurrence s pinSite v eqs bmap used i q hd
    one (AtomDerived (MkDerivedRef q hd _)) = occurrence s pinSite v eqs bmap used i q hd
    one (AtomCall _ _ _) = notYet s CallWhereAccessProofReads
    -- a let binding, a rows parameter and a VALUES list read no relation of the catalogue: their rows are the
    -- program's own (a let's bound relation is read where it is bound).
    -- The tuples this write added to a relation (`RowsAdded q`) are already proved within `insertGrant v q` by
    -- `insertWithin` and hold no hidden rows; when that insert grant covers `readGrant v q`, reading them needs no
    -- redundant claim join.
    one (AtomRows (RowsAdded q) hd) = case (ins q, v q) of
      (InsertGranted insertRows, ReadGranted readRows) =>
        if viewRowsCovers insertRows readRows
          then let cols = namesAt (attributes hd) (map snd (filter (\(r, _) => r == i) used)) in
               Done (MkReading (singletonMap q cols) [] AllLeakproof OrdersDecided)
          else occurrence s pinSite v eqs bmap used i q hd
      _ => occurrence s pinSite v eqs bmap used i q hd
    one (AtomLet _ _) = Done nothingRead
    one (AtomRows _ _) = Done nothingRead
    one (AtomValues _ _) = Done nothingRead
atomsAt s pinSite v ins eqs bmap used i (AtomsBuiltin rest _ hd) = atomsAt s pinSite v ins eqs bmap used (S i) rest

||| The effects of a node's scalar terms in selection position (a selection, a builtin argument, an order or limit, or a
||| scan-order-sensitive aggregate): a call is refused, and a term that may raise is recorded, since PostgreSQL may
||| evaluate a qual on a hidden row before the claim binding. Projections and aggregations evaluate only on surviving
||| rows, so a raising output expression is tracked in `resRaising` and refused if any enclosing selection reads it.
conditionsOf : Site -> Effects -> Outcome Conditions
conditionsOf s CallsFunction = notYet s CallWhereAccessProofReads
conditionsOf _ MayRaise = Done SomeMayRaise
conditionsOf _ Pure = Done AllLeakproof

||| A floating-point sum or mean depends on the order its rows are added in, and a hidden row can change the order a
||| scan meets the visible ones (its position in the heap): such an aggregate is not a function of the view's bag.
orderSensitive : AggFn -> (ScalarTy r) -> Bool
orderSensitive AggSum TyFloat4 = True
orderSensitive AggSum TyFloat8 = True
orderSensitive AggMean TyFloat4 = True
orderSensitive AggMean TyFloat8 = True
orderSensitive _ _ = False

-- Raising cells `(row, col)` in a `Join` from enclosing `AtomLet`s (`renvRaising`) and correlation rows
-- (`cenvRaising`), positioned identically to `atomsKnown`.
atomsRaisingCells : List (List Nat) -> List (List Nat) -> Nat -> Atoms {r} renv cenv out -> List (Nat, Nat)
atomsRaisingCells _ cenvRaising i AtomsNil =
  concatMap (\(k, cols) => map (\c => (i + k, c)) cols) (indexed cenvRaising)
atomsRaisingCells renvRaising cenvRaising i (AtomsSnoc rest (AtomLet _ ix)) =
  let mine = case indexList (letPos ix) renvRaising of
               Found cols => map (\c => (i, c)) cols
               Missing => [] in
  mine ++ atomsRaisingCells renvRaising cenvRaising (S i) rest
atomsRaisingCells renvRaising cenvRaising i (AtomsSnoc rest _) =
  atomsRaisingCells renvRaising cenvRaising (S i) rest
atomsRaisingCells renvRaising cenvRaising i (AtomsBuiltin rest _ _) =
  atomsRaisingCells renvRaising cenvRaising (S i) rest

-- Raising cells `(row, col)` from a row stack (`[row0Raising, row1Raising, ...]`).
stackRaisingCells : List (List Nat) -> List (Nat, Nat)
stackRaisingCells rows = concatMap (\(k, cols) => map (\c => (k, c)) cols) (indexed rows)

-- Whether any cell in `cols` lies in `raisingCells`.
readsAnyRaising : List (Nat, Nat) -> List (Nat, Nat) -> Bool
readsAnyRaising [] _ = False
readsAnyRaising raisingCells cols = any (\cell => elem cell raisingCells) cols

-- Whether a scalar expression calls a function or may raise (directly or by reading a raising input cell).
exprRaising : RefinementEq r -> List (Nat, Nat) -> Expr {r} ctx t -> (Bool, Bool)
exprRaising eq raisingCells e = case effectsOf eq e of
  CallsFunction => (True, True)
  MayRaise => (False, True)
  Pure => (False, readsAnyRaising raisingCells (exprCols e))

-- Checks a projection's expressions: returns `(hasCall, raisingOutputCols)`.
projRaisingAndCalls : RefinementEq r -> List (Nat, Nat) -> Nat -> Proj {r} ctx fs -> (Bool, List Nat)
projRaisingAndCalls _ _ _ ProjNil = (False, [])
projRaisingAndCalls eq raisingCells i (ProjCons e rest) =
  let (c1, r1) = exprRaising eq raisingCells e
      (c2, r2) = projRaisingAndCalls eq raisingCells (S i) rest in
  (c1 || c2, if r1 then i :: r2 else r2)

-- Checks a `Grouping`'s keys and aggregates: returns `(hasCall, hasOrderSensitive, raisingOutputCols)`.
-- Floating-point `AggSum`/`AggMean` (`orderSensitive`) leaks scan order even on surviving rows, so it stays a
-- region-level `SomeMayRaise` refusal rather than a deferred raising output column.
groupingRaisingAndCalls : RefinementEq r -> List (Nat, Nat) -> Nat -> Grouping {r} ctx fs -> (Bool, Bool, List Nat)
groupingRaisingAndCalls _ _ _ GroupNil = (False, False, [])
groupingRaisingAndCalls eq raisingCells i (GroupKey e rest) =
  let (c1, r1) = exprRaising eq raisingCells e
      (c2, o2, rs) = groupingRaisingAndCalls eq raisingCells (S i) rest in
  (c1 || c2, o2, if r1 then i :: rs else rs)
groupingRaisingAndCalls eq raisingCells i (GroupAgg fn {a = t} e _ rest) =
  let (c1, r1) = exprRaising eq raisingCells e
      o1 = orderSensitive fn t
      (c2, o2, rs) = groupingRaisingAndCalls eq raisingCells (S i) rest in
  (c1 || c2, o1 || o2, if r1 then i :: rs else rs)

-- Which output columns of a relation may evaluate a raising scalar expression (or depend on one from an enclosing
-- `Let` or correlation row). Independent of claim pins (`outPins`), so `Let` and `Fix` compute it before checking
-- their bodies.
mutual
  raisingCols : RefinementEq r -> List (List Nat) -> List (List Nat) -> Rel {r} renv cenv h -> List Nat
  raisingCols eq renvR cenvR (Join _ atoms _ proj _ _) =
    snd (projRaisingAndCalls eq (atomsRaisingCells renvR cenvR Z atoms) Z proj)
  raisingCols eq renvR cenvR (GroupBy _ input g _) =
    let inR = raisingCols eq renvR cenvR input
        (_, _, rs) = groupingRaisingAndCalls eq (stackRaisingCells (inR :: cenvR)) Z g in
    rs
  raisingCols eq renvR cenvR (OrderLimit input _ _) =
    raisingCols eq renvR cenvR input
  raisingCols eq renvR cenvR (FacetUnion a b rest _) =
    nub (raisingCols eq renvR cenvR a ++ raisingCols eq renvR cenvR b ++ armsRaising eq renvR cenvR rest)
  raisingCols eq renvR cenvR (Let bound body _) =
    let bR = raisingCols eq renvR cenvR bound in
    raisingCols eq (bR :: renvR) cenvR body
  raisingCols eq renvR cenvR (Fix base arm _) =
    let r0 = raisingCols eq renvR cenvR base
        cols = case headingOfRel base of MkHeadingOf h => length (attributes h) in
    fixRaising eq renvR cenvR arm (S cols) r0
  raisingCols eq renvR cenvR (DJoin DSemi left _ SemiOut _) =
    raisingCols eq renvR cenvR left
  raisingCols eq renvR cenvR (DJoin DAnti left _ AntiOut _) =
    raisingCols eq renvR cenvR left
  raisingCols eq renvR cenvR (DJoin DInner left right (InnerOut _ p) _) =
    let lR = raisingCols eq renvR cenvR left
        rR = raisingCols eq renvR (lR :: cenvR) right in
    snd (projRaisingAndCalls eq (stackRaisingCells (rR :: lR :: cenvR)) Z p)
  raisingCols eq renvR cenvR (DJoin DMark left _ (MarkOut _ p) _) =
    let lR = raisingCols eq renvR cenvR left in
    snd (projRaisingAndCalls eq (stackRaisingCells ([] :: lR :: cenvR)) Z p)

  armsRaising : RefinementEq r -> List (List Nat) -> List (List Nat) -> List (Rel {r} renv cenv h) -> List Nat
  armsRaising _ _ _ [] = []
  armsRaising eq renvR cenvR (x :: xs) = raisingCols eq renvR cenvR x ++ armsRaising eq renvR cenvR xs

  -- Least fixpoint of raising output columns for `Fix base arm`: monotonic over the finite set of column positions
  -- `0 .. length (attributes h) - 1`, so it reaches a fixpoint within `S (length (attributes h))` steps.
  fixRaising : RefinementEq r -> List (List Nat) -> List (List Nat)
            -> Rel {r} (h :: renv) cenv h -> Nat -> List Nat -> List Nat
  fixRaising _ _ _ _ Z rs = rs
  fixRaising eq renvR cenvR arm (S fuel) rs =
    let next = nub (rs ++ raisingCols eq (rs :: renvR) cenvR arm) in
    if length next == length rs then rs else fixRaising eq renvR cenvR arm fuel next

-- Whether any projection or grouping expression anywhere inside `rel` may raise or call a function (independent of
-- claim pins). A `Let` bound is materialized before its readers' filters run, so inheriting caller claim pins (`req`)
-- into `bound` is sound only when `hasRaisingProj` is `False`.
mutual
  hasRaisingProj : RefinementEq r -> List (List Nat) -> List (List Nat) -> Rel {r} renv cenv h -> Bool
  hasRaisingProj eq renvR cenvR (Join _ atoms _ proj _ _) =
    let (c, rs) = projRaisingAndCalls eq (atomsRaisingCells renvR cenvR Z atoms) Z proj in
    c || not (null rs)
  hasRaisingProj eq renvR cenvR (GroupBy _ input g _) =
    let inR = raisingCols eq renvR cenvR input
        (c, o, rs) = groupingRaisingAndCalls eq (stackRaisingCells (inR :: cenvR)) Z g in
    hasRaisingProj eq renvR cenvR input || c || o || not (null rs)
  hasRaisingProj eq renvR cenvR (OrderLimit input _ _) =
    hasRaisingProj eq renvR cenvR input
  hasRaisingProj eq renvR cenvR (FacetUnion a b rest _) =
    hasRaisingProj eq renvR cenvR a || hasRaisingProj eq renvR cenvR b || armsHasRaisingProj eq renvR cenvR rest
  hasRaisingProj eq renvR cenvR (Let bound body _) =
    let bR = raisingCols eq renvR cenvR bound in
    hasRaisingProj eq renvR cenvR bound || hasRaisingProj eq (bR :: renvR) cenvR body
  hasRaisingProj eq renvR cenvR (Fix base arm _) =
    let r0 = raisingCols eq renvR cenvR base
        cols = case headingOfRel base of MkHeadingOf h => length (attributes h)
        rFix = fixRaising eq renvR cenvR arm (S cols) r0 in
    hasRaisingProj eq renvR cenvR base || hasRaisingProj eq (rFix :: renvR) cenvR arm
  hasRaisingProj eq renvR cenvR (DJoin DSemi left right SemiOut _) =
    let lR = raisingCols eq renvR cenvR left in
    hasRaisingProj eq renvR cenvR left || hasRaisingProj eq renvR (lR :: cenvR) right
  hasRaisingProj eq renvR cenvR (DJoin DAnti left right AntiOut _) =
    let lR = raisingCols eq renvR cenvR left in
    hasRaisingProj eq renvR cenvR left || hasRaisingProj eq renvR (lR :: cenvR) right
  hasRaisingProj eq renvR cenvR (DJoin DInner left right (InnerOut _ p) _) =
    let lR = raisingCols eq renvR cenvR left
        rR = raisingCols eq renvR (lR :: cenvR) right
        (c, rs) = projRaisingAndCalls eq (stackRaisingCells (rR :: lR :: cenvR)) Z p in
    hasRaisingProj eq renvR cenvR left || hasRaisingProj eq renvR (lR :: cenvR) right || c || not (null rs)
  hasRaisingProj eq renvR cenvR (DJoin DMark left right (MarkOut _ p) _) =
    let lR = raisingCols eq renvR cenvR left
        (c, rs) = projRaisingAndCalls eq (stackRaisingCells ([] :: lR :: cenvR)) Z p in
    hasRaisingProj eq renvR cenvR left || hasRaisingProj eq renvR (lR :: cenvR) right || c || not (null rs)

  armsHasRaisingProj : RefinementEq r -> List (List Nat) -> List (List Nat) -> List (Rel {r} renv cenv h) -> Bool
  armsHasRaisingProj _ _ _ [] = False
  armsHasRaisingProj eq renvR cenvR (x :: xs) = hasRaisingProj eq renvR cenvR x || armsHasRaisingProj eq renvR cenvR xs

||| Which term a reading judges: the admitted one before optimisation, or the optimised one as emitted.
public export
data TermJudged = BeforeOpt | AsEmitted

groupKeyPositions : Nat -> Grouping {r} ctx fs -> List Nat
groupKeyPositions _ GroupNil = []
groupKeyPositions i (GroupKey _ rest) = i :: groupKeyPositions (S i) rest
groupKeyPositions i (GroupAgg _ _ _ rest) = groupKeyPositions (S i) rest

noDerivedAtoms : Atoms {r} renv cenv out -> Bool
noDerivedAtoms AtomsNil = True
noDerivedAtoms (AtomsSnoc rest (AtomDerived _)) = False
noDerivedAtoms (AtomsSnoc rest _) = noDerivedAtoms rest
noDerivedAtoms (AtomsBuiltin rest _ _) = noDerivedAtoms rest

-- Whether `cols` (row-0 column positions in an exact ORDER BY) uniquely determines every output row of `rel`:
-- - a `GroupBy` yields at most one row per distinct tuple of its grouping keys (and at most one row when ungrouped),
--   using the same B-tree operator class as `ORDER BY`, so naming all grouping key positions decides every row;
-- - a `Join` without unfolded derived atoms whose selected head terms fix every atom of the region under
--   `Analysis.Closure.uniqueOutput` yields at most one row per ordered key tuple (matching post-Opt `keyedAggregation`);
-- - `Let`, `OrderLimit`, `DSemi` and `DAnti` preserve their body's / input's / left side's uniqueness.
colsDecideRel : {0 renv, cenv : List (Heading r)} -> {0 h : Heading r} -> List Nat -> Rel {r} renv cenv h -> Bool
colsDecideRel cols (GroupBy _ _ g _) = all (\i => elem i cols) (groupKeyPositions Z g)
colsDecideRel cols (Join l atoms sel p sb m) =
  if not (noDerivedAtoms atoms) then False
  else case Closure.closureAt l atoms sel p sb m Closure.AtRoot of
    Done (Closure.EmptyRegion _) => True
    Done (Closure.Consistent f) =>
      let selected = map snd (filter (\(i, _) => elem i cols) (indexed (Closure.headTerms f))) in
      case Closure.uniqueOutput f selected of
        Closure.IsUnique _ => True
        Closure.NotUnique _ => False
    _ => False
colsDecideRel cols (Let _ body _) = colsDecideRel cols body
colsDecideRel cols (OrderLimit inner _ _) = colsDecideRel cols inner
colsDecideRel cols (DJoin DSemi left _ SemiOut _) = colsDecideRel cols left
colsDecideRel cols (DJoin DAnti left _ AntiOut _) = colsDecideRel cols left
colsDecideRel _ _ = False

||| An exact order over every column of the ordered row (row 0 of its context), or over a key that uniquely determines
||| every output row of `input` (a grouping's keys or a base-relation region's unique key), decides every row; any other
||| may tie.
orderingOf : (h : (Heading r)) -> Rel {r} renv cenv h -> OrderSpec {r} cenv h -> RowOrdering
orderingOf _ _ (NearestFirst _ _) = TiesByLayout
orderingOf h input (ExactOrder (MkOrderBy k ks) _) =
  let cols = concatMap colOf (k :: ks) in
  if all (\i => elem i cols) (positions (length (attributes h))) || colsDecideRel cols input
    then OrdersDecided
    else TiesByLayout
  where
    colOf : OrderKey {r} (h :: cenv) -> List Nat
    colOf (MkOrderKey (ECol r c) _) = if rowPos r == 0 then [colPos c] else []
    colOf _ = []
    positions : Nat -> List Nat
    positions Z = []
    positions (S n) = n :: positions n

orderEffects : RefinementEq r -> OrderBy {r} ctx -> Effects
orderEffects eq (MkOrderBy k ks) = foldl (\acc, (MkOrderKey e _) => joinEffects acc (effectsOf eq e)) Pure (k :: ks)

limitEffects : RefinementEq r -> Limit {r} cenv -> Effects
limitEffects eq Unlimited = Pure
limitEffects eq (LimitTo e) = effectsOf eq e

-- What each builtin of a region reads: its arguments' columns, as rows of the region's whole row context (`above` atoms
-- are written after it, and its own row is below them), and its arguments' effects (a builtin's own functions raise on
-- none of their arguments).
atomsUsed : Nat -> Atoms {r} renv cenv out -> List (Nat, Nat)
atomsUsed _ AtomsNil = []
atomsUsed above (AtomsSnoc rest _) = atomsUsed (S above) rest
atomsUsed above (AtomsBuiltin rest b hd) = map (\(r, c) => (r + S above, c)) (builtinCols b) ++ atomsUsed (S above) rest
  where
    builtinCols : Builtin ctx f -> List (Nat, Nat)
    builtinCols (BRest t s) = exprCols t ++ exprCols s
    builtinCols (BSplit t _) = exprCols t
    builtinCols (BSplitLast t _) = exprCols t
    builtinCols (BTokens t) = exprCols t
    builtinCols (BSeries l h) = exprCols l ++ exprCols h
    builtinCols (BSumArm _ c _ _ _ _) = exprCols c

atomsEffects : RefinementEq r -> Atoms {r} renv cenv out -> Effects
atomsEffects eq AtomsNil = Pure
atomsEffects eq (AtomsSnoc rest _) = atomsEffects eq rest
atomsEffects eq (AtomsBuiltin rest b hd) = joinEffects (builtinEffects eq b) (atomsEffects eq rest)
  where
    builtinEffects : RefinementEq r -> Builtin {r} ctx f -> Effects
    builtinEffects eq (BRest t s) = joinEffects (effectsOf eq t) (effectsOf eq s)
    builtinEffects eq (BSplit t _) = effectsOf eq t
    builtinEffects eq (BSplitLast t _) = effectsOf eq t
    builtinEffects eq (BTokens t) = effectsOf eq t
    builtinEffects eq (BSeries l h) = joinEffects (effectsOf eq l) (effectsOf eq h)
    builtinEffects eq (BSumArm _ c _ _ _ _) = effectsOf eq c

-- ---------------------------------------------------------------------------------------------------------------
-- Single-pass claim propagation and read checking across relational operators

||| The claims and constant literals a term equals in every row of its region, read off the region's precomputed bounds
||| map.
claimOfTerm : RefinementEq r -> TotalMap (Nat, Nat) (List (Bound r)) -> Expr {r} ctx t -> List (Bound r)
claimOfTerm eq bmap = termBounds eq (lookupBounds bmap)

meet : List (Nat, Bound r) -> List (Nat, Bound r) -> List (Nat, Bound r)
meet xs ys = filter (\x => elem x ys) xs

stackBound : List (List (Nat, Bound r)) -> (Nat, Nat) -> List (Bound r)
stackBound stack (row, col) = case indexList row stack of
  Found ps => map snd (filter (\(i, _) => i == col) ps)
  Missing => []

hasGroupKey : Grouping {r} ctx fs -> Bool
hasGroupKey GroupNil = False
hasGroupKey (GroupKey _ _) = True
hasGroupKey (GroupAgg _ _ _ rest) = hasGroupKey rest

groupClaims : RefinementEq r -> List (List (Nat, Bound r)) -> Nat -> Grouping {r} ctx fs -> List (Nat, Bound r)
groupClaims _ _ _ GroupNil = []
groupClaims eq stack i (GroupKey e rest) =
  map (\c => (i, c)) (termBounds eq (stackBound stack) e) ++ groupClaims eq stack (S i) rest
groupClaims eq stack i (GroupAgg _ _ _ rest) = groupClaims eq stack (S i) rest

-- Claims that must hold on enclosing correlation rows (indexed by correlation row position) whenever a term is non-empty.
CorrReq : (0 r : Roster) -> Type
CorrReq r = TotalMap Nat (List (Nat, Bound r))

lookupMapList : Nat -> TotalMap Nat (List a) -> List a
lookupMapList k m = case lookupMap k m of
  Found xs => xs
  Missing => []

shiftNatMap : TotalMap Nat a -> TotalMap Nat a
shiftNatMap m = mapFromList (concatMap one (mapToList m))
  where
    one : (Nat, a) -> List (Nat, a)
    one (Z, _) = []
    one (S k, v) = [(k, v)]

unionReqs : CorrReq r -> CorrReq r -> CorrReq r
unionReqs = unionMapWith (\a, b => nub (a ++ b))

intersectReqs : CorrReq r -> CorrReq r -> CorrReq r
intersectReqs a b = mapFromList (concatMap one (mapToList a))
  where
    one : (Nat, List (Nat, Bound r)) -> List (Nat, List (Nat, Bound r))
    one (k, xs) = case lookupMap k b of
      Found ys => case meet xs ys of
        [] => []
        zs => [(k, zs)]
      Missing => []

-- What a let-bound relation guarantees: its output column claims (`letOut`), the correlation-row claims required
-- whenever the bound relation is non-empty (`letReq`), and its raising output column positions (`letRaising`).
record LetInfo (0 r : Roster) where
  constructor MkLetInfo
  letOut : List (Nat, Bound r)
  letReq : CorrReq r
  letRaising : List Nat

-- Known correlation-row bounds forced by `AtomLet`s appearing in a region (every atom in a `Join` must be non-empty).
atomsLetReqCells : Nat -> List (LetInfo r) -> Atoms {r} renv cenv out -> List ((Nat, Nat), Bound r)
atomsLetReqCells _ _ AtomsNil = []
atomsLetReqCells base infos (AtomsSnoc rest (AtomLet _ ix)) =
  let mine = case indexList (letPos ix) infos of
               Found info => concatMap (\(k, ps) => map (\(c, b) => ((base + k, c), b)) ps) (mapToList info.letReq)
               Missing => [] in
  mine ++ atomsLetReqCells base infos rest
atomsLetReqCells base infos (AtomsSnoc rest _) = atomsLetReqCells base infos rest
atomsLetReqCells base infos (AtomsBuiltin rest _ _) = atomsLetReqCells base infos rest

-- Correlation-row claims (for rows `>= base`, shifted down by `base`) implied whenever a `Join` is non-empty.
regionCorrReqs : Nat -> TotalMap (Nat, Nat) (List (Bound r)) -> CorrReq r
regionCorrReqs base bmap = foldl addCell emptyMap (mapToList bmap)
  where
    addCell : CorrReq r -> ((Nat, Nat), List (Bound r)) -> CorrReq r
    addCell acc ((rw, cl), bs) =
      if rw < base || null bs then acc
      else insertWithMap (\x, y => nub (x ++ y)) (minus rw base) (map (\b => (cl, b)) bs) acc

mutual
  -- Single-pass computation of BOTH output column bounds and non-emptiness correlation requirements: every subterm
  -- (except fixpoint iterations) is visited at most once.
  claimsAndReq : RefinementEq r -> (QualName -> InsertGrant r) -> (RowsSource -> List (Nat, Bound r)) -> List (LetInfo r) -> List (List (Nat, Bound r))
              -> Rel {r} renv cenv h -> (List (Nat, Bound r), CorrReq r)
  claimsAndReq eq ins rk infos cenvClaims (Join _ atoms sel proj _ _) =
    let base = atomsCount atoms
        extra = atomsLetReqCells base infos atoms
        reg = regionFactsWithOut eq ins rk (map (.letOut) infos) cenvClaims atoms sel extra
        bmap = buildBoundsMap reg
        out = nub (concatMap (\(i, MkProjected e) => map (\c => (i, c)) (claimOfTerm eq bmap e)) (projTerms Z proj))
        req = regionCorrReqs base bmap in
    (out, req)
  claimsAndReq eq ins rk infos cenvClaims (FacetUnion a b rest _) =
    let (oa, ra) = claimsAndReq eq ins rk infos cenvClaims a
        (ob, rb) = claimsAndReq eq ins rk infos cenvClaims b in
    armsClaimsReq eq ins rk infos cenvClaims (meet oa ob) (intersectReqs ra rb) rest
  claimsAndReq eq ins rk infos cenvClaims (OrderLimit input _ _) =
    claimsAndReq eq ins rk infos cenvClaims input
  claimsAndReq eq ins rk infos cenvClaims (Let bound body _) =
    let (bOut, bReq) = claimsAndReq eq ins rk infos cenvClaims bound in
    claimsAndReq eq ins rk (MkLetInfo bOut bReq [] :: infos) cenvClaims body
  claimsAndReq eq ins rk infos cenvClaims (GroupBy _ input g _) =
    let (inOut, inReq) = claimsAndReq eq ins rk infos cenvClaims input in
    (nub (groupClaims eq (inOut :: cenvClaims) Z g), if hasGroupKey g then inReq else emptyMap)
  claimsAndReq eq ins rk infos cenvClaims (DJoin DSemi left right SemiOut _) =
    let (l0, lReq) = claimsAndReq eq ins rk infos cenvClaims left
        (_, rReq) = claimsAndReq eq ins rk infos (l0 :: cenvClaims) right
        lOut = nub (l0 ++ lookupMapList Z rReq) in
    (lOut, unionReqs lReq (shiftNatMap rReq))
  claimsAndReq eq ins rk infos cenvClaims (DJoin DAnti left _ AntiOut _) =
    claimsAndReq eq ins rk infos cenvClaims left
  claimsAndReq eq ins rk infos cenvClaims (DJoin DInner left right (InnerOut _ p) _) =
    let (l0, lReq) = claimsAndReq eq ins rk infos cenvClaims left
        (rOut, rReq) = claimsAndReq eq ins rk infos (l0 :: cenvClaims) right
        lOut = nub (l0 ++ lookupMapList Z rReq)
        stack = rOut :: lOut :: cenvClaims
        out = nub (concatMap (\(i, MkProjected e) => map (\c => (i, c)) (termBounds eq (stackBound stack) e)) (projTerms Z p)) in
    (out, unionReqs lReq (shiftNatMap rReq))
  claimsAndReq eq ins rk infos cenvClaims (DJoin DMark left _ (MarkOut _ p) _) =
    let (lOut, lReq) = claimsAndReq eq ins rk infos cenvClaims left
        stack = [] :: lOut :: cenvClaims
        out = nub (concatMap (\(i, MkProjected e) => map (\c => (i, c)) (termBounds eq (stackBound stack) e)) (projTerms Z p)) in
    (out, lReq)
  claimsAndReq eq ins rk infos cenvClaims (Fix base arm _) =
    let (p0, _) = claimsAndReq eq ins rk infos cenvClaims base in
    (fixClaims eq ins rk infos cenvClaims arm (S (length p0)) (nub p0), emptyMap)

  armsClaimsReq : RefinementEq r -> (QualName -> InsertGrant r) -> (RowsSource -> List (Nat, Bound r)) -> List (LetInfo r) -> List (List (Nat, Bound r))
               -> List (Nat, Bound r) -> CorrReq r -> List (Rel {r} renv cenv h) -> (List (Nat, Bound r), CorrReq r)
  armsClaimsReq _ _ _ _ _ accOut accReq [] = (accOut, accReq)
  armsClaimsReq eq ins rk infos cenvClaims accOut accReq (x :: xs) =
    let (ox, rx) = claimsAndReq eq ins rk infos cenvClaims x in
    armsClaimsReq eq ins rk infos cenvClaims (meet accOut ox) (intersectReqs accReq rx) xs

  -- Greatest fixpoint inside `base`'s pins: when `next` keeps every element of `ps`, `ps` holds on `base` and is
  -- preserved by `arm` under `ps :: infos`, so by induction it holds on every row of the least fixpoint.
  fixClaims : RefinementEq r -> (QualName -> InsertGrant r) -> (RowsSource -> List (Nat, Bound r)) -> List (LetInfo r) -> List (List (Nat, Bound r))
           -> Rel {r} (h :: renv) cenv h -> Nat -> List (Nat, Bound r) -> List (Nat, Bound r)
  fixClaims _ _ _ _ _ _ Z _ = []
  fixClaims _ _ _ _ _ _ _ [] = []
  fixClaims eq ins rk infos cenvClaims arm (S fuel) ps =
    let (armOut, _) = claimsAndReq eq ins rk (MkLetInfo ps emptyMap [] :: infos) cenvClaims arm
        next = meet ps armOut in
    if length next == length ps then ps else fixClaims eq ins rk infos cenvClaims arm fuel next

||| The claims and constant literals each output column of a relation equals in every row it yields, given `eq`, `ins`
||| (insert grants for proved `RowsAdded`), `renvClaims` (output column bounds of enclosing `Let`/`Fix` bindings,
||| innermost first) and `cenvClaims` (column bounds of enclosing correlation rows, innermost first). By output column
||| position.
export
inputClaimsWith : RefinementEq r -> (QualName -> InsertGrant r) -> List (List (Nat, Bound r)) -> List (List (Nat, Bound r))
               -> Rel {r} renv cenv h -> List (Nat, Bound r)
inputClaimsWith eq ins renvClaims cenvClaims rel =
  fst (claimsAndReq eq ins (\_ => []) (map (\ps => MkLetInfo ps emptyMap []) renvClaims) cenvClaims rel)

-- Output column pins pulled back through a projection onto the cells its output terms copy (through relabels).
projOutKnown : List (Nat, Bound r) -> Proj {r} ctx fs -> List ((Nat, Nat), Bound r)
projOutKnown [] _ = []
projOutKnown outPins proj = concatMap one (projTerms Z proj)
  where
    one : (Nat, Projected ctx) -> List ((Nat, Nat), Bound r)
    one (i, MkProjected e) = case filter (\(j, _) => j == i) outPins of
      [] => []
      ps => case unwrapRelabel e of
        MkAnyTerm (ECol rw cl) => map (\(_, b) => ((rowPos rw, colPos cl), b)) ps
        _ => []

-- Output column pins on a GroupBy's grouping keys pulled back onto `input` (row 0 of the grouping context).
groupOutPins : List (Nat, Bound r) -> Grouping {r} ctx fs -> List (Nat, Bound r)
groupOutPins [] _ = []
groupOutPins outPins g = nub (go Z g)
  where
    go : Nat -> Grouping {r} ctx gs -> List (Nat, Bound r)
    go _ GroupNil = []
    go i (GroupKey e rest) =
      let mine = case filter (\(j, _) => j == i) outPins of
                   [] => []
                   ps => case unwrapRelabel e of
                     MkAnyTerm (ECol rw cl) => if rowPos rw == 0 then map (\(_, b) => (colPos cl, b)) ps else []
                     _ => [] in
      mine ++ go (S i) rest
    go i (GroupAgg _ _ _ rest) = go (S i) rest

-- Output column pins on `DJoin DInner`'s projection split into pins on `left` (row 1) and `right` (row 0).
innerOutPins : List (Nat, Bound r) -> Proj {r} (rh :: l :: cenv) fs -> (List (Nat, Bound r), List (Nat, Bound r))
innerOutPins [] _ = ([], [])
innerOutPins outPins proj =
  let pairs = projOutKnown outPins proj
      leftPs = nub (concatMap (\((rw, cl), b) => if rw == 1 then [(cl, b)] else []) pairs)
      rightPs = nub (concatMap (\((rw, cl), b) => if rw == 0 then [(cl, b)] else []) pairs) in
  (leftPs, rightPs)

-- Output column pins on `DJoin DMark`'s projection pulled back onto `left` (row 1).
markOutPins : List (Nat, Bound r) -> Proj {r} (Rel.markRow :: l :: cenv) fs -> List (Nat, Bound r)
markOutPins [] _ = []
markOutPins outPins proj =
  nub (concatMap (\((rw, cl), b) => if rw == 1 then [(cl, b)] else []) (projOutKnown outPins proj))

atomsLetDemands : TotalMap (Nat, Nat) (List (Bound r)) -> Nat -> Atoms {r} renv cenv out -> TotalMap Nat (List (Nat, Bound r))
atomsLetDemands bmap start atoms =
  let byRow : TotalMap Nat (List (Nat, Bound r))
      byRow = foldl (\acc, ((rw, cl), bs) =>
                if null bs then acc
                else insertWithMap (\x, y => nub (x ++ y)) rw (map (\b => (cl, b)) bs) acc) emptyMap (mapToList bmap) in
  go start atoms byRow
  where
    go : Nat -> Atoms {r} renv cenv o -> TotalMap Nat (List (Nat, Bound r)) -> TotalMap Nat (List (Nat, Bound r))
    go _ AtomsNil _ = emptyMap
    go i (AtomsSnoc rest (AtomLet _ ix)) byRow =
      insertWithMap meet (letPos ix) (lookupMapList i byRow) (go (S i) rest byRow)
    go i (AtomsSnoc rest _) byRow = go (S i) rest byRow
    go i (AtomsBuiltin rest _ _) byRow = go (S i) rest byRow

record ReadResult (0 r : Roster) where
  constructor MkReadResult
  resReading : Outcome Reading
  resOut : List (Nat, Bound r)
  resReq : CorrReq r
  resDemands : TotalMap Nat (List (Nat, Bound r))
  resRaising : List Nat

mutual
  -- Unified single-pass read checker: carries the term mode (`BeforeOpt` before optimisation or `AsEmitted` on the
  -- emitted term), pin site (`InRead` or `InRaisingBound`), enclosing `Let` info (`infos`), outer correlation-row
  -- claims (`cenvClaims`), outer correlation-row raising columns (`cenvRaising`) and output claim bindings enforced by
  -- the reader (`outPins`), returning the reading, output claims, correlation requirements, demands on enclosing `Let`
  -- bindings and raising output column positions in one pass over the term.
  -- At `Let bound body`, `body` is checked first under `bound`'s intrinsic claims (`claimsAndReq`) and raising columns
  -- (`raisingCols`), yielding `demanded` (the intersection of pins holding across every read of `AtomLet 0` in `body`).
  -- Under `AsEmitted`, a `Let` bound is materialized as `WITH q_n AS MATERIALIZED (...)` before its readers' filters
  -- run, so when `hasRaisingProj ... bound` holds, `bound` inherits no reader pins (`req = []`) and must state its own
  -- pins; under `BeforeOpt` (before `Opt.GroupPush` pushes reader pins into unbound lets), `bound` inherits `demanded`.
  readPass : TermJudged -> MissingPinSite -> Site -> RefinementEq r -> (QualName -> (ReadGrant r)) -> (QualName -> InsertGrant r)
          -> (RowsSource -> List (Nat, Bound r)) -> List (LetInfo r) -> List (List (Nat, Bound r)) -> List (List Nat) -> List (Nat, Bound r)
          -> Rel {r} renv cenv h -> ReadResult r
  readPass _ pinSite s eq v ins rk infos cenvClaims cenvRaising outPins (Join _ atoms sel proj _ _) =
    let base = atomsCount atoms
        selUsed = concatMap exprCols sel ++ atomsUsed Z atoms
        used = selUsed ++ projCols proj
        extra = atomsLetReqCells base infos atoms ++ projOutKnown outPins proj
        reg = regionFactsWithOut eq ins rk (map (.letOut) infos) cenvClaims atoms sel extra
        bmap = buildBoundsMap reg
        raisingCells = atomsRaisingCells (map (.letRaising) infos) cenvRaising Z atoms
        selEff = joinEffects (atomsEffects eq atoms) (listEffectsWith eq [] sel)
        selTouchesRaising = readsAnyRaising raisingCells selUsed
        (projHasCall, outRaising) = projRaisingAndCalls eq raisingCells Z proj
        nodeEff = if projHasCall then CallsFunction
                  else if selTouchesRaising then joinEffects selEff MayRaise
                  else selEff
        rd = andThen (both (atomsAt s pinSite v ins reg bmap used Z atoms)
                           (conditionsOf s nodeEff)) $ \(r, c) =>
             Done (withConditions c r)
        out = nub (concatMap (\(i, MkProjected e) => map (\c => (i, c)) (claimOfTerm eq bmap e)) (projTerms Z proj))
        req = regionCorrReqs base bmap
        dem = atomsLetDemands bmap Z atoms in
    MkReadResult rd out req dem outRaising
  readPass mode pinSite s eq v ins rk infos cenvClaims cenvRaising outPins (GroupBy _ input g _) =
    let rIn = readPass mode pinSite s eq v ins rk infos cenvClaims cenvRaising (groupOutPins outPins g) input
        gCells = stackRaisingCells (rIn.resRaising :: cenvRaising)
        (gHasCall, gOrderSens, outRaising) = groupingRaisingAndCalls eq gCells Z g
        gEff = if gHasCall then CallsFunction else if gOrderSens then MayRaise else Pure
        rd = mapOutcome (uncurry (flip withConditions)) (both rIn.resReading (conditionsOf s gEff)) in
    MkReadResult rd (nub (groupClaims eq (rIn.resOut :: cenvClaims) Z g)) (if hasGroupKey g then rIn.resReq else emptyMap) rIn.resDemands outRaising
  readPass mode pinSite s eq v ins rk infos cenvClaims cenvRaising outPins (OrderLimit input spec _) =
    let ord = case headingOfRel input of MkHeadingOf h => orderingOf h input spec
        nextOut = case specLimit spec of { Unlimited => outPins; LimitTo _ => [] }
        rIn = readPass mode pinSite s eq v ins rk infos cenvClaims cenvRaising nextOut input
        rd = mapOutcome (\(r, c) => { ordering $= joinOrdering ord } (withConditions c r))
               (both rIn.resReading (conditionsOf s (joinEffects (orderEffects eq (specOrder spec)) (limitEffects eq (specLimit spec))))) in
    MkReadResult rd rIn.resOut rIn.resReq rIn.resDemands rIn.resRaising
  readPass mode pinSite s eq v ins rk infos cenvClaims cenvRaising outPins (FacetUnion a b rest _) =
    let ra = readPass mode pinSite s eq v ins rk infos cenvClaims cenvRaising outPins a
        rb = readPass mode pinSite s eq v ins rk infos cenvClaims cenvRaising outPins b
        rr = armsReadPass mode pinSite s eq v ins rk infos cenvClaims cenvRaising outPins
               (meet ra.resOut rb.resOut) (intersectReqs ra.resReq rb.resReq)
               (unionMapWith meet ra.resDemands rb.resDemands) (nub (ra.resRaising ++ rb.resRaising)) rest in
    MkReadResult (mapOutcome (\(x, (y, z)) => joinReading x (joinReading y z)) (both ra.resReading (both rb.resReading rr.resReading)))
                 rr.resOut rr.resReq rr.resDemands rr.resRaising
  readPass mode pinSite s eq v ins rk infos cenvClaims cenvRaising outPins (Fix base arm _) =
    let (p0, _) = claimsAndReq eq ins rk infos cenvClaims base
        fp = fixClaims eq ins rk infos cenvClaims arm (S (length p0)) (nub p0)
        renvR = map (.letRaising) infos
        cols = case headingOfRel base of MkHeadingOf h => length (attributes h)
        rFix = fixRaising eq renvR cenvRaising arm (S cols) (raisingCols eq renvR cenvRaising base)
        armTry = readPass mode pinSite s eq v ins rk (MkLetInfo (nub (fp ++ outPins)) emptyMap rFix :: infos) cenvClaims cenvRaising outPins arm
        pushes = not (null outPins) && (case lookupMap Z armTry.resDemands of
                   Found req => all (\x => elem x req) outPins
                   Missing => False) in
    if pushes
      then let br = readPass mode pinSite s eq v ins rk infos cenvClaims cenvRaising outPins base in
           MkReadResult (mapOutcome (uncurry joinReading) (both br.resReading armTry.resReading))
                        (nub (fp ++ outPins)) emptyMap (unionMapWith meet br.resDemands (shiftNatMap armTry.resDemands)) rFix
      else let br = readPass mode pinSite s eq v ins rk infos cenvClaims cenvRaising [] base
               ar = if null outPins then armTry else readPass mode pinSite s eq v ins rk (MkLetInfo fp emptyMap rFix :: infos) cenvClaims cenvRaising [] arm in
           MkReadResult (mapOutcome (uncurry joinReading) (both br.resReading ar.resReading))
                        fp emptyMap (unionMapWith meet br.resDemands (shiftNatMap ar.resDemands)) rFix
  readPass mode pinSite s eq v ins rk infos cenvClaims cenvRaising outPins (Let bound body _) =
    let (bOut, bReq) = claimsAndReq eq ins rk infos cenvClaims bound
        renvR = map (.letRaising) infos
        bRaising = raisingCols eq renvR cenvRaising bound
        ry = readPass mode pinSite s eq v ins rk (MkLetInfo bOut bReq bRaising :: infos) cenvClaims cenvRaising outPins body
        demanded = lookupMapList Z ry.resDemands
        (req, boundSite) = case mode of
          BeforeOpt => (demanded, pinSite)
          AsEmitted =>
            if hasRaisingProj eq renvR cenvRaising bound
              then ([], if null demanded then pinSite else InRaisingBound)
              else (demanded, pinSite)
        rb = readPass mode boundSite s eq v ins rk infos cenvClaims cenvRaising req bound in
    MkReadResult (mapOutcome (uncurry joinReading) (both rb.resReading ry.resReading))
                 ry.resOut ry.resReq (unionMapWith meet rb.resDemands (shiftNatMap ry.resDemands)) ry.resRaising
  readPass mode pinSite s eq v ins rk infos cenvClaims cenvRaising outPins (DJoin DSemi left right SemiOut _) =
    let rl = readPass mode pinSite s eq v ins rk infos cenvClaims cenvRaising outPins left
        lKnown = nub (rl.resOut ++ outPins)
        rr = readPass mode pinSite s eq v ins rk infos (lKnown :: cenvClaims) (rl.resRaising :: cenvRaising) [] right
        lOut = nub (lKnown ++ lookupMapList Z rr.resReq)
        rd = mapOutcome (uncurry joinReading) (both rl.resReading rr.resReading) in
    MkReadResult rd lOut (unionReqs rl.resReq (shiftNatMap rr.resReq)) (unionMapWith meet rl.resDemands rr.resDemands) rl.resRaising
  readPass mode pinSite s eq v ins rk infos cenvClaims cenvRaising outPins (DJoin DAnti left right AntiOut _) =
    let rl = readPass mode pinSite s eq v ins rk infos cenvClaims cenvRaising outPins left
        lKnown = nub (rl.resOut ++ outPins)
        rr = readPass mode pinSite s eq v ins rk infos (lKnown :: cenvClaims) (rl.resRaising :: cenvRaising) [] right
        rd = mapOutcome (uncurry joinReading) (both rl.resReading rr.resReading) in
    MkReadResult rd lKnown rl.resReq (unionMapWith meet rl.resDemands rr.resDemands) rl.resRaising
  readPass mode pinSite s eq v ins rk infos cenvClaims cenvRaising outPins (DJoin DInner left right (InnerOut _ p) _) =
    let (leftOut, rightOut) = innerOutPins outPins p
        rl = readPass mode pinSite s eq v ins rk infos cenvClaims cenvRaising leftOut left
        lKnown = nub (rl.resOut ++ leftOut)
        rr = readPass mode pinSite s eq v ins rk infos (lKnown :: cenvClaims) (rl.resRaising :: cenvRaising) rightOut right
        lOut = nub (lKnown ++ lookupMapList Z rr.resReq)
        stack = rr.resOut :: lOut :: cenvClaims
        projOut = nub (concatMap (\(i, MkProjected e) => map (\c => (i, c)) (termBounds eq (stackBound stack) e)) (projTerms Z p))
        (pHasCall, outRaising) = projRaisingAndCalls eq (stackRaisingCells (rr.resRaising :: rl.resRaising :: cenvRaising)) Z p
        pEff = if pHasCall then CallsFunction else Pure
        rd = mapOutcome (\(x, (y, c)) => withConditions c (joinReading x y))
               (both rl.resReading (both rr.resReading (conditionsOf s pEff))) in
    MkReadResult rd projOut (unionReqs rl.resReq (shiftNatMap rr.resReq)) (unionMapWith meet rl.resDemands rr.resDemands) outRaising
  readPass mode pinSite s eq v ins rk infos cenvClaims cenvRaising outPins (DJoin DMark left right (MarkOut _ p) _) =
    let leftOut = markOutPins outPins p
        rl = readPass mode pinSite s eq v ins rk infos cenvClaims cenvRaising leftOut left
        lKnown = nub (rl.resOut ++ leftOut)
        rr = readPass mode pinSite s eq v ins rk infos (lKnown :: cenvClaims) (rl.resRaising :: cenvRaising) [] right
        stack = [] :: lKnown :: cenvClaims
        projOut = nub (concatMap (\(i, MkProjected e) => map (\c => (i, c)) (termBounds eq (stackBound stack) e)) (projTerms Z p))
        (pHasCall, outRaising) = projRaisingAndCalls eq (stackRaisingCells ([] :: rl.resRaising :: cenvRaising)) Z p
        pEff = if pHasCall then CallsFunction else Pure
        rd = mapOutcome (\(x, (y, c)) => withConditions c (joinReading x y))
               (both rl.resReading (both rr.resReading (conditionsOf s pEff))) in
    MkReadResult rd projOut rl.resReq (unionMapWith meet rl.resDemands rr.resDemands) outRaising

  armsReadPass : TermJudged -> MissingPinSite -> Site -> RefinementEq r -> (QualName -> (ReadGrant r)) -> (QualName -> InsertGrant r)
              -> (RowsSource -> List (Nat, Bound r)) -> List (LetInfo r) -> List (List (Nat, Bound r)) -> List (List Nat) -> List (Nat, Bound r)
              -> List (Nat, Bound r) -> CorrReq r -> TotalMap Nat (List (Nat, Bound r)) -> List Nat
              -> List (Rel {r} renv cenv h) -> ReadResult r
  armsReadPass _ _ _ _ _ _ _ _ _ _ _ accOut accReq accDem accRaising [] =
    MkReadResult (Done nothingRead) accOut accReq accDem accRaising
  armsReadPass mode pinSite s eq v ins rk infos cenvClaims cenvRaising outPins accOut accReq accDem accRaising (a :: as) =
    let ra = readPass mode pinSite s eq v ins rk infos cenvClaims cenvRaising outPins a
        rr = armsReadPass mode pinSite s eq v ins rk infos cenvClaims cenvRaising outPins
               (meet accOut ra.resOut) (intersectReqs accReq ra.resReq)
               (unionMapWith meet accDem ra.resDemands) (nub (accRaising ++ ra.resRaising)) as in
    MkReadResult (mapOutcome (uncurry joinReading) (both ra.resReading rr.resReading))
                 rr.resOut rr.resReq rr.resDemands rr.resRaising

||| Every region of a term checked under `mode` (`BeforeOpt` or `AsEmitted`) with enclosing `Let`, correlation-row,
||| and row-source (`RowsOfParent`, split-read `#splitN`) claims, returning both its reading and its output column
||| claims in one pass.
export
termReadingOverRows : TermJudged -> Site -> RefinementEq r -> (QualName -> (ReadGrant r)) -> (QualName -> InsertGrant r)
                   -> (RowsSource -> List (Nat, Bound r))
                   -> List (List (Nat, Bound r)) -> List (List (Nat, Bound r)) -> Rel {r} renv cenv h
                   -> (Outcome Reading, List (Nat, Bound r))
termReadingOverRows mode s eq v ins rk renvClaims cenvClaims rel =
  let res = readPass mode InRead s eq v ins rk (map (\ps => MkLetInfo ps emptyMap []) renvClaims) cenvClaims [] [] rel in
  (res.resReading, res.resOut)

||| Every region of a pre-Opt term checked under enclosing `Let` and correlation-row claims, returning both its reading
||| and its output column claims in one pass.
export
termReadingAndClaims : Site -> RefinementEq r -> (QualName -> (ReadGrant r)) -> (QualName -> InsertGrant r)
                    -> List (List (Nat, Bound r)) -> List (List (Nat, Bound r)) -> Rel {r} renv cenv h
                    -> (Outcome Reading, List (Nat, Bound r))
termReadingAndClaims s eq v ins = termReadingOverRows BeforeOpt s eq v ins (\_ => [])

mutual
  atomsReadCols : List (Nat, Nat) -> Nat -> Atoms {r} renv cenv out -> TotalMap QualName (List AttrName)
  atomsReadCols _ _ AtomsNil = emptyMap
  atomsReadCols used i (AtomsSnoc rest (AtomRel (MkRelRef q hd _ _))) =
    let cols = namesAt (attributes hd) (map snd (filter (\(r, _) => r == i) used)) in
    unionMapWith unionInto (singletonMap q cols) (atomsReadCols used (S i) rest)
  atomsReadCols used i (AtomsSnoc rest (AtomDerived (MkDerivedRef q hd _))) =
    let cols = namesAt (attributes hd) (map snd (filter (\(r, _) => r == i) used)) in
    unionMapWith unionInto (singletonMap q cols) (atomsReadCols used (S i) rest)
  atomsReadCols used i (AtomsSnoc rest _) = atomsReadCols used (S i) rest
  atomsReadCols used i (AtomsBuiltin rest _ _) = atomsReadCols used (S i) rest

  ||| Every catalogue relation and attribute read by a logical IR term, in O(|IR|) time.
  export
  relReadColumns : Rel {r} renv cenv h -> TotalMap QualName (List AttrName)
  relReadColumns (Join _ atoms sel proj _ _) =
    let used = concatMap exprCols sel ++ atomsUsed Z atoms ++ projCols proj in
    atomsReadCols used Z atoms
  relReadColumns (GroupBy _ input _ _) = relReadColumns input
  relReadColumns (OrderLimit input _ _) = relReadColumns input
  relReadColumns (FacetUnion a b rest _) =
    unionMapWith unionInto (relReadColumns a) (unionMapWith unionInto (relReadColumns b) (armsReadCols rest))
  relReadColumns (Fix base arm _) = unionMapWith unionInto (relReadColumns base) (relReadColumns arm)
  relReadColumns (Let bound body _) = unionMapWith unionInto (relReadColumns bound) (relReadColumns body)
  relReadColumns (DJoin _ left right _ _) = unionMapWith unionInto (relReadColumns left) (relReadColumns right)

  armsReadCols : List (Rel {r} renv cenv h) -> TotalMap QualName (List AttrName)
  armsReadCols [] = emptyMap
  armsReadCols (a :: as) = unionMapWith unionInto (relReadColumns a) (armsReadCols as)

||| Every region of a term checked under enclosing `Let` and correlation-row claims, and what the term reads.
export
termReadingWith : Site -> RefinementEq r -> (QualName -> (ReadGrant r)) -> (QualName -> InsertGrant r)
               -> List (List (Nat, Bound r)) -> List (List (Nat, Bound r)) -> Rel {r} renv cenv h -> Outcome Reading
termReadingWith s eq v ins renvClaims cenvClaims rel =
  fst (termReadingAndClaims s eq v ins renvClaims cenvClaims rel)

||| Every region of a term checked, and what the term reads.
export
termReading : Site -> RefinementEq r -> (QualName -> (ReadGrant r)) -> Rel {r} renv cenv h -> Outcome Reading
termReading s eq v = termReadingWith s eq v (\_ => NoInsert) [] []

||| Refuses a reading that reaches a claim-bound relation alongside a raising term or an undecided row order.
export
finishReading : Site -> Reading -> Outcome Reading
finishReading s r = case (r.claimBound, r.conditions, r.ordering) of
  (_ :: _, SomeMayRaise, _) =>
    notYet s RaisingTermOverHiddenRow
  (_ :: _, _, TiesByLayout) =>
    notYet s UndecidedOrderOverHiddenRow
  _ => Done r

||| Every term of a program checked under `mode` (`BeforeOpt` or `AsEmitted`) against a principal's Read grants: what
||| they read, or every refusal. A program that reads a claim-bound relation and has a condition that may raise is
||| refused (its evaluation order may reveal a hidden row through the error). It mints no proof (Access.ReadWrite does,
||| from `readingOf`), so it is exported for the independent check (compiler/test/analysis AccessTest).
export
readingWithMode : TermJudged -> Site -> RefinementEq r -> (QualName -> (ReadGrant r)) -> List (SomeRel r) -> Outcome Reading
readingWithMode mode s eq grants terms =
  andThen (mapOutcome joinAll (gatherAll (\(MkSomeRel _ _ _ r) => fst (termReadingOverRows mode s eq grants (\_ => NoInsert) (\_ => []) [] [] r)) terms)) (finishReading s)

||| Every pre-Opt term of a program checked against a principal's Read grants: what they read, or every refusal.
export
readingWith : Site -> RefinementEq r -> (QualName -> (ReadGrant r)) -> List (SomeRel r) -> Outcome Reading
readingWith = readingWithMode BeforeOpt

||| The terms checked against the principal's own views.
export
readingOf : Site -> RefinementEq r -> ViewsFor {r} views p -> List (SomeRel r) -> Outcome Reading
readingOf s eq v terms =
  andThen (mapOutcome joinAll (gatherAll (\(MkSomeRel _ _ _ r) => termReadingWith s eq (readGrant v) (insertGrant v) [] [] r) terms)) (finishReading s)

||| A derived relation's body checked under output claim bindings enforced by every reader of it (pre-Opt admission).
export
readingUnderBindings : Site -> RefinementEq r -> (QualName -> (ReadGrant r)) -> (h : Heading r) -> List (ClaimBinding r)
                    -> Rel {r} [] [] h -> Outcome Reading
readingUnderBindings s eq grants h [] rel = andThen (termReading s eq grants rel) (finishReading s)
readingUnderBindings s eq grants h bs rel =
  let outPins = concatMap one bs in
  andThen (readPass BeforeOpt InRead s eq grants (\_ => NoInsert) (\_ => []) [] [] [] outPins rel).resReading (finishReading s)
  where
    one : ClaimBinding r -> List (Nat, Bound r)
    one b = if not (null b.folds) then [] else case positionOf b.attribute (attributes h) of
      Found ci => [(ci, ClaimVal b.claim b.via)]
      Missing => []

-- ---------------------------------------------------------------------------------------------------------------
-- What a change's new rows are pinned to

||| An attribute of a change's new rows that equals, in every row the change writes, a claim (`ViaClaim`), the target
||| of a mapping relation's row whose source equals the claim (`ViaMapping`), or a constant literal (`ConstVal`): an
||| equality the typer admits only where `=` is identity, so the value is exact.
public export
record Pin (0 r : Roster) where
  constructor MkPin
  pinAttribute : AttrName
  pinBound : Bound r

||| The input columns a guard binds to a claim or constant literal (its predicate's non-emptiness over the checked row
||| at correlation row 0).
guardClaimsWith : RefinementEq r -> (QualName -> InsertGrant r) -> RowPred {r} h -> List (Nat, Bound r)
guardClaimsWith eq ins (MkRowPred _ body) = lookupMapList Z (snd (claimsAndReq eq ins (\_ => []) [] [[]] body))

||| The attributes a change's new rows equal a claim or constant literal at, given `eq`, `ins` (for proved `RowsAdded`)
||| and `letClaims` (for enclosing program lets), by its assignment from the input row: the input column's bound, from
||| the input relation or a guard every input row passes (else the call is refused), or a literal projection.
export
newRowPinsWith : RefinementEq r -> (QualName -> InsertGrant r) -> List (List (Nat, Bound r)) -> (Change r ls) -> List (Pin r)
newRowPinsWith eq ins letClaims (MkChange _ th _ _ input guards asg) =
  go (attributes th) asg
  where
    fromInput : List (Nat, Bound r)
    fromInput = nub (inputClaimsWith eq ins letClaims [] input ++ concatMap (guardClaimsWith eq ins) guards)

    pinsOf : AttrName -> Expr {r} ctx t -> List (Pin r)
    pinsOf a e = map (\b => MkPin a b) (termBounds eq (stackBound [fromInput]) e)

    go : (fs : List (Attribute r)) -> Assignment {r} ctx fs -> List (Pin r)
    go [] AssignNil = []
    go (f :: fs) (AssignFrom e rest) = pinsOf (attributeName f) e ++ go fs rest
    go (_ :: fs) (AssignFilled rest) = go fs rest
    go (_ :: fs) (AssignStamped _ rest) = go fs rest
    go (_ :: fs) (AssignChecked _ rest) = go fs rest
    go (_ :: fs) (AssignNow _ rest) = go fs rest
    go (_ :: fs) (AssignKept rest) = go fs rest

||| The attributes a change's new rows equal a claim or constant literal at, without program-level let bodies or insert
||| grants.
export
newRowPins : RefinementEq r -> (Change r ls) -> List (Pin r)
newRowPins eq = newRowPinsWith eq (\_ => NoInsert) []

||| The pins every stored row a keyed change reaches holds, given `eq`, `ins` and `letClaims`.
export
keyPinsWith : RefinementEq r -> (QualName -> InsertGrant r) -> List (List (Nat, Bound r)) -> (Change r ls) -> List (Pin r)
keyPinsWith eq ins letClaims c = filter (\p => elem p.pinAttribute keyAttributes) (newRowPinsWith eq ins letClaims c)
  where
    keyAttributes : List AttrName
    keyAttributes = case relRefKeys (target c) of
      MkNonEmpty pk _ => concatMap (\i => case indexList i (attributes (targetHeading c)) of
                                            Found a => [attributeName a]
                                            Missing => []) (neToList pk)

||| The pins every stored row a keyed change (a put, an update, a delete) reaches holds: those of its key's attributes,
||| since the change reaches only the stored row agreeing with its input row on the key (a delete under a key, on the
||| key's lead it assigns; every other attribute an update or a put assigns is its new image's, never the old one's).
export
keyPins : RefinementEq r -> (Change r ls) -> List (Pin r)
keyPins eq = keyPinsWith eq (\_ => NoInsert) []

||| Whether the pins hold a claim binding: the same attribute equal to the same claim through the same mapping (or none;
||| both equalities are identities, so the type each was compared at adds nothing: a pin at the claim's refinement holds
||| a binding at its base).
export
pinned : List (Pin r) -> (ClaimBinding r) -> Bool
pinned ps b = null b.folds && any (\p => case p.pinBound of
  ClaimVal k via => andB (p.pinAttribute == b.attribute) (andB (k == b.claim) (via == b.via))
  ConstVal _ _ => False) ps

||| Whether the pins hold any row binding (claim or constant literal).
export
pinnedRow : List (Pin r) -> RowBinding r -> Bool
pinnedRow ps (ByClaim b) = pinned ps b
pinnedRow ps (ByConst c) = any (\p => case p.pinBound of
  ConstVal t v => andB (p.pinAttribute == c.attribute) (andB (constTyMatch t c.ty) (sameConstLit v c.value))
  ClaimVal _ _ => False) ps

||| The bindings of a view's rows the pins do not hold: none for every row, or each claim/constant binding unpinned. A
||| row every one of whose bindings is pinned satisfies them all, so it lies in the view's rows.
export
unpinned : List (Pin r) -> (ViewRows r) -> List (RowBinding r)
unpinned ps rows = filter (not . pinnedRow ps) (viewBindings rows)
