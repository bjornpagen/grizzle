||| What a program's terms read, checked against its principal's views: the one read check every proof of
||| Access.ReadWrite rests on, over every term the program evaluates (a read's plan at every nesting depth, a write's
||| inputs, guards and read-backs).
|||
||| The theorem it decides (grade 2 of the directive's four, a checked derivation per term; the finite check is
||| compiler/analysis/test AccessTest). Let V_p(D) be the bag `π_cols σ_rows R` of every relation R the principal p has
||| a Read grant on, at database D and p's claims. If every match region reading an occurrence of R
|||
||| 1. reads (in its selection and projection) only columns of R in the grant's columns or bound to a claim, and
||| 2. for a claim-bound grant, states each binding `R.a = claims.f` among its selection's conjuncts,
|||
||| then that region equals the same region over σ_rows R (each surviving row satisfies the selection, which implies
||| the binding) and reads only the view's columns, so it is a function of V_p(D); by induction over the term (every
||| other node reads only its children's rows, its own terms and the correlation rows its children export) the
||| program's rows, multiplicities and order are a function of V_p(D). Errors are part of the observation: a condition
||| PostgreSQL may evaluate on a hidden row before the binding (it orders a scan's quals by cost, and pushes quals into
||| subqueries) could raise there, so a program reading a claim-bound relation must have only leakproof conditions
||| (AxLeakproofCatalog); one that may raise is refused. A function call's reads are not known to this check, so a call
||| is refused wherever it stands. Permitted disclosures: none beyond V_p(D) (timing excluded).
module Grizzle.Access.Terms

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Data.List
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Data.List
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Data.List
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Data.List
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Scalar.Registry
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Logical.Write
import Grizzle.Access.Views
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Grizzle.Logical.Build
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Grizzle.Logical.Build
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Grizzle.Logical.Build
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Grizzle.Logical.Build
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
notYet : Site -> String -> Outcome a
=======
notYet : Site -> Unimplemented -> Outcome a
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
notYet : Site -> Unimplemented -> Outcome a
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
notYet : Site -> Unimplemented -> Outcome a
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
notYet : Site -> Unimplemented -> Outcome a
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
leakproofFn : ScalarFn -> Bool
leakproofFn f = case fnLeakproof f of
=======
leakproofFn : RefinementEq r -> (ScalarFn r) -> Bool
leakproofFn eq f = case fnLeakproof eq f of
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
leakproofFn : RefinementEq r -> (ScalarFn r) -> Bool
leakproofFn eq f = case fnLeakproof eq f of
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
leakproofFn : RefinementEq r -> (ScalarFn r) -> Bool
leakproofFn eq f = case fnLeakproof eq f of
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
leakproofFn : RefinementEq r -> (ScalarFn r) -> Bool
leakproofFn eq f = case fnLeakproof eq f of
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  IsLeakproof => True
  NotLeakproof => False

mutual
  export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  effectsOf : Expr ctx t -> Effects
  effectsOf (ECol _ _) = Pure
  effectsOf (EParam _ _) = Pure
  effectsOf (EClaim _ _ _) = Pure
  effectsOf (ELit _ _) = Pure
  effectsOf ETransactionTime = Pure
  effectsOf (EApply f as) = joinEffects (raisesUnless (leakproofFn f)) (argsEffects as)
  effectsOf (ECall _ _ _) = CallsFunction
  effectsOf (EAnd x xs) = joinEffects (effectsOf x) (listEffects xs)
  effectsOf (EOr x xs) = joinEffects (effectsOf x) (listEffects xs)
  effectsOf (ENot x) = effectsOf x
  effectsOf (ECond c a b) = joinEffects (effectsOf c) (joinEffects (effectsOf a) (effectsOf b))
  effectsOf (EIn x _ _) = joinEffects (raisesUnless (leakproofFn (FnCompare CmpEq (exprTy x)))) (effectsOf x)
  -- A sum's parts are outside what this cut proves leakproof.
  effectsOf (ESumTag _ x) = joinEffects MayRaise (effectsOf x)
  effectsOf (ESumField x _ _ _) = joinEffects MayRaise (effectsOf x)
  effectsOf (ESumMake _ _ as) = joinEffects MayRaise (namedEffects as)
  effectsOf (ECases x (MkCaseArm _ y) as) =
    joinEffects MayRaise (joinEffects (effectsOf x) (joinEffects (effectsOf y) (armsEffects as)))

  argsEffects : Args ctx ts -> Effects
  argsEffects ArgNil = Pure
  argsEffects (ArgCons x xs) = joinEffects (effectsOf x) (argsEffects xs)

  namedEffects : NamedArgs ctx -> Effects
  namedEffects NamedNil = Pure
  namedEffects (NamedCons _ _ x xs) = joinEffects (effectsOf x) (namedEffects xs)

  listEffects : List (Expr ctx t) -> Effects
  listEffects [] = Pure
  listEffects (x :: xs) = joinEffects (effectsOf x) (listEffects xs)

  armsEffects : List (CaseArm ctx t) -> Effects
  armsEffects [] = Pure
  armsEffects (MkCaseArm _ x :: rest) = joinEffects (effectsOf x) (armsEffects rest)

projEffects : Proj ctx fs -> Effects
projEffects ProjNil = Pure
projEffects (ProjCons e rest) = joinEffects (effectsOf e) (projEffects rest)

projCols : Proj ctx fs -> List (Nat, Nat)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  effectsOf : RefinementEq r -> Expr {r} ctx t -> Effects
  effectsOf eq (ECol _ _) = Pure
  effectsOf eq (EParam _ _) = Pure
  effectsOf eq (EClaim _) = Pure
  effectsOf eq (ELit _ _) = Pure
  effectsOf eq ETransactionTime = Pure
  effectsOf eq (EStamp _ _ _) = CallsFunction
  -- a term reading no row (a function of claims, parameters and literals) evaluates alike on every row, so whether it
  -- raises reveals nothing of a hidden one: `folded = lowerAscii(Session.email)` is pure for the reading's purpose; its
  -- arguments keep their own effects (a call among them still calls)
  effectsOf eq e@(EApply f as) = if null (exprCols e) then argsEffects eq as else joinEffects (raisesUnless (leakproofFn eq f)) (argsEffects eq as)
  effectsOf eq (ECall _ _ _) = CallsFunction
  effectsOf eq (EAnd x y ys) = joinEffects (effectsOf eq x) (joinEffects (effectsOf eq y) (listEffects eq ys))
  effectsOf eq (EOr x y ys) = joinEffects (effectsOf eq x) (joinEffects (effectsOf eq y) (listEffects eq ys))
  effectsOf eq (ENot x) = effectsOf eq x
  effectsOf eq (ECond c a b) = joinEffects (effectsOf eq c) (joinEffects (effectsOf eq a) (effectsOf eq b))
  effectsOf eq (EIn x _ _) = joinEffects (raisesUnless (leakproofFn eq (FnCompare CmpEq (exprTy x)))) (effectsOf eq x)
  -- A sum's parts are outside what this cut proves leakproof.
  effectsOf eq (ESumTag _ x) = joinEffects MayRaise (effectsOf eq x)
  effectsOf eq (ESumField x _ _ _) = joinEffects MayRaise (effectsOf eq x)
  effectsOf eq (ESumMake _ _ as) = joinEffects MayRaise (namedEffects eq as)
  effectsOf eq (ECases x (MkCaseArm _ y) as) =
    joinEffects MayRaise (joinEffects (effectsOf eq x) (joinEffects (effectsOf eq y) (armsEffects eq as)))

  argsEffects : RefinementEq r -> Args {r} ctx ts -> Effects
  argsEffects eq ArgNil = Pure
  argsEffects eq (ArgCons x xs) = joinEffects (effectsOf eq x) (argsEffects eq xs)

  namedEffects : RefinementEq r -> NamedArgs {r} ctx -> Effects
  namedEffects eq NamedNil = Pure
  namedEffects eq (NamedCons _ _ x xs) = joinEffects (effectsOf eq x) (namedEffects eq xs)

  listEffects : RefinementEq r -> List (Expr {r} ctx t) -> Effects
  listEffects eq [] = Pure
  listEffects eq (x :: xs) = joinEffects (effectsOf eq x) (listEffects eq xs)

  armsEffects : RefinementEq r -> List (CaseArm {r} ctx t) -> Effects
  armsEffects eq [] = Pure
  armsEffects eq (MkCaseArm _ x :: rest) = joinEffects (effectsOf eq x) (armsEffects eq rest)

projEffects : RefinementEq r -> Proj {r} ctx fs -> Effects
projEffects eq ProjNil = Pure
projEffects eq (ProjCons e rest) = joinEffects (effectsOf eq e) (projEffects eq rest)

projCols : Proj {r} ctx fs -> List (Nat, Nat)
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  readColumns : TotalMap QualName (List String)
=======
  readColumns : TotalMap QualName (List AttrName)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  readColumns : TotalMap QualName (List AttrName)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  readColumns : TotalMap QualName (List AttrName)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  claimBound : List QualName
  conditions : Conditions
  ordering : RowOrdering

nothingRead : Reading
nothingRead = MkReading emptyMap [] AllLeakproof OrdersDecided

joinConditions : Conditions -> Conditions -> Conditions
joinConditions AllLeakproof AllLeakproof = AllLeakproof
joinConditions _ _ = SomeMayRaise

joinOrdering : RowOrdering -> RowOrdering -> RowOrdering
joinOrdering OrdersDecided OrdersDecided = OrdersDecided
joinOrdering _ _ = TiesByLayout

joinReading : Reading -> Reading -> Reading
joinReading a b =
  MkReading (unionMapWith unionInto a.readColumns b.readColumns) (unionInto a.claimBound b.claimBound)
            (joinConditions a.conditions b.conditions) (joinOrdering a.ordering b.ordering)

withConditions : Conditions -> Reading -> Reading
withConditions c r = { conditions := joinConditions c r.conditions } r

joinAll : List Reading -> Reading
joinAll = foldl joinReading nothingRead

||| A binding's condition as the refusal names it.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
bindingText : ClaimBinding -> String
bindingText b = b.attribute ++ " = " ++ b.claims ++ "." ++ b.field

||| Whether a selection states the binding of the atom at row `i` (heading `hd`): the column is named by the
||| occurrence's own heading, so the binding and the occurrence agree by attribute name, never by a position.
statesBinding : List Attribute -> List ClaimEq -> Nat -> ClaimBinding -> Bool
statesBinding hd eqs i b = any (\q => andB (q.eqRow == i) (andB (nameAt q.eqCol == Found b.attribute)
                                    (andB (q.eqClaims == b.claims) (andB (q.eqField == b.field) (q.eqTy == b.ty))))) eqs
  where
    nameAt : Nat -> Lookup String
    nameAt n = mapLookup attributeName (indexList n hd)

namesAt : List Attribute -> List Nat -> List String
namesAt as ps = go Z as
  where
    go : Nat -> List Attribute -> List String
    go _ [] = []
    go n (a :: rest) = if elem n ps then attributeName a :: go (S n) rest else go (S n) rest

||| One occurrence of a catalogue relation at row `i` of its region, against the principal's Read grant.
occurrence : Site -> (QualName -> ReadGrant) -> List ClaimEq -> List (Nat, Nat) -> Nat -> QualName -> Heading -> Outcome Reading
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
bindingText : (ClaimBinding r) -> String
bindingText b = attrNameText b.attribute ++ " = " ++ via b.via
  where
    claimText : String
    claimText = foldr (\f, inner => (case f of { FoldLowerAscii => "lowerAscii("; FoldLowercase => "lowercase(" }) ++ inner ++ ")")
                  (claimsText b.claim ++ "." ++ fieldText b.claim) b.folds
    via : ClaimVia -> String
    via ViaClaim = claimText
    via (ViaMapping m src tgt) = qualText m ++ "." ++ attrNameText tgt ++ " where " ++ attrNameText src ++ " = " ++ claimText

||| What a region's selection states, as the bindings are read against it: its claim equalities, its column equalities
||| (`(row, column) = (row', column')`), and each catalogue relation it reads with its row and heading.
public export
record RegionFacts (0 r : Roster) where
  constructor MkRegionFacts
  claimFacts : List (ClaimEq r)
  colFacts : List ((Nat, Nat), (Nat, Nat))
  relFacts : List (Nat, QualName, List (Attribute r))

-- A call's argument, its type erased (only its shape is read).
data AnyTerm : List (Heading r) -> Type where
  MkAnyTerm : {0 t : ScalarTy r} -> Expr {r} ctx t -> AnyTerm ctx

termsOf : Args {r} ctx ts -> List (AnyTerm ctx)
termsOf ArgNil = []
termsOf (ArgCons x xs) = MkAnyTerm x :: termsOf xs

||| The column equalities among a selection's conjuncts.
colEqsOf : List (Expr {r} ctx TyBool) -> List ((Nat, Nat), (Nat, Nat))
colEqsOf sel = concatMap one (conjuncts sel)
  where
    pair : List (AnyTerm ctx) -> List ((Nat, Nat), (Nat, Nat))
    pair [MkAnyTerm (ECol r1 c1), MkAnyTerm (ECol r2 c2)] = [((rowPos r1, colPos c1), (rowPos r2, colPos c2))]
    pair _ = []
    one : Expr {r} ctx TyBool -> List ((Nat, Nat), (Nat, Nat))
    one (EApply (FnCompare CmpEq _) args) = pair (termsOf args)
    one _ = []

||| A region's catalogue relations, each with its row (the last atom is row 0, a builtin taking a row of its own).
relsOf : Nat -> Atoms {r} renv cenv out -> List (Nat, QualName, List (Attribute r))
relsOf _ AtomsNil = []
relsOf i (AtomsSnoc rest (AtomRel (MkRelRef q hd _ _))) = (i, q, attributes hd) :: relsOf (S i) rest
relsOf i (AtomsSnoc rest (AtomDerived (MkDerivedRef q hd _))) = (i, q, attributes hd) :: relsOf (S i) rest
relsOf i (AtomsSnoc rest _) = relsOf (S i) rest
relsOf i (AtomsBuiltin rest _ _) = relsOf (S i) rest

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
positionOf : String -> List (Attribute r) -> Lookup Nat
positionOf n as = indexWhere (\a => attrNameText (attributeName a) == n) as
=======
positionOf : AttrName -> List (Attribute r) -> Lookup Nat
positionOf n as = indexWhere (\a => attributeName a == n) as
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
positionOf : AttrName -> List (Attribute r) -> Lookup Nat
positionOf n as = indexWhere (\a => attributeName a == n) as
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
positionOf : AttrName -> List (Attribute r) -> Lookup Nat
positionOf n as = indexWhere (\a => attributeName a == n) as
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- What a column of a region equals in every row it yields: a claim, directly or through a mapping.
Bound : (0 r : Roster) -> Type
Bound r = (ClaimSpec r, ClaimVia)

-- The columns a column equals through a region's column equalities (its class, itself included).
classOf : List ((Nat, Nat), (Nat, Nat)) -> (Nat, Nat) -> List (Nat, Nat)
classOf eqs c = go (S (length eqs)) [c]
  where
    step : List (Nat, Nat) -> List (Nat, Nat)
    step cs = nub (cs ++ concatMap (\(a, b) => if elem a cs then [b] else if elem b cs then [a] else []) eqs)
    go : Nat -> List (Nat, Nat) -> List (Nat, Nat)
    go Z cs = cs
    go (S k) cs = let cs' = step cs in if length cs' == length cs then cs else go k cs'

||| What a column of a region equals in every row it yields: each claim a column of its class is bound to (ViaClaim),
||| and, for each occurrence of a relation in the region one of whose columns `t` lies in the class while another, `s`,
||| is bound to a claim (through its own class), that relation's target `t` for the source `s` (ViaMapping). A pin
||| through a mapping holds a binding only where the binding names the same relation, source and target, and the scope
||| check holds the source to be the relation's whole key (ScopeSourceNotKey), so the column is the one value the
||| mapping gives for the claim.
columnBound : RegionFacts r -> (Nat, Nat) -> List (Bound r)
columnBound reg c = concatMap direct (classOf reg.colFacts c) ++ concatMap mapped reg.relFacts
  where
    direct : (Nat, Nat) -> List (Bound r)
    direct (row, col) = map (\q => (q.eqClaim, ViaClaim))
      (filter (\q => andB (q.eqRow == row) (andB (q.eqCol == col) (null q.eqFolds))) reg.claimFacts)
    cls : List (Nat, Nat)
    cls = classOf reg.colFacts c
    mapped : (Nat, QualName, List (Attribute r)) -> List (Bound r)
    mapped (j, m, hj) = concatMap targetOf (zip [0 .. length hj] hj)
      where
        sources : Nat -> List (AttrName, ClaimSpec r)
        sources t = concatMap (\(s, a) => if s == t then [] else
                                 concatMap (\(k, via) => case via of
                                                           ViaClaim => [(attributeName a, k)]
                                                           ViaMapping _ _ _ => []) (concatMap direct (classOf reg.colFacts (j, s))))
                              (zip [0 .. length hj] hj)
        targetOf : (Nat, Attribute r) -> List (Bound r)
        targetOf (t, ta) = if elem (j, t) cls then map (\(src, k) => (k, ViaMapping m src (attributeName ta))) (sources t) else []

||| Whether a selection states the binding of the atom at row `i` (heading `hd`): the column is named by the
||| occurrence's own heading, so the binding and the occurrence agree by attribute name, never by a position. A binding
||| through a mapping is stated where the bound column equals, in every row, the mapping's target for the claim (columnBound:
||| an occurrence of the mapping relation in the region whose source equals the claim and whose target is equated with
||| the column), the one recognition the write pins (newRowPins) read too.
statesBinding : List (Attribute r) -> RegionFacts r -> Nat -> (ClaimBinding r) -> Bool
statesBinding hd reg i b = case b.via of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  ViaClaim => any (\q => andB (q.eqRow == i) (andB (nameAt hd q.eqCol == Found (attrNameText b.attribute))
                         (andB (q.eqClaim == b.claim) (andB (q.eqFolds == b.folds) (q.eqTy == b.ty))))) reg.claimFacts
  ViaMapping _ _ _ => case positionOf (attrNameText b.attribute) hd of
    Found ci => andB (null b.folds) (any (\(k, via) => andB (k == b.claim) (via == b.via)) (columnBound reg (i, ci)))
    Missing => False
  where
    nameAt : List (Attribute r) -> Nat -> Lookup String
    nameAt as n = mapLookup (attrNameText . attributeName) (indexList n as)

namesAt : List (Attribute r) -> List Nat -> List String
namesAt as ps = go Z as
  where
    go : Nat -> List (Attribute r) -> List String
    go _ [] = []
    go n (a :: rest) = if elem n ps then attrNameText (attributeName a) :: go (S n) rest else go (S n) rest

||| One occurrence of a catalogue relation at row `i` of its region, against the principal's Read grant.
occurrence : Site -> (QualName -> (ReadGrant r)) -> RegionFacts r -> List (Nat, Nat) -> Nat -> QualName -> (Heading r) -> Outcome Reading
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ViaClaim => any (\q => andB (q.eqRow == i) (andB (nameAt hd q.eqCol == Found b.attribute)
                         (andB (q.eqClaim == b.claim) (andB (q.eqFolds == b.folds) (q.eqTy == b.ty))))) reg.claimFacts
  ViaMapping _ _ _ => case positionOf b.attribute hd of
    Found ci => andB (null b.folds) (any (\(k, via) => andB (k == b.claim) (via == b.via)) (columnBound reg (i, ci)))
    Missing => False
  where
    nameAt : List (Attribute r) -> Nat -> Lookup AttrName
    nameAt as n = mapLookup attributeName (indexList n as)

namesAt : List (Attribute r) -> List Nat -> List AttrName
namesAt as ps = go Z as
  where
    go : Nat -> List (Attribute r) -> List AttrName
    go _ [] = []
    go n (a :: rest) = if elem n ps then attributeName a :: go (S n) rest else go (S n) rest

||| One occurrence of a catalogue relation at row `i` of its region, against the principal's Read grant.
occurrence : Site -> (QualName -> (ReadGrant r)) -> RegionFacts r -> List (Nat, Nat) -> Nat -> QualName -> (Heading r) -> Outcome Reading
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
occurrence s v eqs used i q hd =
  let cols = namesAt (attributes hd) (map snd (filter (\(r, _) => r == i) used)) in
  case v q of
    NoRead => refuse s (NoReadPolicy q)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    ReadGranted vcols rows =>
      let (visible, missingConds, bound) = case rows of
            EveryRow => (vcols, the (List String) [], the (List QualName) [])
            ClaimBound bs => (vcols ++ map (.attribute) (neToList bs),
                              map bindingText (filter (not . statesBinding (attributes hd) eqs i) (neToList bs)), [q])
          missingCols = missingFrom cols visible
          reading = Done (MkReading (singletonMap q cols) bound AllLeakproof OrdersDecided) in
      case (missingCols, missingConds) of
        ([], []) => reading
        (a :: as, []) => refuse s (ReadOutsideView q (MissingAttributes (MkNonEmpty a as)) 0)
        ([], c :: cs) => refuse s (ReadOutsideView q (MissingConditions (MkNonEmpty c cs)) 0)
        (a :: as, c :: cs) => refuse s (ReadOutsideView q (MissingAttributesAndConditions (MkNonEmpty a as) (MkNonEmpty c cs)) 0)

export
callRefused : String
callRefused = "a function call where an access proof reads (its body's reads are not yet known to the access proofs)"

||| A region's atoms, each with its row (the last atom is row 0).
atomsAt : Site -> (QualName -> ReadGrant) -> List ClaimEq -> List (Nat, Nat) -> Nat -> Atoms renv cenv out -> Outcome Reading
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    ReadThroughBody => Done (MkReading (singletonMap q cols) [] AllLeakproof OrdersDecided)
    -- a released relation is read only through the reader owner's entry, which runs its body as the owner
    -- (Access.Views.Released, Plan.Catalogue's derived reads): a program runs as the principal's role, which holds no
    -- grant of the base relations the body reads, so no program proof admits it
    ReadReleased _ => refuse s (NoReadPolicy q)
    -- an import read through the principal's barrier view
    ReadThroughImport => Done (MkReading (singletonMap q cols) [] AllLeakproof OrdersDecided)
    ReadGranted EveryRow => Done (MkReading (singletonMap q cols) [] AllLeakproof OrdersDecided)
    ReadGranted (ClaimBound bs) =>
      case map bindingText (filter (not . statesBinding (attributes hd) eqs i) (neToList bs)) of
        [] => Done (MkReading (singletonMap q cols) [q] AllLeakproof OrdersDecided)
        (c :: cs) => refuse s (ReadOutsideView q (MissingConditions (MkNonEmpty c cs)) 0)

||| A region's atoms, each with its row (the last atom is row 0).
atomsAt : Site -> (QualName -> (ReadGrant r)) -> RegionFacts r -> List (Nat, Nat) -> Nat -> Atoms {r} renv cenv out -> Outcome Reading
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
atomsAt _ _ _ _ _ AtomsNil = Done nothingRead
atomsAt s v eqs used i (AtomsSnoc rest a) =
  mapOutcome (\(x, y) => joinReading x y) (both (one a) (atomsAt s v eqs used (S i) rest))
  where
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    one : Atom renv cenv h -> Outcome Reading
    one (AtomRel (MkRelRef q hd _)) = occurrence s v eqs used i q hd
    one (AtomCall _ _ _) = notYet s callRefused
    one _ = Done nothingRead
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    one : Atom {r} renv cenv h -> Outcome Reading
    one (AtomRel (MkRelRef q hd _ _)) = occurrence s v eqs used i q hd
    one (AtomDerived (MkDerivedRef q hd _)) = occurrence s v eqs used i q hd
    one (AtomCall _ _ _) = notYet s CallWhereAccessProofReads
    -- a let binding, a rows parameter and a VALUES list read no relation of the catalogue: their rows are the
    -- program's own (a let's bound relation is read where it is bound)
    -- the tuples the write added to a relation are rows of it: read under its Read view, as the relation is (a subset
    -- of what a read of the relation would see, so the view that admits the one admits the other)
    one (AtomRows (RowsAdded q) hd) = occurrence s v eqs used i q hd
    one (AtomLet _ _) = Done nothingRead
    one (AtomRows _ _) = Done nothingRead
    one (AtomValues _ _) = Done nothingRead
atomsAt s v eqs used i (AtomsBuiltin rest _ hd) = atomsAt s v eqs used (S i) rest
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

||| The effects of a node's scalar terms (a selection, a projection, a grouping, an order): a call is refused, and a
||| term that may raise is recorded wherever it stands, since PostgreSQL may move it next to a hidden row (a subquery
||| pulled up turns a projected term into a qual; a qual over grouping columns is pushed below the grouping).
conditionsOf : Site -> Effects -> Outcome Conditions
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
conditionsOf s CallsFunction = notYet s callRefused
=======
conditionsOf s CallsFunction = notYet s CallWhereAccessProofReads
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
conditionsOf s CallsFunction = notYet s CallWhereAccessProofReads
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
conditionsOf s CallsFunction = notYet s CallWhereAccessProofReads
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
conditionsOf s CallsFunction = notYet s CallWhereAccessProofReads
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
conditionsOf _ MayRaise = Done SomeMayRaise
conditionsOf _ Pure = Done AllLeakproof

||| A floating-point sum or mean depends on the order its rows are added in, and a hidden row can change the order a
||| scan meets the visible ones (its position in the heap): such an aggregate is not a function of the view's bag.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
orderSensitive : AggFn -> ScalarTy -> Bool
=======
orderSensitive : AggFn -> (ScalarTy r) -> Bool
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
orderSensitive : AggFn -> (ScalarTy r) -> Bool
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
orderSensitive : AggFn -> (ScalarTy r) -> Bool
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
orderSensitive : AggFn -> (ScalarTy r) -> Bool
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
orderSensitive AggSum TyFloat4 = True
orderSensitive AggSum TyFloat8 = True
orderSensitive AggMean TyFloat4 = True
orderSensitive AggMean TyFloat8 = True
orderSensitive _ _ = False

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
groupingEffects : Grouping ctx fs -> Effects
groupingEffects GroupNil = Pure
groupingEffects (GroupKey e rest) = joinEffects (effectsOf e) (groupingEffects rest)
groupingEffects (GroupAgg fn (MkAnyExpr t e) rest) =
  joinEffects (raisesUnless (not (orderSensitive fn t))) (joinEffects (effectsOf e) (groupingEffects rest))

||| An exact order over every column of the ordered row (row 0 of its context) decides every row; any other may tie.
orderingOf : OrderMode -> (h : Heading) -> OrderBy (h :: cenv) -> RowOrdering
orderingOf NearestFirst _ _ = TiesByLayout
orderingOf ExactOrder h (MkOrderBy k ks) =
  let cols = concatMap colOf (k :: ks) in
  if all (\i => elem i cols) (positions (length (attributes h))) then OrdersDecided else TiesByLayout
  where
    colOf : OrderKey (h :: cenv) -> List Nat
    colOf (MkOrderKey (MkAnyExpr _ (ECol r c)) _) = if rowPos r == 0 then [colPos c] else []
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
groupingEffects : RefinementEq r -> Grouping {r} ctx fs -> Effects
groupingEffects eq GroupNil = Pure
groupingEffects eq (GroupKey e rest) = joinEffects (effectsOf eq e) (groupingEffects eq rest)
groupingEffects eq (GroupAgg fn {a = t} e _ rest) =
  joinEffects (raisesUnless (not (orderSensitive fn t))) (joinEffects (effectsOf eq e) (groupingEffects eq rest))

||| An exact order over every column of the ordered row (row 0 of its context) decides every row; any other may tie.
orderingOf : (h : (Heading r)) -> OrderSpec {r} cenv h -> RowOrdering
orderingOf _ (NearestFirst _ _) = TiesByLayout
orderingOf h (ExactOrder (MkOrderBy k ks) _) =
  let cols = concatMap colOf (k :: ks) in
  if all (\i => elem i cols) (positions (length (attributes h))) then OrdersDecided else TiesByLayout
  where
    colOf : OrderKey {r} (h :: cenv) -> List Nat
    colOf (MkOrderKey (ECol r c) _) = if rowPos r == 0 then [colPos c] else []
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
    colOf _ = []
    positions : Nat -> List Nat
    positions Z = []
    positions (S n) = n :: positions n

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
orderEffects : OrderBy ctx -> Effects
orderEffects (MkOrderBy k ks) = foldl (\acc, (MkOrderKey (MkAnyExpr _ e) _) => joinEffects acc (effectsOf e)) Pure (k :: ks)

limitEffects : Limit cenv -> Effects
limitEffects Unlimited = Pure
limitEffects (LimitTo e) = effectsOf e

doutEffects : DOut k cenv l r h -> Effects
doutEffects SemiOut = Pure
doutEffects AntiOut = Pure
doutEffects (InnerOut _ p) = projEffects p
doutEffects (OneOut _ p) = projEffects p
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
orderEffects : RefinementEq r -> OrderBy {r} ctx -> Effects
orderEffects eq (MkOrderBy k ks) = foldl (\acc, (MkOrderKey e _) => joinEffects acc (effectsOf eq e)) Pure (k :: ks)

limitEffects : RefinementEq r -> Limit {r} cenv -> Effects
limitEffects eq Unlimited = Pure
limitEffects eq (LimitTo e) = effectsOf eq e

doutEffects : RefinementEq r -> DOut {r} k cenv l rh h -> Effects
doutEffects eq SemiOut = Pure
doutEffects eq AntiOut = Pure
doutEffects eq (InnerOut _ p) = projEffects eq p
doutEffects eq (MarkOut _ p) = projEffects eq p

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
    builtinCols (BSumArm _ c _ _) = exprCols c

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
    builtinEffects eq (BSumArm _ c _ _) = effectsOf eq c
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

mutual
  ||| Every region of a term checked, and what the term reads.
  export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  termReading : Site -> (QualName -> ReadGrant) -> Rel renv cenv h -> Outcome Reading
  termReading s v (Join _ atoms sel proj _ _) =
    let used = concatMap exprCols sel ++ projCols proj in
    andThen (both (atomsAt s v (claimEqs sel) used Z atoms)
                  (conditionsOf s (joinEffects (listEffects sel) (projEffects proj)))) $ \(r, c) =>
    Done (withConditions c r)
  termReading s v (GroupBy _ input g _) =
    mapOutcome (uncurry (flip withConditions)) (both (termReading s v input) (conditionsOf s (groupingEffects g)))
  termReading s v (OrderLimit md input o lim _) =
    let ord = case headingOfRel input of MkHeadingOf h => orderingOf md h o in
    mapOutcome (\(r, c) => { ordering $= joinOrdering ord } (withConditions c r))
      (both (termReading s v input) (conditionsOf s (joinEffects (orderEffects o) (limitEffects lim))))
  termReading s v (FacetUnion a b rest _) =
    mapOutcome (\(x, (y, z)) => joinReading x (joinReading y z)) (both (termReading s v a) (both (termReading s v b) (armsReading s v rest)))
  termReading s v (Fix base arm _) = mapOutcome (uncurry joinReading) (both (termReading s v base) (termReading s v arm))
  termReading s v (Let bound body _) = mapOutcome (uncurry joinReading) (both (termReading s v bound) (termReading s v body))
  termReading s v (DJoin _ left right out _) =
    mapOutcome (\(x, (y, c)) => withConditions c (joinReading x y))
      (both (termReading s v left) (both (termReading s v right) (conditionsOf s (doutEffects out))))

  armsReading : Site -> (QualName -> ReadGrant) -> List (Rel renv cenv h) -> Outcome Reading
  armsReading _ _ [] = Done nothingRead
  armsReading s v (a :: as) = mapOutcome (uncurry joinReading) (both (termReading s v a) (armsReading s v as))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  termReading : Site -> RefinementEq r -> (QualName -> (ReadGrant r)) -> Rel {r} renv cenv h -> Outcome Reading
  termReading s eq v (Join _ atoms sel proj _ _) =
    let used = concatMap exprCols sel ++ projCols proj ++ atomsUsed Z atoms in
    andThen (both (atomsAt s v (MkRegionFacts (claimEqs sel) (colEqsOf sel) (relsOf Z atoms)) used Z atoms)
                  (conditionsOf s (joinEffects (atomsEffects eq atoms) (joinEffects (listEffects eq sel) (projEffects eq proj))))) $ \(r, c) =>
    Done (withConditions c r)
  termReading s eq v (GroupBy _ input g _) =
    mapOutcome (uncurry (flip withConditions)) (both (termReading s eq v input) (conditionsOf s (groupingEffects eq g)))
  termReading s eq v (OrderLimit input spec _) =
    let ord = case headingOfRel input of MkHeadingOf h => orderingOf h spec in
    mapOutcome (\(r, c) => { ordering $= joinOrdering ord } (withConditions c r))
      (both (termReading s eq v input) (conditionsOf s (joinEffects (orderEffects eq (specOrder spec)) (limitEffects eq (specLimit spec)))))
  termReading s eq v (FacetUnion a b rest _) =
    mapOutcome (\(x, (y, z)) => joinReading x (joinReading y z)) (both (termReading s eq v a) (both (termReading s eq v b) (armsReading s eq v rest)))
  termReading s eq v (Fix base arm _) = mapOutcome (uncurry joinReading) (both (termReading s eq v base) (termReading s eq v arm))
  termReading s eq v (Let bound body _) = mapOutcome (uncurry joinReading) (both (termReading s eq v bound) (termReading s eq v body))
  termReading s eq v (DJoin _ left right out _) =
    mapOutcome (\(x, (y, c)) => withConditions c (joinReading x y))
      (both (termReading s eq v left) (both (termReading s eq v right) (conditionsOf s (doutEffects eq out))))

  armsReading : Site -> RefinementEq r -> (QualName -> (ReadGrant r)) -> List (Rel {r} renv cenv h) -> Outcome Reading
  armsReading _ _ _ [] = Done nothingRead
  armsReading s eq v (a :: as) = mapOutcome (uncurry joinReading) (both (termReading s eq v a) (armsReading s eq v as))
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

||| Every term of a program checked against a principal's Read grants: what they read, or every refusal. A program
||| that reads a claim-bound relation and has a condition that may raise is refused (its evaluation order may reveal a
||| hidden row through the error). It mints no proof (Access.ReadWrite does, from `readingOf`), so it is exported for
||| the independent check (compiler/analysis/test AccessTest).
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
readingWith : Site -> (QualName -> ReadGrant) -> List SomeRel -> Outcome Reading
readingWith s grants terms =
  andThen (mapOutcome joinAll (gatherAll (\(MkSomeRel _ _ _ r) => termReading s grants r) terms)) $ \r =>
  case (r.claimBound, r.conditions, r.ordering) of
    (_ :: _, SomeMayRaise, _) =>
      notYet s "a term that can raise an error in a program reading a claim-bound relation (PostgreSQL may evaluate it on a hidden row)"
    (_ :: _, _, TiesByLayout) =>
      notYet s "an order that does not decide every row in a program reading a claim-bound relation (ties are broken by the rows' physical layout, which a hidden row changes)"
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
readingWith : Site -> RefinementEq r -> (QualName -> (ReadGrant r)) -> List (SomeRel r) -> Outcome Reading
readingWith s eq grants terms =
  andThen (mapOutcome joinAll (gatherAll (\(MkSomeRel _ _ _ r) => termReading s eq grants r) terms)) $ \r =>
  case (r.claimBound, r.conditions, r.ordering) of
    (_ :: _, SomeMayRaise, _) =>
      notYet s RaisingTermOverHiddenRow
    (_ :: _, _, TiesByLayout) =>
      notYet s UndecidedOrderOverHiddenRow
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
    _ => Done r

||| The terms checked against the principal's own views.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
readingOf : Site -> ViewsFor views p -> List SomeRel -> Outcome Reading
readingOf s v = readingWith s (readGrant v)
=======
readingOf : Site -> RefinementEq r -> ViewsFor {r} views p -> List (SomeRel r) -> Outcome Reading
readingOf s eq v = readingWith s eq (readGrant v)
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
readingOf : Site -> RefinementEq r -> ViewsFor {r} views p -> List (SomeRel r) -> Outcome Reading
readingOf s eq v = readingWith s eq (readGrant v)
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
readingOf : Site -> RefinementEq r -> ViewsFor {r} views p -> List (SomeRel r) -> Outcome Reading
readingOf s eq v = readingWith s eq (readGrant v)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
readingOf : Site -> RefinementEq r -> ViewsFor {r} views p -> List (SomeRel r) -> Outcome Reading
readingOf s eq v = readingWith s eq (readGrant v)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- ---------------------------------------------------------------------------------------------------------------
-- What a change's new rows are pinned to

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| An attribute of a change's new rows that equals a claim in every row the change writes.
public export
record Pin where
  constructor MkPin
  pinAttribute : String
  pinClaims : String
  pinField : String
  pinTy : ScalarTy

-- A projected term, its type erased (only its shape is read).
data Projected : List Heading -> Type where
  MkProjected : {0 t : ScalarTy} -> Expr ctx t -> Projected ctx

-- A projection's terms with their output positions.
projTerms : Nat -> Proj ctx fs -> List (Nat, Projected ctx)
projTerms _ ProjNil = []
projTerms i (ProjCons e rest) = (i, MkProjected e) :: projTerms (S i) rest

||| The claim a term equals in every row, given the claim equalities its region's selection states.
claimOfTerm : List ClaimEq -> Expr ctx t -> List (String, String, ScalarTy)
claimOfTerm _ (EClaim k f t) = [(k, f, t)]
claimOfTerm eqs (ECol r c) = map (\q => (q.eqClaims, q.eqField, q.eqTy)) (filter (\q => andB (q.eqRow == rowPos r) (q.eqCol == colPos c)) eqs)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| An attribute of a change's new rows that equals, in every row the change writes, a claim (`ViaClaim`) or the target
||| of a mapping relation's row whose source equals the claim (`ViaMapping`): an equality the typer admits only where `=`
||| is identity, so the value is the claim's (or the mapped value's) whatever type it was compared at.
public export
record Pin (0 r : Roster) where
  constructor MkPin
  pinAttribute : String
  pinClaim : (ClaimSpec r)
  pinVia : ClaimVia

-- A projected term, its type erased (only its shape is read).
data Projected : List (Heading r) -> Type where
  MkProjected : {0 t : (ScalarTy r)} -> Expr {r} ctx t -> Projected ctx

-- A projection's terms with their output positions.
projTerms : Nat -> Proj {r} ctx fs -> List (Nat, Projected ctx)
projTerms _ ProjNil = []
projTerms i (ProjCons e rest) = (i, MkProjected e) :: projTerms (S i) rest

||| The claim a term equals in every row of its region.
claimOfTerm : RegionFacts r -> Expr {r} ctx t -> List (Bound r)
claimOfTerm _ (EClaim k) = [(k, ViaClaim)]
claimOfTerm reg (ECol r c) = columnBound reg (rowPos r, colPos c)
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
claimOfTerm _ _ = []

mutual
  ||| The claims each output column of an input relation equals in every row it yields: a region's projected claim (or
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  ||| a column its selection binds to one), and for a union the claims every arm agrees on. By column position.
  inputClaims : Rel renv cenv h -> List (Nat, (String, String, ScalarTy))
  inputClaims (Join _ _ sel proj _ _) =
    let eqs = claimEqs sel in
    concatMap (\(i, MkProjected e) => map (\c => (i, c)) (claimOfTerm eqs e)) (projTerms Z proj)
  inputClaims (FacetUnion a b rest _) = armsMeet (meet (inputClaims a) (inputClaims b)) rest
  inputClaims _ = []

  armsMeet : List (Nat, (String, String, ScalarTy)) -> List (Rel renv cenv h) -> List (Nat, (String, String, ScalarTy))
  armsMeet acc [] = acc
  armsMeet acc (x :: xs) = armsMeet (meet acc (inputClaims x)) xs

  meet : List (Nat, (String, String, ScalarTy)) -> List (Nat, (String, String, ScalarTy)) -> List (Nat, (String, String, ScalarTy))
  meet xs ys = filter (\x => elem x ys) xs

||| The input columns a guard binds to a claim (its predicate's selection, the checked row after the predicate's atoms).
guardClaims : RowPred -> List (Nat, (String, String, ScalarTy))
guardClaims (MkRowPred _ _ (Join _ atoms sel _ _ _)) =
  let row = atomsCount atoms in
  map (\q => (q.eqCol, (q.eqClaims, q.eqField, q.eqTy))) (filter (\q => q.eqRow == row) (claimEqs sel))
guardClaims _ = []
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  ||| a column its selection binds to one, directly or through a mapping), and for a union the claims every arm agrees
  ||| on. By column position.
  inputClaims : Rel {r} renv cenv h -> List (Nat, Bound r)
  inputClaims (Join _ atoms sel proj _ _) =
    let reg = MkRegionFacts (claimEqs sel) (colEqsOf sel) (relsOf Z atoms) in
    concatMap (\(i, MkProjected e) => map (\c => (i, c)) (claimOfTerm reg e)) (projTerms Z proj)
  inputClaims (FacetUnion a b rest _) = armsMeet (meet (inputClaims a) (inputClaims b)) rest
  -- a grouping, an order, a fixpoint, a let and a dependent join state no claim of their output here: none is pinned
  inputClaims (GroupBy _ _ _ _) = []
  inputClaims (OrderLimit _ _ _) = []
  inputClaims (Fix _ _ _) = []
  inputClaims (Let _ _ _) = []
  inputClaims (DJoin _ _ _ _ _) = []

  armsMeet : List (Nat, Bound r) -> List (Rel {r} renv cenv h) -> List (Nat, Bound r)
  armsMeet acc [] = acc
  armsMeet acc (x :: xs) = armsMeet (meet acc (inputClaims x)) xs

  meet : List (Nat, Bound r) -> List (Nat, Bound r) -> List (Nat, Bound r)
  meet xs ys = filter (\x => elem x ys) xs

||| The input columns a guard binds to a claim, directly or through a mapping (its predicate's selection, the checked
||| row after the predicate's atoms).
guardClaims : RowPred {r} h -> List (Nat, Bound r)
guardClaims (MkRowPred _ (Join _ atoms sel _ _ _)) =
  let row = atomsCount atoms
      reg = MkRegionFacts (claimEqs sel) (colEqsOf sel) (relsOf Z atoms)
      cols = nub (map (\q => q.eqCol) (filter (\q => q.eqRow == row) reg.claimFacts)
                  ++ concatMap (\((r1, c1), (r2, c2)) => (if r1 == row then [c1] else []) ++ (if r2 == row then [c2] else [])) reg.colFacts) in
  concatMap (\c => map (\b => (c, b)) (columnBound reg (row, c))) cols
guardClaims (MkRowPred _ (GroupBy _ _ _ _)) = []
guardClaims (MkRowPred _ (OrderLimit _ _ _)) = []
guardClaims (MkRowPred _ (FacetUnion _ _ _ _)) = []
guardClaims (MkRowPred _ (Fix _ _ _)) = []
guardClaims (MkRowPred _ (Let _ _ _)) = []
guardClaims (MkRowPred _ (DJoin _ _ _ _ _)) = []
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

||| The attributes a change's new rows equal a claim at, by its assignment from the input row: the input column's
||| claim, from the input relation or a guard every input row passes (else the call is refused).
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
newRowPins : Change -> List Pin
newRowPins (MkChange _ th _ _ input guards asg) =
  go Z (attributes th) asg
  where
    fromInput : List (Nat, (String, String, ScalarTy))
    fromInput = inputClaims input ++ concatMap guardClaims guards

    pinsOf : String -> Expr ctx t -> List Pin
    pinsOf a (EClaim k f t) = [MkPin a k f t]
    pinsOf a (ECol r c) = if rowPos r == 0
      then map (\(_, (k, f, t)) => MkPin a k f t) (filter (\(i, _) => i == colPos c) fromInput) else []
    pinsOf _ _ = []

    go : Nat -> (fs : List Attribute) -> Assignment ctx fs -> List Pin
    go _ [] AssignNil = []
    go n (f :: fs) (AssignFrom e rest) = pinsOf (attributeName f) e ++ go (S n) fs rest
    go n (_ :: fs) (AssignFilled rest) = go (S n) fs rest
    go n (_ :: fs) (AssignKept rest) = go (S n) fs rest

||| Whether the pins hold a binding (the same attribute equal to the same claim at the same type).
export
pinned : List Pin -> ClaimBinding -> Bool
pinned ps b = any (\p => andB (p.pinAttribute == b.attribute) (andB (p.pinClaims == b.claims)
                              (andB (p.pinField == b.field) (p.pinTy == b.ty)))) ps
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
newRowPins : (Change r ls) -> List (Pin r)
newRowPins (MkChange _ th _ _ input guards asg) =
  go (attributes th) asg
  where
    fromInput : List (Nat, Bound r)
    fromInput = inputClaims input ++ concatMap guardClaims guards

    pinsOf : String -> Expr {r} ctx t -> List (Pin r)
    pinsOf a (EClaim k) = [MkPin a k ViaClaim]
    pinsOf a (ECol r c) = if rowPos r == 0
      then map (\(_, (k, via)) => MkPin a k via) (filter (\(i, _) => i == colPos c) fromInput) else []
    pinsOf _ _ = []

    go : (fs : List (Attribute r)) -> Assignment {r} ctx fs -> List (Pin r)
    go [] AssignNil = []
    go (f :: fs) (AssignFrom e rest) = pinsOf (attrNameText (attributeName f)) e ++ go fs rest
    go (_ :: fs) (AssignFilled rest) = go fs rest
    go (_ :: fs) (AssignStamped _ rest) = go fs rest
    go (_ :: fs) (AssignChecked _ rest) = go fs rest
    go (_ :: fs) (AssignNow _ rest) = go fs rest
    go (_ :: fs) (AssignKept rest) = go fs rest

||| The pins every stored row a keyed change (a put, an update, a delete) reaches holds: those of its key's attributes,
||| since the change reaches only the stored row agreeing with its input row on the key (a delete under a key, on the
||| key's lead it assigns; every other attribute an update or a put assigns is its new image's, never the old one's).
export
keyPins : (Change r ls) -> List (Pin r)
keyPins c = filter (\p => elem p.pinAttribute keyAttributes) (newRowPins c)
  where
    keyAttributes : List String
    keyAttributes = case relRefKeys (target c) of
      MkNonEmpty pk _ => concatMap (\i => case indexList i (attributes (targetHeading c)) of
                                            Found a => [attrNameText (attributeName a)]
                                            Missing => []) (neToList pk)

||| Whether the pins hold a binding: the same attribute equal to the same claim through the same mapping (or none; both
||| equalities are identities, so the type each was compared at adds nothing: a pin at the claim's refinement holds a
||| binding at its base).
export
pinned : List (Pin r) -> (ClaimBinding r) -> Bool
pinned ps b = null b.folds && any (\p => andB (p.pinAttribute == attrNameText b.attribute) (andB (p.pinClaim == b.claim) (p.pinVia == b.via))) ps

||| The bindings of a view's rows the pins do not hold: none for every row, or each claim-bound binding unpinned. A row
||| every one of whose bindings is pinned satisfies them all, so it lies in the view's rows.
export
unpinned : List (Pin r) -> (ViewRows r) -> List (ClaimBinding r)
unpinned _ EveryRow = []
unpinned ps (ClaimBound bs) = filter (not . pinned ps) (neToList bs)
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
