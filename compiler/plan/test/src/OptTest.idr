||| Checks of the optimizer's rules on hand-built instances: each rule fires on its instance and leaves the shape it
||| states, each rewritten term's stored masks are its recomputed ones (`masksCorrect`), each rule lowers its pass's
||| measure, and each rule leaves alone the near miss its precondition excludes (the kill of that precondition). The
||| oracle's translation validation of every fired instance (`Oracle.Validate`) runs on the corpus beside these.
module OptTest

import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Scalar.Registry
import Grizzle.Refusal
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Opt.Rewrite
import Grizzle.Opt.Rules.Simplify
import Grizzle.Opt.Rules.Region
import Grizzle.Opt.Rules.Existence
import Grizzle.Opt.Decorrelate
import Grizzle.Opt.Passes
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
keyF = MkAttribute "k" TyInt8

public export
flagF : Attribute
flagF = MkAttribute "flag" TyBool

public export
HeadT : Heading
HeadT = MkHeading (qn "t") [flagF, keyF] Refl

||| The heading of t grouped by k with one aggregate m.
public export
HeadG : Heading
HeadG = MkHeading (qn "g") [MkAttribute "k" TyInt8, MkAttribute "m" TyInt8] Refl

public export
RefT : RelRef HeadT
RefT = MkRelRef (qn "t") HeadT (MkNonEmpty (MkNonEmpty 1 []) [])

||| The key column of t at row 0.
key0 : Expr (HeadT :: ctx) TyInt8
key0 = ECol (MkRowIx 0 Refl) (MkColIx 1 TyInt8 Refl)

||| The flag column of t at row 0, and of the left row (row 0) under a dependent join's right side of no atom.
flag0 : Expr (HeadT :: ctx) TyBool
flag0 = ECol (MkRowIx 0 Refl) (MkColIx 0 TyBool Refl)

idT : Proj (HeadT :: ctx) (attributes HeadT)
idT = ProjCons flag0 (ProjCons key0 ProjNil)

lit : Bool -> Expr ctx TyBool
lit b = ELit TyBool (LitBool b)

||| A region over one atom of t.
regionT : List (Expr (HeadT :: cenv) TyBool) -> SetOrBag -> Rel renv cenv HeadT
regionT sel sb = mkJoin HeadT (AtomsSnoc AtomsNil (AtomRel RefT)) sel idT sb

||| A region of no atom under the left row t (a right side that reads only the left row).
rowTest : List (Expr (HeadT :: cenv) TyBool) -> Rel renv (HeadT :: cenv) (MkHeading (qn "test") [] Refl)
rowTest sel = mkJoin (MkHeading (qn "test") [] Refl) AtomsNil sel ProjNil SetHead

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

||| The fixtures read no call, so no call's bound is ever asked for.
noCalls : String -> String -> CardBound
noCalls _ _ = atMost 1

--------------------------------------------------------------------------------------------------------------------
-- Reporting

record Failure where
  constructor MkFailure
  check : String

expect : Bool -> String -> List Failure
expect ok name = if ok then [] else [MkFailure name]

||| A proposal's term, its masks correct, its pass measure lowered, and a predicate of its shape.
fires : String -> PassId -> (q : Rel [] [] h) -> Attempt r q -> (Rel [] [] h -> Bool) -> List Failure
fires name p q NotApplicable _ = [MkFailure (name ++ ": did not fire")]
fires name p q (Inconsistent why) _ = [MkFailure (name ++ ": inconsistent: " ++ why)]
fires name p q (Proposes (MkProposal q' _)) shape =
  expect (masksCorrect q') (name ++ ": masks") ++
  expect (measureOf p q' < measureOf p q) (name ++ ": measure") ++
  expect (shape q') (name ++ ": shape")

leaves : String -> Attempt r q -> List Failure
leaves name NotApplicable = []
leaves name (Proposes _)  = [MkFailure (name ++ ": fired on its near miss")]
leaves name (Inconsistent why) = [MkFailure (name ++ ": inconsistent on its near miss: " ++ why)]

--------------------------------------------------------------------------------------------------------------------
-- Simplify

simplifyChecks : List Failure
simplifyChecks =
  let withTrue = regionT {renv = []} {cenv = []} [lit True, flag0] BagHead
      withFalse = regionT {renv = []} {cenv = []} [flag0, lit False] BagHead
      twice = regionT {renv = []} {cenv = []} [flag0, flag0] BagHead
      plain = regionT {renv = []} {cenv = []} [flag0] BagHead
  in fires "SelectTrue" Simplify withTrue (selectTrue withTrue) (\r => selectionOf r == 1)
  ++ fires "SelectFalse" Simplify withFalse (selectFalse withFalse) isEmpty
  ++ fires "SelectDuplicate" Simplify twice (selectDuplicate twice) (\r => selectionOf r == 1)
  ++ leaves "SelectTrue" (selectTrue plain)
  ++ leaves "SelectFalse" (selectFalse plain)
  ++ leaves "SelectDuplicate" (selectDuplicate plain)
  ++ leaves "EmptyRegion" (emptyRegion plain)
  ++ fires "ConstantRow" Simplify withConstant (constantRow {renv = []} {cenv = []} withConstant) (\r => atomsOf r == 1)
  ++ fires "EmptyArm lone bag arm" Simplify bagAndEmpty (emptyArm bagAndEmpty) setHeaded
  ++ leaves "EmptyArm lone bag non-region" (emptyArm productAndEmpty)
  ++ fires "EmptyDependentJoin exactly-one" Simplify oneEmpty (emptyDependentJoin oneEmpty) isEmpty
  ++ fires "KeyedAggregation max" Keys (grouped AggMax) (keyedAggregation (grouped AggMax)) (\r => atomsOf r == 1)
  ++ leaves "KeyedAggregation mean" (keyedAggregation (grouped AggMean))
  ++ fires "SelfJoinCollapse" Keys (selfJoin True) (selfJoinCollapse (selfJoin True)) (\r => atomsOf r == 2)
  ++ leaves "SelfJoinCollapse unkeyed" (selfJoinCollapse (selfJoin False))
  where
    oneEmpty : Rel [] [] HeadT
    oneEmpty = mkDJoin DOne (regionT [] BagHead) (emptyOf HeadT) (OneOut HeadT idT)
    ||| t grouped by k, with an aggregate of k as m.
    grouped : AggFn -> Rel [] [] HeadG
    grouped fn = mkGroupBy HeadG (regionT [] BagHead)
                   (GroupKey key0 (GroupAgg fn (MkAnyExpr TyInt8 key0) GroupNil))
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
  in fires "SemijoinOneRow" Existence semi (semijoinOneRow semi) (\r => isRegion r && selectionOf r == 1)
  ++ fires "SemijoinOneRow antijoin" Existence anti (semijoinOneRow anti) (\r => isRegion r && selectionOf r == 1)
  ++ fires "SemijoinOverArms" Existence arms (semijoinOverArms arms) (\r => isRegion r && selectionOf r == 1)
  ++ leaves "SemijoinOneRow" (semijoinOneRow readsT)
  ++ leaves "SemijoinOverArms" (semijoinOverArms semi)
  ++ fires "SemijoinGate" Existence gated (semijoinGate gated) (semiSelecting 1 1)
  ++ leaves "SemijoinGate antijoin" (semijoinGate gatedAnti)
  ++ leaves "SemijoinOneRow false over a call" (semijoinOneRow callFalse)
  ++ fires "SemijoinOneRow false" Existence plainFalse (semijoinOneRow plainFalse) isEmpty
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
  in fires "LetDead" Simplify dead (letDead dead) isRegion
  ++ fires "RegionFusion" Simplify (fusable BagHead BagHead) (regionFusion (fusable BagHead BagHead))
       (\r => atomsOf r == 1 && selectionOf r == 2)
  ++ fires "RegionFusion set reader" Simplify (fusable SetHead SetHead) (regionFusion (fusable SetHead SetHead))
       (\r => atomsOf r == 1 && setHeaded r)
  ++ leaves "RegionFusion bag reader over a set" (regionFusion (fusable BagHead SetHead))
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
  in fires "DecorrelateIndependent" Decorrelation dj (decorrelateIndependent dj) pairOfLets
  ++ leaves "DecorrelateIndependent" (decorrelateIndependent correlated)
  ++ fires "DecorrelateDomain" Decorrelation correlated (decorrelateDomain noCalls NoBindings correlated)
       (letOfRegion 2)


--------------------------------------------------------------------------------------------------------------------
-- The passes

||| The whole sequence over a semijoin of a region of no atom: one region, no dependent join, two instances or fewer.
passChecks : List Failure
passChecks =
  let left = regionT {renv = []} {cenv = []} [lit True] SetHead
      q = mkDJoin DSemi left (rowTest [flag0, flag0]) SemiOut
  in case optimizeRel (MkOptEnv noCalls) q of
       Done (q', log) => expect (isRegion q' && selectionOf q' == 1 && setHeaded q') "optimizeRel: shape"
                      ++ expect (masksCorrect q') "optimizeRel: masks"
                      ++ expect (length log >= 2) "optimizeRel: log"
       Internal ice => [MkFailure ("optimizeRel: internal compiler error: " ++ ice.iceMessage)]
       Refused rs   => [MkFailure ("optimizeRel: refused, " ++ show (length (neToList rs)) ++ " refusals")]

allChecks : List Failure
allChecks = simplifyChecks ++ existenceChecks ++ letChecks ++ decorrelationChecks ++ passChecks

main : IO ()
main = case allChecks of
  [] => putStrLn "OptTest: every check held"
  fs => do
    putStrLn ("OptTest: " ++ show (length fs) ++ " checks failed")
    traverse_ (\f => putStrLn ("  " ++ check f)) fs
    exitFailure
