||| The Idris API's Datalog rules (the TypeScript API's rule.ts): logical variables declared over sources (`vars`), atoms
||| binding a source's attributes to terms (`atom R (\r => [col r "a" .= v x "a"])`, a variable two atoms bind being
||| their natural join), selection conjuncts (`select`), antijoins and semijoins (terms), and the projection
||| (`project`), each attribute of the output heading in its order.
|||
||| A rule runs in a scope `sc` no other rule shares (`rule` quantifies it, as `runST` does), so a variable of another
||| rule does not type-check. A variable's first atom binding defines it (that atom's attribute leaf, the binding
||| dropped); a binding to a variable an atom at or after its own defines is a selection equality instead, before the
||| written conjuncts. A variable no atom binds is refused at the rule. Range restriction, stratification and keys are
||| the engine's.
module Grizzle.Edsl.Rule

import Language.Reflection
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Ice
import Grizzle.Desc.Ast
import Grizzle.Edsl.Macro
import Grizzle.Edsl.Type
import Grizzle.Edsl.Expr
import Grizzle.Edsl.Schema

%language ElabReflection
%hide Language.Reflection.TT.Name
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
%hide Language.Reflection.TT.UserName
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
%default total

-- ---------------------------------------------------------------------------------------------------------------
-- Sources

||| What an atom, an antijoin or a semijoin reads in context `ctx`: tuples of heading `h`, the field types of its
||| attributes (a variable's), its description and what it uses (a call's arguments).
public export
record Source (0 ctx : Ctx) (0 h : RelHeading) where
  constructor MkSource
  sourceTyped : Outcome (TypeSpecs (headingAttributes h))
  sourceDesc : DeclPath -> Sites -> Outcome SourceDesc
  sourceUses : Uses

||| A relation as a source. `vars`, `atom`, `semijoin` and `antijoin` take a relation itself, or a source of
||| another kind (a call, a relation parameter, a recursive rule's own tuples).
export
relationSource : Relation m h -> Source ctx h
relationSource r =
  MkSource (relationTyped r) (\_, _ => mapOutcome SourceRelation (relationName r)) (MkUses [] [] [relationQual r])

||| `call trigrams [v p "text"]` (`trigrams.call({ text: p.text })`): the tuples a call of a function of tuples returns.
export
callRows : Fn sn ah (TuplesOf h) -> Args ctx (headingAttributes ah) -> Source ctx h
callRows f as =
  let TuplesResult typed = fnTyped f in
  MkSource (Done typed)
    (\at, sites => lift2 SourceCall (fnName f) (argumentDescs f as at sites))
    (concatMap uses (argsBuilt as))

||| A relation parameter of a program: its name and the field types of its heading (`g.relationParam({...})`,
||| `g.tuplesOf(R)`).
public export
record RelationParam (0 h : RelHeading) where
  constructor MkRelationParam
  paramQual : QualName
  paramTyped : Outcome (TypeSpecs (headingAttributes h))
  paramHeading : DeclPath -> Outcome (NonEmpty AttributeDesc)
  paramUses : Uses

||| A relation parameter as a source: `atom (paramSource tuples) ...`.
export
paramSource : RelationParam h -> Source ctx h
paramSource p =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
    MkSource (paramTyped p) (\at, _ => mapOutcome SourceRelationParam (nameOf at BearsRelationParameter (name (paramQual p)).userNameText))
=======
    MkSource (paramTyped p) (\at, _ => mapOutcome SourceRelationParam (nameOf at BearsRelationParameter (name (paramQual p))))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    MkSource (paramTyped p) (\at, _ => mapOutcome SourceRelationParam (nameOf at BearsRelationParameter (name (paramQual p))))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      (paramUses p)

||| `relationParam DigestsH [sha256]`: a parameter that is a set of tuples of heading `h`, named by its heading.
export
relationParam : (h : RelHeading) -> TypeSpecs (headingAttributes h) -> RelationParam h
relationParam h types =
  MkRelationParam (headingRelation h) (Done types) (\at => headingDescs at RelationParameterHeading types)
    (typesUsed (specsTypes types))

||| A recursive rule's own tuples, in its inductive rules.
export
self : TypeSpecs (headingAttributes h) -> Source ctx h
self typed = MkSource (Done typed) (\_, _ => Done SourceSelf) neutral

-- ---------------------------------------------------------------------------------------------------------------
-- Bindings, antijoins and semijoins

||| An attribute of a source equated to a term.
public export
data Binding : (0 ctx : Ctx) -> (0 h : RelHeading) -> Type where
  MkBindingOf : Col h n t -> Expr ctx t -> Binding ctx h

export infix 6 .=

namespace Binding
  ||| `col r "item" .= v a "item"`: the attribute equals the term.
  export
  (.=) : Col h n t -> Expr ctx t -> Binding ctx h
  (.=) = MkBindingOf

bindingPair : Binding ctx h -> (Name, Built)
bindingPair (MkBindingOf c e) = (colName c, built e)

||| A source's bindings, each attribute once (a repeat is refused where the bindings are described).
bindingsOf : (Row (InTuple h) h -> List (Binding ctx h)) -> List (Name, Built)
bindingsOf bs = map bindingPair (bs TupleRow)

distinctBindings : DeclPath -> List (Name, Built) -> Outcome ()
distinctBindings at bs = distinctAttributes at (map (\(n, _) => text n) bs)

joined :
  (SourceDesc -> List BindingDesc -> ExprDesc) -> Source ctx h -> List (Name, Built) -> Expr ctx EBool
joined f src bs =
  MkExpr (MkBuilt
    (\at, sites => lift3 (\s, b, _ => f s b) (sourceDesc src at sites)
      (gatherAll (\(n, b) => mapOutcome (MkBinding n) (build b at sites)) bs) (distinctBindings at bs))
    (sourceUses src <+> concatMap (\(_, b) => uses b) bs) IsTerm)

||| `semijoin Item (\i => [col i "id" .= field r "item"])`: some tuple of the relation holds the bindings (⋉).
export
semijoin : Relation m h -> (Row (InTuple h) h -> List (Binding ctx h)) -> Expr ctx EBool
semijoin r bs = joined ExprSemijoin (relationSource r) (bindingsOf bs)

||| No tuple of the relation holds the bindings (▷, stratified negation).
export
antijoin : Relation m h -> (Row (InTuple h) h -> List (Binding ctx h)) -> Expr ctx EBool
antijoin r bs = joined ExprAntijoin (relationSource r) (bindingsOf bs)

||| Some tuple of the source holds the bindings.
export
semijoinOf : Source ctx h -> (Row (InTuple h) h -> List (Binding ctx h)) -> Expr ctx EBool
semijoinOf s bs = joined ExprSemijoin s (bindingsOf bs)

||| No tuple of the source holds the bindings.
export
antijoinOf : Source ctx h -> (Row (InTuple h) h -> List (Binding ctx h)) -> Expr ctx EBool
antijoinOf s bs = joined ExprAntijoin s (bindingsOf bs)

-- ---------------------------------------------------------------------------------------------------------------
-- The rule monad

record AtomState where
  constructor MkAtomState
  atomSource : DeclPath -> Sites -> Outcome SourceDesc
  atomBindings : List (Name, Built)
  atomUses : Uses

||| A rule under construction: its atoms and selection conjuncts (newest first) and the variables' next number.
record RuleState where
  constructor MkRuleState
  atomsRev : List AtomState
  selectionRev : List Built
  nextVars : Nat

||| The rule monad of a rule in scope `sc` whose program's parameters are heading `ps`.
export
data RuleM : (0 sc : Type) -> (0 ps : RelHeading) -> Type -> Type where
  MkRuleM : (RuleState -> (RuleState, a)) -> RuleM sc ps a

runRuleM : RuleM sc ps a -> RuleState -> (RuleState, a)
runRuleM (MkRuleM f) = f

export
Functor (RuleM sc ps) where
  map f (MkRuleM g) = MkRuleM (\s => let (s', x) = g s in (s', f x))

export
Applicative (RuleM sc ps) where
  pure x = MkRuleM (\s => (s, x))
  MkRuleM f <*> MkRuleM g = MkRuleM (\s => let (s1, h) = f s; (s2, x) = g s1 in (s2, h x))

export
Monad (RuleM sc ps) where
  MkRuleM g >>= k = MkRuleM (\s => let (s1, x) = g s in runRuleM (k x) s1)

||| Logical variables over a source's attributes, one per attribute, of its types (`r.vars({ a: Alignment })`).
public export
data Vars : (0 sc : Type) -> (0 h : RelHeading) -> Type where
  MkVars : (index : Nat) -> Outcome (TypeSpecs (headingAttributes h)) -> Vars sc h

||| The term of an atom's attribute: an atom's index is its position in its rule, so it is in the description's safe
||| range (a refusal is the builder's bug).
atomAttribute : Nat -> Name -> Outcome ExprDesc
atomAttribute i a = case mkSafeNat i of
  IsSafeNat k => Done (ExprAttribute k a)
  TooLarge => Internal (MkIce InEdsl (Unadmitted (AdmittedRange WholeInstallation)))

||| The variable of a column: the attribute of the atom that defines it, or refused where no atom binds it.
export
varLeaf : Vars sc h -> Col h n t -> Expr (InRule sc ps) t
varLeaf (MkVars i typed) c =
  let attr = text (colName c)
      vid = MkVarId i (colName c) in
  MkVariable (MkBuilt
    (\at, sites => case siteOf vid sites of
       Found (MkSite atom a) => atomAttribute atom a
       Missing => refuseAt at (NothingGiven (AtomBindingVariable (colName c))))
    (MkUses [vid] [] []) (IsVariable vid))
    (mapOutcome (\ts => typeAt ts (colHas c)) typed)

||| `v a "item"`: the variable of `a`'s attribute `item` (`a.item`).
export %macro
v : {h : RelHeading} -> {0 sc : Type} -> {0 ps : RelHeading} -> {0 t : Ty} -> Vars sc h -> String ->
    Elab (Expr (InRule sc ps) t)
v x n = do
  c <- colTerm h n
  xT <- quote x
  check `(Grizzle.Edsl.Rule.varLeaf ~(xT) ~(c))

addAtom : Source (InRule sc ps) h -> (Row (InTuple h) h -> List (Binding (InRule sc ps) h)) -> RuleM sc ps ()
addAtom s bs =
  let st = MkAtomState (sourceDesc s) (bindingsOf bs) (sourceUses s) in
  MkRuleM (\(MkRuleState as sel n) => (MkRuleState (st :: as) sel n, ()))

varsOver : Source (InRule sc ps) h -> RuleM sc ps (Vars sc h)
varsOver s = MkRuleM (\(MkRuleState as sel n) => (MkRuleState as sel (S n), MkVars n (sourceTyped s)))

||| `a <- vars Alignment` (`r.vars({ a: Alignment })`): variables over the relation's attributes.
export
vars : Relation m h -> RuleM sc ps (Vars sc h)
vars r = varsOver (relationSource r)

||| `atom Alignment (\r => [col r "item" .= v a "item"])`: an atom over the relation, its named attributes bound.
export
atom : Relation m h -> (Row (InTuple h) h -> List (Binding (InRule sc ps) h)) -> RuleM sc ps ()
atom r = addAtom (relationSource r)

||| Variables over a source's attributes (a call's tuples, a relation parameter).
export
varsOf : Source (InRule sc ps) h -> RuleM sc ps (Vars sc h)
varsOf = varsOver

||| An atom over a source.
export
atomOf : Source (InRule sc ps) h -> (Row (InTuple h) h -> List (Binding (InRule sc ps) h)) -> RuleM sc ps ()
atomOf = addAtom

||| A conjunct of the rule's selection (σ).
export
select : Expr (InRule sc ps) EBool -> RuleM sc ps ()
select e = let b = built e in MkRuleM (\(MkRuleState as sel n) => (MkRuleState as (b :: sel) n, ()))

-- ---------------------------------------------------------------------------------------------------------------
-- Projections

||| A projected attribute's value: a term (a grouping term where the rule aggregates), the count of its group, or an
||| aggregate of a term.
public export
data HeadValue : (0 sc : Type) -> (0 ps : RelHeading) -> (0 t : Ty) -> Type where
  HeadOf : Expr (InRule sc ps) t -> HeadValue sc ps t
  CountOf : HeadValue sc ps t
  AggregateOf : AggregateFn -> Expr (InRule sc ps) argTy -> HeadValue sc ps t

||| A projected attribute: its name, which the output heading's attribute at its place must be, and its value.
public export
data Head : (0 sc : Type) -> (0 ps : RelHeading) -> String -> Ty -> Type where
  MkHead : (nm : String) -> HeadValue sc ps t -> Head sc ps nm t

export infix 6 ~>

||| `"id" ~> v a "item"`: the projected attribute `id` and its value.
export
(~>) : (nm : String) -> Expr (InRule sc ps) t -> Head sc ps nm t
nm ~> x = MkHead nm (HeadOf x)

||| `countAs "items"`: the projected attribute `items`, the count of its group (`{ items: g.count() }`).
export
countAs : (nm : String) -> Head sc ps nm t
countAs nm = MkHead nm CountOf

||| `aggregateAs "total" AggregateSum (v o "amount")`: the projected attribute, an aggregate of a term over its group.
export
aggregateAs : (nm : String) -> AggregateFn -> Expr (InRule sc ps) argTy -> Head sc ps nm t
aggregateAs nm fn e = MkHead nm (AggregateOf fn e)

namespace Projection
  ||| A rule's projection onto an output heading's attributes, one per attribute, in the heading's order.
  public export
  data Projection : (0 sc : Type) -> (0 ps : RelHeading) -> List Attr -> Type where
    Nil : Projection sc ps []
    (::) : Head sc ps nm t -> Projection sc ps as -> Projection sc ps (MkAttr nm t :: as)

||| A projected attribute's description pieces: its name, how its head is built, and what it uses.
record Projected where
  constructor MkProjectedOf
  projectedName : String
  projectedHead : DeclPath -> Sites -> Outcome HeadDesc
  projectedUses : Uses

headPieces : HeadValue sc ps t -> (DeclPath -> Sites -> Outcome HeadDesc, Uses)
headPieces (HeadOf e) = let b = built e in (\at, s => mapOutcome HeadTerm (build b at s), uses b)
headPieces CountOf = (\_, _ => Done HeadCount, neutral)
headPieces (AggregateOf fn e) = let b = built e in (\at, s => mapOutcome (HeadAggregate fn) (build b at s), uses b)

projectedOf : Projection sc ps as -> List Projected
projectedOf [] = []
projectedOf (hd :: rest) =
  projectedOne hd :: projectedOf rest
  where
    projectedOne : Head sc ps n t -> Projected
    projectedOne (MkHead nm hv) = let (h, u) = headPieces hv in MkProjectedOf nm h u

||| A finished rule of a program with parameters `ps` whose tuples have heading `outH`: its description, what it uses,
||| and its heading's field types.
public export
record Rule (0 ps : RelHeading) (0 outH : RelHeading) where
  constructor MkRuleDecl
  ruleDesc : DeclPath -> Outcome RuleDesc
  ruleUses : Uses
  ||| The field types of its heading, each a projected variable's (a computed term's or an aggregate's type is the
  ||| engine's to infer, which the description cannot state yet: refused).
  ruleTyped : DeclPath -> Outcome (TypeSpecs (headingAttributes outH))

||| The field types of a projection: each a variable's.
projectedTypes : DeclPath -> Projection sc ps as -> Outcome (TypeSpecs as)
projectedTypes _ [] = Done []
projectedTypes at (hd :: rest) = lift2 (::) (typeOfHead hd) (projectedTypes at rest)
  where
    typeOfHead : Head sc ps n t -> Outcome (FieldType t)
    typeOfHead (MkHead _ (HeadOf (MkVariable _ ft))) = ft
    typeOfHead (MkHead nm _) =
      refuseAt at (NotImplemented (ComputedTypeInDerived nm))

-- Each variable at its first atom binding, in atom order: the sites, and each atom's other bindings.
sitesOf : Nat -> Sites -> List AtomState -> (Sites, List (List (Name, Built)))
sitesOf _ sites [] = (sites, [])
sitesOf i sites (a :: rest) =
  let (sites', kept) = defining sites (atomBindings a)
      (final, keptRest) = sitesOf (S i) sites' rest in
  (final, kept :: keptRest)
  where
    defining : Sites -> List (Name, Built) -> (Sites, List (Name, Built))
    defining s [] = (s, [])
    defining s ((n, b) :: bs) = case kind b of
      IsVariable vid => case siteOf vid s of
        Missing => defining (s ++ [(vid, MkSite i n)]) bs
        Found _ => let (s', k) = defining s bs in (s', (n, b) :: k)
      IsTerm => let (s', k) = defining s bs in (s', (n, b) :: k)

-- Whether a binding reads a variable defined at or after atom `i`.
readsLater : Sites -> Nat -> Built -> Bool
readsLater sites i b = any (\vid => case siteOf vid sites of
  Found (MkSite j _) => j >= i
  Missing => False) (usedVars (uses b))

-- Each atom's bindings split: those its atom keeps, and the selection equalities of those reading later variables.
splitBindings : Sites -> Nat -> List (List (Name, Built)) -> (List (List (Name, Built)), List (Nat, Name, Built))
splitBindings _ _ [] = ([], [])
splitBindings sites i (bs :: rest) =
  let keep = filter (\(_, b) => not (readsLater sites i b)) bs
      moved = map (\(n, b) => (i, n, b)) (filter (\(_, b) => readsLater sites i b) bs)
      (keepRest, movedRest) = splitBindings sites (S i) rest in
  (keep :: keepRest, moved ++ movedRest)

||| `rule ItemsH (\p => do ...; project ["id" .= v a "item", "title" .= v i "title"])`: a rule projecting onto
||| `outH`, in a scope of its own.
export
rule :
  (outH : RelHeading) ->
  ({0 sc : Type} -> Params (InRule sc ps) ps -> RuleM sc ps (Projection sc ps (headingAttributes outH))) ->
  Rule ps outH
rule _ body =
  let (MkRuleState asRev selRev _, proj) = runRuleM (body {sc = ()} RuleParams) (MkRuleState [] [] Z)
      as = reverse asRev
      sel = reverse selRev
      heads = projectedOf proj
      (sites, kept) = sitesOf Z [] as
      (onAtoms, equalities) = splitBindings sites Z kept
      allUses = concatMap atomUses as <+> concatMap (\a => concatMap (\(_, b) => uses b) (atomBindings a)) as
                  <+> concatMap uses sel <+> concatMap projectedUses heads in
  MkRuleDecl (described sites as onAtoms equalities sel heads allUses) allUses (\at => projectedTypes at proj)
  where
    atomDesc : DeclPath -> Sites -> (AtomState, List (Name, Built)) -> Outcome AtomDesc
    atomDesc at sites (a, bs) =
      lift3 (\s, b, _ => MkAtom s b) (atomSource a at sites)
        (gatherAll (\(n, b) => mapOutcome (MkBinding n) (build b at sites)) bs)
        (distinctBindings at (atomBindings a))
    equalityDesc : DeclPath -> Sites -> (Nat, Name, Built) -> Outcome ExprDesc
    equalityDesc at sites (i, n, b) = lift2 (ExprCompare CompareEq) (atomAttribute i n) (build b at sites)
    projectedDesc : DeclPath -> Sites -> Projected -> Outcome ProjectedDesc
    projectedDesc at sites p =
      lift2 MkProjected (nameOf at BearsProjectedAttribute (projectedName p)) (projectedHead p at sites)
    described :
      Sites -> List AtomState -> List (List (Name, Built)) -> List (Nat, Name, Built) -> List Built -> List Projected ->
      Uses -> DeclPath -> Outcome RuleDesc
    described sites as onAtoms equalities sel heads allUses at =
      let atoms = gatherAll (atomDesc at sites) (zip as onAtoms)
          selection = lift2 (++) (gatherAll (equalityDesc at sites) equalities) (gatherAll (\b => build b at sites) sel)
          projection = case heads of
            [] => refuseAt at (NothingGiven RuleProjection)
            (p :: ps) => gatherNE (projectedDesc at sites) (MkNonEmpty p ps) in
      lift3 MkRule atoms selection projection

||| The rule's projection (π): its last step.
export
project : Projection sc ps as -> RuleM sc ps (Projection sc ps as)
project = pure
