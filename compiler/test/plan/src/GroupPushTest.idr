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
import Data.Vect
import Data.String
import System
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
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
import Grizzle.Analysis.Robust
import Grizzle.Analysis.Entails
import Grizzle.Analysis.Storage
import Grizzle.Analysis.Index
import Grizzle.Ddl.Objects
import Grizzle.Ddl.ConstraintName
import Grizzle.Opt.GroupPush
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
      ungrouped = mkGroupBy HeadUngrouped baseJoin (GroupAgg AggCount (ELit TyInt8 (LitInteger 1)) CountRows GroupNil)
      cOut : Expr {r = EmptyRoster} [HeadUngrouped] TyInt8 = ECol (MkRowIx 0 Refl) (MkColIx 0 TyInt8 Refl)
      predCount = eqInt8 cOut (ELit TyInt8 (LitInteger 0))
      predConst = eqInt8 (EParam "p1" TyInt8) (ELit TyInt8 (LitInteger 1))
      (uPushed, uRem) = pushPreds [predCount, predConst] ungrouped

      -- Numeric grouping key: direct equality pushes, non-congruent cast-to-text does NOT push
      numJoin = mkJoin HeadNumRow (AtomsSnoc AtomsNil (AtomRel RefNumRow)) [] (identityProj {ctx = []} HeadNumRow) BagHead
      knIn : Expr {r = EmptyRoster} [HeadNumRow] (TyNumeric NumericAny) = ECol (MkRowIx 0 Refl) (MkColIx 0 (TyNumeric NumericAny) Refl)
      numGrouped = mkGroupBy HeadNumGrouped numJoin
                     (GroupAgg AggCount (ELit TyInt8 (LitInteger 1)) CountRows (GroupKey knIn GroupNil))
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
    baseRender cs (MkSqlNames root (\_ => spellIn (UserSchema root) (UserRelation root)) (enumCodeOf book) InStatement)))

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
  mapOutcome (\pc => map readSummary (plannedReads pc))
    (mapOutcome (.fst) (planCatalogue ls proofs (spellingOf (schemaOf ls) cat watched) (indexName (schemaOf ls))
      (noImports (identNameText (schemaRoot (envOf (schemaOf ls))))) []))
  where
    readSummary : PlannedRead {r} v p -> ReadSql
    readSummary rd =
      let nm = case readRef rd of MkProgramRef (MkDeclPath _ q) _ => q.name.userNameText
          pr = readPrinted rd in
      MkReadSql nm (printSelect pr.statement) (printAdvice pr.advice)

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

covering
main : IO ()
main = do
  pg <- assumePg19
  let fs = irAlgebraChecks
           ++ checkPositive pg
           ++ checkExpectGZ0307 pg "negAggOnly" negAggOnlyDesc "Gp.Part"
           ++ checkExpectGZ0307 pg "negUngrouped" negUngroupedDesc "Gp.Part"
           ++ checkExpectGZ0307 pg "negUnbound" negUnboundDesc "Gp.Part"
  case fs of
    [] => putStrLn "GroupPushTest: PASS (3 IR laws + 3 positive pushed/LATERAL/INDEX_SCAN + 3 negative GZ0307 controls)"
    _ => do
      putStrLn ("FAIL GroupPushTest: " ++ show (length fs) ++ " failures")
      traverse_ (\f => putStrLn ("  " ++ f)) fs
      exitFailure
