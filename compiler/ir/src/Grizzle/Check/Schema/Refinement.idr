||| A refinement type's predicate (its `check`), decided and typed once. Owner N-TEMPORAL.
|||
||| Contract with Check.Schema: `checkRefinementPredicate` is called for every refinement type that states a predicate,
||| `at` its `check` node, with the catalogue's TypeResolver and the refinement's base resolved. It first decides that
||| the predicate reads its checked value, literals and built-in functions of them alone (ValueLocal; every other term
||| refused at its node as RefinementNotValueLocal, so the typer never meets a row, parameter or claim), then types it
||| once over `[value : base]` (Logical.Typing.typeValuePredicate: Boolean, each literal fitting, each built-in
||| immutable, its RowLocal proof). The checker stores the typed check (Catalogue.refinementCheck); Build and the DDL read
||| it and never type the predicate again.
module Grizzle.Check.Schema.Refinement

import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Check.Schema.Verdict
import Grizzle.Logical.Tuple
import Grizzle.Logical.Typing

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

-- Two verdicts as one: both results, or the refusals of either, in order.
judgeBoth : Verdict a -> Verdict b -> (a -> b -> c) -> Verdict c
judgeBoth (Accepted a) (Accepted b) f = Accepted (f a b)
judgeBoth (Declined e) (Accepted _) _ = Declined e
judgeBoth (Accepted _) (Declined e) _ = Declined e
judgeBoth (Declined (MkNonEmpty e es)) (Declined (MkNonEmpty d ds)) _ = Declined (MkNonEmpty e (es ++ d :: ds))

judgeMap : (a -> b) -> Verdict a -> Verdict b
judgeMap f (Accepted a) = Accepted (f a)
judgeMap _ (Declined e) = Declined e

refuse : QualName -> JsonPath -> RowForeign -> Verdict p
refuse r p reads = declinedAt p (RefinementNotValueLocal r reads)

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
  valueLocal : (refinement : QualName) -> JsonPath -> (e : ExprDesc) -> Verdict (ValueLocal e)
  valueLocal r p ExprValue = Accepted ValueRead
  valueLocal r p (ExprLiteral _) = Accepted ValueLiteral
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
  valueLocal r p (ExprCompute _ args) = judgeMap ValueCompute (listLocal r (p ++ [AtKey "args"]) 0 args)
  valueLocal r p (ExprCompare _ x y) =
    judgeBoth (valueLocal r (p ++ [AtKey "left"]) x) (valueLocal r (p ++ [AtKey "right"]) y) ValueCompare
  valueLocal r p (ExprAnd (MkNonEmpty x xs)) =
    judgeBoth (valueLocal r (p ++ [AtKey "args", AtIndex 0]) x) (listLocal r (p ++ [AtKey "args"]) 1 xs) ValueAnd
  valueLocal r p (ExprOr (MkNonEmpty x xs)) =
    judgeBoth (valueLocal r (p ++ [AtKey "args", AtIndex 0]) x) (listLocal r (p ++ [AtKey "args"]) 1 xs) ValueOr
  valueLocal r p (ExprNot x) = judgeMap ValueNot (valueLocal r (p ++ [AtKey "arg"]) x)
  valueLocal r p (ExprCond c a b) =
    judgeBoth (valueLocal r (p ++ [AtKey "pred"]) c)
      (judgeBoth (valueLocal r (p ++ [AtKey "whenTrue"]) a) (valueLocal r (p ++ [AtKey "whenFalse"]) b) MkPair)
      (\pc, (pa, pb) => ValueCond pc pa pb)
  valueLocal r p (ExprBetween x lo hi) =
    judgeBoth (valueLocal r (p ++ [AtKey "arg"]) x)
      (judgeBoth (valueLocal r (p ++ [AtKey "low"]) lo) (valueLocal r (p ++ [AtKey "high"]) hi) MkPair)
      (\px, (pl, ph) => ValueBetween px pl ph)
  valueLocal r p (ExprIn x _) = judgeMap ValueIn (valueLocal r (p ++ [AtKey "arg"]) x)
  valueLocal r p (ExprCast _ x) = judgeMap ValueCast (valueLocal r (p ++ [AtKey "arg"]) x)
  valueLocal r p (ExprSumTag x) = judgeMap ValueSumTag (valueLocal r (p ++ [AtKey "arg"]) x)
  valueLocal r p (ExprSumAttribute x _ _) = judgeMap ValueSumAttribute (valueLocal r (p ++ [AtKey "arg"]) x)
  valueLocal r p (ExprSumMake _ _ as) = judgeMap ValueSumMake (argsLocal r (p ++ [AtKey "attributes"]) 0 as)
  valueLocal r p (ExprCases x (MkNonEmpty (MkCaseArm _ v) as)) =
    judgeBoth (valueLocal r (p ++ [AtKey "subject"]) x)
      (judgeBoth (valueLocal r (p ++ [AtKey "arms", AtIndex 0, AtKey "value"]) v) (armsLocal r (p ++ [AtKey "arms"]) 1 as) MkPair)
      (\px, (pv, pas) => ValueCases px pv pas)

  listLocal : QualName -> JsonPath -> Nat -> (xs : List ExprDesc) -> Verdict (ListLocal xs)
  listLocal _ _ _ [] = Accepted ListNil
  listLocal r p i (x :: xs) = judgeBoth (valueLocal r (p ++ [AtIndex i]) x) (listLocal r p (S i) xs) ListCons

  argsLocal : QualName -> JsonPath -> Nat -> (as : List ArgumentDesc) -> Verdict (ArgsLocal as)
  argsLocal _ _ _ [] = Accepted ArgsNil
  argsLocal r p i (MkArgument _ v :: as) =
    judgeBoth (valueLocal r (p ++ [AtIndex i, AtKey "value"]) v) (argsLocal r p (S i) as) ArgsCons

  armsLocal : QualName -> JsonPath -> Nat -> (as : List CaseArmDesc) -> Verdict (ArmsLocal as)
  armsLocal _ _ _ [] = Accepted ArmsNil
  armsLocal r p i (MkCaseArm _ v :: as) =
    judgeBoth (valueLocal r (p ++ [AtIndex i, AtKey "value"]) v) (armsLocal r p (S i) as) ArmsCons

||| A refinement type's predicate, typed once over its checked value: the refinement, its base and the typed check
||| (the predicate at Boolean over `[value : base]` with its RowLocal proof).
public export
record RefinementTyped where
  constructor MkRefinementTyped
  name : QualName
  base : ScalarTy
  check : TupleCheck (valueHeading name base)

||| Decides and types a refinement's predicate (`at` its `check` node): refused at each term that reads what its value
||| is not, then typed once by Logical.Typing.
export
checkRefinementPredicate : TypeResolver -> (refinement : QualName) -> (base : ScalarTy) -> (at : JsonPath) -> ExprDesc
                        -> Outcome RefinementTyped
checkRefinementPredicate res q base at e =
  let p = at ++ [AtKey "predicate"] in
  case valueLocal q p e of
    Declined rs => Refused rs
    Accepted _ => mapOutcome (MkRefinementTyped q base) (typeValuePredicate res q base p e)
