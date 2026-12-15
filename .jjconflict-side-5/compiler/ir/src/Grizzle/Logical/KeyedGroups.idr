||| A rule's existence tests over an aggregation's value, read as keyed group reads.
|||
||| A test whose inner side reads an aggregation's rows (`let G = γ_k(B) in σ(G)`: a derived relation's aggregate, set-bound
||| where a rule reads it, its value tested) and binds every group key k_i of G, by an equality conjunct `G.k_i = t_i`, to a
||| term t_i of the statement alone (a parameter, a claim, a literal: it reads no row of the binding nor of G) needs only
||| the one group at those values. Its aggregation is bound once around the rule's region, outside the test, B restricted
||| by each key's term (B's group key term equal to it), so B is sought by its index prefix there and the group is read
||| once, O(log n + group), never the whole aggregation; the test reads G's let, its conjuncts unchanged. A test that
||| binds a key by the binding's row (a group per outer row) is `CorrelatedGroups`, which the rule refuses by name; one
||| that binds some key by nothing, or of any other inner side, is left as it is.
module Grizzle.Logical.KeyedGroups

import Decidable.Equality
import Data.List
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Scalar.Registry
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel

%default total

||| Lets bound around a rule's region, the first outermost: from `renv` to `renv'`, each over the lets before it.
public export
data Hoist : {0 r : Roster} -> List (Heading r) -> List (Heading r) -> List (Heading r) -> Type where
  NoHoist : Hoist renv cenv renv
  HoistLet : Hoist renv cenv mid -> Rel {r} mid cenv l -> Hoist renv cenv (l :: mid)

||| The relation environment's thinning under a hoist: each let a row more.
export
hoistThin : Hoist {r} renv cenv renv' -> Thin renv renv'
hoistThin NoHoist = ThinId
hoistThin (HoistLet h _) = Drop (hoistThin h)

||| A body under a hoist's lets.
export
wrapHoist : Hoist {r} renv cenv renv' -> Rel renv' cenv h -> Rel renv cenv h
wrapHoist NoHoist body = body
wrapHoist (HoistLet h bound) body = wrapHoist h (mkLet bound body)

export
0 wrapHoistRows : (hs : Hoist {r} renv cenv renv') -> (body : Rel renv' cenv h) -> rowsOf (wrapHoist hs body) = rowsOf body
wrapHoistRows NoHoist _ = Refl
wrapHoistRows (HoistLet h bound) body = wrapHoistRows h (mkLet bound body)

||| A term at type `tp`, or Missing at any other.
typedAt : (tp : ScalarTy r) -> AnyExpr {r} ctx -> Lookup (Expr {r} ctx tp)
typedAt tp e = case asTyped tp e of
  IsTyped t => Found t
  _ => Missing

||| An equality of two terms of one type.
equal : {tp : ScalarTy r} -> Expr {r} ctx tp -> Expr ctx tp -> Lookup (Expr ctx TyBool)
equal {tp} a b = case applyFn (FnCompare CmpEq tp) [MkAnyExpr tp a, MkAnyExpr tp b] of
  Found e => typedAt TyBool e
  Missing => Missing

||| One group key the test binds to a term of the statement alone: its attribute of G and that term.
record KeyBound {0 r : Roster} (cenv : List (Heading r)) where
  constructor MkKeyBound
  attr : Attribute r
  term : Expr {r} cenv (attributeTy attr)

||| A grouping's keys: each key attribute with its term over the aggregated row.
groupKeys : (fs : List (Attribute r)) -> Grouping {r} ctx fs -> List (f : Attribute r ** Expr ctx (attributeTy f))
groupKeys [] GroupNil = []
groupKeys (f :: fs) (GroupKey e rest) = (f ** e) :: groupKeys fs rest
groupKeys (_ :: fs) (GroupAgg _ _ _ rest) = groupKeys fs rest

||| The term a conjunct binds column `pos` of G (row 0) to, at type `tp`, where it is `G.pos = t` or `t = G.pos`, t
||| reading no column of G (it may read the binding's row, row 1).
boundBy : (tp : ScalarTy r) -> (pos : Nat) -> Expr {r} (hd :: b :: cenv) TyBool -> Lookup (Expr {r} (b :: cenv) tp)
boundBy tp pos e = case equalityRead e of
  EqualityOf x y => case keyed x y of
    Found v => Found v
    Missing => keyed y x
  NotAnEquality => Missing
  where
    -- `col = other`, col G's column `pos` at type tp, other reading no column of G
    keyed : Expr (hd :: b :: cenv) t -> Expr (hd :: b :: cenv) t -> Lookup (Expr (b :: cenv) tp)
    keyed (ECol (MkRowIx Z _) (MkColIx p tp' _)) other =
      if p /= pos then Missing
      else case decEq tp' tp of
        Yes Refl => case strengthenExpr (Thinned (Drop ThinId)) other of
          Strong e' => Found e'
          ReadsDropped => Missing
        No _ => Missing
    keyed _ _ = Missing

||| How a test binds G's group keys: each to a term of the statement alone (Closed); every one, some by the binding's
||| row (ByOuterRow: a group per outer row); or not every one (Unbound).
data KeysBinding : {0 r : Roster} -> List (Heading r) -> Type where
  Closed : List (KeyBound {r} cenv) -> KeysBinding cenv
  ByOuterRow : KeysBinding cenv
  Unbound : KeysBinding cenv

||| The first term `g` finds in a list.
firstFound : (a -> Lookup x) -> List a -> Lookup x
firstFound _ [] = Missing
firstFound g (y :: ys) = case g y of
  Found v => Found v
  Missing => firstFound g ys

||| Each of G's group keys with the term the test's conjuncts bind it to (the first conjunct binding it).
keysBound : (hd : Heading r) -> List (f : Attribute r ** Expr {r} ctx (attributeTy f)) -> List (Expr {r} (hd :: b :: cenv) TyBool)
         -> KeysBinding {r} cenv
keysBound _ [] _ = Closed []
keysBound hd ((f ** _) :: ks) sel = case lookupColNamed hd (attributeName f) of
  ColFound _ (MkColIx pos _ _) => case firstFound (boundBy (attributeTy f) pos) sel of
    Found term => case (strengthenExpr (Thinned (Drop ThinId)) term, keysBound hd ks sel) of
      (Strong c, Closed rest) => Closed (MkKeyBound f c :: rest)
      (_, Unbound) => Unbound
      _ => ByOuterRow
    Missing => Unbound
  ColMissing => Unbound

||| The term over B's region of the group key `k` names: its grouping term read through B's head.
keyTerm : (fs : List (Attribute r)) -> Grouping {r} (inn :: cenv) fs -> Subst (inn :: cenv) out -> (k : KeyBound {r} cenv')
       -> Lookup (Expr {r} out (attributeTy k.attr))
keyTerm [] GroupNil _ _ = Missing
keyTerm (f :: fs) (GroupKey e rest) s k =
  if attributeName f == attributeName k.attr
    then typedAt (attributeTy k.attr) (MkAnyExpr _ (substExpr s e))
    else keyTerm fs rest s k
keyTerm (_ :: fs) (GroupAgg _ _ _ rest) s k = keyTerm fs rest s k

||| Whether a conjunct of B's region (`atoms`, read through `s`) pins a group key to the very term the test binds it to
||| (`B.k = t`: Check's pinArm of a bound query's parameter, placed by its argument): the test's own binding `G.k = t`
||| implies it, and G is restricted by that term again (pinsOf), so G holds it as itself.
impliedPin : (fs : List (Attribute r)) -> Grouping {r} (inn :: b :: cenv) fs -> Atoms renv (b :: cenv) out -> Subst (inn :: b :: cenv) out
          -> List (KeyBound {r} cenv) -> Expr {r} out TyBool -> Bool
impliedPin fs g atoms s ks c = case equalityRead c of
  EqualityOf x y => pins x y || pins y x
  NotAnEquality => False
  where
    pins : Expr out t -> Expr out t -> Bool
    pins x y = case strengthenExpr (Thinned (atomsThin atoms)) y of
      Strong y' => any (\k => case keyTerm fs g s k of
                                Found kt => exprEq x kt && exprEq y' (thinExpr (Drop ThinId) k.term)
                                Missing => False) ks
      ReadsDropped => False

||| B's conjuncts split into those G keeps and the pins its test implies (`implied`, impliedPin): a conjunct is dropped
||| only with the proof that the test's own binding of a group key implies it, never on sight.
public export
data PinSplit : (implied : Expr {r} out TyBool -> Bool) -> List (Expr {r} out TyBool) -> Type where
  NoPins : PinSplit implied []
  KeepsPin : (c : Expr {r} out TyBool) -> PinSplit implied cs -> PinSplit implied (c :: cs)
  DropsPin : (c : Expr {r} out TyBool) -> (0 isImplied : implied c = True) -> PinSplit implied cs -> PinSplit implied (c :: cs)

||| Each conjunct kept, or dropped with its proof.
export
splitPins : (implied : Expr {r} out TyBool -> Bool) -> (cs : List (Expr {r} out TyBool)) -> PinSplit implied cs
splitPins _ [] = NoPins
splitPins f (c :: cs) with (f c) proof prf
  _ | True = DropsPin c prf (splitPins f cs)
  _ | False = KeepsPin c (splitPins f cs)

||| The conjuncts a split keeps.
export
keptOf : PinSplit {r} {out} implied cs -> List (Expr {r} out TyBool)
keptOf NoPins = []
keptOf (KeepsPin c rest) = c :: keptOf rest
keptOf (DropsPin _ _ rest) = keptOf rest

||| The equalities restricting B's region (`atoms`, read through `s`) to the keys' terms.
pinsOf : (fs : List (Attribute r)) -> Grouping {r} (inn :: cenv) fs -> Atoms renv cenv out -> Subst (inn :: cenv) out
      -> List (KeyBound {r} cenv) -> Lookup (List (Expr {r} out TyBool))
pinsOf _ _ _ _ [] = Found []
pinsOf fs g atoms s (k :: ks) = case keyTerm fs g s k of
  Found kt => case (equal kt (thinExpr (atomsThin atoms) k.term), pinsOf fs g atoms s ks) of
    (Found e, Found es) => Found (e :: es)
    _ => Missing
  Missing => Missing

||| A test over an aggregation's value its conjuncts key by the statement alone: G, laid at those keys (its aggregation
||| over B's region restricted by them), and the test's own region over G.
record KeyedSide {0 r : Roster} (renv : List (Heading r)) (cenv : List (Heading r)) (b : Heading r) where
  constructor MkKeyedSide
  hd : Heading r
  groups : Rel {r} renv cenv hd
  testHead : Heading r
  testSel : List (Expr {r} (hd :: b :: cenv) TyBool)
  testProj : Proj {r} (hd :: b :: cenv) (attributes testHead)
  testRows : SetOrBag

||| What a test's inner side is to keyedTests: a keyed side, a test over an aggregation grouped by the outer row's keys,
||| or any other.
data SideOf : {0 r : Roster} -> List (Heading r) -> List (Heading r) -> Heading r -> Type where
  KeyedAt : KeyedSide {r} renv cenv b -> SideOf renv cenv b
  CorrelatedGroups : SideOf renv cenv b
  OtherSide : SideOf renv cenv b

||| A test's inner side as a keyed side: `let G = γ(B) in σ(G)` (G read by one region of it alone), B one region, every
||| group key bound by the statement alone (keysBound), G reading no row of the binding once the pins the test implies
||| are dropped (splitPins, each with its proof), then restricted by the keys' terms (pinsOf).
keyedSide : Rel {r} renv (b :: cenv) h -> SideOf {r} renv cenv b
keyedSide (Let (GroupBy hd (Join inn atoms sel0 pB sbB _) g _) (Join th (AtomsSnoc AtomsNil (AtomLet _ (MkLetIx Z Refl))) sel p sb _) _) =
  case keysBound hd (groupKeys (attributes hd) g) sel of
    Unbound => OtherSide
    ByOuterRow => CorrelatedGroups
    Closed ks =>
      let kept = keptOf (splitPins (impliedPin (attributes hd) g atoms (throughHead atoms pB) ks) sel0) in
      case strengthenRel (Thinned (Drop ThinId)) (mkGroupBy hd (mkJoin inn atoms kept pB sbB) g) of
        StrongRel (GroupBy _ (Join inn' atoms' sel' pB' sbB' _) g' _) =>
          case pinsOf (attributes hd) g' atoms' (throughHead atoms' pB') ks of
            Found pins => KeyedAt (MkKeyedSide hd (mkGroupBy hd (mkJoin inn' atoms' (sel' ++ pins) pB' sbB') g') th sel p sb)
            Missing => OtherSide
        _ => OtherSide
keyedSide _ = OtherSide

||| A test's inner side, at its heading.
public export
record Inner {0 r : Roster} (renv : List (Heading r)) (cenv : List (Heading r)) (b : Heading r) where
  constructor MkInner
  innerHead : Heading r
  innerRel : Rel {r} renv (b :: cenv) innerHead

||| A rule's region with its tests' keyed sides bound around it: the lets (`hoisted`, to `renv'`), the binding read
||| under them, and each test's inner side, in order, a keyed side reading its G's let.
public export
record Keyed {0 r : Roster} (renv : List (Heading r)) (cenv : List (Heading r)) (b : Heading r) (a : Type) where
  constructor MkKeyed
  renv' : List (Heading r)
  hoisted : Hoist renv cenv renv'
  binding : Rel {r} renv' cenv b
  tests : List (a, Inner {r} renv' cenv b)

||| A rule's tests read at their keys, or GroupedByOuterRow where a test's aggregation is keyed by the outer row (a
||| group per outer row, refused by name until a grouped lateral fence reads it).
public export
data KeyedTests : {0 r : Roster} -> List (Heading r) -> List (Heading r) -> Heading r -> Type -> Type where
  TestsKeyed : Keyed {r} renv cenv b a -> KeyedTests renv cenv b a
  GroupedByOuterRow : KeyedTests renv cenv b a

-- A test's inner side moved under more lets.
thinInner : Thin renv renv' -> (a, Inner {r} renv cenv b) -> (a, Inner {r} renv' cenv b)
thinInner t (x, MkInner h q) = (x, MkInner h (thinLets t q))

||| A test reading its keyed side's G (the let bound last, relation 0): its region over G alone, its conjuncts as they
||| were.
readsG : (side : KeyedSide {r} renv cenv b) -> Rel {r} (side.hd :: mid) (b :: cenv) side.testHead
readsG side = mkJoin side.testHead (AtomsSnoc AtomsNil (AtomLet side.hd (MkLetIx 0 Refl))) side.testSel side.testProj side.testRows

-- Each test in turn (`ts`, over `renv`, read at `mid` by `th`): a keyed one's G laid as the next let, everything laid
-- before it moved under it, its test reading it; any other as it was.
lay : {mid : List (Heading r)} -> Hoist {r} renv cenv mid -> Thin renv mid -> Rel {r} mid cenv b
   -> List (a, Inner {r} mid cenv b) -> List (a, Inner {r} renv cenv b) -> KeyedTests {r} renv cenv b a
lay hs _ cur done [] = TestsKeyed (MkKeyed mid hs cur done)
lay hs th cur done (t0 :: rest) = case thinInner th t0 of
 (x, MkInner h q) => case keyedSide q of
    OtherSide => lay hs th cur (done ++ [(x, MkInner h q)]) rest
    CorrelatedGroups => GroupedByOuterRow
    KeyedAt side => case decEq side.testHead h of
      Yes Refl =>
        lay (HoistLet hs side.groups) (Drop th) (thinLets (Drop ThinId) cur)
            (map (thinInner (Drop ThinId)) done ++ [(x, MkInner h (readsG side))]) rest
      No _ => lay hs th cur (done ++ [(x, MkInner h q)]) rest

||| A rule's region (`binding`, under the tests `ts`, each tagged by its kind) with every keyed side's aggregation bound
||| around it at its keys, each test of one reading its G's let; a test no key binds, or of any other inner side, as it
||| was; or GroupedByOuterRow where a test's aggregation is keyed by the outer row.
export
keyedTests : {renv : List (Heading r)} -> (binding : Rel {r} renv cenv b) -> List (a, Inner {r} renv cenv b) -> KeyedTests {r} renv cenv b a
keyedTests binding ts = lay NoHoist ThinId binding [] ts
