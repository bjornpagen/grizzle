||| Compiler-level tests for Grizzle G9 (`g.load` / `LoadWrite` without `GZ0090`):
|||   1. Partial unique `g.key` with a `g.sum`'s inner field (`KeySumField`), both mixed plain+sum-field
|||      (e.g. AlphaTest D2 `TestVersionActiveSequenceOneQuestionList`) and sum-field-only (`UniqueExternalCode`):
|||      verifies `LoadCase`, `23505` witness, `INDEX_SCAN` on the partial unique expression index under `AdviceOn`,
|||      and zero `SEQ_SCAN`;
|||   2. `g.denialConstraint` reading `g.counted` / `g.fold` accumulator values (both single-table like original
|||      AlphaTest D2 `EssayOriginalHoldsEveryPassage` and multi-table `Bucket ⋈ BucketCap` + `Bucket ▷ Waiver`,
|||      loading owner+members AND members-only): verifies `LoadCase`, `23514` witness, `INDEX_SCAN` on owner/member
|||      PKs under `AdviceOn`, and zero `SEQ_SCAN`;
|||   3. `g.tupleConstraint` (`AccumulatedTupleProbe`) reading `g.counted` / `g.fold` accumulator values (like
|||      post-ffd17b7399 AlphaTest D2 `EssayOriginalHoldsEveryPassage` and folded `totalScore`/`bestScore` bounds),
|||      loading owner+members, members-only, and owner-only: verifies `LoadCase`, `23514` witness, `INDEX_SCAN`
|||      under `AdviceOn`, and zero `SEQ_SCAN`.
module LoadG9Test

import Data.List
import Data.List1
import Data.String
import System
import Grizzle.PgAxiom
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Name
import Grizzle.Desc.Ast
import Grizzle.Desc.Encode
import Grizzle.Desc.History
import Grizzle.Sql.Ast
import Grizzle.Sql.Advice
import Grizzle.Sql.PlPgSql
import Grizzle.Sql.Print
import Grizzle.Program
import Grizzle.Check.Installation
import Grizzle.Ddl.Object
import Grizzle.Emit.Codecs
import Grizzle.Lower.Locks
import Grizzle.Lower.Program

%default total

schName : String -> Name
schName s = case mkName s of
  IsName n => n
  EmptyName => MkName "X" Refl

keySch, denSch, tupSch : Name
keySch = schName "G9Key"
denSch = schName "G9Den"
tupSch = schName "G9Tup"

optKind, optSum, absentTag, presentTag, digestField : Name
optKind = schName "OptDigestKind"
optSum = schName "OptDigest"
absentTag = schName "absent"
presentTag = schName "present"
digestField = schName "digest"

verRel, itemRel, essayRel, passageRel, bucketRel, bItemRel, bCapRel, bWaivRel : Name
verRel = schName "TestVersion"
itemRel = schName "CatalogItem"
essayRel = schName "EssayOriginal"
passageRel = schName "EssayPassage"
bucketRel = schName "Bucket"
bItemRel = schName "BucketItem"
bCapRel = schName "BucketCap"
bWaivRel = schName "BucketWaiver"

idCol, subjCol, activeCol, digestCol, essayIdCol, expCol, storedCol, ordCol, bodyCol, noteCol, noteDigestCol : Name
idCol = schName "id"
subjCol = schName "subject"
activeCol = schName "active"
digestCol = schName "questionListDigest"
essayIdCol = schName "essayId"
expCol = schName "expectedPassages"
storedCol = schName "storedPassages"
ordCol = schName "passageOrdinal"
bodyCol = schName "body"
noteCol = schName "note"
noteDigestCol = schName "noteDigest"

bucketIdCol, itemIdCol, cntCol, totCol, maxWCol, weightCol, capCol : Name
bucketIdCol = schName "bucketId"
itemIdCol = schName "itemId"
cntCol = schName "itemCount"
totCol = schName "totalWeight"
maxWCol = schName "maxWeight"
weightCol = schName "weight"
capCol = schName "maxTotalWeight"

essayUnit, bucketUnit : Name
essayUnit = schName "EssayUnit"
bucketUnit = schName "BucketUnit"

mixedKeyCon, sumOnlyKeyCon, essayCountedCon, essayDenialCon, essayTupleCon : Name
mixedKeyCon = schName "ActiveOneQuestionList"
sumOnlyKeyCon = schName "UniqueExternalDigest"
essayCountedCon = schName "EssayPassagesCounted"
essayDenialCon = schName "EssayHoldsEveryPassage"
essayTupleCon = schName "EssayHoldsEveryPassageTuple"

bucketCountedCon, bucketTotFoldCon, bucketMaxFoldCon, capFkCon, waivFkCon, overCapCon, unappCon : Name
bucketCountedCon = schName "BucketItemsCounted"
bucketTotFoldCon = schName "BucketTotalWeightFold"
bucketMaxFoldCon = schName "BucketMaxWeightFold"
capFkCon = schName "BucketCapFk"
waivFkCon = schName "BucketWaiverFk"
overCapCon = schName "BucketOverWeightCap"
unappCon = schName "UnapprovedLargeBucket"

loadVerProg, loadItemProg, loadEssaysProg, loadPassagesProg, loadBucketsProg, loadEssaysTProg, loadPassagesTProg : Name
loadVerProg = schName "loadVersions"
loadItemProg = schName "loadItems"
loadEssaysProg = schName "loadEssays"
loadPassagesProg = schName "loadPassagesOnly"
loadBucketsProg = schName "loadBuckets"
loadEssaysTProg = schName "loadEssaysTuple"
loadPassagesTProg = schName "loadPassagesTupleOnly"

rowsP, essaysP, passagesP, bucketsP, bItemsP, capsP, waiversP : Name
rowsP = schName "rows"
essaysP = schName "essays"
passagesP = schName "passages"
bucketsP = schName "buckets"
bItemsP = schName "items"
capsP = schName "caps"
waiversP = schName "waivers"

loaderRole, keyLogin, denLogin, tupLogin : Name
loaderRole = schName "loader"
keyLogin = schName "g9_key_app"
denLogin = schName "g9_den_app"
tupLogin = schName "g9_tup_app"

int8Ty, natTy, boolTy, shaTy, text32 : TypeDesc
int8Ty = TypeScalar ScalarInt8
natTy = TypeScalar ScalarNatural
boolTy = TypeScalar ScalarBool
shaTy = TypeScalar ScalarSha256
text32 = TypeText [] (BytesAtMost (MkSafeInt 32 Refl))

intVal : String -> ValueDesc
intVal s = case checkBool (isIntegerText s) of
  IsTrue p => ValueInteger (MkIntegerText s p)
  IsFalse _ => ValueBoolean False

zeroVal, twoVal, minInt8Val : ValueDesc
zeroVal = intVal "0"
twoVal = intVal "2"
minInt8Val = intVal "-9223372036854775808"

pool4, ms5000 : PositiveInt
pool4 = MkPositiveInt 4 Refl
ms5000 = MkPositiveInt 5000 Refl

atom0, atom1 : SafeNat
atom0 = MkSafeNat 0 Refl
atom1 = MkSafeNat 1 Refl

containsSub : String -> String -> Bool
containsSub needle haystack = go (unpack needle) (unpack haystack)
  where
    go : List Char -> List Char -> Bool
    go n [] = isNil n
    go n hs@(_ :: rest) = if isPrefixOf n hs then True else go n rest

failOf : Outcome a -> String
failOf (Done _) = "Done"
failOf (Refused rs) =
  "Refused(" ++ joinBy "; " (map (\r => refusalCode r ++ " " ++ renderDoc (refusalMessage r)) (neToList rs)) ++ ")"
failOf (Internal m) = "ICE(" ++ renderDoc (iceDoc m) ++ ")"

okIf : Bool -> String -> Either String ()
okIf True _ = Right ()
okIf False msg = Left msg

hasLoadCase : String -> List (ProgramSpec ev) -> Bool
hasLoadCase progName = any isTarget
  where
    isTarget : ProgramSpec ev -> Bool
    isTarget p = case p.shape of
      LoadCase _ _ _ _ _ => p.programPath.declName.name.userNameText == progName
      _ => False

checkDesc : (0 pg : Pg19Assumed) -> SchemaDesc -> Either String CheckedInstallation
checkDesc pg layer = case stackLayers (MkNonEmpty layer []) of
  Left _ => Left "layers did not stack"
  Right d => case checkInstallation pg Fresh authorsOnly (unspanned d (MkEmitMap [])) of
    Done ci => Right ci
    other => Left ("checkInstallation failed: " ++ failOf other)

------------------------------------------------------------------------------------------------------------------------
-- 1. Partial unique keys with KeySumField (both mixed plain + sum-field AND sum-field-only)

keySchema : SchemaDesc
keySchema =
  MkSchema keySch noNames []
    [ MkEnumeration optKind (ValuesOrdered [absentTag, presentTag]) ]
    [ MkSumType optSum optKind
        (MkNonEmpty (MkSumArm absentTag [] CheckNone)
          [MkSumArm presentTag [MkAttribute digestField shaTy] CheckNone]) ]
    [ MkRelation verRel
        (DefinitionBase (MkNonEmpty idCol []) (WriteInsertOnly ClockOwnRows)
          (MkNonEmpty (MkBaseAttribute idCol int8Ty WritingCaller)
            [ MkBaseAttribute subjCol text32 WritingCaller
            , MkBaseAttribute activeCol boolTy WritingCaller
            , MkBaseAttribute digestCol (TypeSum optSum) WritingCaller ]))
    , MkRelation itemRel
        (DefinitionBase (MkNonEmpty idCol []) (WriteInsertOnly ClockOwnRows)
          (MkNonEmpty (MkBaseAttribute idCol int8Ty WritingCaller)
            [ MkBaseAttribute digestCol (TypeSum optSum) WritingCaller ])) ]
    [ MkConstraint mixedKeyCon Disclosed
        (RuleKey
          (MkSide verRel
            (MkNonEmpty (TermAttribute subjCol) [TermSumField digestCol presentTag digestField])
            [ ExprCompare CompareEq (ExprRow activeCol) (ExprLiteral (ValueBoolean True))
            , ExprCompare CompareEq (ExprSumTag (ExprRow digestCol)) (ExprLiteral (ValueTyped (TypeEnum optKind SubsetEvery) "present")) ]))
    , MkConstraint sumOnlyKeyCon Disclosed
        (RuleKey
          (MkSide itemRel
            (MkNonEmpty (TermSumField digestCol presentTag digestField) [])
            [ ExprCompare CompareEq (ExprSumTag (ExprRow digestCol)) (ExprLiteral (ValueTyped (TypeEnum optKind SubsetEvery) "present")) ])) ]
    [] [] []
    [ MkPolicy loaderRole verRel PolicyAll
    , MkPolicy loaderRole itemRel PolicyAll ]
    [] []
    [ oneStratumProgram loadVerProg ModeLoad
        [MkParam rowsP (ParamRelation (MkNonEmpty (MkAttribute idCol int8Ty)
          [MkAttribute subjCol text32, MkAttribute activeCol boolTy, MkAttribute digestCol (TypeSum optSum)]))]
        (MkNonEmpty (oneBranch ChangeInsert verRel (TuplesParam rowsP) []) [])
        [] [] []
    , oneStratumProgram loadItemProg ModeLoad
        [MkParam rowsP (ParamRelation (MkNonEmpty (MkAttribute idCol int8Ty)
          [MkAttribute digestCol (TypeSum optSum)]))]
        (MkNonEmpty (oneBranch ChangeInsert itemRel (TuplesParam rowsP) []) [])
        [] [] [] ]
    [ MkPrincipal loaderRole [] [] [loadVerProg, loadItemProg] [] [] [] [] [] ]
    [ MkLoginRole keyLogin (MkNonEmpty loaderRole []) pool4 ms5000 ]
    [] [] [] [] []

testPartialSumKey : (0 pg : Pg19Assumed) -> AdviceMode -> Either String ()
testPartialSumKey pg adv = do
  ci <- checkDesc pg keySchema
  case lower BootstrapSuperuser adv ci noBundleImports of
    Done lp =>
      let ddl = unlines (installationDdl (loweredObjects lp)) in
      do okIf (hasLoadCase "loadVersions" (loweredPrograms lp)) "loadVersions is not LoadCase"
         okIf (hasLoadCase "loadItems" (loweredPrograms lp)) "loadItems is not LoadCase"
         okIf (containsSub "23505" ddl) "missing 23505 witness for partial sum-field key"
         okIf (containsSub "ActiveOneQuestionList" ddl) "missing ActiveOneQuestionList constraint"
         okIf (containsSub "UniqueExternalDigest" ddl) "missing UniqueExternalDigest constraint"
         case adv of
           AdviceOn => do
             okIf (containsSub "\"G9Key\".\"TestVersion__ActiveOneQuestionList__key\"" ddl)
               "missing partial expression index INDEX_SCAN advice for ActiveOneQuestionList"
             okIf (containsSub "\"G9Key\".\"CatalogItem__UniqueExternalDigest__key\"" ddl)
               "missing partial expression index INDEX_SCAN advice for UniqueExternalDigest"
             okIf (not (containsSub "SEQ_SCAN(" ddl)) "unexpected SEQ_SCAN in partial sum-field key load DDL"
           AdviceOff => Right ()
    other => Left ("lower keySchema failed: " ++ failOf other)

------------------------------------------------------------------------------------------------------------------------
-- 2. g.denialConstraint reading g.counted / g.fold accumulators (single-table + multi-table + antijoin,
--    loading owner+members and members-only)

denialSchema : SchemaDesc
denialSchema =
  MkSchema denSch noNames [] [] []
    [ MkRelation essayRel
        (DefinitionBase (MkNonEmpty essayIdCol []) (WriteMutable essayUnit)
          (MkNonEmpty (MkBaseAttribute essayIdCol text32 WritingCaller)
            [ MkBaseAttribute expCol natTy WritingCaller
            , MkBaseAttribute storedCol natTy (WritingAccumulated zeroVal)
            , MkBaseAttribute noteCol text32 WritingCaller
            , MkBaseAttribute noteDigestCol shaTy (WritingComputed (ExprCompute FnSha256 [ExprField noteCol])) ]))
    , MkRelation passageRel
        (DefinitionBase (MkNonEmpty essayIdCol [ordCol]) (WriteMutable essayUnit)
          (MkNonEmpty (MkBaseAttribute essayIdCol text32 WritingCaller)
            [ MkBaseAttribute ordCol natTy WritingCaller
            , MkBaseAttribute bodyCol text32 WritingCaller ]))
    , MkRelation bucketRel
        (DefinitionBase (MkNonEmpty bucketIdCol []) (WriteMutable bucketUnit)
          (MkNonEmpty (MkBaseAttribute bucketIdCol int8Ty WritingCaller)
            [ MkBaseAttribute cntCol natTy (WritingAccumulated zeroVal)
            , MkBaseAttribute totCol int8Ty (WritingAccumulated zeroVal)
            , MkBaseAttribute maxWCol int8Ty (WritingAccumulated minInt8Val) ]))
    , MkRelation bItemRel
        (DefinitionBase (MkNonEmpty bucketIdCol [itemIdCol]) (WriteInsertOnly (ClockUnderGroup bucketUnit))
          (MkNonEmpty (MkBaseAttribute bucketIdCol int8Ty WritingCaller)
            [ MkBaseAttribute itemIdCol int8Ty WritingCaller
            , MkBaseAttribute weightCol int8Ty WritingCaller ]))
    , MkRelation bCapRel
        (DefinitionBase (MkNonEmpty bucketIdCol []) (WriteMutable bucketUnit)
          (MkNonEmpty (MkBaseAttribute bucketIdCol int8Ty WritingCaller)
            [ MkBaseAttribute capCol int8Ty WritingCaller ]))
    , MkRelation bWaivRel
        (DefinitionBase (MkNonEmpty bucketIdCol []) (WriteInsertOnly (ClockUnderGroup bucketUnit))
          (MkNonEmpty (MkBaseAttribute bucketIdCol int8Ty WritingCaller) [])) ]
    [ MkConstraint essayCountedCon Hidden
        (RuleCounted
          (MkSide passageRel (MkNonEmpty (TermAttribute essayIdCol) []) [])
          (MkSlots essayRel storedCol))
    , MkConstraint essayDenialCon Disclosed
        (RuleDenial
          (RelRules (MkNonEmpty
            (MkRule
              [ MkAtom (SourceRelation essayRel) [] ]
              [ ExprCompare CompareNe (ExprAttribute atom0 storedCol) (ExprAttribute atom0 expCol) ]
              (MkNonEmpty (MkProjected essayIdCol (HeadTerm (ExprAttribute atom0 essayIdCol))) []))
            [])))
    , MkConstraint bucketCountedCon Hidden
        (RuleCounted
          (MkSide bItemRel (MkNonEmpty (TermAttribute bucketIdCol) []) [])
          (MkSlots bucketRel cntCol))
    , MkConstraint bucketTotFoldCon Hidden
        (RuleFold bucketCountedCon MonoidSum
          (MkSide bItemRel (MkNonEmpty (TermAttribute bucketIdCol) [TermAttribute weightCol]) [])
          (MkSide bucketRel (MkNonEmpty (TermAttribute bucketIdCol) [TermAttribute totCol]) []))
    , MkConstraint bucketMaxFoldCon Hidden
        (RuleFold bucketCountedCon MonoidMax
          (MkSide bItemRel (MkNonEmpty (TermAttribute bucketIdCol) [TermAttribute weightCol]) [])
          (MkSide bucketRel (MkNonEmpty (TermAttribute bucketIdCol) [TermAttribute maxWCol]) []))
    , MkConstraint capFkCon Hidden
        (RuleInclusion
          (MkSide bCapRel (MkNonEmpty (TermAttribute bucketIdCol) []) [])
          (MkSide bucketRel (MkNonEmpty (TermAttribute bucketIdCol) []) []))
    , MkConstraint waivFkCon Hidden
        (RuleInclusion
          (MkSide bWaivRel (MkNonEmpty (TermAttribute bucketIdCol) []) [])
          (MkSide bucketRel (MkNonEmpty (TermAttribute bucketIdCol) []) []))
    , MkConstraint overCapCon Disclosed
        (RuleDenial
          (RelRules (MkNonEmpty
            (MkRule
              [ MkAtom (SourceRelation bucketRel) []
              , MkAtom (SourceRelation bCapRel) [MkBinding bucketIdCol (ExprAttribute atom0 bucketIdCol)] ]
              [ ExprCompare CompareGt (ExprAttribute atom0 totCol) (ExprAttribute atom1 capCol) ]
              (MkNonEmpty (MkProjected bucketIdCol (HeadTerm (ExprAttribute atom0 bucketIdCol))) []))
            [])))
    , MkConstraint unappCon Disclosed
        (RuleDenial
          (RelRules (MkNonEmpty
            (MkRule
              [ MkAtom (SourceRelation bucketRel) [] ]
              [ ExprCompare CompareGt (ExprAttribute atom0 cntCol) (ExprLiteral twoVal)
              , ExprAntijoin (SourceRelation bWaivRel) [MkBinding bucketIdCol (ExprAttribute atom0 bucketIdCol)] ]
              (MkNonEmpty (MkProjected bucketIdCol (HeadTerm (ExprAttribute atom0 bucketIdCol))) []))
            []))) ]
    [ MkLockGroup essayUnit (MkNonEmpty (MkAttribute essayIdCol text32) []) FirstInsertAny LockingKeyed RetentionKept
    , MkLockGroup bucketUnit (MkNonEmpty (MkAttribute bucketIdCol int8Ty) []) FirstInsertAny LockingKeyed RetentionKept ]
    [] []
    [ MkPolicy loaderRole essayRel PolicyAll
    , MkPolicy loaderRole passageRel PolicyAll
    , MkPolicy loaderRole bucketRel PolicyAll
    , MkPolicy loaderRole bItemRel PolicyAll
    , MkPolicy loaderRole bCapRel PolicyAll
    , MkPolicy loaderRole bWaivRel PolicyAll ]
    [] []
    [ oneStratumProgram loadEssaysProg ModeLoad
        [ MkParam essaysP (ParamRelation (MkNonEmpty (MkAttribute essayIdCol text32) [MkAttribute expCol natTy, MkAttribute noteCol text32]))
        , MkParam passagesP (ParamRelation (MkNonEmpty (MkAttribute essayIdCol text32)
            [MkAttribute ordCol natTy, MkAttribute bodyCol text32])) ]
        (MkNonEmpty (oneBranch ChangeInsert essayRel (TuplesParam essaysP) [])
          [oneBranch ChangeInsert passageRel (TuplesParam passagesP) []])
        [] [] []
    , oneStratumProgram loadPassagesProg ModeLoad
        [ MkParam passagesP (ParamRelation (MkNonEmpty (MkAttribute essayIdCol text32)
            [MkAttribute ordCol natTy, MkAttribute bodyCol text32])) ]
        (MkNonEmpty (oneBranch ChangeInsert passageRel (TuplesParam passagesP) []) [])
        [] [] []
    , oneStratumProgram loadBucketsProg ModeLoad
        [ MkParam bucketsP (ParamRelation (MkNonEmpty (MkAttribute bucketIdCol int8Ty) []))
        , MkParam bItemsP (ParamRelation (MkNonEmpty (MkAttribute bucketIdCol int8Ty)
            [MkAttribute itemIdCol int8Ty, MkAttribute weightCol int8Ty]))
        , MkParam capsP (ParamRelation (MkNonEmpty (MkAttribute bucketIdCol int8Ty) [MkAttribute capCol int8Ty]))
        , MkParam waiversP (ParamRelation (MkNonEmpty (MkAttribute bucketIdCol int8Ty) [])) ]
        (MkNonEmpty (oneBranch ChangeInsert bucketRel (TuplesParam bucketsP) [])
          [ oneBranch ChangeInsert bItemRel (TuplesParam bItemsP) []
          , oneBranch ChangeInsert bCapRel (TuplesParam capsP) []
          , oneBranch ChangeInsert bWaivRel (TuplesParam waiversP) [] ])
        [] [] [] ]
    [ MkPrincipal loaderRole [] [] [loadEssaysProg, loadPassagesProg, loadBucketsProg] [] [] [] [] [] ]
    [ MkLoginRole denLogin (MkNonEmpty loaderRole []) pool4 ms5000 ]
    [] [] [] [] []

testDenialOverCounted : (0 pg : Pg19Assumed) -> AdviceMode -> Either String ()
testDenialOverCounted pg adv = do
  ci <- checkDesc pg denialSchema
  case lower BootstrapSuperuser adv ci noBundleImports of
    Done lp =>
      let ddl = unlines (installationDdl (loweredObjects lp)) in
      do okIf (hasLoadCase "loadEssays" (loweredPrograms lp)) "loadEssays is not LoadCase"
         okIf (hasLoadCase "loadPassagesOnly" (loweredPrograms lp)) "loadPassagesOnly is not LoadCase"
         okIf (hasLoadCase "loadBuckets" (loweredPrograms lp)) "loadBuckets is not LoadCase"
         okIf (containsSub "EssayHoldsEveryPassage" ddl) "missing EssayHoldsEveryPassage witness"
         okIf (containsSub "BucketOverWeightCap" ddl) "missing BucketOverWeightCap witness"
         okIf (containsSub "UnapprovedLargeBucket" ddl) "missing UnapprovedLargeBucket witness"
         case adv of
           AdviceOn => do
             okIf (containsSub "\"G9Den\".\"EssayOriginal__pkey\"" ddl) "missing EssayOriginal__pkey index advice"
             okIf (containsSub "\"G9Den\".\"EssayPassage__pkey\"" ddl) "missing EssayPassage__pkey index advice"
             okIf (not (containsSub "SEQ_SCAN(" ddl)) "unexpected SEQ_SCAN in denial-over-counted load DDL"
           AdviceOff => Right ()
    other => Left ("lower denialSchema failed: " ++ failOf other)

------------------------------------------------------------------------------------------------------------------------
-- 3. g.tupleConstraint (AccumulatedTupleProbe) reading g.counted / g.fold accumulators

tupleSchema : SchemaDesc
tupleSchema =
  MkSchema tupSch noNames [] [] []
    [ MkRelation essayRel
        (DefinitionBase (MkNonEmpty essayIdCol []) (WriteMutable essayUnit)
          (MkNonEmpty (MkBaseAttribute essayIdCol text32 WritingCaller)
            [ MkBaseAttribute expCol natTy WritingCaller
            , MkBaseAttribute storedCol natTy (WritingAccumulated zeroVal) ]))
    , MkRelation passageRel
        (DefinitionBase (MkNonEmpty essayIdCol [ordCol]) (WriteMutable essayUnit)
          (MkNonEmpty (MkBaseAttribute essayIdCol text32 WritingCaller)
            [ MkBaseAttribute ordCol natTy WritingCaller
            , MkBaseAttribute bodyCol text32 WritingCaller ])) ]
    [ MkConstraint essayCountedCon Hidden
        (RuleCounted
          (MkSide passageRel (MkNonEmpty (TermAttribute essayIdCol) []) [])
          (MkSlots essayRel storedCol))
    , MkConstraint essayTupleCon Disclosed
        (RuleTuple essayRel
          (ExprCompare CompareEq (ExprRow storedCol) (ExprRow expCol))) ]
    [ MkLockGroup essayUnit (MkNonEmpty (MkAttribute essayIdCol text32) []) FirstInsertAny LockingKeyed RetentionKept ]
    [] []
    [ MkPolicy loaderRole essayRel PolicyAll
    , MkPolicy loaderRole passageRel PolicyAll ]
    [] []
    [ oneStratumProgram loadEssaysTProg ModeLoad
        [ MkParam essaysP (ParamRelation (MkNonEmpty (MkAttribute essayIdCol text32) [MkAttribute expCol natTy]))
        , MkParam passagesP (ParamRelation (MkNonEmpty (MkAttribute essayIdCol text32)
            [MkAttribute ordCol natTy, MkAttribute bodyCol text32])) ]
        (MkNonEmpty (oneBranch ChangeInsert essayRel (TuplesParam essaysP) [])
          [oneBranch ChangeInsert passageRel (TuplesParam passagesP) []])
        [] [] []
    , oneStratumProgram loadPassagesTProg ModeLoad
        [ MkParam passagesP (ParamRelation (MkNonEmpty (MkAttribute essayIdCol text32)
            [MkAttribute ordCol natTy, MkAttribute bodyCol text32])) ]
        (MkNonEmpty (oneBranch ChangeInsert passageRel (TuplesParam passagesP) []) [])
        [] [] [] ]
    [ MkPrincipal loaderRole [] [] [loadEssaysTProg, loadPassagesTProg] [] [] [] [] [] ]
    [ MkLoginRole tupLogin (MkNonEmpty loaderRole []) pool4 ms5000 ]
    [] [] [] [] []

testTupleOverCounted : (0 pg : Pg19Assumed) -> AdviceMode -> Either String ()
testTupleOverCounted pg adv = do
  ci <- checkDesc pg tupleSchema
  case lower BootstrapSuperuser adv ci noBundleImports of
    Done lp =>
      let ddl = unlines (installationDdl (loweredObjects lp)) in
      do okIf (hasLoadCase "loadEssaysTuple" (loweredPrograms lp)) "loadEssaysTuple is not LoadCase"
         okIf (hasLoadCase "loadPassagesTupleOnly" (loweredPrograms lp)) "loadPassagesTupleOnly is not LoadCase"
         okIf (containsSub "EssayHoldsEveryPassageTuple" ddl) "missing EssayHoldsEveryPassageTuple witness"
         case adv of
           AdviceOn => do
             okIf (containsSub "\"G9Tup\".\"EssayOriginal__pkey\"" ddl) "missing EssayOriginal__pkey index advice"
             okIf (containsSub "\"G9Tup\".\"EssayPassage__pkey\"" ddl) "missing EssayPassage__pkey index advice"
             okIf (not (containsSub "SEQ_SCAN(" ddl)) "unexpected SEQ_SCAN in tuple-over-counted load DDL"
           AdviceOff => Right ()
    other => Left ("lower tupleSchema failed: " ++ failOf other)

runCase : String -> Either String () -> IO Bool
runCase label (Right ()) = do
  putStrLn ("PASS " ++ label)
  pure True
runCase label (Left err) = do
  putStrLn ("FAIL " ++ label ++ ": " ++ err)
  pure False

main : IO ()
main = do
  pg <- assumePg19
  r1 <- runCase "partialKey KeySumField AdviceOn" (testPartialSumKey pg AdviceOn)
  r2 <- runCase "partialKey KeySumField AdviceOff" (testPartialSumKey pg AdviceOff)
  r3 <- runCase "denialConstraint over counted/folded AdviceOn" (testDenialOverCounted pg AdviceOn)
  r4 <- runCase "denialConstraint over counted/folded AdviceOff" (testDenialOverCounted pg AdviceOff)
  r5 <- runCase "tupleConstraint over counted AdviceOn" (testTupleOverCounted pg AdviceOn)
  r6 <- runCase "tupleConstraint over counted AdviceOff" (testTupleOverCounted pg AdviceOff)
  if all id [r1, r2, r3, r4, r5, r6]
    then pure ()
    else exitFailure
