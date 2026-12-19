||| Regression tests for Lower.LawCheck over non-stored (Computed / Elided) derived sides carrying 0-column existence
||| subqueries (antijoin, semijoin, transitive derived reads inside an antijoin, disjunctions of predicates and
||| antijoins, bare COUNT(*) over a 0-column projection, ungrouped MAX with HAVING count(*) > 0, and ungrouped SUM over
||| a refinement type).
module LawCheckTest

import Data.List
import Data.String
import System
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.PgAxiom
import Grizzle.Types
import Grizzle.Name
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Desc.Ast
import Grizzle.Desc.Encode
import Grizzle.Desc.History
import Grizzle.Check.Schema
import Grizzle.Check.Installation
import Grizzle.Schema.Env
import Grizzle.Logical.Build
import Grizzle.Logical.Sql
import Grizzle.Sql.Print
import Grizzle.Sql.PlPgSql
import Grizzle.Ddl.Law
import Grizzle.Ddl.Alter
import Grizzle.Lower.Program
import Grizzle.Lower.LawCheck

%default total

layer, docRel, excludedRel, tagRel, refRel, refCountRel, refNatRel, refSumRel : Name
layer = MkName "LawDemo" Refl
docRel = MkName "Doc" Refl
excludedRel = MkName "Excluded" Refl
tagRel = MkName "Tag" Refl
refRel = MkName "Ref" Refl
refCountRel = MkName "RefCount" Refl
refNatRel = MkName "RefNat" Refl
refSumRel = MkName "RefSum" Refl

liveDocRel, taggedDocRel, scoredDocRel, unscoredDocRel, selectedDocRel : Name
liveDocRel = MkName "LiveDoc" Refl
taggedDocRel = MkName "TaggedDoc" Refl
scoredDocRel = MkName "ScoredDoc" Refl
unscoredDocRel = MkName "UnscoredDoc" Refl
selectedDocRel = MkName "SelectedDoc" Refl

docCountRel, maxSeqRel, sumAmtRel : Name
docCountRel = MkName "DocCount" Refl
maxSeqRel = MkName "MaxSeq" Refl
sumAmtRel = MkName "SumAmt" Refl

workOrderRel, scoredOrdersRel, liveScoredOrdersRel, ownerScoreRel : Name
workOrderRel = MkName "WorkOrder" Refl
scoredOrdersRel = MkName "ScoredOrders" Refl
liveScoredOrdersRel = MkName "LiveScoredOrders" Refl
ownerScoreRel = MkName "OwnerScore" Refl

amtRef : Name
amtRef = MkName "Amount" Refl

idCol, seqCol, amtCol, cntCol, topCol, totalCol, codeCol, ownerCol, scoreCol : Name
idCol = MkName "id" Refl
seqCol = MkName "seq" Refl
amtCol = MkName "amt" Refl
cntCol = MkName "cnt" Refl
topCol = MkName "top" Refl
totalCol = MkName "total" Refl
codeCol = MkName "code" Refl
ownerCol = MkName "owner" Refl
scoreCol = MkName "score" Refl

shortText : TypeDesc
shortText = TypeText [] (BytesAtMost (MkSafeInt 64 Refl))

int4Ty, int8Ty, natTy, numTy, amtTy : TypeDesc
int4Ty = TypeScalar ScalarInt4
int8Ty = TypeScalar ScalarInt8
natTy = TypeScalar ScalarNatural
numTy = TypeNumeric PrecisionAny
amtTy = TypeRefinement amtRef

baseRel : Name -> NonEmpty Name -> NonEmpty BaseAttributeDesc -> RelationDesc
baseRel n ks as = MkRelation n (DefinitionBase ks (WriteInsertOnly ClockOwnRows) as)

derivedRel : Name -> NonEmpty AttributeDesc -> NonEmpty RuleDesc -> RelationDesc
derivedRel n hd arms = MkRelation n (DefinitionDerived DerivedKeyInferred hd (RelRules arms) [])

derivedKeyedRel : Name -> NonEmpty Name -> NonEmpty AttributeDesc -> NonEmpty RuleDesc -> RelationDesc
derivedKeyedRel n ks hd arms = MkRelation n (DefinitionDerived (DerivedKeyDeclared ks) hd (RelRules arms) [])

incl : Name -> Name -> Name -> Name -> Name -> ConstraintDesc
incl cname cRel cCol pRel pCol =
  MkConstraint cname Hidden
    (RuleInclusion
      (MkSide cRel (MkNonEmpty (TermAttribute cCol) []) [])
      (MkSide pRel (MkNonEmpty (TermAttribute pCol) []) []))

a0 : Name -> ExprDesc
a0 col = ExprAttribute (safeNat 0) col

intLit : String -> ExprDesc
intLit s = case checkBool (isIntegerText s) of
  IsTrue p => ExprLiteral (ValueInteger (MkIntegerText s p))
  IsFalse _ => ExprLiteral (ValueBoolean False)

zeroInt : ExprDesc
zeroInt = intLit "0"

fiveHundredInt : ExprDesc
fiveHundredInt = intLit "500"

-- Schema exercising every 0-column and ungrouped-aggregate shape in Lower.LawCheck.relToSelect.
fixtureDesc : SemanticDesc
fixtureDesc = oneLayer (MkSchema
  layer noNames
  [ MkRefinement amtRef int4Ty CheckNone ]
  [] []
  [ baseRel docRel (MkNonEmpty idCol [seqCol])
      (MkNonEmpty (MkBaseAttribute idCol shortText WritingCaller)
        [ MkBaseAttribute seqCol natTy WritingCaller
        , MkBaseAttribute amtCol amtTy WritingCaller ])
  , baseRel excludedRel (MkNonEmpty idCol [])
      (MkNonEmpty (MkBaseAttribute idCol shortText WritingCaller) [])
  , baseRel tagRel (MkNonEmpty idCol [])
      (MkNonEmpty (MkBaseAttribute idCol shortText WritingCaller) [])
  , baseRel refRel (MkNonEmpty idCol [])
      (MkNonEmpty (MkBaseAttribute idCol shortText WritingCaller) [])
  , baseRel refCountRel (MkNonEmpty cntCol [])
      (MkNonEmpty (MkBaseAttribute cntCol int8Ty WritingCaller) [])
  , baseRel refNatRel (MkNonEmpty topCol [])
      (MkNonEmpty (MkBaseAttribute topCol natTy WritingCaller) [])
  , baseRel refSumRel (MkNonEmpty totalCol [])
      (MkNonEmpty (MkBaseAttribute totalCol int8Ty WritingCaller) [])
  -- 1. Antijoin on Computed/Elided derived side (0-column DAnti right side)
  , derivedRel liveDocRel
      (MkNonEmpty (MkAttribute idCol shortText) [])
      (MkNonEmpty (MkRule
        [ MkAtom (SourceRelation docRel) [] ]
        [ ExprAntijoin (SourceRelation excludedRel) [ MkBinding idCol (a0 idCol) ] ]
        (MkNonEmpty (MkProjected idCol (HeadTerm (a0 idCol))) [])) [])
  -- 2. Semijoin on Computed/Elided derived side (0-column DSemi right side)
  , derivedRel taggedDocRel
      (MkNonEmpty (MkAttribute idCol shortText) [])
      (MkNonEmpty (MkRule
        [ MkAtom (SourceRelation docRel) [] ]
        [ ExprSemijoin (SourceRelation tagRel) [ MkBinding idCol (a0 idCol) ] ]
        (MkNonEmpty (MkProjected idCol (HeadTerm (a0 idCol))) [])) [])
  -- 3. Transitive derived relation read inside an antijoin (Let CTE + 0-column DAnti)
  , derivedRel scoredDocRel
      (MkNonEmpty (MkAttribute idCol shortText) [])
      (MkNonEmpty (MkRule
        [ MkAtom (SourceRelation tagRel) [] ]
        []
        (MkNonEmpty (MkProjected idCol (HeadTerm (a0 idCol))) [])) [])
  , derivedRel unscoredDocRel
      (MkNonEmpty (MkAttribute idCol shortText) [])
      (MkNonEmpty (MkRule
        [ MkAtom (SourceRelation docRel) [] ]
        [ ExprAntijoin (SourceRelation scoredDocRel) [ MkBinding idCol (a0 idCol) ] ]
        (MkNonEmpty (MkProjected idCol (HeadTerm (a0 idCol))) [])) [])
  -- 4. Disjunction (AnyOf) mixing a scalar comparison and an antijoin (0-column FacetUnion + 0-column DAnti left)
  , derivedRel selectedDocRel
      (MkNonEmpty (MkAttribute idCol shortText) [])
      (MkNonEmpty (MkRule
        [ MkAtom (SourceRelation docRel) [] ]
        [ ExprOr (MkNonEmpty
            (ExprCompare CompareEq (a0 seqCol) zeroInt)
            [ ExprAntijoin (SourceRelation excludedRel) [ MkBinding idCol (a0 idCol) ] ]) ]
        (MkNonEmpty (MkProjected idCol (HeadTerm (a0 idCol))) [])) [])
  -- 5. Ungrouped bare COUNT(*) over a 0-column input projection
  , derivedRel docCountRel
      (MkNonEmpty (MkAttribute cntCol int8Ty) [])
      (MkNonEmpty (MkRule
        [ MkAtom (SourceRelation docRel) [] ]
        []
        (MkNonEmpty (MkProjected cntCol HeadCount) [])) [])
  -- 6. Ungrouped MAX (defined only over non-empty input: HAVING count(*) > 0)
  , derivedRel maxSeqRel
      (MkNonEmpty (MkAttribute topCol natTy) [])
      (MkNonEmpty (MkRule
        [ MkAtom (SourceRelation docRel) [] ]
        []
        (MkNonEmpty (MkProjected topCol (HeadAggregate AggregateMax (a0 seqCol))) [])) [])
  -- 7. Ungrouped SUM over a refinement over int4 (COALESCE(sum(...), CAST(0 AS int8)))
  , derivedRel sumAmtRel
      (MkNonEmpty (MkAttribute totalCol int8Ty) [])
      (MkNonEmpty (MkRule
        [ MkAtom (SourceRelation docRel) [] ]
        []
        (MkNonEmpty (MkProjected totalCol (HeadAggregate AggregateSum (a0 amtCol))) [])) [])
  -- 8. PGL-10 F2 repro: base WorkOrder + derivedRelationKeyed ScoredOrders (with ProbedTupleOf HighScoreOnly &
  --    ProbedKeyOf UniqueScoreKey), LiveScoredOrders (with antijoin & ProbedTupleOf LiveHighScoreOnly), and
  --    OwnerScore (with KeyedByProbe OwnKey on owner).
  , baseRel workOrderRel (MkNonEmpty codeCol [])
      (MkNonEmpty (MkBaseAttribute codeCol shortText WritingCaller)
        [ MkBaseAttribute ownerCol shortText WritingCaller
        , MkBaseAttribute scoreCol int4Ty WritingCaller ])
  , derivedKeyedRel scoredOrdersRel (MkNonEmpty codeCol [])
      (MkNonEmpty (MkAttribute codeCol shortText) [ MkAttribute scoreCol int4Ty ])
      (MkNonEmpty (MkRule
        [ MkAtom (SourceRelation workOrderRel) [] ]
        []
        (MkNonEmpty (MkProjected codeCol (HeadTerm (a0 codeCol)))
          [ MkProjected scoreCol (HeadTerm (a0 scoreCol)) ])) [])
  , derivedKeyedRel liveScoredOrdersRel (MkNonEmpty codeCol [])
      (MkNonEmpty (MkAttribute codeCol shortText) [ MkAttribute scoreCol int4Ty ])
      (MkNonEmpty (MkRule
        [ MkAtom (SourceRelation workOrderRel) [] ]
        [ ExprAntijoin (SourceRelation excludedRel) [ MkBinding idCol (a0 codeCol) ] ]
        (MkNonEmpty (MkProjected codeCol (HeadTerm (a0 codeCol)))
          [ MkProjected scoreCol (HeadTerm (a0 scoreCol)) ])) [])
  , derivedKeyedRel ownerScoreRel (MkNonEmpty ownerCol [])
      (MkNonEmpty (MkAttribute ownerCol shortText) [ MkAttribute scoreCol int4Ty ])
      (MkNonEmpty (MkRule
        [ MkAtom (SourceRelation workOrderRel) [] ]
        []
        (MkNonEmpty (MkProjected ownerCol (HeadTerm (a0 ownerCol)))
          [ MkProjected scoreCol (HeadTerm (a0 scoreCol)) ])) [])
  ]
  [ incl (MkName "refInLiveDoc" Refl) refRel idCol liveDocRel idCol
  , incl (MkName "liveDocInRef" Refl) liveDocRel idCol refRel idCol
  , incl (MkName "refInTaggedDoc" Refl) refRel idCol taggedDocRel idCol
  , incl (MkName "refInUnscoredDoc" Refl) refRel idCol unscoredDocRel idCol
  , incl (MkName "refInSelectedDoc" Refl) refRel idCol selectedDocRel idCol
  , incl (MkName "refCountInDocCount" Refl) refCountRel cntCol docCountRel cntCol
  , incl (MkName "refNatInMaxSeq" Refl) refNatRel topCol maxSeqRel topCol
  , incl (MkName "refSumInSumAmt" Refl) refSumRel totalCol sumAmtRel totalCol
  -- PGL-10 F2: derived-relation tuple constraints & derived-relation probed key
  , MkConstraint (MkName "HighScoreOnly" Refl) Hidden
      (RuleTuple scoredOrdersRel (ExprCompare CompareGe (ExprField scoreCol) fiveHundredInt))
  , MkConstraint (MkName "LiveHighScoreOnly" Refl) Hidden
      (RuleTuple liveScoredOrdersRel (ExprCompare CompareGe (ExprField scoreCol) fiveHundredInt))
  , MkConstraint (MkName "UniqueScoreKey" Refl) Hidden
      (RuleKey (MkSide scoredOrdersRel (MkNonEmpty (TermAttribute scoreCol) []) []))
  ]
  [] [] [] [] [] [] [] [] [] [] [] [] [] [])

containsSub : String -> String -> Bool
containsSub needle hay = go (unpack needle) (unpack hay)
  where
    go : List Char -> List Char -> Bool
    go [] _ = True
    go _ [] = False
    go ns hs@(_ :: rest) = isPrefixOf ns hs || go ns rest

tableNames : List QualIdent -> List String
tableNames = map (\q => identText q.name)

sideReads : LawSide -> List String
sideReads (PhysicalSide t) = [identText t.name]
sideReads (DerivedSide _ ts) = tableNames ts

isDerivedNamed : String -> LawSide -> Bool
isDerivedNamed want (DerivedSide r _) = identText r.name == want
isDerivedNamed _ (PhysicalSide _) = False

findLaw : String -> List LawCheck -> Lookup LawCheck
findLaw want = findFirst (\c => identText c.name == want)

checkLaw : String -> (LawCheck -> Bool) -> List LawCheck -> (String, Bool)
checkLaw label ok cs = case findLaw label cs of
  Found c => (label, ok c)
  Missing => (label ++ " (missing)", False)

explainFailure : Outcome (List LawCheck) -> String
explainFailure (Done _) = "done"
explainFailure (Internal ice) = "ICE: " ++ renderDoc (iceDoc ice)
explainFailure (Refused rs) = "Refused: " ++ joinBy "; " (map (\r => renderDoc (refusalDoc r.kind)) (neToList rs))

runChecks : (0 pg : Pg19Assumed) -> Outcome (List LawCheck)
runChecks pg =
  andThen (checkInstallation pg Fresh authorsOnly (unspanned fixtureDesc (MkEmitMap []))) (\ci =>
    let ls = installationLogical ci
        root = schemaRoot (envOf (schemaOf ls)) in
    andThen (baseRender (schemaOf ls) (sqlNamesOf root (installationCodebook ci))) (\rd =>
      lawChecks ls rd emptyMap))

assertions : List LawCheck -> List (String, Bool)
assertions cs =
  [ ("all 12 derived laws lowered (8 inclusions + 2 probed tuples + 2 probed keys)", length cs == 12)
  , checkLaw "refInLiveDoc" (\c =>
      isDerivedNamed "LiveDoc" c.parent
      && elem "Doc" (sideReads c.parent)
      && elem "Excluded" (sideReads c.parent)
      && containsSub "1 AS c__0" (render c.exists)
      && containsSub "NOT EXISTS" (render c.exists)) cs
  , checkLaw "liveDocInRef" (\c =>
      isDerivedNamed "LiveDoc" c.child
      && elem "Doc" (sideReads c.child)
      && elem "Excluded" (sideReads c.child)
      && containsSub "1 AS c__0" (render c.violations)
      && containsSub "NOT EXISTS" (render c.violations)) cs
  , checkLaw "refInTaggedDoc" (\c =>
      isDerivedNamed "TaggedDoc" c.parent
      && elem "Doc" (sideReads c.parent)
      && elem "Tag" (sideReads c.parent)
      && containsSub "1 AS c__0" (render c.exists)
      && containsSub "EXISTS" (render c.exists)) cs
  , checkLaw "refInUnscoredDoc" (\c =>
      isDerivedNamed "UnscoredDoc" c.parent
      && elem "Doc" (sideReads c.parent)
      && elem "Tag" (sideReads c.parent)
      && not (elem "ScoredDoc" (sideReads c.parent))
      && containsSub "WITH " (render c.exists)
      && containsSub "1 AS c__0" (render c.exists)
      && containsSub "NOT EXISTS" (render c.exists)) cs
  , checkLaw "refInSelectedDoc" (\c =>
      isDerivedNamed "SelectedDoc" c.parent
      && elem "Doc" (sideReads c.parent)
      && elem "Excluded" (sideReads c.parent)
      && containsSub "1 AS c__0" (render c.exists)
      && containsSub "UNION" (render c.exists)
      && containsSub "NOT EXISTS" (render c.exists)) cs
  , checkLaw "refCountInDocCount" (\c =>
      isDerivedNamed "DocCount" c.parent
      && elem "Doc" (sideReads c.parent)
      && containsSub "1 AS c__0" (render c.exists)
      && containsSub "count(*)" (render c.exists)) cs
  , checkLaw "refNatInMaxSeq" (\c =>
      isDerivedNamed "MaxSeq" c.parent
      && elem "Doc" (sideReads c.parent)
      && containsSub "max(" (render c.exists)
      && containsSub "HAVING count(*) > 0" (render c.exists)) cs
  , checkLaw "refSumInSumAmt" (\c =>
      isDerivedNamed "SumAmt" c.parent
      && elem "Doc" (sideReads c.parent)
      && containsSub "coalesce(sum(" (render c.exists)) cs
  , checkLaw "HighScoreOnly" (\c =>
      let doSql = joinBy ";\n" (neToList (printChange {ev = NoBodies} (CheckLaw c))) in
      isDerivedNamed "ScoredOrders" c.child
      && elem "WorkOrder" (sideReads c.child)
      && containsSub "WHERE NOT (" (render c.exists)
      && containsSub "500" (render c.exists)
      && containsSub "23514" doSql
      && containsSub "HighScoreOnly" doSql) cs
  , checkLaw "LiveHighScoreOnly" (\c =>
      let doSql = joinBy ";\n" (neToList (printChange {ev = NoBodies} (CheckLaw c))) in
      isDerivedNamed "LiveScoredOrders" c.child
      && elem "WorkOrder" (sideReads c.child)
      && elem "Excluded" (sideReads c.child)
      && containsSub "NOT EXISTS" (render c.exists)
      && containsSub "WHERE NOT (" (render c.exists)
      && containsSub "23514" doSql
      && containsSub "LiveHighScoreOnly" doSql) cs
  , checkLaw "OwnerScore__pkey" (\c =>
      let doSql = joinBy ";\n" (neToList (printChange {ev = NoBodies} (CheckLaw c))) in
      isDerivedNamed "OwnerScore" c.child
      && elem "WorkOrder" (sideReads c.child)
      && containsSub "<>" (render c.exists)
      && containsSub "23514" doSql
      && containsSub "OwnerScore__pkey" doSql) cs
  , checkLaw "ScoredOrders__UniqueScoreKey__key" (\c =>
      let doSql = joinBy ";\n" (neToList (printChange {ev = NoBodies} (CheckLaw c))) in
      isDerivedNamed "ScoredOrders" c.child
      && elem "WorkOrder" (sideReads c.child)
      && containsSub "<>" (render c.exists)
      && containsSub "23514" doSql
      && containsSub "ScoredOrders__UniqueScoreKey__key" doSql) cs
  ]

report : (String, Bool) -> IO ()
report (_, True) = pure ()
report (label, False) = putStrLn ("FAIL: " ++ label)

printLaw : LawCheck -> IO ()
printLaw c = do
  putStrLn ("-- LAW: " ++ identText c.name)
  putStrLn (render c.exists ++ ";")
  putStrLn (render c.violations ++ ";")

printDoLaw : LawCheck -> IO ()
printDoLaw c = do
  putStrLn ("-- DO_LAW: " ++ identText c.name)
  traverse_ (\s => putStrLn (s ++ ";")) (neToList (printChange {ev = NoBodies} (CheckLaw c)))

main : IO ()
main = do
  pg <- assumePg19
  args <- getArgs
  case runChecks pg of
    Done cs =>
      case args of
        [_, "sql"] => traverse_ printLaw cs
        [_, "do-sql"] => traverse_ printDoLaw cs
        _ => do
          let results = assertions cs
              bad = filter (\p => not (snd p)) results
          traverse_ report bad
          if null bad
            then putStrLn ("grizzle-lower-lawcheck: every derived law check holds (" ++ show (length results) ++ ")")
            else exitFailure
    other => do
      putStrLn ("FAIL: grizzle-lower-lawcheck: " ++ explainFailure other)
      exitFailure
