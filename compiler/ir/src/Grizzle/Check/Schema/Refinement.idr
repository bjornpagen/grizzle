||| A refinement type's predicate, decided: it reads its checked value, literals and built-in functions of them, and
||| nothing else, so PostgreSQL checks it as the type's domain CHECK on every value a column or parameter of the type
||| takes (VALUE is the one thing a domain CHECK reads). Every term that reads anything else is refused at its node,
||| naming what it reads; `ValueLocal` is the proof an admitted predicate carries.
module Grizzle.Check.Schema.Refinement

import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Check.Schema.Verdict

%default total

mutual
  ||| A term that reads only the checked value, literals and built-in functions of them.
  public export
  data ValueLocal : ExprDesc -> Type where
    ValueRead : ValueLocal ExprValue
    ValueLiteral : ValueLocal (ExprLiteral v)
    ValueCompute : ListLocal args -> ValueLocal (ExprCompute f args)
    ValueCompare : ValueLocal l -> ValueLocal r -> ValueLocal (ExprCompare op l r)
    ValueAnd : ValueLocal x -> ListLocal xs -> ValueLocal (ExprAnd (MkNonEmpty x xs))
    ValueOr : ValueLocal x -> ListLocal xs -> ValueLocal (ExprOr (MkNonEmpty x xs))
    ValueNot : ValueLocal x -> ValueLocal (ExprNot x)
    ValueCond : ValueLocal c -> ValueLocal a -> ValueLocal b -> ValueLocal (ExprCond c a b)
    ValueBetween : ValueLocal x -> ValueLocal lo -> ValueLocal hi -> ValueLocal (ExprBetween x lo hi)
    ValueIn : ValueLocal x -> ValueLocal (ExprIn x vs)
    ValueCast : ValueLocal x -> ValueLocal (ExprCast t x)
    ValueSumTag : ValueLocal x -> ValueLocal (ExprSumTag x)
    ValueSumAttribute : ValueLocal x -> ValueLocal (ExprSumAttribute x tag a)
    ValueSumMake : ArgsLocal as -> ValueLocal (ExprSumMake s tag as)
    ValueCases : ValueLocal x -> ValueLocal v -> ArmsLocal as -> ValueLocal (ExprCases x (MkNonEmpty (MkCaseArm tag v) as))

  public export
  data ListLocal : List ExprDesc -> Type where
    ListNil : ListLocal []
    ListCons : ValueLocal x -> ListLocal xs -> ListLocal (x :: xs)

  public export
  data ArgsLocal : List ArgumentDesc -> Type where
    ArgsNil : ArgsLocal []
    ArgsCons : ValueLocal v -> ArgsLocal as -> ArgsLocal (MkArgument n v :: as)

  public export
  data ArmsLocal : List CaseArmDesc -> Type where
    ArmsNil : ArmsLocal []
    ArmsCons : ValueLocal v -> ArmsLocal as -> ArmsLocal (MkCaseArm tag v :: as)

||| A decision over one node: its proof, or every refusal under it (each foreign term refused at its own node).
public export
data Decided : Type -> Type where
  Holds : p -> Decided p
  Fails : NonEmpty Refusal -> Decided p

-- Two decisions as one: both proofs, or the refusals of either, in order.
decideBoth : Decided a -> Decided b -> (a -> b -> c) -> Decided c
decideBoth (Holds a) (Holds b) f = Holds (f a b)
decideBoth (Fails e) (Holds _) _ = Fails e
decideBoth (Holds _) (Fails e) _ = Fails e
decideBoth (Fails (MkNonEmpty e es)) (Fails (MkNonEmpty d ds)) _ = Fails (MkNonEmpty e (es ++ d :: ds))

decideMap : (a -> b) -> Decided a -> Decided b
decideMap f (Holds a) = Holds (f a)
decideMap _ (Fails e) = Fails e

refuse : QualName -> JsonPath -> RowForeign -> Decided p
refuse r p reads = Fails (neSingleton (MkRefusal (InDescription p) (RefinementNotValueLocal r reads)))

-- What a semijoin's or antijoin's source reads: a relation's rows (a relation, a query, a relation's own), a
-- relation parameter, or a declared function.
sourceRead : SourceDesc -> RowForeign
sourceRead (SourceRelation n) = ReadsRelation n.text
sourceRead (SourceQuery n _) = ReadsRelation n.text
sourceRead (SourceRelationParam _) = ReadsParameter
sourceRead SourceSelf = ReadsRelation "self"
sourceRead (SourceCall f _) = CallsFunction f.text

mutual
  ||| Whether a refinement's predicate term reads its checked value alone: the proof, or a refusal at each term that
  ||| reads anything else.
  export
  valueLocal : (refinement : QualName) -> JsonPath -> (e : ExprDesc) -> Decided (ValueLocal e)
  valueLocal r p ExprValue = Holds ValueRead
  valueLocal r p (ExprLiteral _) = Holds ValueLiteral
  valueLocal r p (ExprField a) = refuse r p (ReadsRowAttribute a.text)
  valueLocal r p (ExprRow a) = refuse r p (ReadsRowAttribute a.text)
  valueLocal r p (ExprParam _) = refuse r p ReadsParameter
  valueLocal r p (ExprClaim _ _) = refuse r p ReadsClaim
  valueLocal r p ExprTransactionTime = refuse r p ReadsTransactionTime
  valueLocal r p (ExprAttribute _ _) = refuse r p ReadsRuleTerm
  valueLocal r p (ExprOuter _) = refuse r p ReadsRuleTerm
  valueLocal r p (ExprInput _) = refuse r p ReadsForeignContext
  valueLocal r p (ExprOutput _) = refuse r p ReadsForeignContext
  valueLocal r p ExprElement = refuse r p ReadsForeignContext
  valueLocal r p (ExprElementAttribute _) = refuse r p ReadsForeignContext
  valueLocal r p (ExprCall f _) = refuse r p (CallsFunction f.text)
  valueLocal r p (ExprSemijoin src _) = refuse r p (sourceRead src)
  valueLocal r p (ExprAntijoin src _) = refuse r p (sourceRead src)
  valueLocal r p (ExprConstantAt rel _ _) = refuse r p (ReadsRelation rel.text)
  valueLocal r p (ExprConstantHas rel _) = refuse r p (ReadsRelation rel.text)
  valueLocal r p (ExprCompute _ args) = decideMap ValueCompute (listLocal r (p ++ [AtKey "args"]) 0 args)
  valueLocal r p (ExprCompare _ x y) =
    decideBoth (valueLocal r (p ++ [AtKey "left"]) x) (valueLocal r (p ++ [AtKey "right"]) y) ValueCompare
  valueLocal r p (ExprAnd (MkNonEmpty x xs)) =
    decideBoth (valueLocal r (p ++ [AtKey "args", AtIndex 0]) x) (listLocal r (p ++ [AtKey "args"]) 1 xs) ValueAnd
  valueLocal r p (ExprOr (MkNonEmpty x xs)) =
    decideBoth (valueLocal r (p ++ [AtKey "args", AtIndex 0]) x) (listLocal r (p ++ [AtKey "args"]) 1 xs) ValueOr
  valueLocal r p (ExprNot x) = decideMap ValueNot (valueLocal r (p ++ [AtKey "arg"]) x)
  valueLocal r p (ExprCond c a b) =
    decideBoth (valueLocal r (p ++ [AtKey "pred"]) c)
      (decideBoth (valueLocal r (p ++ [AtKey "whenTrue"]) a) (valueLocal r (p ++ [AtKey "whenFalse"]) b) MkPair)
      (\pc, (pa, pb) => ValueCond pc pa pb)
  valueLocal r p (ExprBetween x lo hi) =
    decideBoth (valueLocal r (p ++ [AtKey "arg"]) x)
      (decideBoth (valueLocal r (p ++ [AtKey "low"]) lo) (valueLocal r (p ++ [AtKey "high"]) hi) MkPair)
      (\px, (pl, ph) => ValueBetween px pl ph)
  valueLocal r p (ExprIn x _) = decideMap ValueIn (valueLocal r (p ++ [AtKey "arg"]) x)
  valueLocal r p (ExprCast _ x) = decideMap ValueCast (valueLocal r (p ++ [AtKey "arg"]) x)
  valueLocal r p (ExprSumTag x) = decideMap ValueSumTag (valueLocal r (p ++ [AtKey "arg"]) x)
  valueLocal r p (ExprSumAttribute x _ _) = decideMap ValueSumAttribute (valueLocal r (p ++ [AtKey "arg"]) x)
  valueLocal r p (ExprSumMake _ _ as) = decideMap ValueSumMake (argsLocal r (p ++ [AtKey "attributes"]) 0 as)
  valueLocal r p (ExprCases x (MkNonEmpty (MkCaseArm _ v) as)) =
    decideBoth (valueLocal r (p ++ [AtKey "subject"]) x)
      (decideBoth (valueLocal r (p ++ [AtKey "arms", AtIndex 0, AtKey "value"]) v) (armsLocal r (p ++ [AtKey "arms"]) 1 as) MkPair)
      (\px, (pv, pas) => ValueCases px pv pas)

  listLocal : QualName -> JsonPath -> Nat -> (xs : List ExprDesc) -> Decided (ListLocal xs)
  listLocal _ _ _ [] = Holds ListNil
  listLocal r p i (x :: xs) = decideBoth (valueLocal r (p ++ [AtIndex i]) x) (listLocal r p (S i) xs) ListCons

  argsLocal : QualName -> JsonPath -> Nat -> (as : List ArgumentDesc) -> Decided (ArgsLocal as)
  argsLocal _ _ _ [] = Holds ArgsNil
  argsLocal r p i (MkArgument _ v :: as) =
    decideBoth (valueLocal r (p ++ [AtIndex i, AtKey "value"]) v) (argsLocal r p (S i) as) ArgsCons

  armsLocal : QualName -> JsonPath -> Nat -> (as : List CaseArmDesc) -> Decided (ArmsLocal as)
  armsLocal _ _ _ [] = Holds ArmsNil
  armsLocal r p i (MkCaseArm _ v :: as) =
    decideBoth (valueLocal r (p ++ [AtIndex i, AtKey "value"]) v) (armsLocal r p (S i) as) ArmsCons

||| An admitted refinement predicate over the checked value of the base type, with the proof that it reads that value
||| alone.
public export
record RefinementPredicate where
  constructor MkRefinementPredicate
  base : TypeDesc
  predicate : ExprDesc
  0 local : ValueLocal predicate

||| Contract with Check.Schema: called for every refinement type that states a predicate, `at` its `check` node.
||| Admitted when every term reads the checked value, a literal or a built-in of them; else refused at each term that
||| reads anything else (RefinementNotValueLocal, GZ0212), naming what it reads.
export
checkRefinementPredicate : (refinement : QualName) -> RefinementDesc -> (at : JsonPath) -> ExprDesc
                        -> Verdict RefinementPredicate
checkRefinementPredicate q r at e = case valueLocal q (at ++ [AtKey "predicate"]) e of
  Holds local => Accepted (MkRefinementPredicate r.base e local)
  Fails rs => Declined rs
