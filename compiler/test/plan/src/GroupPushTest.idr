||| Regression tests for predicate pushdown across GroupBy/Let and correlation of join-bound unbound Lets
||| (`Grizzle.Opt.GroupPush`).
|||
||| Proves:
||| 1. Algebraic IR laws (`pushPreds`):
|||    - Equality predicate on a `GROUP BY` key prefix pushes into `GroupBy`'s inner scan, while an aggregate-column
|||      predicate stays outside in `remaining`.
|||    - Ungrouped `GROUP BY ()` refuses pushdown (preserves 1-row empty-input semantics).
|||    - Non-congruent function over a `numeric` grouping key refuses pushdown, while direct comparison pushes.
||| 2. End-to-end compilation & SQL/advice (`planCatalogue`):
|||    - Join-bound `GROUP BY` key prefix (`Session ⋈ PriorPart`, `Part` via two `partPlaces` lets) clears `GZ0307`,
|||      emits a `LATERAL` with pushed `WHERE` filters inside `GROUP BY`, and advises `INDEX_SCAN` on `Part__pkey` (0 `SEQ_SCAN`).
|||    - Antijoin binding `GROUP BY` keys + filtering aggregate (`finalPartOf` = `Session ⋈ Part ▷ priorParts(pkg, path, prior)`)
|||      clears `GZ0307`, pushes `(pkg, path)` into `Part` inside `GROUP BY`, keeps aggregate filter outside, and advises `INDEX_SCAN`.
|||    - Union under `GroupBy` (`nearestScope` over `Member ∪ Section`, matching QTI `nearestAttempts` -> `attemptScopes` -> `refScopes`)
|||      clears `GZ0307`, pushes `WHERE` into both arms inside `LATERAL`, and advises `INDEX_SCAN` on both `Member__pkey` and `Section__pkey`.
|||    - Negative controls: aggregate-only filter (`byAggOnly`), ungrouped `GROUP BY ()` (`checkTotal`), and genuinely
|||      unbound `GroupBy` (`allPriorParts`) ALL fail with `GZ0307` (`UndeclaredScan`).
module GroupPushTest

import Data.List
import Data.Singleton
import Data.Vect
import Data.String
import System
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Roster
import Grizzle.PgAxiom
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Name
import Grizzle.Json
import Grizzle.Desc.Ast
import Grizzle.Desc.Encode
import Grizzle.Desc.Decode
import Grizzle.Desc.History
import Grizzle.Sql.Ast
import Grizzle.Sql.Print
import Grizzle.Sql.Advice
import Grizzle.Scalar.Sql
import Grizzle.Scalar.Registry
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Logical.Claim
import Grizzle.Logical.Sql
import Grizzle.Logical.Scan
import Grizzle.Logical.Program
import Grizzle.Logical.Build
import Grizzle.Check.Codebook
import Grizzle.Check.Schema
import Grizzle.Schema.Env
import Grizzle.Schema.Names
import Grizzle.Check.Access
import Grizzle.Check.Installation
import Grizzle.Watch.Tables
import Grizzle.Access.Endpoint
import Grizzle.Access.Views
import Grizzle.Access.Program
import Grizzle.Analysis.Catalogue
import Grizzle.Analysis.Cover
import Grizzle.Analysis.Bounds
import Grizzle.Analysis.Robust
import Grizzle.Analysis.Entails
import Grizzle.Analysis.Storage
import Grizzle.Analysis.Index
import Grizzle.Ddl.Objects
import Grizzle.Ddl.ConstraintName
import Grizzle.Opt.GroupPush
import Grizzle.Plan.Select
import Grizzle.Plan.Node
import Grizzle.Plan.Rel
import Grizzle.Plan.Dml
import Grizzle.Plan.Catalogue
import Grizzle.Plan.Statement

%default total

--------------------------------------------------------------------------------------------------------------------
-- Part 1: Direct IR unit tests on Opt.GroupPush.pushPreds

qn : (n : String) -> {auto 0 ok : followsNameRule (nameRule n) = True} -> QualName
qn n = MkQualName (MkSchemaName "gp") (userNameLit n)

HeadRow : Heading EmptyRoster
HeadRow = MkHeading
  [ MkAttribute (Authored (identLit (userNameLit "k1"))) TyInt8
  , MkAttribute (Authored (identLit (userNameLit "k2"))) TyInt8
  , MkAttribute (Authored (identLit (userNameLit "v"))) TyInt8 ] Refl

RefRow : RelRef {r = EmptyRoster} HeadRow
RefRow = MkRelRef (qn "row") HeadRow (MkNonEmpty (MkNonEmpty 0 [1]) []) []

HeadGrouped : Heading EmptyRoster
HeadGrouped = MkHeading
  [ MkAttribute (Authored (identLit (userNameLit "k1"))) TyInt8
  , MkAttribute (Authored (identLit (userNameLit "k2"))) TyInt8
  , MkAttribute (Authored (identLit (userNameLit "m"))) TyInt8 ] Refl

HeadUngrouped : Heading EmptyRoster
HeadUngrouped = MkHeading
  [ MkAttribute (Authored (identLit (userNameLit "c"))) TyInt8 ] Refl

HeadNumRow : Heading EmptyRoster
HeadNumRow = MkHeading
  [ MkAttribute (Authored (identLit (userNameLit "kn"))) (TyNumeric NumericAny) ] Refl

RefNumRow : RelRef {r = EmptyRoster} HeadNumRow
RefNumRow = MkRelRef (qn "numrow") HeadNumRow (MkNonEmpty (MkNonEmpty 0 []) []) []

HeadNumGrouped : Heading EmptyRoster
HeadNumGrouped = MkHeading
  [ MkAttribute (Authored (identLit (userNameLit "c"))) TyInt8
  , MkAttribute (Authored (identLit (userNameLit "kn"))) (TyNumeric NumericAny) ] Refl

innerSelCount : Rel {r = EmptyRoster} [] [] h -> Nat
innerSelCount (GroupBy _ (Join _ _ sel _ _ _) _ _) = length sel
innerSelCount _ = 999

eqInt8 : Expr {r = EmptyRoster} ctx TyInt8 -> Expr {r = EmptyRoster} ctx TyInt8 -> Expr {r = EmptyRoster} ctx TyBool
eqInt8 a b = EApply (FnCompare CmpEq TyInt8) (ArgCons a (ArgCons b ArgNil))

irAlgebraChecks : List String
irAlgebraChecks =
  let baseJoin = mkJoin HeadRow (AtomsSnoc AtomsNil (AtomRel RefRow)) [] (identityProj {ctx = []} HeadRow) BagHead
      k1In : Expr {r = EmptyRoster} [HeadRow] TyInt8 = ECol (MkRowIx 0 Refl) (MkColIx 0 TyInt8 Refl)
      k2In : Expr {r = EmptyRoster} [HeadRow] TyInt8 = ECol (MkRowIx 0 Refl) (MkColIx 1 TyInt8 Refl)
      vIn  : Expr {r = EmptyRoster} [HeadRow] TyInt8 = ECol (MkRowIx 0 Refl) (MkColIx 2 TyInt8 Refl)
      -- GroupBy [k1, k2; m = max(v)]
      grouped = mkGroupBy HeadGrouped baseJoin
                  (GroupKey k1In (GroupKey k2In (GroupAgg AggMax vIn (MaxOf {sp = slotSpeller} Refl) GroupNil)))
      k1Out : Expr {r = EmptyRoster} [HeadGrouped] TyInt8 = ECol (MkRowIx 0 Refl) (MkColIx 0 TyInt8 Refl)
      mOut  : Expr {r = EmptyRoster} [HeadGrouped] TyInt8 = ECol (MkRowIx 0 Refl) (MkColIx 2 TyInt8 Refl)
      predKey = eqInt8 k1Out (EParam "p1" TyInt8)
      predAgg = eqInt8 mOut (EParam "p2" TyInt8)
      (gPushed, gRem) = pushPreds [predKey, predAgg] grouped

      -- Ungrouped GROUP BY () -> count(*)
      ungrouped = mkGroupBy HeadUngrouped baseJoin (GroupAgg AggCount (ELit TyInt8 (LitInteger 1)) (CountRows CountInt8) GroupNil)
      cOut : Expr {r = EmptyRoster} [HeadUngrouped] TyInt8 = ECol (MkRowIx 0 Refl) (MkColIx 0 TyInt8 Refl)
      predCount = eqInt8 cOut (ELit TyInt8 (LitInteger 0))
      predConst = eqInt8 (EParam "p1" TyInt8) (ELit TyInt8 (LitInteger 1))
      (uPushed, uRem) = pushPreds [predCount, predConst] ungrouped

      -- Numeric grouping key: direct equality pushes, non-congruent cast-to-text does NOT push
      numJoin = mkJoin HeadNumRow (AtomsSnoc AtomsNil (AtomRel RefNumRow)) [] (identityProj {ctx = []} HeadNumRow) BagHead
      knIn : Expr {r = EmptyRoster} [HeadNumRow] (TyNumeric NumericAny) = ECol (MkRowIx 0 Refl) (MkColIx 0 (TyNumeric NumericAny) Refl)
      numGrouped = mkGroupBy HeadNumGrouped numJoin
                     (GroupAgg AggCount (ELit TyInt8 (LitInteger 1)) (CountRows CountInt8) (GroupKey knIn GroupNil))
      knOut : Expr {r = EmptyRoster} [HeadNumGrouped] (TyNumeric NumericAny) =
        ECol (MkRowIx 0 Refl) (MkColIx 1 (TyNumeric NumericAny) Refl)
      predNumDirect = EApply (FnCompare CmpEq (TyNumeric NumericAny))
                        (ArgCons knOut (ArgCons (EParam "pn" (TyNumeric NumericAny)) ArgNil))
      predNumCast = EApply (FnCompare CmpEq TyText)
                      (ArgCons (EApply (FnCast (TyNumeric NumericAny) TyText) (ArgCons knOut ArgNil))
                               (ArgCons (ELit TyText (LitText "1.0")) ArgNil))
      (nPushed, nRem) = pushPreds [predNumDirect, predNumCast] numGrouped
   in (if innerSelCount gPushed == 1 && length gRem == 1 && any (exprEq predAgg) gRem
         then [] else ["grouped pushPreds failed: innerSel=" ++ show (innerSelCount gPushed) ++ " rem=" ++ show (length gRem)])
   ++ (if innerSelCount uPushed == 0 && length uRem == 2
         then [] else ["ungrouped GROUP BY () illegally pushed predicate: innerSel=" ++ show (innerSelCount uPushed) ++ " rem=" ++ show (length uRem)])
   ++ (if innerSelCount nPushed == 1 && length nRem == 1 && any (exprEq predNumCast) nRem
         then [] else ["numeric cast predicate check failed: innerSel=" ++ show (innerSelCount nPushed) ++ " rem=" ++ show (length nRem)])

mutual
  hasLeftLetDJoin : Rel {r} renv cenv h -> Bool
  hasLeftLetDJoin (Join _ _ _ _ _ _) = False
  hasLeftLetDJoin (GroupBy _ input _ _) = hasLeftLetDJoin input
  hasLeftLetDJoin (OrderLimit input _ _) = hasLeftLetDJoin input
  hasLeftLetDJoin (FacetUnion a b rest _) = hasLeftLetDJoin a || hasLeftLetDJoin b || hasLeftLetArms rest
  hasLeftLetDJoin (Fix base arm _) = hasLeftLetDJoin base || hasLeftLetDJoin arm
  hasLeftLetDJoin (Let b y _) = hasLeftLetDJoin b || hasLeftLetDJoin y
  hasLeftLetDJoin (DJoin _ (Let _ _ _) _ _ _) = True
  hasLeftLetDJoin (DJoin _ l rg _ _) = hasLeftLetDJoin l || hasLeftLetDJoin rg

  hasLeftLetArms : List (Rel {r} renv cenv h) -> Bool
  hasLeftLetArms [] = False
  hasLeftLetArms (x :: xs) = hasLeftLetDJoin x || hasLeftLetArms xs

isOuterLetOverSemi : Rel {r} renv cenv h -> Bool
isOuterLetOverSemi (Let _ (DJoin DSemi _ _ SemiOut _) _) = True
isOuterLetOverSemi _ = False

rowDeps : Dependencies
rowDeps = MkDependencies (mapFromList [(qn "row", MkRelDeps ["k1", "k2", "v"] (MkNonEmpty (MkNonEmpty 0 [1]) []) [] OwnTable)]) []

-- Regression for G-4 (half 1): `liftLeftLets` lifts `Let` bindings out of the left side of a `DJoin` across
-- `sinkUnboundLet`, `correlateInChain` (`SetHead`), and `sweepRel`, preserving `Plan.Rel`'s invariant that no
-- `DJoin` rests directly on a `Let`.
leftLetLiftChecks : List String
leftLetLiftChecks =
  let baseJoin = mkJoin HeadRow (AtomsSnoc AtomsNil (AtomRel RefRow)) [] (identityProj {ctx = []} HeadRow) BagHead
      k1In : Expr {r = EmptyRoster} [HeadRow] TyInt8 = ECol (MkRowIx 0 Refl) (MkColIx 0 TyInt8 Refl)
      k2In : Expr {r = EmptyRoster} [HeadRow] TyInt8 = ECol (MkRowIx 0 Refl) (MkColIx 1 TyInt8 Refl)
      vIn  : Expr {r = EmptyRoster} [HeadRow] TyInt8 = ECol (MkRowIx 0 Refl) (MkColIx 2 TyInt8 Refl)
      grouped = mkGroupBy HeadGrouped baseJoin
                  (GroupKey k1In (GroupKey k2In (GroupAgg AggMax vIn (MaxOf {sp = slotSpeller} Refl) GroupNil)))

      b2 : Rel {r = EmptyRoster} [HeadGrouped] [] HeadRow
      b2 = mkJoin HeadRow (AtomsSnoc AtomsNil (AtomRel RefRow))
             [eqInt8 k1In (EParam "p1" TyInt8), eqInt8 k2In (EParam "p2" TyInt8)]
             (identityProj {ctx = []} HeadRow) BagHead

      b2Closed : Rel {r = EmptyRoster} [] [] HeadRow
      b2Closed = mkJoin HeadRow (AtomsSnoc AtomsNil (AtomRel RefRow))
                   [eqInt8 k1In (EParam "p1" TyInt8), eqInt8 k2In (EParam "p2" TyInt8)]
                   (identityProj {ctx = []} HeadRow) BagHead

      y2 : Rel {r = EmptyRoster} [HeadRow, HeadGrouped] [] HeadRow
      y2 = mkJoin HeadRow
             (AtomsSnoc (AtomsSnoc AtomsNil (AtomLet HeadRow (MkLetIx Z Refl)))
                        (AtomLet HeadGrouped (MkLetIx (S Z) Refl)))
             [ eqInt8 (ECol (MkRowIx 0 Refl) (MkColIx 0 TyInt8 Refl)) (ECol (MkRowIx 1 Refl) (MkColIx 0 TyInt8 Refl))
             , eqInt8 (ECol (MkRowIx 0 Refl) (MkColIx 1 TyInt8 Refl)) (ECol (MkRowIx 1 Refl) (MkColIx 1 TyInt8 Refl)) ]
             (thinProj (Drop ThinId) (identityProj {ctx = []} HeadRow)) BagHead

      rightSemi : Rel {r = EmptyRoster} [HeadGrouped] [HeadRow] HeadRow
      rightSemi = mkJoin HeadRow (AtomsSnoc AtomsNil (AtomRel RefRow))
                    [ eqInt8 (ECol (MkRowIx 0 Refl) (MkColIx 0 TyInt8 Refl)) (ECol (MkRowIx 1 Refl) (MkColIx 0 TyInt8 Refl))
                    , eqInt8 (ECol (MkRowIx 0 Refl) (MkColIx 1 TyInt8 Refl)) (EParam "p3" TyInt8) ]
                    (identityProj {ctx = [HeadRow]} HeadRow) BagHead

      -- 1a. `sinkUnboundLet` path: unbound `GroupBy` let above `DJoin DSemi (Let b2 y2) rightSemi`
      qSink = mkLet grouped (mkDJoin DSemi (mkLet b2 y2) rightSemi SemiOut)

      -- 1b. `correlateInChain` (`SetHead`) path: `Join ... SetHead` on left of `DJoin DSemi` joins `grouped` on
      -- non-param column `Row.v` so Step 1 cannot push fixed params and Step 2 correlates `SetHead` to `Let dj ...`.
      leftSet : Rel {r = EmptyRoster} [HeadGrouped] [] HeadRow
      leftSet = mkJoin HeadRow
                  (AtomsSnoc (AtomsSnoc AtomsNil (AtomRel RefRow))
                             (AtomLet HeadGrouped (MkLetIx Z Refl)))
                  [ eqInt8 (ECol (MkRowIx 1 Refl) (MkColIx 0 TyInt8 Refl)) (EParam "p1" TyInt8)
                  , eqInt8 (ECol (MkRowIx 1 Refl) (MkColIx 1 TyInt8 Refl)) (EParam "p2" TyInt8)
                  , eqInt8 (ECol (MkRowIx 0 Refl) (MkColIx 0 TyInt8 Refl)) (ECol (MkRowIx 1 Refl) (MkColIx 2 TyInt8 Refl))
                  , eqInt8 (ECol (MkRowIx 0 Refl) (MkColIx 1 TyInt8 Refl)) (ECol (MkRowIx 1 Refl) (MkColIx 2 TyInt8 Refl)) ]
                  (thinProj (Drop ThinId) (identityProj {ctx = []} HeadRow)) SetHead
      qSet = mkLet grouped (mkDJoin DSemi leftSet rightSemi SemiOut)

      -- 1c. `sweepRel` direct path: `DJoin DSemi (Let b2Closed y2Plain) rightPlain`
      y2Plain : Rel {r = EmptyRoster} [HeadRow] [] HeadRow
      y2Plain = mkJoin HeadRow (AtomsSnoc AtomsNil (AtomLet HeadRow (MkLetIx Z Refl))) [] (identityProj {ctx = []} HeadRow) BagHead
      rightPlain : Rel {r = EmptyRoster} [] [HeadRow] HeadRow
      rightPlain = mkJoin HeadRow (AtomsSnoc AtomsNil (AtomRel RefRow))
                     [ eqInt8 (ECol (MkRowIx 0 Refl) (MkColIx 0 TyInt8 Refl)) (ECol (MkRowIx 1 Refl) (MkColIx 0 TyInt8 Refl))
                     , eqInt8 (ECol (MkRowIx 0 Refl) (MkColIx 1 TyInt8 Refl)) (EParam "p3" TyInt8) ]
                     (identityProj {ctx = [HeadRow]} HeadRow) BagHead
      qDirect = mkDJoin DSemi (mkLet b2Closed y2Plain) rightPlain SemiOut
   in checkLifted "sinkUnboundLet-left-let" qSink
      ++ checkLifted "correlateInChain-sethead-left-let" qSet
      ++ checkLifted "sweepRel-direct-left-let" qDirect
  where
    checkLifted : String -> Rel {r = EmptyRoster} [] [] HeadRow -> List String
    checkLifted label q = case pushGroupBindings rowDeps q of
      Unchanged => [label ++ ": pushGroupBindings returned Unchanged (left Let was not lifted out of DJoin)"]
      Pushed q' =>
        (if hasLeftLetDJoin q' then [label ++ ": DJoin still has a Let directly on its left side"] else [])
        ++ (if isOuterLetOverSemi q' then [] else [label ++ ": expected outer Let over DJoin DSemi after liftLeftLets"])
        ++ (let u = unboundTableCount rowDeps q' in
            if u == 0 then [] else [label ++ ": expected 0 unbound scans after lift, got " ++ show u])

--------------------------------------------------------------------------------------------------------------------
-- Part 2: End-to-end planCatalogue SQL & GZ0307 checks

user : String -> Outcome IdentName
user s = case identName s of
  IsIdentName u => Done u
  NotIdentName _ => Internal (MkIce InTestDriver (Unadmitted (AdmittedName WholeInstallation)))

spellingOf : CheckedSchema -> CatalogRender r -> Watched -> Spelling r
spellingOf cs cat w = MkSpelling cat stmt (constraintRefIdent cs) Grizzle.Ddl.ConstraintName.computedCheckIdent w
  where
    stmt : {0 a : Nat} -> ClaimSide -> StatementSpelling r a
    stmt _ = MkStmtSpelling
               (\_, _ => Done (EVar (spell (Variable 0))))
               (\_, _ => Done (EVar (spell (Variable 1))))
               (\_, _ => Done (RowArray (EVar (spell (Variable 4)))))
               (\_ => Done (EVar (spell (Variable 1))))
               (\_ => Done (EVar (spell (Variable 3))))
               (Done (EVar (spell (Variable 2))))

renderOf : (cs : CheckedSchema) -> Outcome (CatalogRender (rosterOf (envOf cs)))
renderOf cs = andThen (user "gp") (\root =>
  andThen (nextCodebook emptyCodebook cs) (\book =>
    baseRender cs (MkSqlNames root (\_ => spellIn (UserSchema root) (UserRelation root)) (enumCodeOf book) (\_ => Missing) (\_, _ => Missing) InStatement)))

record ReadSql where
  constructor MkReadSql
  rName : String
  rSql : String
  rAdvice : String

planReadsOf : (0 pg : Pg19Assumed) -> SemanticDesc -> Outcome (List ReadSql)
planReadsOf pg d =
  andThen (checkInstallation pg Fresh authorsOnly (unspanned d (MkEmitMap []))) $ \ci =>
  let ls = installationLogical ci
      cs = schemaOf ls
      sp = storagePlanOf ls in
  andThen (entailConstraints cs ls) $ \cpl =>
  andThen (proveAccess cpl sp ls) $ \proofs =>
  andThen (renderOf (schemaOf ls)) $ \cat =>
  andThen (watchedOf ci cat.catTable) $ \watched =>
  mapOutcome (\pc => concatMap readSummaries (plannedReads pc))
    (mapOutcome (.fst) (planCatalogue ls proofs (spellingOf (schemaOf ls) cat watched) (indexName (schemaOf ls))
      (noImports (schemaRoot (envOf (schemaOf ls)))) []))
  where
    readSummaries : PlannedRead {r} v p -> List ReadSql
    readSummaries rd =
      let nm = case readRef rd of MkProgramRef (MkDeclPath _ q) _ => q.name.userNameText
          pr = readPrinted rd
          kids = map (\ch => MkReadSql (nm ++ "." ++ ch.name.text) (printSelect ch.printed.statement) (printAdvice ch.printed.advice)) (readChildren rd) in
      MkReadSql nm (printSelect pr.statement) (printAdvice pr.advice) :: kids

-- Shared base relations + grouped derived relations/queries for positive and negative tests (canonical grizzle.desc JSON).
-- Tables: Session(id, pkg, path), Part(pkg, path, start), Member(pkg, path, start, scope), Section(pkg, path, start, scope).
-- Positive:
--   1. sessionPriorParts(id): Session(id = $id) ⋈ PriorPart(pkg, path) [join-bound GroupBy key prefix]
--   2. finalPartOf(id): Session(id = $id) ⋈ Part(pkg, path) ▷ PriorPart(pkg, path, prior = Part.start) [antijoin keys pushed, agg outside]
--   3. sessionNearestScope(id): Session(id = $id) ⋈ Member(pkg, path, start) ⋈ nearestScope(pkg, path, start) [2-arm union under GroupBy]
positiveDesc : String
positiveDesc = "{\"description\":{\"root\":\"Gp\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[{\"connections\":4,\"name\":\"app\",\"principals\":[\"reader\"],\"slaMillis\":1000}],\"name\":\"Gp\",\"policies\":[{\"principal\":\"reader\",\"relation\":\"Member\",\"rows\":{\"kind\":\"all\"}},{\"principal\":\"reader\",\"relation\":\"Part\",\"rows\":{\"kind\":\"all\"}},{\"principal\":\"reader\",\"relation\":\"Section\",\"rows\":{\"kind\":\"all\"}},{\"principal\":\"reader\",\"relation\":\"Session\",\"rows\":{\"kind\":\"all\"}}],\"principals\":[{\"claims\":[],\"hiddenReads\":[],\"name\":\"reader\",\"opens\":[],\"reads\":[\"finalPartOf\",\"sessionNearestScope\",\"sessionPriorParts\"],\"releases\":[],\"requests\":[],\"scopes\":[],\"updates\":[]}],\"psqlLogins\":[],\"publications\":[],\"queries\":[{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"bind\":[],\"kind\":\"query\",\"name\":\"partPlaces\",\"rows\":[]}},{\"bindings\":[{\"attribute\":\"path\",\"value\":{\"atom\":0,\"attribute\":\"path\",\"kind\":\"attribute\"}},{\"attribute\":\"pkg\",\"value\":{\"atom\":0,\"attribute\":\"pkg\",\"kind\":\"attribute\"}}],\"source\":{\"bind\":[],\"kind\":\"query\",\"name\":\"partPlaces\",\"rows\":[]}}],\"projection\":[{\"head\":{\"arg\":{\"atom\":1,\"attribute\":\"start\",\"kind\":\"attribute\"},\"fn\":\"max\",\"kind\":\"aggregate\"},\"name\":\"prior\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"path\",\"kind\":\"attribute\"}},\"name\":\"path\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"pkg\",\"kind\":\"attribute\"}},\"name\":\"pkg\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"start\",\"kind\":\"attribute\"}},\"name\":\"part\"}],\"selection\":[{\"kind\":\"compare\",\"left\":{\"atom\":1,\"attribute\":\"start\",\"kind\":\"attribute\"},\"op\":\"lt\",\"right\":{\"atom\":0,\"attribute\":\"start\",\"kind\":\"attribute\"}}]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"priorParts\",\"params\":[],\"premise\":{\"kind\":\"none\"},\"scans\":[]},{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"bind\":[],\"kind\":\"query\",\"name\":\"refScopes\",\"rows\":[]}}],\"projection\":[{\"head\":{\"arg\":{\"atom\":0,\"attribute\":\"scope\",\"kind\":\"attribute\"},\"fn\":\"max\",\"kind\":\"aggregate\"},\"name\":\"scope\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"path\",\"kind\":\"attribute\"}},\"name\":\"path\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"pkg\",\"kind\":\"attribute\"}},\"name\":\"pkg\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"start\",\"kind\":\"attribute\"}},\"name\":\"start\"}],\"selection\":[]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"nearestScope\",\"params\":[],\"premise\":{\"kind\":\"none\"},\"scans\":[]},{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Member\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"path\",\"kind\":\"attribute\"}},\"name\":\"path\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"pkg\",\"kind\":\"attribute\"}},\"name\":\"pkg\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"scope\",\"kind\":\"attribute\"}},\"name\":\"scope\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"start\",\"kind\":\"attribute\"}},\"name\":\"start\"}],\"selection\":[]},{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Section\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"path\",\"kind\":\"attribute\"}},\"name\":\"path\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"pkg\",\"kind\":\"attribute\"}},\"name\":\"pkg\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"scope\",\"kind\":\"attribute\"}},\"name\":\"scope\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"start\",\"kind\":\"attribute\"}},\"name\":\"start\"}],\"selection\":[]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"refScopes\",\"params\":[],\"premise\":{\"kind\":\"none\"},\"scans\":[]},{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Part\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"path\",\"kind\":\"attribute\"}},\"name\":\"path\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"pkg\",\"kind\":\"attribute\"}},\"name\":\"pkg\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"start\",\"kind\":\"attribute\"}},\"name\":\"start\"}],\"selection\":[]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"partPlaces\",\"params\":[],\"premise\":{\"kind\":\"none\"},\"scans\":[]},{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"id\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Session\"}},{\"bindings\":[{\"attribute\":\"path\",\"value\":{\"atom\":0,\"attribute\":\"path\",\"kind\":\"attribute\"}},{\"attribute\":\"pkg\",\"value\":{\"atom\":0,\"attribute\":\"pkg\",\"kind\":\"attribute\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Member\"}},{\"bindings\":[{\"attribute\":\"path\",\"value\":{\"atom\":1,\"attribute\":\"path\",\"kind\":\"attribute\"}},{\"attribute\":\"pkg\",\"value\":{\"atom\":1,\"attribute\":\"pkg\",\"kind\":\"attribute\"}},{\"attribute\":\"start\",\"value\":{\"atom\":1,\"attribute\":\"start\",\"kind\":\"attribute\"}}],\"source\":{\"bind\":[],\"kind\":\"query\",\"name\":\"nearestScope\",\"rows\":[]}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":1,\"attribute\":\"start\",\"kind\":\"attribute\"}},\"name\":\"start\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":2,\"attribute\":\"scope\",\"kind\":\"attribute\"}},\"name\":\"scope\"}],\"selection\":[]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"sessionNearestScope\",\"params\":[{\"name\":\"id\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"int8\"}}}],\"premise\":{\"kind\":\"none\"},\"scans\":[]},{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"id\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Session\"}},{\"bindings\":[{\"attribute\":\"path\",\"value\":{\"atom\":0,\"attribute\":\"path\",\"kind\":\"attribute\"}},{\"attribute\":\"pkg\",\"value\":{\"atom\":0,\"attribute\":\"pkg\",\"kind\":\"attribute\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Part\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":1,\"attribute\":\"start\",\"kind\":\"attribute\"}},\"name\":\"part\"}],\"selection\":[{\"bindings\":[{\"attribute\":\"path\",\"value\":{\"atom\":1,\"attribute\":\"path\",\"kind\":\"attribute\"}},{\"attribute\":\"pkg\",\"value\":{\"atom\":1,\"attribute\":\"pkg\",\"kind\":\"attribute\"}},{\"attribute\":\"prior\",\"value\":{\"atom\":1,\"attribute\":\"start\",\"kind\":\"attribute\"}}],\"kind\":\"antijoin\",\"source\":{\"kind\":\"relation\",\"name\":\"PriorPart\"}}]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"finalPartOf\",\"params\":[{\"name\":\"id\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"int8\"}}}],\"premise\":{\"kind\":\"none\"},\"scans\":[]},{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"id\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Session\"}},{\"bindings\":[{\"attribute\":\"path\",\"value\":{\"atom\":0,\"attribute\":\"path\",\"kind\":\"attribute\"}},{\"attribute\":\"pkg\",\"value\":{\"atom\":0,\"attribute\":\"pkg\",\"kind\":\"attribute\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"PriorPart\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":1,\"attribute\":\"part\",\"kind\":\"attribute\"}},\"name\":\"part\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":1,\"attribute\":\"prior\",\"kind\":\"attribute\"}},\"name\":\"prior\"}],\"selection\":[]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"sessionPriorParts\",\"params\":[{\"name\":\"id\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"int8\"}}}],\"premise\":{\"kind\":\"none\"},\"scans\":[]}],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"path\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"pkg\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Session\"},{\"definition\":{\"attributes\":[{\"name\":\"path\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"pkg\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"scope\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"start\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"pkg\",\"path\",\"start\",\"scope\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Member\"},{\"definition\":{\"attributes\":[{\"name\":\"path\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"pkg\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"scope\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"start\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"pkg\",\"path\",\"start\",\"scope\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Section\"},{\"definition\":{\"attributes\":[{\"name\":\"path\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"pkg\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"start\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"pkg\",\"path\",\"start\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Part\"},{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"bind\":[],\"kind\":\"query\",\"name\":\"priorParts\",\"rows\":[]}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"part\",\"kind\":\"attribute\"}},\"name\":\"part\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"path\",\"kind\":\"attribute\"}},\"name\":\"path\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"pkg\",\"kind\":\"attribute\"}},\"name\":\"pkg\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"prior\",\"kind\":\"attribute\"}},\"name\":\"prior\"}],\"selection\":[]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"part\",\"type\":{\"kind\":\"int8\"}},{\"name\":\"path\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]}},{\"name\":\"pkg\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]}},{\"name\":\"prior\",\"type\":{\"kind\":\"int8\"}}],\"key\":{\"attributes\":[\"pkg\",\"path\",\"part\"],\"kind\":\"declared\"},\"kind\":\"derived\"},\"name\":\"PriorPart\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"

-- Negative 1: aggregate-only filter on PriorPart (no GROUP BY key bound) -> must still fail GZ0307 on Gp.Part.
negAggOnlyDesc : String
negAggOnlyDesc = "{\"description\":{\"root\":\"Gp\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[{\"connections\":4,\"name\":\"app\",\"principals\":[\"reader\"],\"slaMillis\":1000}],\"name\":\"Gp\",\"policies\":[{\"principal\":\"reader\",\"relation\":\"Part\",\"rows\":{\"kind\":\"all\"}}],\"principals\":[{\"claims\":[],\"hiddenReads\":[],\"name\":\"reader\",\"opens\":[],\"reads\":[\"byAggOnly\"],\"releases\":[],\"requests\":[],\"scopes\":[],\"updates\":[]}],\"psqlLogins\":[],\"publications\":[],\"queries\":[{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"bind\":[],\"kind\":\"query\",\"name\":\"partPlaces\",\"rows\":[]}},{\"bindings\":[{\"attribute\":\"path\",\"value\":{\"atom\":0,\"attribute\":\"path\",\"kind\":\"attribute\"}},{\"attribute\":\"pkg\",\"value\":{\"atom\":0,\"attribute\":\"pkg\",\"kind\":\"attribute\"}}],\"source\":{\"bind\":[],\"kind\":\"query\",\"name\":\"partPlaces\",\"rows\":[]}}],\"projection\":[{\"head\":{\"arg\":{\"atom\":1,\"attribute\":\"start\",\"kind\":\"attribute\"},\"fn\":\"max\",\"kind\":\"aggregate\"},\"name\":\"prior\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"path\",\"kind\":\"attribute\"}},\"name\":\"path\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"pkg\",\"kind\":\"attribute\"}},\"name\":\"pkg\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"start\",\"kind\":\"attribute\"}},\"name\":\"part\"}],\"selection\":[{\"kind\":\"compare\",\"left\":{\"atom\":1,\"attribute\":\"start\",\"kind\":\"attribute\"},\"op\":\"lt\",\"right\":{\"atom\":0,\"attribute\":\"start\",\"kind\":\"attribute\"}}]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"priorParts\",\"params\":[],\"premise\":{\"kind\":\"none\"},\"scans\":[]},{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Part\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"path\",\"kind\":\"attribute\"}},\"name\":\"path\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"pkg\",\"kind\":\"attribute\"}},\"name\":\"pkg\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"start\",\"kind\":\"attribute\"}},\"name\":\"start\"}],\"selection\":[]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"partPlaces\",\"params\":[],\"premise\":{\"kind\":\"none\"},\"scans\":[]},{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"prior\",\"value\":{\"kind\":\"param\",\"name\":\"lim\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"PriorPart\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"part\",\"kind\":\"attribute\"}},\"name\":\"part\"}],\"selection\":[]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"byAggOnly\",\"params\":[{\"name\":\"lim\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"int8\"}}}],\"premise\":{\"kind\":\"none\"},\"scans\":[]}],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"path\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"pkg\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Session\"},{\"definition\":{\"attributes\":[{\"name\":\"path\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"pkg\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"scope\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"start\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"pkg\",\"path\",\"start\",\"scope\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Member\"},{\"definition\":{\"attributes\":[{\"name\":\"path\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"pkg\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"scope\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"start\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"pkg\",\"path\",\"start\",\"scope\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Section\"},{\"definition\":{\"attributes\":[{\"name\":\"path\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"pkg\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"start\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"pkg\",\"path\",\"start\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Part\"},{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"bind\":[],\"kind\":\"query\",\"name\":\"priorParts\",\"rows\":[]}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"part\",\"kind\":\"attribute\"}},\"name\":\"part\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"path\",\"kind\":\"attribute\"}},\"name\":\"path\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"pkg\",\"kind\":\"attribute\"}},\"name\":\"pkg\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"prior\",\"kind\":\"attribute\"}},\"name\":\"prior\"}],\"selection\":[]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"part\",\"type\":{\"kind\":\"int8\"}},{\"name\":\"path\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]}},{\"name\":\"pkg\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]}},{\"name\":\"prior\",\"type\":{\"kind\":\"int8\"}}],\"key\":{\"attributes\":[\"pkg\",\"path\",\"part\"],\"kind\":\"declared\"},\"kind\":\"derived\"},\"name\":\"PriorPart\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"

-- Negative 2: ungrouped GROUP BY () with outer filter -> must NOT push, must still fail GZ0307 on Gp.Part.
negUngroupedDesc : String
negUngroupedDesc = "{\"description\":{\"root\":\"Gp\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[{\"connections\":4,\"name\":\"app\",\"principals\":[\"reader\"],\"slaMillis\":1000}],\"name\":\"Gp\",\"policies\":[{\"principal\":\"reader\",\"relation\":\"Part\",\"rows\":{\"kind\":\"all\"}}],\"principals\":[{\"claims\":[],\"hiddenReads\":[],\"name\":\"reader\",\"opens\":[],\"reads\":[\"checkTotal\"],\"releases\":[],\"requests\":[],\"scopes\":[],\"updates\":[]}],\"psqlLogins\":[],\"publications\":[],\"queries\":[{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"bind\":[],\"kind\":\"query\",\"name\":\"partPlaces\",\"rows\":[]}},{\"bindings\":[{\"attribute\":\"path\",\"value\":{\"atom\":0,\"attribute\":\"path\",\"kind\":\"attribute\"}},{\"attribute\":\"pkg\",\"value\":{\"atom\":0,\"attribute\":\"pkg\",\"kind\":\"attribute\"}}],\"source\":{\"bind\":[],\"kind\":\"query\",\"name\":\"partPlaces\",\"rows\":[]}}],\"projection\":[{\"head\":{\"arg\":{\"atom\":1,\"attribute\":\"start\",\"kind\":\"attribute\"},\"fn\":\"max\",\"kind\":\"aggregate\"},\"name\":\"prior\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"path\",\"kind\":\"attribute\"}},\"name\":\"path\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"pkg\",\"kind\":\"attribute\"}},\"name\":\"pkg\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"start\",\"kind\":\"attribute\"}},\"name\":\"part\"}],\"selection\":[{\"kind\":\"compare\",\"left\":{\"atom\":1,\"attribute\":\"start\",\"kind\":\"attribute\"},\"op\":\"lt\",\"right\":{\"atom\":0,\"attribute\":\"start\",\"kind\":\"attribute\"}}]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"priorParts\",\"params\":[],\"premise\":{\"kind\":\"none\"},\"scans\":[]},{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Part\"}}],\"projection\":[{\"head\":{\"kind\":\"count\"},\"name\":\"total\"}],\"selection\":[]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"totalParts\",\"params\":[],\"premise\":{\"kind\":\"none\"},\"scans\":[]},{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Part\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"path\",\"kind\":\"attribute\"}},\"name\":\"path\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"pkg\",\"kind\":\"attribute\"}},\"name\":\"pkg\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"start\",\"kind\":\"attribute\"}},\"name\":\"start\"}],\"selection\":[]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"partPlaces\",\"params\":[],\"premise\":{\"kind\":\"none\"},\"scans\":[]},{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"total\",\"value\":{\"kind\":\"param\",\"name\":\"n\"}}],\"source\":{\"bind\":[],\"kind\":\"query\",\"name\":\"totalParts\",\"rows\":[]}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"total\",\"kind\":\"attribute\"}},\"name\":\"total\"}],\"selection\":[]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"checkTotal\",\"params\":[{\"name\":\"n\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"int8\"}}}],\"premise\":{\"kind\":\"none\"},\"scans\":[]}],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"path\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"pkg\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Session\"},{\"definition\":{\"attributes\":[{\"name\":\"path\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"pkg\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"scope\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"start\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"pkg\",\"path\",\"start\",\"scope\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Member\"},{\"definition\":{\"attributes\":[{\"name\":\"path\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"pkg\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"scope\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"start\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"pkg\",\"path\",\"start\",\"scope\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Section\"},{\"definition\":{\"attributes\":[{\"name\":\"path\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"pkg\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"start\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"pkg\",\"path\",\"start\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Part\"},{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"bind\":[],\"kind\":\"query\",\"name\":\"priorParts\",\"rows\":[]}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"part\",\"kind\":\"attribute\"}},\"name\":\"part\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"path\",\"kind\":\"attribute\"}},\"name\":\"path\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"pkg\",\"kind\":\"attribute\"}},\"name\":\"pkg\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"prior\",\"kind\":\"attribute\"}},\"name\":\"prior\"}],\"selection\":[]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"part\",\"type\":{\"kind\":\"int8\"}},{\"name\":\"path\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]}},{\"name\":\"pkg\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]}},{\"name\":\"prior\",\"type\":{\"kind\":\"int8\"}}],\"key\":{\"attributes\":[\"pkg\",\"path\",\"part\"],\"kind\":\"declared\"},\"kind\":\"derived\"},\"name\":\"PriorPart\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"

-- Negative 3: genuinely unbound GroupBy with no predicates at all -> must still fail GZ0307 on Gp.Part.
negUnboundDesc : String
negUnboundDesc = "{\"description\":{\"root\":\"Gp\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[{\"connections\":4,\"name\":\"app\",\"principals\":[\"reader\"],\"slaMillis\":1000}],\"name\":\"Gp\",\"policies\":[{\"principal\":\"reader\",\"relation\":\"Part\",\"rows\":{\"kind\":\"all\"}}],\"principals\":[{\"claims\":[],\"hiddenReads\":[],\"name\":\"reader\",\"opens\":[],\"reads\":[\"allPriorParts\"],\"releases\":[],\"requests\":[],\"scopes\":[],\"updates\":[]}],\"psqlLogins\":[],\"publications\":[],\"queries\":[{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"bind\":[],\"kind\":\"query\",\"name\":\"partPlaces\",\"rows\":[]}},{\"bindings\":[{\"attribute\":\"path\",\"value\":{\"atom\":0,\"attribute\":\"path\",\"kind\":\"attribute\"}},{\"attribute\":\"pkg\",\"value\":{\"atom\":0,\"attribute\":\"pkg\",\"kind\":\"attribute\"}}],\"source\":{\"bind\":[],\"kind\":\"query\",\"name\":\"partPlaces\",\"rows\":[]}}],\"projection\":[{\"head\":{\"arg\":{\"atom\":1,\"attribute\":\"start\",\"kind\":\"attribute\"},\"fn\":\"max\",\"kind\":\"aggregate\"},\"name\":\"prior\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"path\",\"kind\":\"attribute\"}},\"name\":\"path\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"pkg\",\"kind\":\"attribute\"}},\"name\":\"pkg\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"start\",\"kind\":\"attribute\"}},\"name\":\"part\"}],\"selection\":[{\"kind\":\"compare\",\"left\":{\"atom\":1,\"attribute\":\"start\",\"kind\":\"attribute\"},\"op\":\"lt\",\"right\":{\"atom\":0,\"attribute\":\"start\",\"kind\":\"attribute\"}}]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"priorParts\",\"params\":[],\"premise\":{\"kind\":\"none\"},\"scans\":[]},{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Part\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"path\",\"kind\":\"attribute\"}},\"name\":\"path\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"pkg\",\"kind\":\"attribute\"}},\"name\":\"pkg\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"start\",\"kind\":\"attribute\"}},\"name\":\"start\"}],\"selection\":[]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"partPlaces\",\"params\":[],\"premise\":{\"kind\":\"none\"},\"scans\":[]},{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"PriorPart\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"part\",\"kind\":\"attribute\"}},\"name\":\"part\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"prior\",\"kind\":\"attribute\"}},\"name\":\"prior\"}],\"selection\":[]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"allPriorParts\",\"params\":[],\"premise\":{\"kind\":\"none\"},\"scans\":[]}],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"path\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"pkg\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Session\"},{\"definition\":{\"attributes\":[{\"name\":\"path\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"pkg\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"scope\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"start\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"pkg\",\"path\",\"start\",\"scope\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Member\"},{\"definition\":{\"attributes\":[{\"name\":\"path\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"pkg\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"scope\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"start\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"pkg\",\"path\",\"start\",\"scope\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Section\"},{\"definition\":{\"attributes\":[{\"name\":\"path\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"pkg\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"start\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"pkg\",\"path\",\"start\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Part\"},{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"bind\":[],\"kind\":\"query\",\"name\":\"priorParts\",\"rows\":[]}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"part\",\"kind\":\"attribute\"}},\"name\":\"part\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"path\",\"kind\":\"attribute\"}},\"name\":\"path\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"pkg\",\"kind\":\"attribute\"}},\"name\":\"pkg\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"prior\",\"kind\":\"attribute\"}},\"name\":\"prior\"}],\"selection\":[]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"part\",\"type\":{\"kind\":\"int8\"}},{\"name\":\"path\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]}},{\"name\":\"pkg\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]}},{\"name\":\"prior\",\"type\":{\"kind\":\"int8\"}}],\"key\":{\"attributes\":[\"pkg\",\"path\",\"part\"],\"kind\":\"declared\"},\"kind\":\"derived\"},\"name\":\"PriorPart\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"

-- Fenced existence tests over 0-column truth-heading inner sides (`testedThrough`'s `mkSetLet` + `innerOf` over
-- aggregating queries, ordered `take(1)` queries, union-under-GroupBy queries, direct antijoin/semijoin and under a
-- disjunction splitting across arms so `FencedTest.planAt` replans): reproduces Metis's `finalParts`
-- (`antijoin(priorParts)`), `attemptsInForce` (`antijoin(nearestAttempts)`), and `inForceOr` (`antijoin(nearestSettings)`).
fencedEmptyHeadingDesc : String
fencedEmptyHeadingDesc = "{\"description\":{\"root\":\"Gp\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[{\"connections\":4,\"name\":\"app\",\"principals\":[\"reader\"],\"slaMillis\":1000}],\"name\":\"Gp\",\"policies\":[{\"principal\":\"reader\",\"relation\":\"Member\",\"rows\":{\"kind\":\"all\"}},{\"principal\":\"reader\",\"relation\":\"Part\",\"rows\":{\"kind\":\"all\"}},{\"principal\":\"reader\",\"relation\":\"Section\",\"rows\":{\"kind\":\"all\"}},{\"principal\":\"reader\",\"relation\":\"Session\",\"rows\":{\"kind\":\"all\"}}],\"principals\":[{\"claims\":[],\"hiddenReads\":[],\"name\":\"reader\",\"opens\":[],\"reads\":[\"finalOrZeroDirect\",\"finalPartDirect\",\"hasPriorDirect\",\"nonNearestScope\",\"notLatestPart\"],\"releases\":[],\"requests\":[],\"scopes\":[],\"updates\":[]}],\"psqlLogins\":[],\"publications\":[],\"queries\":[{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"bind\":[],\"kind\":\"query\",\"name\":\"partPlaces\",\"rows\":[]}},{\"bindings\":[{\"attribute\":\"path\",\"value\":{\"atom\":0,\"attribute\":\"path\",\"kind\":\"attribute\"}},{\"attribute\":\"pkg\",\"value\":{\"atom\":0,\"attribute\":\"pkg\",\"kind\":\"attribute\"}}],\"source\":{\"bind\":[],\"kind\":\"query\",\"name\":\"partPlaces\",\"rows\":[]}}],\"projection\":[{\"head\":{\"arg\":{\"atom\":1,\"attribute\":\"start\",\"kind\":\"attribute\"},\"fn\":\"max\",\"kind\":\"aggregate\"},\"name\":\"prior\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"path\",\"kind\":\"attribute\"}},\"name\":\"path\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"pkg\",\"kind\":\"attribute\"}},\"name\":\"pkg\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"start\",\"kind\":\"attribute\"}},\"name\":\"part\"}],\"selection\":[{\"kind\":\"compare\",\"left\":{\"atom\":1,\"attribute\":\"start\",\"kind\":\"attribute\"},\"op\":\"lt\",\"right\":{\"atom\":0,\"attribute\":\"start\",\"kind\":\"attribute\"}}]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"priorParts\",\"params\":[],\"premise\":{\"kind\":\"none\"},\"scans\":[]},{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"bind\":[],\"kind\":\"query\",\"name\":\"refScopes\",\"rows\":[]}}],\"projection\":[{\"head\":{\"arg\":{\"atom\":0,\"attribute\":\"scope\",\"kind\":\"attribute\"},\"fn\":\"max\",\"kind\":\"aggregate\"},\"name\":\"scope\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"path\",\"kind\":\"attribute\"}},\"name\":\"path\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"pkg\",\"kind\":\"attribute\"}},\"name\":\"pkg\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"start\",\"kind\":\"attribute\"}},\"name\":\"start\"}],\"selection\":[]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"nearestScope\",\"params\":[],\"premise\":{\"kind\":\"none\"},\"scans\":[]},{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Member\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"path\",\"kind\":\"attribute\"}},\"name\":\"path\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"pkg\",\"kind\":\"attribute\"}},\"name\":\"pkg\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"scope\",\"kind\":\"attribute\"}},\"name\":\"scope\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"start\",\"kind\":\"attribute\"}},\"name\":\"start\"}],\"selection\":[]},{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Section\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"path\",\"kind\":\"attribute\"}},\"name\":\"path\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"pkg\",\"kind\":\"attribute\"}},\"name\":\"pkg\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"scope\",\"kind\":\"attribute\"}},\"name\":\"scope\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"start\",\"kind\":\"attribute\"}},\"name\":\"start\"}],\"selection\":[]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"refScopes\",\"params\":[],\"premise\":{\"kind\":\"none\"},\"scans\":[]},{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Part\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"path\",\"kind\":\"attribute\"}},\"name\":\"path\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"pkg\",\"kind\":\"attribute\"}},\"name\":\"pkg\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"start\",\"kind\":\"attribute\"}},\"name\":\"start\"}],\"selection\":[]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"partPlaces\",\"params\":[],\"premise\":{\"kind\":\"none\"},\"scans\":[]},{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"id\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Session\"}},{\"bindings\":[{\"attribute\":\"path\",\"value\":{\"atom\":0,\"attribute\":\"path\",\"kind\":\"attribute\"}},{\"attribute\":\"pkg\",\"value\":{\"atom\":0,\"attribute\":\"pkg\",\"kind\":\"attribute\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Member\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":1,\"attribute\":\"scope\",\"kind\":\"attribute\"}},\"name\":\"scope\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":1,\"attribute\":\"start\",\"kind\":\"attribute\"}},\"name\":\"start\"}],\"selection\":[{\"bindings\":[{\"attribute\":\"path\",\"value\":{\"atom\":0,\"attribute\":\"path\",\"kind\":\"attribute\"}},{\"attribute\":\"pkg\",\"value\":{\"atom\":0,\"attribute\":\"pkg\",\"kind\":\"attribute\"}},{\"attribute\":\"scope\",\"value\":{\"atom\":1,\"attribute\":\"scope\",\"kind\":\"attribute\"}},{\"attribute\":\"start\",\"value\":{\"atom\":1,\"attribute\":\"start\",\"kind\":\"attribute\"}}],\"kind\":\"antijoin\",\"source\":{\"bind\":[],\"kind\":\"query\",\"name\":\"nearestScope\",\"rows\":[]}}]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"nonNearestScope\",\"params\":[{\"name\":\"id\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"int8\"}}}],\"premise\":{\"kind\":\"none\"},\"scans\":[]},{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"id\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Session\"}},{\"bindings\":[{\"attribute\":\"path\",\"value\":{\"atom\":0,\"attribute\":\"path\",\"kind\":\"attribute\"}},{\"attribute\":\"pkg\",\"value\":{\"atom\":0,\"attribute\":\"pkg\",\"kind\":\"attribute\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Part\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":1,\"attribute\":\"start\",\"kind\":\"attribute\"}},\"name\":\"part\"}],\"selection\":[{\"args\":[{\"bindings\":[{\"attribute\":\"path\",\"value\":{\"atom\":0,\"attribute\":\"path\",\"kind\":\"attribute\"}},{\"attribute\":\"pkg\",\"value\":{\"atom\":0,\"attribute\":\"pkg\",\"kind\":\"attribute\"}},{\"attribute\":\"prior\",\"value\":{\"atom\":1,\"attribute\":\"start\",\"kind\":\"attribute\"}}],\"kind\":\"antijoin\",\"source\":{\"bind\":[],\"kind\":\"query\",\"name\":\"priorParts\",\"rows\":[]}},{\"kind\":\"compare\",\"left\":{\"atom\":1,\"attribute\":\"start\",\"kind\":\"attribute\"},\"op\":\"eq\",\"right\":{\"kind\":\"literal\",\"value\":{\"integer\":\"0\",\"kind\":\"integer\"}}}],\"kind\":\"or\"}]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"finalOrZeroDirect\",\"params\":[{\"name\":\"id\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"int8\"}}}],\"premise\":{\"kind\":\"none\"},\"scans\":[]},{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"id\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Session\"}},{\"bindings\":[{\"attribute\":\"path\",\"value\":{\"atom\":0,\"attribute\":\"path\",\"kind\":\"attribute\"}},{\"attribute\":\"pkg\",\"value\":{\"atom\":0,\"attribute\":\"pkg\",\"kind\":\"attribute\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Part\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":1,\"attribute\":\"start\",\"kind\":\"attribute\"}},\"name\":\"part\"}],\"selection\":[{\"bindings\":[{\"attribute\":\"path\",\"value\":{\"atom\":0,\"attribute\":\"path\",\"kind\":\"attribute\"}},{\"attribute\":\"pkg\",\"value\":{\"atom\":0,\"attribute\":\"pkg\",\"kind\":\"attribute\"}},{\"attribute\":\"prior\",\"value\":{\"atom\":1,\"attribute\":\"start\",\"kind\":\"attribute\"}}],\"kind\":\"antijoin\",\"source\":{\"bind\":[],\"kind\":\"query\",\"name\":\"priorParts\",\"rows\":[]}}]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"finalPartDirect\",\"params\":[{\"name\":\"id\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"int8\"}}}],\"premise\":{\"kind\":\"none\"},\"scans\":[]},{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"id\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Session\"}},{\"bindings\":[{\"attribute\":\"path\",\"value\":{\"atom\":0,\"attribute\":\"path\",\"kind\":\"attribute\"}},{\"attribute\":\"pkg\",\"value\":{\"atom\":0,\"attribute\":\"pkg\",\"kind\":\"attribute\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Part\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":1,\"attribute\":\"start\",\"kind\":\"attribute\"}},\"name\":\"part\"}],\"selection\":[{\"bindings\":[{\"attribute\":\"path\",\"value\":{\"atom\":0,\"attribute\":\"path\",\"kind\":\"attribute\"}},{\"attribute\":\"pkg\",\"value\":{\"atom\":0,\"attribute\":\"pkg\",\"kind\":\"attribute\"}},{\"attribute\":\"prior\",\"value\":{\"atom\":1,\"attribute\":\"start\",\"kind\":\"attribute\"}}],\"kind\":\"semijoin\",\"source\":{\"bind\":[],\"kind\":\"query\",\"name\":\"priorParts\",\"rows\":[]}}]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"hasPriorDirect\",\"params\":[{\"name\":\"id\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"int8\"}}}],\"premise\":{\"kind\":\"none\"},\"scans\":[]},{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"path\",\"value\":{\"kind\":\"param\",\"name\":\"path\"}},{\"attribute\":\"pkg\",\"value\":{\"kind\":\"param\",\"name\":\"pkg\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Part\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"start\",\"kind\":\"attribute\"}},\"name\":\"part\"}],\"selection\":[{\"bindings\":[{\"attribute\":\"start\",\"value\":{\"atom\":0,\"attribute\":\"start\",\"kind\":\"attribute\"}}],\"kind\":\"antijoin\",\"source\":{\"bind\":[{\"name\":\"pPath\",\"value\":{\"kind\":\"param\",\"name\":\"path\"}},{\"name\":\"pPkg\",\"value\":{\"kind\":\"param\",\"name\":\"pkg\"}}],\"kind\":\"query\",\"name\":\"latestPart\",\"rows\":[]}}]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"notLatestPart\",\"params\":[{\"name\":\"path\",\"type\":{\"kind\":\"scalar\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]}}},{\"name\":\"pkg\",\"type\":{\"kind\":\"scalar\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]}}}],\"premise\":{\"kind\":\"none\"},\"scans\":[]},{\"body\":{\"count\":{\"count\":1,\"kind\":\"literal\"},\"input\":{\"by\":[{\"attribute\":\"start\",\"direction\":\"desc\"}],\"input\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"path\",\"value\":{\"kind\":\"param\",\"name\":\"pPath\"}},{\"attribute\":\"pkg\",\"value\":{\"kind\":\"param\",\"name\":\"pPkg\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Part\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"start\",\"kind\":\"attribute\"}},\"name\":\"start\"}],\"selection\":[]}],\"kind\":\"rules\"},\"kind\":\"order\"},\"kind\":\"take\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"latestPart\",\"params\":[{\"name\":\"pPath\",\"type\":{\"kind\":\"scalar\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]}}},{\"name\":\"pPkg\",\"type\":{\"kind\":\"scalar\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]}}}],\"premise\":{\"kind\":\"none\"},\"scans\":[]}],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"path\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"pkg\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Session\"},{\"definition\":{\"attributes\":[{\"name\":\"path\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"pkg\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"scope\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"start\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"pkg\",\"path\",\"start\",\"scope\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Member\"},{\"definition\":{\"attributes\":[{\"name\":\"path\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"pkg\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"scope\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"start\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"pkg\",\"path\",\"start\",\"scope\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Section\"},{\"definition\":{\"attributes\":[{\"name\":\"path\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"pkg\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"start\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"pkg\",\"path\",\"start\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Part\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"

checkFencedEmptyHeading : (0 pg : Pg19Assumed) -> List String
checkFencedEmptyHeading pg = case decodeInputBytes (bytesFromUtf8 fencedEmptyHeadingDesc) of
  NotDecoded u => ["fencedEmptyHeadingDesc failed to decode: " ++ u.message]
  Decoded i => case planReadsOf pg i.description of
    Refused (MkNonEmpty r rs) => "fencedEmptyHeadingDesc refused" :: map (\x => refusalCode x ++ " " ++ renderDoc (refusalMessage x)) (r :: rs)
    Internal ice => ["fencedEmptyHeadingDesc internal: " ++ renderDoc (iceDoc ice)]
    Done rs =>
      checkOne rs "finalPartDirect" ["NOT EXISTS", "LATERAL (", "SELECT 1 AS c__0", "GROUP BY", "Part__pkey"]
      ++ checkOne rs "hasPriorDirect" ["EXISTS", "LATERAL (", "SELECT 1 AS c__0", "GROUP BY", "Part__pkey"]
      ++ checkOne rs "notLatestPart" ["NOT EXISTS", "LATERAL (", "SELECT 1 AS c__0", "LIMIT", "Part__pkey"]
      ++ checkOne rs "finalOrZeroDirect" ["NOT EXISTS", "EXISTS", "UNION ALL", "LATERAL (", "SELECT 1 AS c__0", "GROUP BY", "Part__pkey"]
      ++ checkOne rs "nonNearestScope" ["NOT EXISTS", "LATERAL (", "SELECT 1 AS c__0", "GROUP BY", "Member__pkey", "Section__pkey"]
  where
    checkOne : List ReadSql -> String -> List String -> List String
    checkOne rs qn tokens = case filter (\r => r.rName == qn) rs of
      [rd] =>
        let combined = rd.rSql ++ "\n" ++ rd.rAdvice in
        (if isInfixOf "SEQ_SCAN(" rd.rAdvice then [qn ++ " advises SEQ_SCAN: " ++ rd.rAdvice] else [])
        ++ concatMap (\tok => if isInfixOf tok combined then [] else [qn ++ " missing `" ++ tok ++ "` in:\n" ++ combined]) tokens
      other => [qn ++ " planned " ++ show (length other) ++ " times, expected 1"]

-- Positive G-3: dead FacetUnion arms and inlined disjunction over a union with a dead arm:
--   1. unlimitedParts(id): 2-arm FacetUnion (live Part arm + 1 = 0 dead DefaultPart arm) -> standalone SELECT, no UNION, no DefaultPart
--   2. orderedUnlimitedParts(id): ordered 2-arm FacetUnion (live Part arm + 1 = 0 dead DefaultPart arm) -> standalone ORDER BY, no UNION, no DefaultPart
--   3. sessionHasUnlimited(id): Session semijoin attemptsInForce(maxAttempts = 0) -> inlined disjunction over union with dead arm (1 = 0), drops dead arm cleanly
deadArmPositiveDesc : String
deadArmPositiveDesc = "{\"description\":{\"root\":\"Gp\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[{\"connections\":4,\"name\":\"app\",\"principals\":[\"reader\"],\"slaMillis\":1000}],\"name\":\"Gp\",\"policies\":[{\"principal\":\"reader\",\"relation\":\"DefaultPart\",\"rows\":{\"kind\":\"all\"}},{\"principal\":\"reader\",\"relation\":\"Part\",\"rows\":{\"kind\":\"all\"}},{\"principal\":\"reader\",\"relation\":\"Session\",\"rows\":{\"kind\":\"all\"}}],\"principals\":[{\"claims\":[],\"hiddenReads\":[],\"name\":\"reader\",\"opens\":[],\"reads\":[\"orderedUnlimitedParts\",\"sessionHasUnlimited\",\"unlimitedParts\"],\"releases\":[],\"requests\":[],\"scopes\":[],\"updates\":[]}],\"psqlLogins\":[],\"publications\":[],\"queries\":[{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"DefaultPart\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"path\",\"kind\":\"attribute\"}},\"name\":\"path\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"pkg\",\"kind\":\"attribute\"}},\"name\":\"pkg\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"start\",\"kind\":\"attribute\"}},\"name\":\"start\"},{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"literal\",\"value\":{\"integer\":\"1\",\"kind\":\"integer\"}}},\"name\":\"maxAttempts\"}],\"selection\":[]},{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Part\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"maxAttempts\",\"kind\":\"attribute\"}},\"name\":\"maxAttempts\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"path\",\"kind\":\"attribute\"}},\"name\":\"path\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"pkg\",\"kind\":\"attribute\"}},\"name\":\"pkg\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"start\",\"kind\":\"attribute\"}},\"name\":\"start\"}],\"selection\":[]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"attemptsInForce\",\"params\":[],\"premise\":{\"kind\":\"none\"},\"scans\":[]},{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"id\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Session\"}},{\"bindings\":[{\"attribute\":\"maxAttempts\",\"value\":{\"kind\":\"literal\",\"value\":{\"integer\":\"0\",\"kind\":\"integer\"}}},{\"attribute\":\"path\",\"value\":{\"atom\":0,\"attribute\":\"path\",\"kind\":\"attribute\"}},{\"attribute\":\"pkg\",\"value\":{\"atom\":0,\"attribute\":\"pkg\",\"kind\":\"attribute\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Part\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":1,\"attribute\":\"start\",\"kind\":\"attribute\"}},\"name\":\"start\"}],\"selection\":[]},{\"atoms\":[{\"bindings\":[{\"attribute\":\"id\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Session\"}},{\"bindings\":[{\"attribute\":\"path\",\"value\":{\"atom\":0,\"attribute\":\"path\",\"kind\":\"attribute\"}},{\"attribute\":\"pkg\",\"value\":{\"atom\":0,\"attribute\":\"pkg\",\"kind\":\"attribute\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"DefaultPart\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":1,\"attribute\":\"start\",\"kind\":\"attribute\"}},\"name\":\"start\"}],\"selection\":[{\"kind\":\"compare\",\"left\":{\"kind\":\"literal\",\"value\":{\"integer\":\"1\",\"kind\":\"integer\"}},\"op\":\"eq\",\"right\":{\"kind\":\"literal\",\"value\":{\"integer\":\"0\",\"kind\":\"integer\"}}}]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"unlimitedParts\",\"params\":[{\"name\":\"id\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"int8\"}}}],\"premise\":{\"kind\":\"none\"},\"scans\":[]},{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"id\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Session\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}},\"name\":\"id\"}],\"selection\":[{\"bindings\":[{\"attribute\":\"maxAttempts\",\"value\":{\"kind\":\"literal\",\"value\":{\"integer\":\"0\",\"kind\":\"integer\"}}},{\"attribute\":\"path\",\"value\":{\"atom\":0,\"attribute\":\"path\",\"kind\":\"attribute\"}},{\"attribute\":\"pkg\",\"value\":{\"atom\":0,\"attribute\":\"pkg\",\"kind\":\"attribute\"}}],\"kind\":\"semijoin\",\"source\":{\"bind\":[],\"kind\":\"query\",\"name\":\"attemptsInForce\",\"rows\":[]}}]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"sessionHasUnlimited\",\"params\":[{\"name\":\"id\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"int8\"}}}],\"premise\":{\"kind\":\"none\"},\"scans\":[]},{\"body\":{\"by\":[{\"attribute\":\"start\",\"direction\":\"asc\"}],\"input\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"id\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Session\"}},{\"bindings\":[{\"attribute\":\"maxAttempts\",\"value\":{\"kind\":\"literal\",\"value\":{\"integer\":\"0\",\"kind\":\"integer\"}}},{\"attribute\":\"path\",\"value\":{\"atom\":0,\"attribute\":\"path\",\"kind\":\"attribute\"}},{\"attribute\":\"pkg\",\"value\":{\"atom\":0,\"attribute\":\"pkg\",\"kind\":\"attribute\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Part\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":1,\"attribute\":\"start\",\"kind\":\"attribute\"}},\"name\":\"start\"}],\"selection\":[]},{\"atoms\":[{\"bindings\":[{\"attribute\":\"id\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Session\"}},{\"bindings\":[{\"attribute\":\"path\",\"value\":{\"atom\":0,\"attribute\":\"path\",\"kind\":\"attribute\"}},{\"attribute\":\"pkg\",\"value\":{\"atom\":0,\"attribute\":\"pkg\",\"kind\":\"attribute\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"DefaultPart\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":1,\"attribute\":\"start\",\"kind\":\"attribute\"}},\"name\":\"start\"}],\"selection\":[{\"kind\":\"compare\",\"left\":{\"kind\":\"literal\",\"value\":{\"integer\":\"1\",\"kind\":\"integer\"}},\"op\":\"eq\",\"right\":{\"kind\":\"literal\",\"value\":{\"integer\":\"0\",\"kind\":\"integer\"}}}]}],\"kind\":\"rules\"},\"kind\":\"order\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"orderedUnlimitedParts\",\"params\":[{\"name\":\"id\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"int8\"}}}],\"premise\":{\"kind\":\"none\"},\"scans\":[]}],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"path\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"pkg\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Session\"},{\"definition\":{\"attributes\":[{\"name\":\"maxAttempts\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"path\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"pkg\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"start\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"pkg\",\"path\",\"start\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Part\"},{\"definition\":{\"attributes\":[{\"name\":\"path\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"pkg\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"start\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"pkg\",\"path\",\"start\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"DefaultPart\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"

-- Negative G-3: all arms of FacetUnion unsatisfiable (1 = 0) -> must fail closed with GZ0090 (RegionUnclosed).
negAllDeadDesc : String
negAllDeadDesc = "{\"description\":{\"root\":\"Gp\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[{\"connections\":4,\"name\":\"app\",\"principals\":[\"reader\"],\"slaMillis\":1000}],\"name\":\"Gp\",\"policies\":[{\"principal\":\"reader\",\"relation\":\"DefaultPart\",\"rows\":{\"kind\":\"all\"}},{\"principal\":\"reader\",\"relation\":\"Part\",\"rows\":{\"kind\":\"all\"}},{\"principal\":\"reader\",\"relation\":\"Session\",\"rows\":{\"kind\":\"all\"}}],\"principals\":[{\"claims\":[],\"hiddenReads\":[],\"name\":\"reader\",\"opens\":[],\"reads\":[\"allDeadParts\"],\"releases\":[],\"requests\":[],\"scopes\":[],\"updates\":[]}],\"psqlLogins\":[],\"publications\":[],\"queries\":[{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"id\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Session\"}},{\"bindings\":[{\"attribute\":\"path\",\"value\":{\"atom\":0,\"attribute\":\"path\",\"kind\":\"attribute\"}},{\"attribute\":\"pkg\",\"value\":{\"atom\":0,\"attribute\":\"pkg\",\"kind\":\"attribute\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"DefaultPart\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":1,\"attribute\":\"start\",\"kind\":\"attribute\"}},\"name\":\"start\"}],\"selection\":[{\"kind\":\"compare\",\"left\":{\"kind\":\"literal\",\"value\":{\"integer\":\"1\",\"kind\":\"integer\"}},\"op\":\"eq\",\"right\":{\"kind\":\"literal\",\"value\":{\"integer\":\"0\",\"kind\":\"integer\"}}}]},{\"atoms\":[{\"bindings\":[{\"attribute\":\"id\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Session\"}},{\"bindings\":[{\"attribute\":\"path\",\"value\":{\"atom\":0,\"attribute\":\"path\",\"kind\":\"attribute\"}},{\"attribute\":\"pkg\",\"value\":{\"atom\":0,\"attribute\":\"pkg\",\"kind\":\"attribute\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Part\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":1,\"attribute\":\"start\",\"kind\":\"attribute\"}},\"name\":\"start\"}],\"selection\":[{\"kind\":\"compare\",\"left\":{\"kind\":\"literal\",\"value\":{\"integer\":\"1\",\"kind\":\"integer\"}},\"op\":\"eq\",\"right\":{\"kind\":\"literal\",\"value\":{\"integer\":\"0\",\"kind\":\"integer\"}}}]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"allDeadParts\",\"params\":[{\"name\":\"id\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"int8\"}}}],\"premise\":{\"kind\":\"none\"},\"scans\":[]}],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"path\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"pkg\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Session\"},{\"definition\":{\"attributes\":[{\"name\":\"maxAttempts\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"path\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"pkg\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"start\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"pkg\",\"path\",\"start\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Part\"},{\"definition\":{\"attributes\":[{\"name\":\"path\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"pkg\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"start\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"pkg\",\"path\",\"start\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"DefaultPart\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"

-- Nested children reading enclosing `cenv` rows (G-2):
--   1. `sessionSummary.status` (FacetUnion): each arm reads a 2-arm derived relation (`PartLabel`) and tests a
--      multi-atom query with a nested antijoin (`endedFinal`) correlated solely to `cenv` -> deduplicated once inside
--      `LATERAL (WITH ...)`;
--   2. `sessionSummary.times`: joins `Part` (`start <> cap`) against a `cenv`-only aggregating query (`maxCap` over
--      `rawCaps`, pushed into a `cenv`-only `DJoin DInner` -> `UncorrelatedSide` `MaterializedCte` via `False :: rm`)
--      under `cenv`-only `antijoin(stretched)`, placing the bare `MaterializedCte` on the inner side of a nested loop
--      and exercising `isMaterializedCteScan` (must NOT advise `NESTED_LOOP_MATERIALIZE` over `MaterializedCte`);
--   3. `sessionSummary.guarded`: `or(antijoin(stretched), start = 0)` with `take(10)`, exercising `closedBelow` at
--      depth 2 (`Drop (Drop ThinId)`) inside a nested `LATERAL` child.
localSharedNestedDesc : String
localSharedNestedDesc = "{\"description\":{\"root\":\"Gp\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[{\"connections\":4,\"name\":\"app\",\"principals\":[\"reader\"],\"slaMillis\":1000}],\"name\":\"Gp\",\"policies\":[{\"principal\":\"reader\",\"relation\":\"Part\",\"rows\":{\"kind\":\"all\"}},{\"principal\":\"reader\",\"relation\":\"PartEnd\",\"rows\":{\"kind\":\"all\"}},{\"principal\":\"reader\",\"relation\":\"PartLimit\",\"rows\":{\"kind\":\"all\"}},{\"principal\":\"reader\",\"relation\":\"PartNote\",\"rows\":{\"kind\":\"all\"}},{\"principal\":\"reader\",\"relation\":\"Session\",\"rows\":{\"kind\":\"all\"}},{\"principal\":\"reader\",\"relation\":\"Stretch\",\"rows\":{\"kind\":\"all\"}}],\"principals\":[{\"claims\":[],\"hiddenReads\":[],\"name\":\"reader\",\"opens\":[],\"reads\":[\"sessionSummary\"],\"releases\":[],\"requests\":[],\"scopes\":[],\"updates\":[]}],\"psqlLogins\":[],\"publications\":[],\"queries\":[{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"bind\":[],\"kind\":\"query\",\"name\":\"rawCaps\",\"rows\":[]}}],\"projection\":[{\"head\":{\"arg\":{\"atom\":0,\"attribute\":\"cap\",\"kind\":\"attribute\"},\"fn\":\"max\",\"kind\":\"aggregate\"},\"name\":\"cap\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"path\",\"kind\":\"attribute\"}},\"name\":\"path\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"pkg\",\"kind\":\"attribute\"}},\"name\":\"pkg\"}],\"selection\":[]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"maxCap\",\"params\":[],\"premise\":{\"kind\":\"none\"},\"scans\":[]},{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Part\"}},{\"bindings\":[{\"attribute\":\"path\",\"value\":{\"atom\":0,\"attribute\":\"path\",\"kind\":\"attribute\"}},{\"attribute\":\"pkg\",\"value\":{\"atom\":0,\"attribute\":\"pkg\",\"kind\":\"attribute\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Part\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"path\",\"kind\":\"attribute\"}},\"name\":\"path\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"pkg\",\"kind\":\"attribute\"}},\"name\":\"pkg\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"start\",\"kind\":\"attribute\"}},\"name\":\"start\"}],\"selection\":[{\"kind\":\"compare\",\"left\":{\"atom\":0,\"attribute\":\"start\",\"kind\":\"attribute\"},\"op\":\"lt\",\"right\":{\"atom\":1,\"attribute\":\"start\",\"kind\":\"attribute\"}}]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"laterPart\",\"params\":[],\"premise\":{\"kind\":\"none\"},\"scans\":[]},{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"PartLimit\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"cap\",\"kind\":\"attribute\"}},\"name\":\"cap\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"path\",\"kind\":\"attribute\"}},\"name\":\"path\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"pkg\",\"kind\":\"attribute\"}},\"name\":\"pkg\"}],\"selection\":[]},{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"PartNote\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"path\",\"kind\":\"attribute\"}},\"name\":\"path\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"pkg\",\"kind\":\"attribute\"}},\"name\":\"pkg\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"start\",\"kind\":\"attribute\"}},\"name\":\"cap\"}],\"selection\":[]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"rawCaps\",\"params\":[],\"premise\":{\"kind\":\"none\"},\"scans\":[]},{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Session\"}},{\"bindings\":[{\"attribute\":\"id\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Stretch\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}],\"selection\":[]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"stretched\",\"params\":[],\"premise\":{\"kind\":\"none\"},\"scans\":[]},{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Session\"}},{\"bindings\":[{\"attribute\":\"path\",\"value\":{\"atom\":0,\"attribute\":\"path\",\"kind\":\"attribute\"}},{\"attribute\":\"pkg\",\"value\":{\"atom\":0,\"attribute\":\"pkg\",\"kind\":\"attribute\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Part\"}},{\"bindings\":[{\"attribute\":\"id\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},{\"attribute\":\"part\",\"value\":{\"atom\":1,\"attribute\":\"start\",\"kind\":\"attribute\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"PartEnd\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"id\",\"kind\":\"attribute\"}},\"name\":\"id\"}],\"selection\":[{\"bindings\":[{\"attribute\":\"path\",\"value\":{\"atom\":1,\"attribute\":\"path\",\"kind\":\"attribute\"}},{\"attribute\":\"pkg\",\"value\":{\"atom\":1,\"attribute\":\"pkg\",\"kind\":\"attribute\"}},{\"attribute\":\"start\",\"value\":{\"atom\":1,\"attribute\":\"start\",\"kind\":\"attribute\"}}],\"kind\":\"antijoin\",\"source\":{\"bind\":[],\"kind\":\"query\",\"name\":\"laterPart\",\"rows\":[]}}]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"endedFinal\",\"params\":[],\"premise\":{\"kind\":\"none\"},\"scans\":[]},{\"body\":{\"cardinality\":\"many\",\"child\":{\"count\":{\"count\":10,\"kind\":\"literal\"},\"input\":{\"by\":[{\"attribute\":\"start\",\"direction\":\"asc\"}],\"input\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"path\",\"value\":{\"attribute\":\"path\",\"kind\":\"outer\"}},{\"attribute\":\"pkg\",\"value\":{\"attribute\":\"pkg\",\"kind\":\"outer\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Part\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"start\",\"kind\":\"attribute\"}},\"name\":\"start\"}],\"selection\":[{\"args\":[{\"bindings\":[{\"attribute\":\"id\",\"value\":{\"attribute\":\"id\",\"kind\":\"outer\"}}],\"kind\":\"antijoin\",\"source\":{\"bind\":[],\"kind\":\"query\",\"name\":\"stretched\",\"rows\":[]}},{\"kind\":\"compare\",\"left\":{\"atom\":0,\"attribute\":\"start\",\"kind\":\"attribute\"},\"op\":\"eq\",\"right\":{\"kind\":\"literal\",\"value\":{\"integer\":\"0\",\"kind\":\"integer\"}}}],\"kind\":\"or\"}]}],\"kind\":\"rules\"},\"kind\":\"order\"},\"kind\":\"take\"},\"input\":{\"cardinality\":\"many\",\"child\":{\"count\":{\"count\":10,\"kind\":\"literal\"},\"input\":{\"by\":[{\"attribute\":\"start\",\"direction\":\"asc\"},{\"attribute\":\"cap\",\"direction\":\"asc\"}],\"input\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"path\",\"value\":{\"attribute\":\"path\",\"kind\":\"outer\"}},{\"attribute\":\"pkg\",\"value\":{\"attribute\":\"pkg\",\"kind\":\"outer\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Part\"}},{\"bindings\":[{\"attribute\":\"path\",\"value\":{\"attribute\":\"path\",\"kind\":\"outer\"}},{\"attribute\":\"pkg\",\"value\":{\"attribute\":\"pkg\",\"kind\":\"outer\"}}],\"source\":{\"bind\":[],\"kind\":\"query\",\"name\":\"maxCap\",\"rows\":[]}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"start\",\"kind\":\"attribute\"}},\"name\":\"start\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":1,\"attribute\":\"cap\",\"kind\":\"attribute\"}},\"name\":\"cap\"}],\"selection\":[{\"bindings\":[{\"attribute\":\"id\",\"value\":{\"attribute\":\"id\",\"kind\":\"outer\"}}],\"kind\":\"antijoin\",\"source\":{\"bind\":[],\"kind\":\"query\",\"name\":\"stretched\",\"rows\":[]}},{\"kind\":\"compare\",\"left\":{\"atom\":0,\"attribute\":\"start\",\"kind\":\"attribute\"},\"op\":\"ne\",\"right\":{\"atom\":1,\"attribute\":\"cap\",\"kind\":\"attribute\"}}]}],\"kind\":\"rules\"},\"kind\":\"order\"},\"kind\":\"take\"},\"input\":{\"cardinality\":\"many\",\"child\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"path\",\"value\":{\"attribute\":\"path\",\"kind\":\"outer\"}},{\"attribute\":\"pkg\",\"value\":{\"attribute\":\"pkg\",\"kind\":\"outer\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"PartLabel\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"label\",\"kind\":\"attribute\"}},\"name\":\"label\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"start\",\"kind\":\"attribute\"}},\"name\":\"start\"},{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"literal\",\"value\":{\"boolean\":false,\"kind\":\"boolean\"}}},\"name\":\"ended\"}],\"selection\":[{\"bindings\":[{\"attribute\":\"id\",\"value\":{\"attribute\":\"id\",\"kind\":\"outer\"}}],\"kind\":\"antijoin\",\"source\":{\"bind\":[],\"kind\":\"query\",\"name\":\"endedFinal\",\"rows\":[]}}]},{\"atoms\":[{\"bindings\":[{\"attribute\":\"path\",\"value\":{\"attribute\":\"path\",\"kind\":\"outer\"}},{\"attribute\":\"pkg\",\"value\":{\"attribute\":\"pkg\",\"kind\":\"outer\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"PartLabel\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"label\",\"kind\":\"attribute\"}},\"name\":\"label\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"start\",\"kind\":\"attribute\"}},\"name\":\"start\"},{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"literal\",\"value\":{\"boolean\":true,\"kind\":\"boolean\"}}},\"name\":\"ended\"}],\"selection\":[{\"bindings\":[{\"attribute\":\"id\",\"value\":{\"attribute\":\"id\",\"kind\":\"outer\"}}],\"kind\":\"semijoin\",\"source\":{\"bind\":[],\"kind\":\"query\",\"name\":\"endedFinal\",\"rows\":[]}}]}],\"kind\":\"rules\"},\"input\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"id\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Session\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"path\",\"kind\":\"attribute\"}},\"name\":\"path\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"pkg\",\"kind\":\"attribute\"}},\"name\":\"pkg\"},{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"param\",\"name\":\"id\"}},\"name\":\"id\"}],\"selection\":[]}],\"kind\":\"rules\"},\"kind\":\"nest\",\"name\":\"status\"},\"kind\":\"nest\",\"name\":\"times\"},\"kind\":\"nest\",\"name\":\"guarded\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"sessionSummary\",\"params\":[{\"name\":\"id\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"int8\"}}}],\"premise\":{\"kind\":\"none\"},\"scans\":[]}],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"cap\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"path\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"pkg\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"pkg\",\"path\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"PartLimit\"},{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"note\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Stretch\"},{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"part\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\",\"part\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"PartEnd\"},{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"path\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"pkg\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Session\"},{\"definition\":{\"attributes\":[{\"name\":\"label\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"path\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"pkg\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"start\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"pkg\",\"path\",\"start\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"PartNote\"},{\"definition\":{\"attributes\":[{\"name\":\"path\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"pkg\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"start\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"pkg\",\"path\",\"start\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Part\"},{\"definition\":{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Part\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"path\",\"kind\":\"attribute\"}},\"name\":\"path\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"pkg\",\"kind\":\"attribute\"}},\"name\":\"pkg\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"start\",\"kind\":\"attribute\"}},\"name\":\"start\"},{\"head\":{\"kind\":\"term\",\"value\":{\"kind\":\"literal\",\"value\":{\"kind\":\"text\",\"text\":\"default\"}}},\"name\":\"label\"}],\"selection\":[{\"bindings\":[{\"attribute\":\"path\",\"value\":{\"atom\":0,\"attribute\":\"path\",\"kind\":\"attribute\"}},{\"attribute\":\"pkg\",\"value\":{\"atom\":0,\"attribute\":\"pkg\",\"kind\":\"attribute\"}},{\"attribute\":\"start\",\"value\":{\"atom\":0,\"attribute\":\"start\",\"kind\":\"attribute\"}}],\"kind\":\"antijoin\",\"source\":{\"kind\":\"relation\",\"name\":\"PartNote\"}}]},{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"PartNote\"}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"label\",\"kind\":\"attribute\"}},\"name\":\"label\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"path\",\"kind\":\"attribute\"}},\"name\":\"path\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"pkg\",\"kind\":\"attribute\"}},\"name\":\"pkg\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"start\",\"kind\":\"attribute\"}},\"name\":\"start\"}],\"selection\":[]}],\"kind\":\"rules\"},\"gates\":[],\"heading\":[{\"name\":\"label\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]}},{\"name\":\"path\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]}},{\"name\":\"pkg\",\"type\":{\"bytes\":{\"bytes\":64,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]}},{\"name\":\"start\",\"type\":{\"kind\":\"int8\"}}],\"key\":{\"kind\":\"inferred\"},\"kind\":\"derived\"},\"name\":\"PartLabel\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"

checkLocalSharedNested : (0 pg : Pg19Assumed) -> List String
checkLocalSharedNested pg = case decodeInputBytes (bytesFromUtf8 localSharedNestedDesc) of
  NotDecoded u => ["localSharedNestedDesc failed to decode: " ++ u.message]
  Decoded i => case planReadsOf pg i.description of
    Refused (MkNonEmpty r rs) => "localSharedNestedDesc refused" :: map (\x => refusalCode x ++ " " ++ renderDoc (refusalMessage x)) (r :: rs)
    Internal ice => ["localSharedNestedDesc internal: " ++ renderDoc (iceDoc ice)]
    Done rs =>
      checkChild rs "sessionSummary.status"
        ["JOIN LATERAL (WITH ", "AS MATERIALIZED (SELECT 1 FROM", "Part__pkey", "Session__pkey", "PartEnd__pkey", "NOT EXISTS", "EXISTS"] []
      ++ checkChild rs "sessionSummary.times"
           ["JOIN LATERAL (WITH ", "AS MATERIALIZED (SELECT 1 FROM", "AS MATERIALIZED (SELECT max(", "GROUP BY", "Part__pkey", "PartLimit__pkey", "Stretch__pkey", "NOT EXISTS", "NESTED_LOOP_PLAIN(q__"]
           ["NESTED_LOOP_MATERIALIZE("]
      ++ checkChild rs "sessionSummary.guarded"
           ["JOIN LATERAL (WITH ", "AS MATERIALIZED (SELECT 1 FROM", "Part__pkey", "Stretch__pkey", "NOT EXISTS"] []
  where
    checkChild : List ReadSql -> String -> List String -> List String -> List String
    checkChild rs qn want forbid = case filter (\r => r.rName == qn) rs of
      [rd] =>
        let combined = rd.rSql ++ "\n" ++ rd.rAdvice in
        (if isInfixOf "SEQ_SCAN(" rd.rAdvice then [qn ++ " advises SEQ_SCAN: " ++ rd.rAdvice] else [])
        ++ concatMap (\tok => if isInfixOf tok combined then [] else [qn ++ " missing `" ++ tok ++ "` in:\n" ++ combined]) want
        ++ concatMap (\tok => if isInfixOf tok rd.rAdvice then [qn ++ " must not advise `" ++ tok ++ "` in:\n" ++ rd.rAdvice] else []) forbid
      other => [qn ++ " planned " ++ show (length other) ++ " times, expected 1"]

checkPositive : (0 pg : Pg19Assumed) -> List String
checkPositive pg = case decodeInputBytes (bytesFromUtf8 positiveDesc) of
  NotDecoded u => ["positiveDesc failed to decode: " ++ u.message]
  Decoded i => case planReadsOf pg i.description of
    Refused (MkNonEmpty r rs) => "positiveDesc refused" :: map (\x => refusalCode x ++ " " ++ renderDoc (refusalMessage x)) (r :: rs)
    Internal ice => ["positiveDesc internal: " ++ renderDoc (iceDoc ice)]
    Done rs =>
      checkOne rs "sessionPriorParts" ["LATERAL (", "WHERE", "GROUP BY", "Part__pkey"]
      ++ checkOne rs "finalPartOf" ["NOT EXISTS", "WHERE", "GROUP BY", "Part__pkey"]
      ++ checkOne rs "sessionNearestScope" ["LATERAL (", "WHERE", "GROUP BY", "Member__pkey", "Section__pkey"]
  where
    checkOne : List ReadSql -> String -> List String -> List String
    checkOne rs qn tokens = case filter (\r => r.rName == qn) rs of
      [rd] =>
        let combined = rd.rSql ++ "\n" ++ rd.rAdvice in
        (if isInfixOf "SEQ_SCAN(" rd.rAdvice then [qn ++ " advises SEQ_SCAN: " ++ rd.rAdvice] else [])
        ++ concatMap (\tok => if isInfixOf tok combined then [] else [qn ++ " missing `" ++ tok ++ "` in:\n" ++ combined]) tokens
      other => [qn ++ " planned " ++ show (length other) ++ " times, expected 1"]

checkExpectGZ0307 : (0 pg : Pg19Assumed) -> String -> String -> String -> List String
checkExpectGZ0307 pg label raw wantRel = case decodeInputBytes (bytesFromUtf8 raw) of
  NotDecoded u => [label ++ " failed to decode: " ++ u.message]
  Decoded i => case planReadsOf pg i.description of
    Done rs => [label ++ " unexpectedly planned (expected GZ0307 on " ++ wantRel ++ "): " ++ show (map (.rSql) rs)]
    Internal ice => [label ++ " internal: " ++ renderDoc (iceDoc ice)]
    Refused (MkNonEmpty r rs) =>
      let allRefs = r :: rs
          has0307 = any (\x => refusalCode x == "GZ0307" && isInfixOf wantRel (renderDoc (refusalMessage x))) allRefs in
      if has0307 then []
      else [label ++ " expected GZ0307 on " ++ wantRel ++ ", got: " ++ show (map (\x => refusalCode x ++ " " ++ renderDoc (refusalMessage x)) allRefs)]

--------------------------------------------------------------------------------------------------------------------
-- Part 3: Regression for G-4 (half 2) — Plan.Rel.chainSides region numbering past a multi-region left side

sessionQual : QualName
sessionQual = MkQualName (MkSchemaName "Gp") (userNameLit "Session")

HeadSession : {0 r : Roster} -> Heading r
HeadSession = MkHeading
  [ MkAttribute (Authored (identLit (userNameLit "id"))) TyInt8
  , MkAttribute (Authored (identLit (userNameLit "path"))) TyText
  , MkAttribute (Authored (identLit (userNameLit "pkg"))) TyText ] Refl

RefSession : {0 r : Roster} -> RelRef {r} (HeadSession {r})
RefSession = MkRelRef sessionQual (HeadSession {r}) (MkNonEmpty (MkNonEmpty 0 []) []) []

eqInt8Of : {0 r : Roster} -> {0 ctx : List (Heading r)} -> Expr {r} ctx TyInt8 -> Expr {r} ctx TyInt8 -> Expr {r} ctx TyBool
eqInt8Of a b = EApply (FnCompare CmpEq TyInt8) (ArgCons a (ArgCons b ArgNil))

planRefusalLabel : PlanRefusal -> String
planRefusalLabel (SeekNotPlanned n) = "SeekNotPlanned " ++ show n
planRefusalLabel (FormNotPlanned ExistenceBeyondOneRegion) = "FormNotPlanned ExistenceBeyondOneRegion"
planRefusalLabel (FormNotPlanned _) = "FormNotPlanned <other>"
planRefusalLabel RegionUnclosed = "RegionUnclosed"
planRefusalLabel (PositionPastRegion n) = "PositionPastRegion " ++ show n
planRefusalLabel (TermRefused _) = "TermRefused"
planRefusalLabel (TermBroken _) = "TermBroken"
planRefusalLabel _ = "PlanRefusal <other>"

runPlanRel : (cs : CheckedSchema) -> {0 h : Heading (rosterOf (envOf cs))} -> Dependencies -> CatalogRender (rosterOf (envOf cs))
          -> Rel {r = rosterOf (envOf cs)} [] [] h
          -> (Either PlanRefusal () -> List String)
          -> List String
runPlanRel cs deps cat q inspect =
  let origin = MkDeclPath DeclQuery sessionQual
      at : JsonPath = [AtKey "queries", AtIndex 0] in
  case demandsOfRel cs deps noScans origin at q of
    Refused (MkNonEmpty rf rfs) => ["demandsOfRel refused: " ++ show (map (\x => refusalCode x ++ " " ++ renderDoc (refusalMessage x)) (rf :: rfs))]
    Internal ice => ["demandsOfRel internal: " ++ renderDoc (iceDoc ice)]
    Done ds => case planIndexes cs deps ds of
      Refused (MkNonEmpty rf rfs) => ["planIndexes refused: " ++ show (map (\x => refusalCode x ++ " " ++ renderDoc (refusalMessage x)) (rf :: rfs))]
      Internal ice => ["planIndexes internal: " ++ renderDoc (iceDoc ice)]
      Done (MkPlanned plan seeks) => case namesOf (indexName cs) plan.indexes of
        Refused (MkNonEmpty rf rfs) => ["namesOf refused: " ++ show (map (\x => refusalCode x ++ " " ++ renderDoc (refusalMessage x)) (rf :: rfs))]
        Internal ice => ["namesOf internal: " ++ renderDoc (iceDoc ice)]
        Done names =>
          let sizes = MkAtomSizes (const (Unknown UnreadableView)) (const NoRowBound) (const BaseRows)
              inp = MkPlanInputs (Val cs) origin noScans ds seeks sizes cat (nameAt names) 0 WholeResult emptyMap [] 0 [] KeepDeclaredRows DefaultSeeding in
          inspect (map (const ()) (planRel inp q))

chainSidesChecks : (0 pg : Pg19Assumed) -> List String
chainSidesChecks pg = case decodeInputBytes (bytesFromUtf8 positiveDesc) of
  NotDecoded u => ["chainSidesChecks failed to decode positiveDesc: " ++ u.message]
  Decoded i => case checkInstallation pg Fresh authorsOnly (unspanned i.description (MkEmitMap [])) of
    Refused (MkNonEmpty r rs) => "chainSidesChecks checkInstallation refused" :: map (\x => refusalCode x ++ " " ++ renderDoc (refusalMessage x)) (r :: rs)
    Internal ice => ["chainSidesChecks checkInstallation internal: " ++ renderDoc (iceDoc ice)]
    Done ci =>
      let cs = schemaOf (installationLogical ci) in
      case (dependenciesOf cs, renderOf cs) of
        (Done deps, Done cat) => runAll cs deps cat
        _ => ["chainSidesChecks failed to build dependencies or CatalogRender"]
  where
    expectNotSeekNotPlanned : String -> Either PlanRefusal a -> List String
    expectNotSeekNotPlanned _ (Left (FormNotPlanned ExistenceBeyondOneRegion)) = []
    expectNotSeekNotPlanned label (Left ref) = [label ++ ": expected FormNotPlanned ExistenceBeyondOneRegion (no SeekNotPlanned 0), got " ++ planRefusalLabel ref]
    expectNotSeekNotPlanned label (Right _) = [label ++ ": unexpectedly planned without lifting multi-region left side"]

    expectPlanned : String -> Either PlanRefusal a -> List String
    expectPlanned _ (Right _) = []
    expectPlanned label (Left ref) = [label ++ ": expected planRel Right after liftLeftLets, got " ++ planRefusalLabel ref]

    runAll : (cs : CheckedSchema) -> Dependencies -> CatalogRender (rosterOf (envOf cs)) -> List String
    runAll cs deps cat =
      let sId0 : Expr {r = rosterOf (envOf cs)} [HeadSession {r = rosterOf (envOf cs)}] TyInt8
          sId0 = ECol (MkRowIx 0 Refl) (MkColIx 0 TyInt8 Refl)
          sIdInCenv : Expr {r = rosterOf (envOf cs)} [HeadSession {r = rosterOf (envOf cs)}, HeadSession {r = rosterOf (envOf cs)}] TyInt8
          sIdInCenv = ECol (MkRowIx 0 Refl) (MkColIx 0 TyInt8 Refl)

          -- Region 0: Session by primary key (id = $p0).
          bSess : Rel {r = rosterOf (envOf cs)} [] [] (HeadSession {r = rosterOf (envOf cs)})
          bSess = mkJoin (HeadSession {r = rosterOf (envOf cs)}) (AtomsSnoc AtomsNil (AtomRel (RefSession {r = rosterOf (envOf cs)})))
                    [eqInt8Of sId0 (EParam "p0" TyInt8)] (identityProj {ctx = []} (HeadSession {r = rosterOf (envOf cs)})) BagHead

          -- Region 1 (for Let): AtomLet 0 only (0 table atoms, 0 seeks at region 1).
          ySess : Rel {r = rosterOf (envOf cs)} [HeadSession {r = rosterOf (envOf cs)}] [] (HeadSession {r = rosterOf (envOf cs)})
          ySess = mkJoin (HeadSession {r = rosterOf (envOf cs)}) (AtomsSnoc AtomsNil (AtomLet (HeadSession {r = rosterOf (envOf cs)}) (MkLetIx Z Refl)))
                    [] (identityProj {ctx = []} (HeadSession {r = rosterOf (envOf cs)})) BagHead

          -- Region 1 (for FacetUnion): 0-atom constant row (0 table atoms, 0 seeks at region 1).
          constSess : Rel {r = rosterOf (envOf cs)} [] [] (HeadSession {r = rosterOf (envOf cs)})
          constSess = mkJoin (HeadSession {r = rosterOf (envOf cs)}) AtomsNil []
                        (ProjCons (ELit TyInt8 (LitInteger 1))
                          (ProjCons (ELit TyText (LitText "a"))
                            (ProjCons (ELit TyText (LitText "b")) ProjNil))) BagHead

          -- Region 2: Session by primary key (id = $p1), reading no correlation column (closed side).
          rightSess : Rel {r = rosterOf (envOf cs)} [] [HeadSession {r = rosterOf (envOf cs)}] (HeadSession {r = rosterOf (envOf cs)})
          rightSess = mkJoin (HeadSession {r = rosterOf (envOf cs)}) (AtomsSnoc AtomsNil (AtomRel (RefSession {r = rosterOf (envOf cs)})))
                        [eqInt8Of sIdInCenv (EParam "p1" TyInt8)] (identityProj {ctx = [HeadSession {r = rosterOf (envOf cs)}]} (HeadSession {r = rosterOf (envOf cs)})) BagHead

          qLeftLetDInner : Rel {r = rosterOf (envOf cs)} [] [] (HeadSession {r = rosterOf (envOf cs)})
          qLeftLetDInner = mkDJoin DInner (mkLet bSess ySess) rightSess
                             (InnerOut (HeadSession {r = rosterOf (envOf cs)}) (identityProj {ctx = [HeadSession {r = rosterOf (envOf cs)}]} (HeadSession {r = rosterOf (envOf cs)})))

          qUnionDSemi : Rel {r = rosterOf (envOf cs)} [] [] (HeadSession {r = rosterOf (envOf cs)})
          qUnionDSemi = mkDJoin DSemi (mkFacetUnion bSess constSess []) (mkFacetUnion rightSess rightSess []) SemiOut

          liftedCheck : List String
          liftedCheck = case pushGroupBindings deps qLeftLetDInner of
            Unchanged => ["lifted-DJoin-planRel: pushGroupBindings did not lift Let out of DJoin DInner"]
            Pushed qLifted => runPlanRel cs deps cat qLifted (expectPlanned "lifted-DJoin-planRel")
       in runPlanRel cs deps cat qLeftLetDInner (expectNotSeekNotPlanned "chainSides-let-left-dinner")
          ++ runPlanRel cs deps cat qUnionDSemi (expectNotSeekNotPlanned "chainSides-union-left-dsemi")
          ++ liftedCheck

checkDeadUnionArms : (0 pg : Pg19Assumed) -> List String
checkDeadUnionArms pg = case decodeInputBytes (bytesFromUtf8 deadArmPositiveDesc) of
  NotDecoded u => ["deadArmPositiveDesc failed to decode: " ++ u.message]
  Decoded i => case planReadsOf pg i.description of
    Refused (MkNonEmpty r rs) => "deadArmPositiveDesc refused" :: map (\x => refusalCode x ++ " " ++ renderDoc (refusalMessage x)) (r :: rs)
    Internal ice => ["deadArmPositiveDesc internal: " ++ renderDoc (iceDoc ice)]
    Done rs =>
      checkRead rs "unlimitedParts" ["\"Gp\".\"Part\"", "INDEX_SCAN("] ["UNION", "DefaultPart"]
      ++ checkRead rs "orderedUnlimitedParts" ["\"Gp\".\"Part\"", "ORDER BY", "INDEX_SCAN("] ["UNION", "DefaultPart"]
      ++ checkRead rs "sessionHasUnlimited" ["EXISTS", "\"Gp\".\"Part\"", "INDEX_SCAN("] ["UNION", "DefaultPart"]
  where
    checkRead : List ReadSql -> String -> List String -> List String -> List String
    checkRead rs qn required forbidden = case filter (\r => r.rName == qn) rs of
      [rd] =>
        let combined = rd.rSql ++ "\n" ++ rd.rAdvice in
        (if isInfixOf "SEQ_SCAN(" rd.rAdvice then [qn ++ " advises SEQ_SCAN: " ++ rd.rAdvice] else [])
        ++ concatMap (\tok => if isInfixOf tok combined then [] else [qn ++ " missing `" ++ tok ++ "` in:\n" ++ combined]) required
        ++ concatMap (\tok => if isInfixOf tok combined then [qn ++ " unexpectedly contains `" ++ tok ++ "` in:\n" ++ combined] else []) forbidden
      other => [qn ++ " planned " ++ show (length other) ++ " times, expected 1"]

checkExpectGZ0090 : (0 pg : Pg19Assumed) -> String -> String -> List String
checkExpectGZ0090 pg label raw = case decodeInputBytes (bytesFromUtf8 raw) of
  NotDecoded u => [label ++ " failed to decode: " ++ u.message]
  Decoded i => case planReadsOf pg i.description of
    Done rs => [label ++ " unexpectedly planned (expected GZ0090): " ++ show (map (.rSql) rs)]
    Internal ice => [label ++ " internal: " ++ renderDoc (iceDoc ice)]
    Refused (MkNonEmpty r rs) =>
      let allRefs = r :: rs
          has0090 = any (\x => refusalCode x == "GZ0090") allRefs in
      if has0090 then []
      else [label ++ " expected GZ0090, got: " ++ show (map (\x => refusalCode x ++ " " ++ renderDoc (refusalMessage x)) allRefs)]

-- Finding 7 + Finding 4 regression:
-- 1. Under `DeltaPush`, bounds with `u0 == 0, p0 > 0` (constant-filtered index-bound table) reach BOTH `sinkIntoLateral`
--    and `FacetUnion` delta-union correlation, and the correlated right side actually binds the outer row (`maskHas 0`).
-- 2. Under `ReadPush` (non-judge reads), a constant-filtered `u0 == 0` bound joined to an unpinned outer relation must
--    NOT be correlated per outer row (`Unchanged`), preventing one constant-filtered scan from turning into m evaluations.
unpinnedFallthroughChecks : List String
unpinnedFallthroughChecks =
  let k1In : Expr {r = EmptyRoster} [HeadRow] TyInt8 = ECol (MkRowIx 0 Refl) (MkColIx 0 TyInt8 Refl)
      k2In : Expr {r = EmptyRoster} [HeadRow] TyInt8 = ECol (MkRowIx 0 Refl) (MkColIx 1 TyInt8 Refl)
      -- Constant-filtered bound: `Row[k1 = 1]` -> `u0 = 0` (k1 leads PK (k1, k2)), `p0 = 1` (literal 1 is not dynamic).
      constBound : Rel {r = EmptyRoster} [] [] HeadRow
      constBound = mkJoin HeadRow (AtomsSnoc AtomsNil (AtomRel RefRow))
                     [eqInt8 k1In (ELit TyInt8 (LitInteger 1))]
                     (identityProj {ctx = []} HeadRow) BagHead
      -- Case A (`sinkIntoLateral`): `Let constBound (DJoin DInner leftUnpinned rightReadingLet)` where `leftUnpinned`
      -- is `Row[k1 = 2]` (also unpinned, so `sinkUnboundLet`'s strict `(u, p)` check returns Missing), yet `right`
      -- reads `AtomLet 0` with `AtomLet.k2 = outer.k2` -> `sinkIntoLateral` must sink `constBound` into `right` and
      -- bind outer row 0 inside `boundPushed`!
      leftUnp : Rel {r = EmptyRoster} [HeadRow] [] HeadRow
      leftUnp = mkJoin HeadRow (AtomsSnoc AtomsNil (AtomRel RefRow))
                  [eqInt8 k1In (ELit TyInt8 (LitInteger 2))]
                  (identityProj {ctx = []} HeadRow) BagHead
      rightLat : Rel {r = EmptyRoster} [HeadRow] [HeadRow] HeadRow
      rightLat = mkJoin HeadRow (AtomsSnoc AtomsNil (AtomLet HeadRow (MkLetIx Z Refl)))
                   [eqInt8 (ECol (MkRowIx 0 Refl) (MkColIx 1 TyInt8 Refl)) (ECol (MkRowIx 1 Refl) (MkColIx 1 TyInt8 Refl))]
                   (identityProj {ctx = [HeadRow]} HeadRow) BagHead
      qSinkLat : Rel {r = EmptyRoster} [] [] HeadRow
      qSinkLat = mkLet constBound
                   (mkDJoin DInner leftUnp rightLat
                     (InnerOut HeadRow (identityProj {ctx = [HeadRow]} HeadRow)))
      sinkErr : List String
      sinkErr = case pushGroupBindingsIn DeltaPush rowDeps qSinkLat of
        Unchanged => ["finding7-sinkIntoLateral: pushGroupBindings returned Unchanged for u0=0, p0>0 helper inside lateral"]
        Pushed (DJoin DInner _ (Let bPushed _ _) _ _) =>
          if maskHas (relMask bPushed) 0 && unboundTableCount rowDeps bPushed == 0
            then []
            else ["finding7-sinkIntoLateral: sunk bound did not correlate outer row 0 or regressed unbound count"]
        Pushed _ => ["finding7-sinkIntoLateral: expected Let sunk inside DJoin DInner right side"]
      -- Case B (`FacetUnion` delta-union correlation): 2-arm constant-filtered `FacetUnion` (`Row[k1=1] ∪ Row[k1=2]`,
      -- `u0 = 0, p0 = 2`) joined to constant `AtomValues`: under BOTH `DeltaPush` and `ReadPush` (Case C) correlates
      -- into `DJoin DInner` with outer row 0 bound and `unboundTableCount == 0`.
      constArm2 : Rel {r = EmptyRoster} [] [] HeadRow
      constArm2 = mkJoin HeadRow (AtomsSnoc AtomsNil (AtomRel RefRow))
                    [eqInt8 k1In (ELit TyInt8 (LitInteger 2))]
                    (identityProj {ctx = []} HeadRow) BagHead
      constUnion : Rel {r = EmptyRoster} [] [] HeadRow
      constUnion = mkFacetUnion constBound constArm2 []
      valRow : LitRow {r = EmptyRoster} (attributes HeadRow)
      valRow = LitCons (LitInteger 1) (LitCons (LitInteger 7) (LitCons (LitInteger 9) LitNil))
      bodyUnion : Rel {r = EmptyRoster} [HeadRow] [] HeadRow
      bodyUnion = mkJoin HeadRow
                    (AtomsSnoc (AtomsSnoc AtomsNil (AtomValues HeadRow [valRow])) (AtomLet HeadRow (MkLetIx Z Refl)))
                    [eqInt8 (ECol (MkRowIx 0 Refl) (MkColIx 1 TyInt8 Refl)) (ECol (MkRowIx 1 Refl) (MkColIx 1 TyInt8 Refl))]
                    (identityProj {ctx = [HeadRow]} HeadRow) BagHead
      qDeltaUnion : Rel {r = EmptyRoster} [] [] HeadRow
      qDeltaUnion = mkLet constUnion bodyUnion
      unionErr : List String
      unionErr = case pushGroupBindingsIn DeltaPush rowDeps qDeltaUnion of
        Unchanged => ["finding7-deltaUnion: DeltaPush returned Unchanged for u0=0, p0>0 FacetUnion"]
        Pushed (DJoin DInner _ rightBound _ _) =>
          if maskHas (relMask rightBound) 0 && unboundTableCount rowDeps rightBound == 0
            then []
            else ["finding7-deltaUnion: correlated right side did not correlate outer row 0 or regressed unbound count"]
        Pushed _ => ["finding7-deltaUnion: expected FacetUnion correlated into DJoin DInner"]
      -- Case C (Item 1 — restored delta-union correlation on `ReadPush`): `ReadPush` MUST still correlate
      -- `FacetUnion` bounds joined only to `AtomValues` (`qDeltaUnion`) or `AtomRows` (parent/parameter array),
      -- matching `main`'s per-arm union seek, while keeping a constant-filtered `Let` joined to an outer
      -- constant-filtered base table (`Row[k1 = 2]`) `Unchanged`.
      readUnionErr : List String
      readUnionErr = case pushGroupBindingsIn ReadPush rowDeps qDeltaUnion of
        Unchanged => ["item1-readPush-union: ReadPush failed to correlate FacetUnion joined to AtomValues"]
        Pushed (DJoin DInner _ rightBound _ _) =>
          if maskHas (relMask rightBound) 0 && unboundTableCount rowDeps rightBound == 0
            then []
            else ["item1-readPush-union: correlated right side did not correlate outer row 0 or regressed unbound count"]
        Pushed _ => ["item1-readPush-union: expected FacetUnion correlated into DJoin DInner under ReadPush"]
      bodyRowsUnion : Rel {r = EmptyRoster} [HeadRow] [] HeadRow
      bodyRowsUnion = mkJoin HeadRow
                        (AtomsSnoc (AtomsSnoc AtomsNil (AtomRows (RowsOfParam "rows") HeadRow)) (AtomLet HeadRow (MkLetIx Z Refl)))
                        [eqInt8 (ECol (MkRowIx 0 Refl) (MkColIx 1 TyInt8 Refl)) (ECol (MkRowIx 1 Refl) (MkColIx 1 TyInt8 Refl))]
                        (identityProj {ctx = [HeadRow]} HeadRow) BagHead
      qReadRowsUnion : Rel {r = EmptyRoster} [] [] HeadRow
      qReadRowsUnion = mkLet constUnion bodyRowsUnion
      readRowsUnionErr : List String
      readRowsUnionErr = case pushGroupBindingsIn ReadPush rowDeps qReadRowsUnion of
        Unchanged => ["item1-readPush-rowsUnion: ReadPush failed to correlate FacetUnion joined to AtomRows parameter"]
        Pushed (DJoin DInner _ rightBound _ _) =>
          if maskHas (relMask rightBound) 0 && unboundTableCount rowDeps rightBound == 0
            then []
            else ["item1-readPush-rowsUnion: correlated right side did not correlate outer row 0 or regressed unbound count"]
        Pushed _ => ["item1-readPush-rowsUnion: expected FacetUnion correlated into DJoin DInner under ReadPush"]
      -- Case D (Canon `ProposerApprovalOwed` shape): `DeltaPush` inverts `DJoin DSemi (Row[k1=1]) (AtomRows Δ)`
      -- into `Let (SELECT DISTINCT ... FROM Δ) (Row[k1=1] ⋈ AtomLet)` so the unpinned base table becomes delta-pinned;
      -- `ReadPush` leaves it `Unchanged`.
      semiRightDelta : Rel {r = EmptyRoster} [] [HeadRow] HeadRow
      semiRightDelta = mkJoin HeadRow
                         (AtomsSnoc AtomsNil (AtomRows (RowsOfParam "rows") HeadRow))
                         [eqInt8 (ECol (MkRowIx 0 Refl) (MkColIx 1 TyInt8 Refl)) (ECol (MkRowIx 1 Refl) (MkColIx 1 TyInt8 Refl))]
                         (identityProj {ctx = [HeadRow]} HeadRow) BagHead
      qSemiDelta : Rel {r = EmptyRoster} [] [] HeadRow
      qSemiDelta = mkDJoin DSemi constBound semiRightDelta SemiOut
      semiInvertErr : List String
      semiInvertErr = case (pushGroupBindingsIn DeltaPush rowDeps qSemiDelta, pushGroupBindingsIn ReadPush rowDeps qSemiDelta) of
        (Pushed inv@(Let (Join _ (AtomsSnoc AtomsNil (AtomRows _ _)) _ _ SetHead _) (Join _ _ _ _ _ _) _), Unchanged) =>
          if unboundTableCount rowDeps inv == 0
            then []
            else ["deltaSemiInvert: inverted term regressed unboundTableCount"]
        (Pushed _, Unchanged) => ["deltaSemiInvert: expected Let (SetHead AtomRows) (Join ...) shape"]
        (Unchanged, _) => ["deltaSemiInvert: DeltaPush failed to invert DJoin DSemi against AtomRows delta"]
        (_, Pushed _) => ["deltaSemiInvert: ReadPush unexpectedly inverted DJoin DSemi"]
      bodyOuterTable : Rel {r = EmptyRoster} [HeadRow] [] HeadRow
      bodyOuterTable = mkJoin HeadRow
                         (AtomsSnoc (AtomsSnoc AtomsNil (AtomRel RefRow)) (AtomLet HeadRow (MkLetIx Z Refl)))
                         [ eqInt8 (ECol (MkRowIx 1 Refl) (MkColIx 0 TyInt8 Refl)) (ELit TyInt8 (LitInteger 2))
                         , eqInt8 (ECol (MkRowIx 0 Refl) (MkColIx 1 TyInt8 Refl)) (ECol (MkRowIx 1 Refl) (MkColIx 1 TyInt8 Refl)) ]
                         (identityProj {ctx = [HeadRow]} HeadRow) BagHead
      qReadOuterConst : Rel {r = EmptyRoster} [] [] HeadRow
      qReadOuterConst = mkLet constBound bodyOuterTable
      readNoChurnTableErr : List String
      readNoChurnTableErr = case pushGroupBindingsIn ReadPush rowDeps qReadOuterConst of
        Unchanged => []
        Pushed _ => ["finding4-readPush-table: ReadPush unexpectedly turned constant-filtered Let into per-outer-row lateral"]
   in sinkErr ++ unionErr ++ readUnionErr ++ readRowsUnionErr ++ semiInvertErr ++ readNoChurnTableErr

-- Regression for Opt.GroupPush.correlateJoin: transitive outer equalities across `AtomLet 0`.
-- When `letSel` equates two outer expressions (`Input.sittingId` and `SittingStanding.sittingId`) to the same
-- `row0` (`AtomLet 0`) column, `splitRow0` must preserve `Input.sittingId = SittingStanding.sittingId` in `otherSel`
-- so `left0` joins on `sittingId` rather than `ON true` or a weaker prefix (`studentId` alone).
transitiveOuterEqIrChecks : List String
transitiveOuterEqIrChecks =
  let baseJoin = mkJoin HeadRow (AtomsSnoc AtomsNil (AtomRel RefRow)) [] (identityProj {ctx = []} HeadRow) BagHead
      k1In : Expr {r = EmptyRoster} [HeadRow] TyInt8 = ECol (MkRowIx 0 Refl) (MkColIx 0 TyInt8 Refl)
      k2In : Expr {r = EmptyRoster} [HeadRow] TyInt8 = ECol (MkRowIx 0 Refl) (MkColIx 1 TyInt8 Refl)
      vIn  : Expr {r = EmptyRoster} [HeadRow] TyInt8 = ECol (MkRowIx 0 Refl) (MkColIx 2 TyInt8 Refl)
      grouped = mkGroupBy HeadGrouped baseJoin
                  (GroupKey k1In (GroupKey k2In (GroupAgg AggMax vIn (MaxOf {sp = slotSpeller} Refl) GroupNil)))
      -- Atoms: atom 2 (oldest) = Row A, atom 1 = Row B, atom 0 (newest) = AtomLet 0 (grouped).
      -- Row A is pinned by (k1=$p1, k2=$p2). Row B only binds k1 = RowA.k1 directly; k2 is equated via AtomLet 0!
      bodyAtoms : Atoms {r = EmptyRoster} [HeadGrouped] [] [HeadGrouped, HeadRow, HeadRow]
      bodyAtoms = AtomsSnoc (AtomsSnoc (AtomsSnoc AtomsNil (AtomRel RefRow)) (AtomRel RefRow))
                            (AtomLet HeadGrouped (MkLetIx Z Refl))
      letK1 : Expr {r = EmptyRoster} [HeadGrouped, HeadRow, HeadRow] TyInt8
      letK1 = ECol (MkRowIx 0 Refl) (MkColIx 0 TyInt8 Refl)
      letK2 : Expr {r = EmptyRoster} [HeadGrouped, HeadRow, HeadRow] TyInt8
      letK2 = ECol (MkRowIx 0 Refl) (MkColIx 1 TyInt8 Refl)
      letM  : Expr {r = EmptyRoster} [HeadGrouped, HeadRow, HeadRow] TyInt8
      letM  = ECol (MkRowIx 0 Refl) (MkColIx 2 TyInt8 Refl)
      bK1   : Expr {r = EmptyRoster} [HeadGrouped, HeadRow, HeadRow] TyInt8
      bK1   = ECol (MkRowIx 1 Refl) (MkColIx 0 TyInt8 Refl)
      bK2   : Expr {r = EmptyRoster} [HeadGrouped, HeadRow, HeadRow] TyInt8
      bK2   = ECol (MkRowIx 1 Refl) (MkColIx 1 TyInt8 Refl)
      bV    : Expr {r = EmptyRoster} [HeadGrouped, HeadRow, HeadRow] TyInt8
      bV    = ECol (MkRowIx 1 Refl) (MkColIx 2 TyInt8 Refl)
      aK1   : Expr {r = EmptyRoster} [HeadGrouped, HeadRow, HeadRow] TyInt8
      aK1   = ECol (MkRowIx 2 Refl) (MkColIx 0 TyInt8 Refl)
      aK2   : Expr {r = EmptyRoster} [HeadGrouped, HeadRow, HeadRow] TyInt8
      aK2   = ECol (MkRowIx 2 Refl) (MkColIx 1 TyInt8 Refl)
      aV    : Expr {r = EmptyRoster} [HeadGrouped, HeadRow, HeadRow] TyInt8
      aV    = ECol (MkRowIx 2 Refl) (MkColIx 2 TyInt8 Refl)
      -- `grouped` binds its leading key `k1` to `RowA.v` (non-param) AND `RowB.k2`, so Step 1 cannot bind `grouped`
      -- and Step 2 `correlateJoin` must correlate it; `left0` must infer `RowA.v = RowB.k2` into `otherSel`.
      bodySel : List (Expr {r = EmptyRoster} [HeadGrouped, HeadRow, HeadRow] TyBool)
      bodySel =
        [ eqInt8 aK1 (EParam "p1" TyInt8)
        , eqInt8 aK2 (EParam "p2" TyInt8)
        , eqInt8 bK1 aK1
        , eqInt8 letK1 aV
        , eqInt8 letK1 bK2
        , eqInt8 letM bV ]
      bodyJoin : Rel {r = EmptyRoster} [HeadGrouped] [] HeadRow
      bodyJoin = mkJoin HeadRow bodyAtoms bodySel (thinProj (Drop (Drop ThinId)) (identityProj {ctx = []} HeadRow)) BagHead
      q = mkLet grouped bodyJoin
      -- Expected transitive equality over `otherOut = [HeadRow (B, row 0), HeadRow (A, row 1)]`: aV = bK2 (or bK2 = aV).
      hasTransitiveEq : Rel {r = EmptyRoster} [] [] h -> Bool
      hasTransitiveEq (Join _ _ sel _ _ _) =
        any (\c => case equalityRead c of
          EqualityOf (ECol r1 c1) (ECol r2 c2) =>
            (rowPos r1 == 1 && colPos c1 == 2 && rowPos r2 == 0 && colPos c2 == 1)
            || (rowPos r1 == 0 && colPos c1 == 1 && rowPos r2 == 1 && colPos c2 == 2)
          _ => False) sel
      hasTransitiveEq _ = False
      -- Also verify duplicate avoidance: when `RowB.k2 = RowA.v` (reversed) is already in `otherSel`,
      -- `transitiveOuterEqs` must not append a duplicate equality.
      bodySelWithDup : List (Expr {r = EmptyRoster} [HeadGrouped, HeadRow, HeadRow] TyBool)
      bodySelWithDup = eqInt8 bK2 aV :: bodySel
      bodyJoinDup : Rel {r = EmptyRoster} [HeadGrouped] [] HeadRow
      bodyJoinDup = mkJoin HeadRow bodyAtoms bodySelWithDup (thinProj (Drop (Drop ThinId)) (identityProj {ctx = []} HeadRow)) BagHead
      qDup = mkLet grouped bodyJoinDup
      countTransitiveEq : Rel {r = EmptyRoster} [] [] h -> Nat
      countTransitiveEq (Join _ _ sel _ _ _) =
        length (filter (\c => case equalityRead c of
          EqualityOf (ECol r1 c1) (ECol r2 c2) =>
            (rowPos r1 == 1 && colPos c1 == 2 && rowPos r2 == 0 && colPos c2 == 1)
            || (rowPos r1 == 0 && colPos c1 == 1 && rowPos r2 == 1 && colPos c2 == 2)
          _ => False) sel)
      countTransitiveEq _ = 0
      dupCheck : List String
      dupCheck = case pushGroupBindings rowDeps qDup of
        Unchanged => ["transitiveOuterEq-ir-nodup: pushGroupBindings returned Unchanged"]
        Pushed (DJoin DInner left0 _ _ _) =>
          if countTransitiveEq left0 == 1
            then []
            else ["transitiveOuterEq-ir-nodup: expected exactly 1 RowA.v = RowB.k2 conjunct, got " ++ show (countTransitiveEq left0)]
        Pushed _ => ["transitiveOuterEq-ir-nodup: expected DJoin DInner"]
   in (case pushGroupBindings rowDeps q of
        Unchanged => ["transitiveOuterEq-ir: pushGroupBindings returned Unchanged"]
        Pushed (DJoin DInner left0 _ _ _) =>
          if hasTransitiveEq left0
            then []
            else ["transitiveOuterEq-ir: left0 missing inferred outer equality RowA.v = RowB.k2"]
        Pushed _ => ["transitiveOuterEq-ir: expected DJoin DInner after correlating AtomLet 0"])
      ++ dupCheck

-- End-to-end planCatalogue regression for transitive outer equalities across AtomLet 0 (`correlateJoin`):
-- 1. `latestStandingForInput`: Input(root, task, studentId, sittingId) + SittingStanding(studentId, sittingId, occurredAt, standingKind)
--    + LatestStanding = GroupBy(studentId, sittingId) max(occurredAt), where Input.sittingId = LatestStanding.sittingId
--    AND SittingStanding.sittingId = LatestStanding.sittingId (and only studentId is directly equated in otherSel).
--    Compiled SQL must emit an OUTER join predicate equating Input.sittingId and SittingStanding.sittingId before LATERAL.
-- 2. `latestStandingOrKind`: Input + SittingStandingBySitting(sittingId, occurredAt, standingKind) (with OR on standingKind
--    so unreachedAtoms skips split) + LatestStandingBySitting = GroupBy(sittingId) max(occurredAt), where ONLY
--    LatestStandingBySitting.sittingId bridges Input and SittingStandingBySitting.
--    Compiled SQL must emit an OUTER join predicate on sittingId (NOT `ON true`) and advise INDEX_SCAN (no SEQ_SCAN).
transitiveOuterEqDesc : String
transitiveOuterEqDesc = "{\"description\":{\"root\":\"Gp\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[{\"connections\":4,\"name\":\"app\",\"principals\":[\"reader\"],\"slaMillis\":1000}],\"name\":\"Gp\",\"policies\":[{\"principal\":\"reader\",\"relation\":\"Input\",\"rows\":{\"kind\":\"all\"}},{\"principal\":\"reader\",\"relation\":\"SittingStanding\",\"rows\":{\"kind\":\"all\"}},{\"principal\":\"reader\",\"relation\":\"SittingStandingBySitting\",\"rows\":{\"kind\":\"all\"}}],\"principals\":[{\"claims\":[],\"hiddenReads\":[],\"name\":\"reader\",\"opens\":[],\"reads\":[\"latestStandingForInput\",\"latestStandingOrKind\",\"latestStandingScanned\"],\"releases\":[],\"requests\":[],\"scopes\":[],\"updates\":[]}],\"psqlLogins\":[],\"publications\":[],\"queries\":[{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"Input\"}},{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"SittingStandingBySitting\"}},{\"bindings\":[{\"attribute\":\"latestAt\",\"value\":{\"atom\":1,\"attribute\":\"occurredAt\",\"kind\":\"attribute\"}},{\"attribute\":\"sittingId\",\"value\":{\"atom\":0,\"attribute\":\"sittingId\",\"kind\":\"attribute\"}}],\"source\":{\"bind\":[],\"kind\":\"query\",\"name\":\"latestStandingBySitting\",\"rows\":[]}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":1,\"attribute\":\"standingKind\",\"kind\":\"attribute\"}},\"name\":\"standingKind\"}],\"selection\":[{\"kind\":\"compare\",\"left\":{\"atom\":2,\"attribute\":\"sittingId\",\"kind\":\"attribute\"},\"op\":\"eq\",\"right\":{\"atom\":1,\"attribute\":\"sittingId\",\"kind\":\"attribute\"}}]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"latestStandingScanned\",\"params\":[],\"premise\":{\"kind\":\"none\"},\"scans\":[\"SittingStandingBySitting\"]},{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"SittingStanding\"}}],\"projection\":[{\"head\":{\"arg\":{\"atom\":0,\"attribute\":\"occurredAt\",\"kind\":\"attribute\"},\"fn\":\"max\",\"kind\":\"aggregate\"},\"name\":\"latestAt\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"sittingId\",\"kind\":\"attribute\"}},\"name\":\"sittingId\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"studentId\",\"kind\":\"attribute\"}},\"name\":\"studentId\"}],\"selection\":[]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"latestStanding\",\"params\":[],\"premise\":{\"kind\":\"none\"},\"scans\":[]},{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"SittingStandingBySitting\"}}],\"projection\":[{\"head\":{\"arg\":{\"atom\":0,\"attribute\":\"occurredAt\",\"kind\":\"attribute\"},\"fn\":\"max\",\"kind\":\"aggregate\"},\"name\":\"latestAt\"},{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":0,\"attribute\":\"sittingId\",\"kind\":\"attribute\"}},\"name\":\"sittingId\"}],\"selection\":[]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"latestStandingBySitting\",\"params\":[],\"premise\":{\"kind\":\"none\"},\"scans\":[]},{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"root\",\"value\":{\"kind\":\"param\",\"name\":\"root\"}},{\"attribute\":\"task\",\"value\":{\"kind\":\"param\",\"name\":\"task\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Input\"}},{\"bindings\":[],\"source\":{\"kind\":\"relation\",\"name\":\"SittingStandingBySitting\"}},{\"bindings\":[{\"attribute\":\"latestAt\",\"value\":{\"atom\":1,\"attribute\":\"occurredAt\",\"kind\":\"attribute\"}},{\"attribute\":\"sittingId\",\"value\":{\"atom\":0,\"attribute\":\"sittingId\",\"kind\":\"attribute\"}}],\"source\":{\"bind\":[],\"kind\":\"query\",\"name\":\"latestStandingBySitting\",\"rows\":[]}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":1,\"attribute\":\"standingKind\",\"kind\":\"attribute\"}},\"name\":\"standingKind\"}],\"selection\":[{\"args\":[{\"kind\":\"compare\",\"left\":{\"atom\":1,\"attribute\":\"standingKind\",\"kind\":\"attribute\"},\"op\":\"eq\",\"right\":{\"kind\":\"literal\",\"value\":{\"integer\":\"1\",\"kind\":\"integer\"}}},{\"kind\":\"compare\",\"left\":{\"atom\":1,\"attribute\":\"standingKind\",\"kind\":\"attribute\"},\"op\":\"eq\",\"right\":{\"kind\":\"literal\",\"value\":{\"integer\":\"2\",\"kind\":\"integer\"}}}],\"kind\":\"or\"},{\"kind\":\"compare\",\"left\":{\"atom\":2,\"attribute\":\"sittingId\",\"kind\":\"attribute\"},\"op\":\"eq\",\"right\":{\"atom\":1,\"attribute\":\"sittingId\",\"kind\":\"attribute\"}}]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"latestStandingOrKind\",\"params\":[{\"name\":\"root\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"int8\"}}},{\"name\":\"task\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"int8\"}}}],\"premise\":{\"kind\":\"none\"},\"scans\":[]},{\"body\":{\"arms\":[{\"atoms\":[{\"bindings\":[{\"attribute\":\"root\",\"value\":{\"kind\":\"param\",\"name\":\"root\"}},{\"attribute\":\"task\",\"value\":{\"kind\":\"param\",\"name\":\"task\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"Input\"}},{\"bindings\":[{\"attribute\":\"studentId\",\"value\":{\"atom\":0,\"attribute\":\"studentId\",\"kind\":\"attribute\"}}],\"source\":{\"kind\":\"relation\",\"name\":\"SittingStanding\"}},{\"bindings\":[{\"attribute\":\"latestAt\",\"value\":{\"atom\":1,\"attribute\":\"occurredAt\",\"kind\":\"attribute\"}},{\"attribute\":\"sittingId\",\"value\":{\"atom\":0,\"attribute\":\"sittingId\",\"kind\":\"attribute\"}},{\"attribute\":\"studentId\",\"value\":{\"atom\":0,\"attribute\":\"studentId\",\"kind\":\"attribute\"}}],\"source\":{\"bind\":[],\"kind\":\"query\",\"name\":\"latestStanding\",\"rows\":[]}}],\"projection\":[{\"head\":{\"kind\":\"term\",\"value\":{\"atom\":1,\"attribute\":\"standingKind\",\"kind\":\"attribute\"}},\"name\":\"standingKind\"}],\"selection\":[{\"kind\":\"compare\",\"left\":{\"atom\":2,\"attribute\":\"sittingId\",\"kind\":\"attribute\"},\"op\":\"eq\",\"right\":{\"atom\":1,\"attribute\":\"sittingId\",\"kind\":\"attribute\"}}]}],\"kind\":\"rules\"},\"cardinality\":\"many\",\"gates\":[],\"name\":\"latestStandingForInput\",\"params\":[{\"name\":\"root\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"int8\"}}},{\"name\":\"task\",\"type\":{\"kind\":\"scalar\",\"type\":{\"kind\":\"int8\"}}}],\"premise\":{\"kind\":\"none\"},\"scans\":[]}],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"occurredAt\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"sittingId\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"standingKind\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"studentId\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"studentId\",\"sittingId\",\"occurredAt\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"SittingStanding\"},{\"definition\":{\"attributes\":[{\"name\":\"occurredAt\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"sittingId\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"standingKind\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"sittingId\",\"occurredAt\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"SittingStandingBySitting\"},{\"definition\":{\"attributes\":[{\"name\":\"root\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"sittingId\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"studentId\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"task\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"root\",\"task\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Input\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"

checkTransitiveOuterEqs : (0 pg : Pg19Assumed) -> List String
checkTransitiveOuterEqs pg = case decodeInputBytes (bytesFromUtf8 transitiveOuterEqDesc) of
  NotDecoded u => ["transitiveOuterEqDesc failed to decode: " ++ u.message]
  Decoded i => case planReadsOf pg i.description of
    Refused (MkNonEmpty r rs) => "transitiveOuterEqDesc refused" :: map (\x => refusalCode x ++ " " ++ renderDoc (refusalMessage x)) (r :: rs)
    Internal ice => ["transitiveOuterEqDesc internal: " ++ renderDoc (iceDoc ice)]
    Done rs =>
      checkOuterJoinOn rs "latestStandingForInput" "SittingStanding__pkey"
      ++ checkOuterJoinOn rs "latestStandingOrKind" "SittingStandingBySitting__pkey"
      ++ checkScannedSplit rs "latestStandingScanned" "SittingStandingBySitting__pkey"
  where
    afterMarker : String -> String -> Maybe String
    afterMarker needle hay = go (unpack needle) (unpack hay)
      where
        go : List Char -> List Char -> Maybe String
        go _ [] = Nothing
        go nd cs@(_ :: xs) =
          if isPrefixOf nd cs then Just (pack (drop (length nd) cs)) else go nd xs

    -- Right-nested `FROM A JOIN (B JOIN LATERAL (...) AS q__N ON true) ON <outer_on>`: verify `<outer_on>` has
    -- an outer `g__..."sittingId" = g__..."sittingId"` predicate and never `ON true`.
    checkOuterJoinOn : List ReadSql -> String -> String -> List String
    checkOuterJoinOn rs qn pkey = case filter (\r => r.rName == qn) rs of
      [rd] =>
        let outerTail = fromMaybe "" (afterMarker "ON true) ON " rd.rSql) in
        (if isInfixOf "SEQ_SCAN(" rd.rAdvice then [qn ++ " advises SEQ_SCAN: " ++ rd.rAdvice] else [])
        ++ (if isInfixOf "ON true) ON true" rd.rSql then [qn ++ " emitted Cartesian `ON true` in outer join:\n" ++ rd.rSql] else [])
        ++ (if isInfixOf ".\"sittingId\" = g__" outerTail && isInfixOf ".\"sittingId\"" (fromMaybe "" (afterMarker ".\"sittingId\" = g__" outerTail))
              then []
              else [qn ++ " missing outer sittingId = sittingId join predicate:\n" ++ rd.rSql])
        ++ (if isInfixOf pkey rd.rAdvice then [] else [qn ++ " missing " ++ pkey ++ " in advice:\n" ++ rd.rAdvice])
      other => [qn ++ " planned " ++ show (length other) ++ " times, expected 1"]

    -- With `SittingStandingBySitting` declared in `scans` and `Input` NOT in `scans`, preserving transitive
    -- `Input.sittingId = SittingStandingBySitting.sittingId` eliminates the Cartesian join and allows `Input` to seek.
    checkScannedSplit : List ReadSql -> String -> String -> List String
    checkScannedSplit rs qn pkey = case filter (\r => r.rName == qn) rs of
      [rd] =>
        (if isInfixOf "ON true) ON true" rd.rSql && not (isInfixOf "g__3.\"sittingId\" = g__4.\"sittingId\"" rd.rSql)
           then [qn ++ " emitted Cartesian `ON true` without Input.sittingId = SittingStandingBySitting.sittingId:\n" ++ rd.rSql]
           else [])
        ++ (if isInfixOf ".\"sittingId\" = g__" rd.rSql && isInfixOf pkey rd.rAdvice
              then []
              else [qn ++ " missing sittingId join or " ++ pkey ++ ":\n" ++ rd.rSql ++ "\n" ++ rd.rAdvice])
      other => [qn ++ " planned " ++ show (length other) ++ " times, expected 1"]

covering
main : IO ()
main = do
  pg <- assumePg19
  let fs = irAlgebraChecks
           ++ leftLetLiftChecks
           ++ unpinnedFallthroughChecks
           ++ transitiveOuterEqIrChecks
           ++ checkTransitiveOuterEqs pg
           ++ checkPositive pg
           ++ checkFencedEmptyHeading pg
           ++ checkLocalSharedNested pg
           ++ checkExpectGZ0307 pg "negAggOnly" negAggOnlyDesc "Gp.Part"
           ++ checkExpectGZ0307 pg "negUngrouped" negUngroupedDesc "Gp.Part"
           ++ checkExpectGZ0307 pg "negUnbound" negUnboundDesc "Gp.Part"
           ++ chainSidesChecks pg
           ++ checkDeadUnionArms pg
           ++ checkExpectGZ0090 pg "negAllDead" negAllDeadDesc
  case fs of
    [] => putStrLn "GroupPushTest: PASS (3 IR laws + 3 liftLeftLets + 2 transitive outer eqs + 3 positive pushed/LATERAL/INDEX_SCAN + 5 fenced empty-heading + 3 local-shared nested + 3 negative GZ0307 controls + 3 chainSides/multi-region checks + 3 dead-arm G-3 + 1 negative GZ0090)"
    _ => do
      putStrLn ("FAIL GroupPushTest: " ++ show (length fs) ++ " failures")
      traverse_ (\f => putStrLn ("  " ++ f)) fs
      exitFailure
