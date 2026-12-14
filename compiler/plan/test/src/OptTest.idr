||| Checks of the optimizer's rules on hand-built instances, through `Opt.Rules.fire`, the one path a pass takes: each
||| rule fires on its instance and leaves the shape it states (its stored masks are its formulas by type), each rule lowers its pass's measure, and each rule leaves alone the near miss its body excludes (the
||| kill of that condition), the call-bearing near misses among them (a discarded or newly evaluated call). Every logged
||| relation's passes replay from its original term (`replayPassed`, provably to the result, one instance per rule fired). The mechanized bag algebra and its wrong constructions are `BagTheory`; the
||| wrong constructions of an IR contraction are below (`contractionFunctional`, and `failing` blocks).
module OptTest

import CatalogueTest
import Grizzle.Base.Prelude
import Data.DPair
import Grizzle.Types
import Grizzle.Scalar.Registry
import Grizzle.Refusal
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Opt.Rewrite
import Grizzle.Opt.Rules
import Grizzle.Opt.Rules.Simplify
import Grizzle.Opt.Passes
import BagTheory
import Grizzle.Analysis.Bounds
import Grizzle.Analysis.Bounds.Term
import System

%default total

--------------------------------------------------------------------------------------------------------------------
-- Fixtures: a relation t(flag bool, k int8) keyed by k (attributes ascend by name)

public export
qn : String -> QualName
qn n = MkQualName (MkSchemaName "t") n

public export
keyF : Attribute
keyF = MkAttribute (Authored (userNameLit "k")) TyInt8

public export
flagF : Attribute
flagF = MkAttribute (Authored (userNameLit "flag")) TyBool

public export
HeadT : Heading
HeadT = MkHeading [flagF, keyF] Refl

||| The heading of t grouped by k with one aggregate m.
public export
HeadG : Heading
HeadG = MkHeading [MkAttribute (Authored (userNameLit "k")) TyInt8, MkAttribute (Authored (userNameLit "m")) TyInt8] Refl

||| The heading of t grouped by k with its mean m (a mean of int8 is a numeric).
public export
HeadM : Heading
HeadM = MkHeading [MkAttribute (Authored (userNameLit "k")) TyInt8, MkAttribute (Authored (userNameLit "m")) (TyNumeric NumericAny)] Refl

public export
RefT : RelRef HeadT
RefT = MkRelRef (qn "t") HeadT (MkNonEmpty (MkNonEmpty 1 []) []) []

||| The key column of t at row 0.
public export
key0 : Expr (HeadT :: ctx) TyInt8
key0 = ECol (MkRowIx 0 Refl) (MkColIx 1 TyInt8 Refl)

||| The flag column of t at row 0, and of the left row (row 0) under a dependent join's right side of no atom.
public export
flag0 : Expr (HeadT :: ctx) TyBool
flag0 = ECol (MkRowIx 0 Refl) (MkColIx 0 TyBool Refl)

public export
idT : Proj (HeadT :: ctx) (attributes HeadT)
idT = ProjCons flag0 (ProjCons key0 ProjNil)

public export
lit : Bool -> Expr ctx TyBool
lit b = ELit TyBool (LitBool b)

||| A region over one atom of t.
regionT : List (Expr (HeadT :: cenv) TyBool) -> SetOrBag -> Rel renv cenv HeadT
regionT sel sb = mkJoin HeadT (AtomsSnoc AtomsNil (AtomRel RefT)) sel idT sb

||| A region of no atom under the left row t (a right side that reads only the left row).
rowTest : List (Expr (HeadT :: cenv) TyBool) -> Rel renv (HeadT :: cenv) (MkHeading [] Refl)
rowTest sel = mkJoin (MkHeading [] Refl) AtomsNil sel ProjNil SetHead

selectionOf : Rel renv cenv h -> Nat
selectionOf (Join _ _ sel _ _ _) = length sel
selectionOf _                    = 0

isRegion : Rel renv cenv h -> Bool
isRegion (Join _ _ _ _ _ _) = True
isRegion _                  = False

atomsOf : Rel renv cenv h -> Nat
atomsOf (Join _ atoms _ _ _ _) = atomsCount atoms
atomsOf _                      = 0

isLet : Rel renv cenv h -> Bool
isLet (Let _ _ _) = True
isLet _           = False

||| A let whose body is a region of `n` atoms.
letOfRegion : Nat -> Rel renv cenv h -> Bool
letOfRegion n (Let _ body _) = isRegion body && atomsOf body == n
letOfRegion _ _              = False

||| A semijoin whose left side selects `l` conjuncts and whose right side selects `r`.
semiSelecting : Nat -> Nat -> Rel renv cenv h -> Bool
semiSelecting l r (DJoin DSemi left right SemiOut _) = selectionOf left == l && selectionOf right == r
semiSelecting _ _ _                                  = False

||| Two nested lets whose body is a region of two atoms (the independent pair).
pairOfLets : Rel renv cenv h -> Bool
pairOfLets (Let _ inner _) = letOfRegion 2 inner
pairOfLets _               = False

setHeaded : Rel renv cenv h -> Bool
setHeaded (Join _ _ _ _ SetHead _) = True
setHeaded _                        = False

||| The flag of correlation row 0 read from a region of one atom (row 1 of its row context).
outerFlag : Expr (x :: HeadT :: ctx) TyBool
outerFlag = ECol (MkRowIx 1 Refl) (MkColIx 0 TyBool Refl)

||| A region over t and one constant row of t.
withConstant : Rel renv cenv HeadT
withConstant =
  mkJoin HeadT (AtomsSnoc (AtomsSnoc AtomsNil (AtomRel RefT)) (AtomValues HeadT [LitCons (LitBool True) (LitCons (LitInteger 1) LitNil)]))
    [flag0] idT BagHead

||| Two int8 terms equal.
eqInt8 : Expr ctx TyInt8 -> Expr ctx TyInt8 -> Expr ctx TyBool
eqInt8 a b = case applyFn (FnCompare CmpEq TyInt8) [MkAnyExpr TyInt8 a, MkAnyExpr TyInt8 b] of
  Found x => case asTyped TyBool x of
    IsTyped e  => e
    NotTyped _ => lit False
  Missing => lit False

||| t, a constant row of t's heading, then t again, the two reads of t equal on their key (or not), read at the last.
selfJoin : Bool -> Rel [] [] HeadT
selfJoin keyed =
  mkJoin HeadT
    (AtomsSnoc (AtomsSnoc (AtomsSnoc AtomsNil (AtomRel RefT))
                          (AtomValues HeadT [LitCons (LitBool True) (LitCons (LitInteger 1) LitNil)]))
               (AtomRel RefT))
    (if keyed then [eqInt8 key0 (ECol (MkRowIx 2 Refl) (MkColIx 1 TyInt8 Refl))] else [])
    idT BagHead

||| The fixtures read no call, so no call's bound is ever asked for, and every relation they read is a base relation.
noCalls : SizeEnv
noCalls = MkSizeEnv (\_ => Declared 1) (\_ => BaseRows)

--------------------------------------------------------------------------------------------------------------------
-- Reporting

record Failure where
  constructor MkFailure
  check : String

expect : Bool -> String -> List Failure
expect ok name = if ok then [] else [MkFailure name]

||| The environment the contraction checks below read: Simplify's, no let enclosing a fixture.
public export
env0 : PassEnv Simplify []
env0 = SimplifyEnv noCalls NoBindings

||| A rule fired at its instance under its pass's environment: its term's masks correct, its pass measure lowered, and a
||| predicate of its shape.
fires : String -> (p : PassId) -> RuleOf p -> (q : Rel [] [] h) -> (Rel [] [] h -> Bool) -> List Failure
fires name p r q shape = case fire (passEnv noCalls p) r q of
  Declined         => [MkFailure (name ++ ": did not fire")]
  Broke _ why      => [MkFailure (name ++ ": inconsistent: " ++ renderDoc (iceDoc why))]
  Rewrote _ q' _   =>
    expect (measureOf p q' < measureOf p q) (name ++ ": measure") ++
    expect (shape q') (name ++ ": shape")

||| A rule left alone at its near miss.
leaves : String -> {p : PassId} -> RuleOf p -> (q : Rel [] [] h) -> List Failure
leaves name r q = case fire (passEnv noCalls p) r q of
  Declined       => []
  Rewrote _ _ _  => [MkFailure (name ++ ": fired on its near miss")]
  Broke _ why    => [MkFailure (name ++ ": inconsistent on its near miss: " ++ renderDoc (iceDoc why))]

||| A region over one call f() of t's heading, under a selection.
callRegion : List (Expr (HeadT :: cenv) TyBool) -> Rel renv cenv HeadT
callRegion sel = mkJoin HeadT (AtomsSnoc AtomsNil (AtomCall "f" HeadT NamedNil)) sel idT SetHead

||| A region over an empty constant atom and a call f(): empty by its form, its call still evaluated by the term.
emptyWithCall : Rel renv cenv HeadT
emptyWithCall = mkJoin HeadT (AtomsSnoc (AtomsSnoc AtomsNil (AtomValues HeadT [])) (AtomCall "f" HeadT NamedNil)) []
                  (thinProj (Drop ThinId) idT) BagHead

--------------------------------------------------------------------------------------------------------------------
-- Simplify

simplifyChecks : List Failure
simplifyChecks =
  let withTrue = regionT {renv = []} {cenv = []} [lit True, flag0] BagHead
      withFalse = regionT {renv = []} {cenv = []} [flag0, lit False] BagHead
      twice = regionT {renv = []} {cenv = []} [flag0, flag0] BagHead
      plain = regionT {renv = []} {cenv = []} [flag0] BagHead
  in fires "SelectTrue" Simplify SelectTrue withTrue (\r => selectionOf r == 1)
  ++ fires "SelectFalse" Simplify SelectFalse withFalse isEmpty
  ++ fires "SelectDuplicate" Simplify SelectDuplicate twice (\r => selectionOf r == 1)
  ++ leaves "SelectTrue" SelectTrue plain
  ++ leaves "SelectFalse" SelectFalse plain
  ++ leaves "SelectDuplicate" SelectDuplicate plain
  ++ leaves "EmptyRegion" EmptyRegion plain
  ++ fires "ConstantRow" Simplify ConstantRow withConstant (\r => atomsOf r == 1)
  ++ fires "EmptyArm lone bag arm" Simplify EmptyArm bagAndEmpty setHeaded
  ++ leaves "EmptyArm lone bag non-region" EmptyArm productAndEmpty
  ++ fires "EmptyDependentJoin inner" Simplify EmptyDependentJoin innerEmpty isEmpty
  ++ fires "KeyedAggregation max" Keys KeyedAggregation groupedMax (\r => atomsOf r == 1)
  ++ leaves "KeyedAggregation mean" KeyedAggregation groupedMean
  ++ fires "SelfJoinCollapse" Keys SelfJoinCollapse (selfJoin True) (\r => atomsOf r == 2)
  ++ leaves "SelfJoinCollapse unkeyed" SelfJoinCollapse (selfJoin False)
  ++ fires "OrderOfOneRow" Simplify OrderOfOneRow (byKey (regionT [eqInt8 key0 one] BagHead) Unlimited) (not . isOrder)
  ++ leaves "OrderOfOneRow over many rows" OrderOfOneRow (byKey (regionT [flag0] BagHead) Unlimited)
  ++ leaves "OrderOfOneRow under a limit" OrderOfOneRow (byKey (regionT [eqInt8 key0 one] BagHead) (LimitTo (ELit TyInt8 (LitInteger 1))))
  where
    one : Expr ctx TyInt8
    one = ELit TyInt8 (LitInteger 1)
    ||| t ordered by its key, under a limit or none.
    byKey : Rel [] [] HeadT -> Limit [] -> Rel [] [] HeadT
    byKey r lim = mkOrderLimit r (ExactOrder (MkOrderBy (MkOrderKey key0 Asc) []) lim)
    isOrder : Rel [] [] HeadT -> Bool
    isOrder (OrderLimit _ _ _) = True
    isOrder _ = False
    innerEmpty : Rel [] [] HeadT
    innerEmpty = mkDJoin DInner (regionT [] BagHead) (emptyOf HeadT) (InnerOut HeadT idT)
    ||| t grouped by k, with the max of k as m.
    groupedMax : Rel [] [] HeadG
    groupedMax = mkGroupBy HeadG (regionT [] BagHead) (GroupKey key0 (GroupAgg AggMax key0 (MaxOf Refl) GroupNil))
    ||| t grouped by k, with the mean of k as m.
    groupedMean : Rel [] [] HeadM
    groupedMean = mkGroupBy HeadM (regionT [] BagHead) (GroupKey key0 (GroupAgg AggMean key0 MeanInt8 GroupNil))
    bagAndEmpty : Rel [] [] HeadT
    bagAndEmpty = mkFacetUnion (regionT [] BagHead) (emptyOf HeadT) []
    productAndEmpty : Rel [] [] HeadT
    productAndEmpty = mkFacetUnion (mkDJoin DInner (regionT [] BagHead) (regionT [] BagHead) (InnerOut HeadT idT))
                                   (emptyOf HeadT) []

--------------------------------------------------------------------------------------------------------------------
-- Existence

||| t semijoin (a region of no atom selecting the left row's flag): the selection of t by its flag.
existenceChecks : List Failure
existenceChecks =
  let left = regionT {renv = []} {cenv = []} [] SetHead
      semi = mkDJoin DSemi left (rowTest [flag0]) SemiOut
      anti = mkDJoin DAnti left (rowTest [flag0]) AntiOut
      arms = mkDJoin DSemi left (mkFacetUnion (rowTest [flag0]) (rowTest [exprNot flag0]) []) SemiOut
      readsT = mkDJoin DSemi left (regionT [flag0] SetHead) SemiOut
  in fires "SemijoinOneRow" Existence SemijoinOneRow semi (\r => isRegion r && selectionOf r == 1)
  ++ fires "SemijoinOneRow antijoin" Existence SemijoinOneRow anti (\r => isRegion r && selectionOf r == 1)
  ++ fires "SemijoinOverArms" Existence SemijoinOverArms arms (\r => isRegion r && selectionOf r == 1)
  ++ leaves "SemijoinOneRow" SemijoinOneRow readsT
  ++ leaves "SemijoinOverArms" SemijoinOverArms semi
  ++ fires "SemijoinGate" Existence SemijoinGate gated (semiSelecting 1 1)
  ++ leaves "SemijoinGate antijoin" SemijoinGate gatedAnti
  ++ leaves "SemijoinOneRow false over a call" SemijoinOneRow callFalse
  ++ fires "SemijoinOneRow false" Existence SemijoinOneRow plainFalse isEmpty
  where
    -- f() semijoin (a region of no atom selecting false): emptying the left side would drop f's error.
    callFalse : Rel [] [] HeadT
    callFalse = mkDJoin DSemi (mkJoin HeadT (AtomsSnoc AtomsNil (AtomCall "f" HeadT NamedNil)) [] idT SetHead)
                  (rowTest [lit False]) SemiOut
    plainFalse : Rel [] [] HeadT
    plainFalse = mkDJoin DSemi (regionT [] SetHead) (rowTest [lit False]) SemiOut
    -- t semijoin (t' where t'.flag and the left row's flag): the left row's flag is a gate.
    gatedRight : Rel [] [HeadT] HeadT
    gatedRight = regionT [flag0, outerFlag] SetHead
    gated : Rel [] [] HeadT
    gated = mkDJoin DSemi (regionT [] SetHead) gatedRight SemiOut
    gatedAnti : Rel [] [] HeadT
    gatedAnti = mkDJoin DAnti (regionT [] SetHead) gatedRight AntiOut

--------------------------------------------------------------------------------------------------------------------
-- Lets and decorrelation

||| let x = t in t: x is never read.
letChecks : List Failure
letChecks =
  let dead = mkLet (regionT {renv = []} {cenv = []} [] BagHead) (regionT [] BagHead)
  in fires "LetDead" Simplify LetDead dead isRegion
  ++ fires "RegionFusion" Simplify RegionFusion (fusable BagHead BagHead)
       (\r => atomsOf r == 1 && selectionOf r == 2)
  ++ fires "RegionFusion set reader" Simplify RegionFusion (fusable SetHead SetHead)
       (\r => atomsOf r == 1 && setHeaded r)
  ++ leaves "RegionFusion bag reader over a set" RegionFusion (fusable BagHead SetHead)
  where
    ||| let x = t where flag in (x where x.flag), the reader's head the identity.
    fusable : SetOrBag -> SetOrBag -> Rel [] [] HeadT
    fusable reader bound =
      mkLet (regionT [flag0] bound)
        (mkJoin HeadT (AtomsSnoc AtomsNil (AtomLet HeadT (MkLetIx 0 Refl))) [flag0] idT reader)

||| t djoin_inner t' where t' reads nothing of t's row: the projected product of the two.
decorrelationChecks : List Failure
decorrelationChecks =
  let right = regionT {renv = []} {cenv = [HeadT]} [] BagHead
      pairHead : Proj (HeadT :: HeadT :: []) (attributes HeadT)
      pairHead = idT
      dj = mkDJoin DInner (regionT {renv = []} {cenv = []} [] BagHead) right (InnerOut HeadT pairHead)
      correlated = mkDJoin DInner (regionT {renv = []} {cenv = []} [] BagHead)
                     (mkJoin HeadT (AtomsSnoc AtomsNil (AtomRel RefT)) [ECol (MkRowIx 1 Refl) (MkColIx 0 TyBool Refl)]
                             idT BagHead)
                     (InnerOut HeadT pairHead)
  in fires "DecorrelateIndependent" Decorrelation DecorrelateIndependent dj pairOfLets
  ++ leaves "DecorrelateIndependent" DecorrelateIndependent correlated
  ++ fires "DecorrelateLateral" Decorrelation DecorrelateLateral correlated
       (letOfRegion 2)


--------------------------------------------------------------------------------------------------------------------
-- The passes

||| The whole sequence over a semijoin of a region of no atom: one region, no dependent join, two instances or fewer.
passChecks : List Failure
passChecks =
  let left = regionT {renv = []} {cenv = []} [lit True] SetHead
      q = mkDJoin DSemi left (rowTest [flag0, flag0]) SemiOut
  in case optimizeRel noCalls q of
       Done o => let q' = optimizedTerm o
                     d = optimizedPasses o
                     replayed = replayPassed noCalls q d
                     r = fst (fst replayed) in
                 expect (isRegion q' && selectionOf q' == 1 && setHeaded q') "optimizeRel: shape"
                      ++ expect (length (passedRules d) >= 2) "optimizeRel: rules fired"
                      ++ expect (length (snd replayed) == length (passedRules d))
                                "optimizeRel: the replay meets one instance per rule fired"
                      ++ expect (isRegion r && selectionOf r == 1 && setHeaded r)
                                "optimizeRel: the derivation replayed from the original is the result's shape"
       Internal ice => [MkFailure ("optimizeRel: internal compiler error: " ++ renderDoc (iceDoc ice))]
       Refused rs   => [MkFailure ("optimizeRel: refused, " ++ show (length (neToList rs)) ++ " refusals")]

--------------------------------------------------------------------------------------------------------------------
-- Calls: no rule drops, adds or repeats a call's evaluation

||| Each rule that discards a subterm, or evaluates one where the term did not, declines where that subterm may call.
callChecks : List Failure
callChecks =
     leaves "SelectFalse over a call" SelectFalse (callRegion {renv = []} {cenv = []} [lit False])
  ++ leaves "EmptyRegion over a call" EmptyRegion (emptyWithCall {renv = []} {cenv = []})
  ++ leaves "LetDead over a call" LetDead (mkLet (callRegion {renv = []} {cenv = []} []) (regionT [] BagHead))
  ++ leaves "EmptyArm over a call" EmptyArm (mkFacetUnion (regionT {renv = []} {cenv = []} [] SetHead) emptyWithCall [])
  ++ leaves "EmptyDependentJoin antijoin over a call" EmptyDependentJoin
       (mkDJoin DAnti (regionT {renv = []} {cenv = []} [] SetHead) emptyWithCall AntiOut)
  ++ leaves "EmptyDependentJoin empty left, a call right" EmptyDependentJoin
       (mkDJoin DSemi (emptyOf {renv = []} {cenv = []} HeadT) (callRegion []) SemiOut)
  ++ leaves "DecorrelateIndependent over a call" DecorrelateIndependent
       (mkDJoin DInner (regionT {renv = []} {cenv = []} [] BagHead) (callRegion []) (InnerOut HeadT idT))
  ++ leaves "DecorrelateLateral over a call" DecorrelateLateral
       (mkDJoin DInner (regionT {renv = []} {cenv = []} [] BagHead) (callRegion [outerFlag]) (InnerOut HeadT idT))
  ++ leaves "DecorrelateIndependent, a call left" DecorrelateIndependent
       (mkDJoin DInner (callRegion {renv = []} {cenv = []} []) (regionT [] BagHead) (InnerOut HeadT idT))
  ++ leaves "DecorrelateLateral, a call left" DecorrelateLateral
       (mkDJoin DInner (callRegion {renv = []} {cenv = []} []) (regionT [outerFlag] BagHead) (InnerOut HeadT idT))
  ++ leaves "SelectFalse over a scalar call" SelectFalse (regionT {renv = []} {cenv = []} [lit False, scalarCall] BagHead)
  ++ leaves "LetDead over a scalar call" LetDead (mkLet (regionT {renv = []} {cenv = []} [scalarCall] BagHead) (regionT [] BagHead))
  ++ leaves "EmptyInput under a negative limit" EmptyInput (limited (-1))
  ++ leaves "EmptyInput under a parameter limit" EmptyInput
       (mkOrderLimit (emptyOf {renv = []} {cenv = []} HeadT) (ExactOrder byKey (LimitTo (EParam "n" TyInt8))))
  ++ fires "EmptyInput under a limit of five" Simplify EmptyInput (limited 5) isEmpty
  -- a rule that drops or moves a term's evaluation declines where that term may call (N-SWEEP s15-opt)
  ++ leaves "OrderOfOneRow, a call its sort key" OrderOfOneRow
       (mkOrderLimit (regionT {renv = []} {cenv = []} [eqInt8 key0 (ELit TyInt8 (LitInteger 1))] BagHead)
          (ExactOrder (MkOrderBy (MkOrderKey intCall Asc) []) Unlimited))
  ++ leaves "KeyedAggregation count of a call" KeyedAggregation
       (mkGroupBy HeadG (regionT {renv = []} {cenv = []} [] BagHead) (GroupKey key0 (GroupAgg AggCount intCall CountRows GroupNil)))
  ++ fires "KeyedAggregation count" Keys KeyedAggregation
       (mkGroupBy HeadG (regionT {renv = []} {cenv = []} [] BagHead) (GroupKey key0 (GroupAgg AggCount key0 CountRows GroupNil)))
       (\r => atomsOf r == 1)
  ++ leaves "SemijoinOneRow, a call its predicate" SemijoinOneRow
       (mkDJoin DSemi (regionT {renv = []} {cenv = []} [] SetHead) (rowTest [scalarCall]) SemiOut)
  ++ leaves "SemijoinOneRow antijoin, a call its predicate" SemijoinOneRow
       (mkDJoin DAnti (regionT {renv = []} {cenv = []} [] SetHead) (rowTest [scalarCall]) AntiOut)
  ++ leaves "SemijoinOverArms, a call beside a true arm" SemijoinOverArms
       (mkDJoin DSemi (regionT {renv = []} {cenv = []} [] SetHead) (mkFacetUnion (rowTest [lit True]) (rowTest [scalarCall]) []) SemiOut)
  ++ leaves "RegionFusion, a call in the bound head" RegionFusion
       (mkLet (mkJoin HeadT (AtomsSnoc AtomsNil (AtomRel RefT)) [flag0] (ProjCons scalarCall (ProjCons key0 ProjNil)) BagHead)
          (mkJoin HeadT (AtomsSnoc AtomsNil (AtomLet HeadT (MkLetIx 0 Refl))) [] (ProjCons (lit True) (ProjCons key0 ProjNil)) BagHead))
  where
    ||| A declared scalar function h() of no argument, at int8.
    intCall : Expr ctx TyInt8
    intCall = ECall "h" TyInt8 NamedNil
    ||| A declared scalar function g() of no argument.
    scalarCall : Expr ctx TyBool
    scalarCall = ECall "g" TyBool NamedNil
    byKey : OrderBy (HeadT :: [])
    byKey = MkOrderBy (MkOrderKey key0 Asc) []
    ||| The empty relation of t's heading ordered by k, at most n rows.
    limited : Integer -> Rel [] [] HeadT
    limited n = mkOrderLimit (emptyOf HeadT) (ExactOrder byKey (LimitTo (ELit TyInt8 (LitInteger n))))

--------------------------------------------------------------------------------------------------------------------
-- Wrong constructions of an IR contraction

||| One rule at one term has one result: two contractions by one rule from one redex name one contractum.
0 oneResult : (a, b : Rel [] [] HeadT) -> Contraction OptTest.env0 SelectTrue (regionT [lit True] BagHead) a
           -> Contraction OptTest.env0 SelectTrue (regionT [lit True] BagHead) b -> a = b
oneResult _ _ = contractionFunctional

-- A contraction's two terms have one heading.
||| The control: a contraction between two terms of one heading is a type.
public export
oneHeading : Type
oneHeading = Contraction OptTest.env0 SelectTrue (regionT {renv = []} {cenv = []} [lit True] BagHead) (emptyOf HeadT)

-- bug B11 (control oneHeading): a rewrite between terms of two headings.
failing "Mismatch between: \"m\" and \"k\""
  wrongHeading : Type
  wrongHeading = Contraction OptTest.env0 SelectTrue (regionT {renv = []} {cenv = []} [lit True] BagHead) (emptyOf HeadG)

-- A contraction is a rule of the pass whose environment it is read under: Simplify's environment holds Simplify's
-- rules, so a contraction there of a rule another pass tries (lateral decorrelation, which reads let bounds only
-- Decorrelation's environment computes) is no type at all.
||| The control: a Simplify rule's contraction under Simplify's environment is a type.
public export
simplifyRuleHere : Type
simplifyRuleHere = Contraction OptTest.env0 SelectTrue (regionT {renv = []} {cenv = []} [lit True] BagHead) (regionT [] BagHead)

-- bug B11 (control simplifyRuleHere): a rule fired under another pass's environment (RuleId was not indexed by its pass).
failing "Mismatch between: Decorrelation and Simplify"
  crossPass : Type
  crossPass = Contraction OptTest.env0 DecorrelateLateral (regionT {renv = []} {cenv = []} [lit True] BagHead) (regionT [] BagHead)


-- A contraction cannot drop an evaluation that may raise: SelectFalse empties its region only with the proof that
-- the region is total (`RedexTotal`), and a region over a declared call f() is not.
||| A region of t's heading under the literal false, over t (total), and over a call f() (which may raise).
public export
falseOverT : Rel [] [] HeadT
falseOverT = mkJoin HeadT (AtomsSnoc AtomsNil (AtomRel RefT)) [lit False] idT BagHead

public export
falseOverCall : Rel [] [] HeadT
falseOverCall = mkJoin HeadT (AtomsSnoc AtomsNil (AtomCall "f" HeadT NamedNil)) [lit False] idT BagHead

||| The control: emptying the total region is a contractum of SelectFalse.
public export
dropTotalOk : Contract SelectFalse OptTest.falseOverT
dropTotalOk = Contractum (emptyOf HeadT) (RedexTotal Refl) Emptied EmptiedKeys EmptiedLinks

-- bug B11 (control dropTotalOk): a rewrite dropping a call's evaluation, and the error it may raise (s15-opt#1).
failing "Mismatch between: Total and MayRaise"
  dropRaisingBad : Contract SelectFalse OptTest.falseOverCall
  dropRaisingBad = Contractum (emptyOf HeadT) (RedexTotal Refl) Emptied EmptiedKeys EmptiedLinks


-- A contraction keeps its redex's rows: a set stays a set and a bag a bag (`SameRows`), the empty form has none
-- (`Emptied`), and a set's DISTINCT is dropped only where the result's form proves its rows distinct (`DistinctDropped`,
-- `keyedHead`: one relation whose key the head reads).
||| Regions over t (its key k in the head), set- and bag-headed, and over t twice, read through the first t.
public export
setOverT : Rel [] [] HeadT
setOverT = mkJoin HeadT (AtomsSnoc AtomsNil (AtomRel RefT)) [] idT SetHead

public export
bagOverT : Rel [] [] HeadT
bagOverT = mkJoin HeadT (AtomsSnoc AtomsNil (AtomRel RefT)) [] idT BagHead

public export
setOverTT : Rel [] [] HeadT
setOverTT = mkJoin HeadT (AtomsSnoc (AtomsSnoc AtomsNil (AtomRel RefT)) (AtomRel RefT)) [] idT SetHead

public export
bagOverTT : Rel [] [] HeadT
bagOverTT = mkJoin HeadT (AtomsSnoc (AtomsSnoc AtomsNil (AtomRel RefT)) (AtomRel RefT)) [] idT BagHead

||| The control: a set's DISTINCT dropped where the head reads t's key.
public export
dropDistinctKeyedOk : RowsKept OptTest.setOverT OptTest.bagOverT
dropDistinctKeyedOk = DistinctDropped Refl Refl

-- bug B11 (control dropDistinctKeyedOk): DISTINCT dropped from a set whose rows no key makes distinct (t twice).
failing "Mismatch between: True and False"
  dropDistinctBagBad : RowsKept OptTest.setOverTT OptTest.bagOverTT
  dropDistinctBagBad = DistinctDropped Refl Refl

||| The control: a set read as the same set.
public export
sameRowsOk : RowsKept OptTest.setOverT OptTest.setOverT
sameRowsOk = SameRows Refl

-- bug B11 (control sameRowsOk): a bag read as a set (its rows kept, by claim).
failing "Mismatch between: SetHead and BagHead"
  bagAsSetBad : RowsKept OptTest.setOverT OptTest.bagOverT
  bagAsSetBad = SameRows Refl


-- A contraction keeps its redex's keys: t's key k, which a region over t reads in its head, is entailed by a key of the
-- contractum, or the contractum's rows are none (`EmptiedKeys`), or the closure proves it (`ClosureKeyed`).
||| The control: a region over t keeps t's key k.
public export
keepKeysOk : KeysKept OptTest.bagOverT OptTest.bagOverT
keepKeysOk = EntailedKeys Refl

-- bug B12 (control keepKeysOk): a rewrite whose result forgot the key its redex had (t's key k, read twice over t).
failing "Mismatch between: True and False"
  lostKeyBad : KeysKept OptTest.bagOverT OptTest.bagOverTT
  lostKeyBad = EntailedKeys Refl


-- A contraction keeps its redex's digest links: a region over d, which declares sha256 field h the digest of its text
-- field s and reads both in its head, carries that link (`headDigests`), and its contractum carries it too.
||| d's heading: a text s and its digest h; d declaring the link, and the same relation read as declaring none.
public export
HeadD : Heading
HeadD = MkHeading [MkAttribute (userNameLit "s") TyText, MkAttribute (userNameLit "h") TySha256] Refl

public export
RefD : RelRef HeadD
RefD = MkRelRef (qn "d") HeadD (MkNonEmpty (MkNonEmpty 1 []) [])
         [MkDigestOf DigestsText (MkColIx 1 TySha256 Refl) (MkColIx 0 TyText Refl)]

public export
RefDUnlinked : RelRef HeadD
RefDUnlinked = MkRelRef (qn "d") HeadD (MkNonEmpty (MkNonEmpty 1 []) []) []

public export
overD : Rel [] [] HeadD
overD = mkJoin HeadD (AtomsSnoc AtomsNil (AtomRel RefD)) [] (identityProj HeadD) BagHead

public export
overDUnlinked : Rel [] [] HeadD
overDUnlinked = mkJoin HeadD (AtomsSnoc AtomsNil (AtomRel RefDUnlinked)) [] (identityProj HeadD) BagHead

||| The control: a region over d keeps d's link.
public export
keepLinksOk : LinksKept OptTest.overD OptTest.overD
keepLinksOk = SameLinks Refl

-- bug B12 (control keepLinksOk): a rewrite whose result forgot the digest link its redex carried (d's h of s).
failing "Mismatch between"
  lostDigestBad : LinksKept OptTest.overD OptTest.overDUnlinked
  lostDigestBad = SameLinks Refl


allChecks : List Failure
allChecks = simplifyChecks ++ existenceChecks ++ letChecks ++ decorrelationChecks ++ callChecks ++ passChecks

covering
main : IO ()
main = do
  catalogue <- catalogueFailures
  case (map check allChecks, catalogue) of
    ([], []) => putStrLn "OptTest: every check held"
    (fs, cs) => do
      putStrLn ("OptTest: " ++ show (length fs + length cs) ++ " checks failed")
      traverse_ (\f => putStrLn ("  " ++ f)) (fs ++ cs)
      exitFailure
