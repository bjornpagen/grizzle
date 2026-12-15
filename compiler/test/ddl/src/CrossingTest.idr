module CrossingTest

import Data.List
import Data.String
import System
import Data.List.Quantifiers
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Ddl.Key
import Grizzle.Ddl.Codec
import Grizzle.Ddl.Law
import Grizzle.Ddl.Object
import Grizzle.Migrate.Crossing
import Grizzle.Json
import Grizzle.Desc.Ast

%default total

-- A supplied column is copied; a generated one recomputed (the positive controls of the blocks below).
copiedSupplied : V1Column -> Move (MkStoredColumn n t nn FillSupplied)
copiedSupplied c = Copied c Refl

recomputedGenerated : V1Column -> Move (MkStoredColumn n t nn (FillGenerated e))
recomputedGenerated c = Recomputed c ItIsGenerated

-- A generated column copied from v1 would overwrite what Next computes: unwritable.
failing "FillGenerated"
  copiedGenerated : V1Column -> Move (MkStoredColumn n t nn (FillGenerated e))
  copiedGenerated c = Copied c Refl

-- A supplied column "recomputed" would drop v1's values: unwritable.
failing "Mismatch between: FillGenerated ?e and FillSupplied"
  recomputedSupplied : V1Column -> Move (MkStoredColumn n t nn FillSupplied)
  recomputedSupplied c = Recomputed c ItIsGenerated

-- A column the database clock fills has no move at all.
failing "FillXact"
  copiedClock : V1Column -> Move (MkStoredColumn n t nn FillXact)
  copiedClock c = Copied c Refl

spellings : List (String, String)
spellings =
  [ ("urlDigest", "url_digest"), ("MediaAddress", "media_address"), ("HTTPRoute", "http_route")
  , ("contentName", "content_name"), ("s3NoSuchKey", "s_3_no_such_key"), ("version2Item", "version_2_item")
  , ("a", "a") ]

c4 : Json
c4 = JString "14:763fef4f100b2e18ced2bb2509e76bb1f41ac3090e48c2b217b1c67d4864f325"

declared : List (Json, Bool)
declared =
  [ (JString "14:ba4b9a812d7619ee6027fa6b4f054d3c70463c41659d5330e7973ee3c6915e04", True)
  , (c4, True)
  , (JString "14:0000", False), (JInt 14, False) ]

isDeclared : V1Format -> Bool
isDeclared (FormatOf _) = True
isDeclared FormatUndeclared = False

layer : String -> String -> Json
layer n s = JObject [("name", JString n), ("schema", JString s)]

sourceWith : List Json -> List Json -> List Json -> String -> List (String, Json) -> Json
sourceWith derivedPairs emptyNext ls s extras =
  let stored = JObject [("base", JString "int4"), ("kind", JString "base")]
      col = JObject [("column", JString "id"), ("generation", JString "plain"), ("stored", stored)]
      rel = JObject ([("columns", JArray [col])] ++ extras ++
                     [("relation", JString "Item"), ("schema", JString s), ("table", JString "item")]) in
  JObject [ ("derivedPairs", JArray derivedPairs), ("emptyNext", JArray emptyNext), ("format", c4)
          , ("layers", JArray ls), ("logins", JArray []), ("relations", JArray [rel])
          , ("renames", JArray []), ("rosters", JArray []) ]

source : List Json -> String -> List (String, Json) -> Json
source = sourceWith [] []

-- Move the one table between both layers and internals. The other layer still owns its schema.
namespaces : String -> String -> Bool
namespaces s target =
  let ls = [layer "History" "qti_history", layer "Archive" "qti_archive"] in
  case (readSource (source ls s []), readCatalogName "fresh", readCatalogName target) of
    (Right src, Found fresh, Found n) =>
      case src.relations of
        [r] => boundCorrectly r.placement && conflicts (namespaceConflicts [fresh, n, n] src)
        _ => False
    _ => False
  where
    boundCorrectly : V1Placement -> Bool
    boundCorrectly InInternals = s == "__grizzle_qti"
    boundCorrectly (InLayer l) = (l.text == "History" && s == "qti_history") || (l.text == "Archive" && s == "qti_archive")
    conflicts : List Refusal -> Bool
    conflicts [] = not (elem target ["qti_history", "qti_archive", s])
    conflicts [r@(MkRefusal (InSource p) (CrossRefused (CrossSchemaOverlap n)))] =
      refusalCode r == "GZ1209" && n.text == target && case target of
        "qti_history" => p == [AtKey "layers", AtIndex 0, AtKey "schema"]
        "qti_archive" => p == [AtKey "layers", AtIndex 1, AtKey "schema"]
        _ => target == s && p == [AtKey "relations", AtIndex 0, AtKey "schema"]
    conflicts _ = False

-- Either duplicate makes placement ambiguous. Neither half of the former envelope is admissible.
malformed : List Json
malformed =
  let l = layer "History" "qti_history"
      old = JObject [("kind", JString "layer"), ("name", JString "History")] in
  [source [l, layer n s] "qti_history" [] | n <- ["History", "Archive"], s <- ["qti_history", "qti_archive"],
                                           n == "History" || s == "qti_history"] ++
  [source [JString "History"] "qti_history" [], source [l] "qti_history" [("placement", old)]]

-- Explicit emptyNext and derivedPairs round-trip cleanly through readSource.
declarationsRead : Bool
declarationsRead =
  let dp = JObject [ ("nextSchema", JString "qti_item_traits"), ("nextTable", JString "ItemTrait")
                   , ("v1Schema", JString "__grizzle_qti"), ("v1Table", JString "stored_b7lpi43anj") ]
      em = JObject [("layer", JString "qti"), ("relation", JString "MetadataObjective")]
      ls = [layer "History" "qti_history"] in
  case readSource (sourceWith [dp] [em] ls "qti_history" []) of
    Right src =>
      case (src.derivedPairs, src.emptyNext) of
        ([p], [e]) =>
          catalogText p.v1.schema == "__grizzle_qti"
          && catalogText p.v1.name == "stored_b7lpi43anj"
          && catalogText p.next.schema == "qti_item_traits"
          && catalogText p.next.name == "ItemTrait"
          && e.layer.text == "qti"
          && e.relation.text == "MetadataObjective"
        _ => False
    Left _ => False

-- A v1 relation of one key column `id` beside one column Next does not declare (`__pred_id`), of the given generation,
-- held against Next's relation of `id` alone: a generated column is skipped (its data the row's other columns
-- determine), a plain one refuses CrossColumnsDiffer whatever its name. Missing where a name does not read.
undeclared : V1Generation -> Lookup Bool
undeclared gen = case (readCatalogName "t", readCatalogName "s", readCatalogName "id", readCatalogName "__pred_id", textUserName "t") of
  (Found t, Found sc, Found idc, Found pred, Found tu) =>
    let int8 = V1Base (MkName "int8" Refl)
        nr = MkNextRelation (MkQualName (MkSchemaName "s") tu) (MkQualCatalog sc t) (MkNonEmpty (MkStoredColumn idc "int8" idc FillSupplied) [])
                            (MkNonEmpty idc [])
        vr = MkV1Relation [] (InLayer (MkName "L" Refl)) (MkName "T" Refl) (MkQualCatalog sc t)
                          [MkV1Column idc V1Plain int8, MkV1Column pred gen int8] in
    Found (either (const False) (const True) (columnsCheck nr vr (const Missing)))
  _ => Missing

-- crossingFiles emits: (a) HierarchyMembers `m."start" > 0` in 01-cross.sql (excluding root self-count), (b) empty
-- guards for emptyTargets, heads and foundings in 01-cross.sql, and (c) row-count guard, paired derivedChecks
-- verification and live pg_attribute attgenerated <> 's' check in 02-verify.sql.
emittedSqlChecks : Lookup Bool
emittedSqlChecks =
  withCat "ns" $ \ns =>
  withCat "outline" $ \outT =>
  withCat "v1s" $ \v1s =>
  withCat "v1_outline" $ \v1OutT =>
  withCat "start" $ \stC =>
  withCat "parent" $ \parC =>
  withCat "children" $ \cntC =>
  withCat "empty_rel" $ \empT =>
  withCat "derived_rel" $ \drvT =>
  withCat "v1_derived" $ \v1DrvT =>
  withCat "kh_c" $ \khT =>
  withCat "fd_g" $ \fdT =>
  withUser "Outline" $ \outU =>
  withUser "EmptyRel" $ \empU =>
  withUser "DerivedRel" $ \drvU =>
    let int8 = V1Base (MkName "int8" Refl)
        vSt = MkV1Column stC V1Plain int8
        vPar = MkV1Column parC V1Plain int8
        v1Out = MkV1Relation [] (InLayer (MkName "L" Refl)) (MkName "Outline" Refl) (MkQualCatalog v1s v1OutT) [vSt, vPar]
        acc = MkAccumulating (MkQualCatalog v1s v1OutT) (Found (MkQualCatalog v1s v1OutT)) [(parC, stC)]
                (HierarchyMembers stC) FoldCount 0 (MkName "int8" Refl)
        carryOut = MkCarry (MkNextRelation (MkQualName (MkSchemaName "ns") outU) (MkQualCatalog ns outT)
                              (MkNonEmpty (MkStoredColumn stC "int8" stC FillSupplied)
                                          [MkStoredColumn parC "int8" parC FillSupplied, MkStoredColumn cntC "int8" cntC FillSupplied])
                              (MkNonEmpty stC []))
                           v1Out (Copied vSt Refl :: Copied vPar Refl :: Accumulated acc Refl :: Nil)
        empRel = MkNextRelation (MkQualName (MkSchemaName "ns") empU) (MkQualCatalog ns empT)
                   (MkNonEmpty (MkStoredColumn stC "int8" stC FillSupplied) []) (MkNonEmpty stC [])
        drvV1 = MkV1Relation [] InInternals (MkName "DerivedRel" Refl) (MkQualCatalog v1s v1DrvT) [vSt]
        drvCheck = MkCarry (MkNextRelation (MkQualName (MkSchemaName "ns") drvU) (MkQualCatalog ns drvT)
                              (MkNonEmpty (MkStoredColumn stC "int8" stC FillSupplied) []) (MkNonEmpty stC []))
                           drvV1 (Copied vSt Refl :: Nil)
        headSeed = MkHeadSeed (MkQualCatalog ns khT) (MkNonEmpty stC []) []
        foundSeed = MkFoundSeed (MkQualCatalog ns fdT) (MkNonEmpty stC []) []
        cr = MkCrossing C4 [carryOut] [empRel] [drvCheck] [] [] [headSeed] [foundSeed] (MkRebuilt [] [] []) [] in
    case crossingFiles cr of
      [("01-cross.sql", crossSql), ("02-verify.sql", verifySql)] =>
        Found (isInfixOf "m.\"start\" > 0" crossSql
               && isInfixOf "\"ns\".\"empty_rel\"" crossSql
               && isInfixOf "\"ns\".\"kh_c\"" crossSql
               && isInfixOf "\"ns\".\"fd_g\"" crossSql
               && isInfixOf "pg_catalog.count(*)" verifySql
               && isInfixOf "\"ns\".\"derived_rel\"" verifySql
               && isInfixOf "\"v1s\".\"v1_derived\"" verifySql
               && isInfixOf "a.attgenerated <> 's'" verifySql
               && isInfixOf "\"ns\".\"empty_rel\"" verifySql)
      _ => Found False
  where
    withCat : String -> (CatalogName -> Lookup a) -> Lookup a
    withCat s f = case readCatalogName s of
      Found x => f x
      Missing => Missing

    withUser : String -> (UserName -> Lookup a) -> Lookup a
    withUser s f = case textUserName s of
      Found x => f x
      Missing => Missing

main : IO ()
main = do
  let badSpell = filter (\(n, want) => v1Spelled n /= want) spellings
      badDecl = filter (\(f, want) => isDeclared (readFormat f) /= want) declared
      pairs = [(s, t) | s <- ["qti_history", "qti_archive", "__grizzle_qti"],
                        t <- ["History", "Archive", "qti_history", "qti_archive", "__grizzle_qti", "fresh"]]
      badPairs = filter (not . uncurry namespaces) pairs
      accepted = filter (either (const False) (const True) . readSource) malformed
      generation = (undeclared V1Generated, undeclared V1Plain)
      emitted = emittedSqlChecks
      listsOk = null badSpell && null badDecl && null badPairs && null accepted
      checksOk = declarationsRead && generation == (Found True, Found False) && emitted == Found True
  if listsOk && checksOk
    then
      putStrLn ("crossing: " ++ show (length spellings) ++ " spellings, " ++ show (length declared) ++ " formats, "
                ++ show (length pairs) ++ " namespaces, " ++ show (length malformed) ++ " malformed sources, "
                ++ "derivedPairs/emptyNext read, undeclared generated column skipped & plain refused, "
                ++ "hierarchy/empty-dest/derived-verify/attgenerated SQL checked")
    else do
      traverse_ (\(n, want) => putStrLn ("v1Spelled " ++ n ++ " = " ++ v1Spelled n ++ ", not " ++ want)) badSpell
      traverse_ (\(f, _) => putStrLn ("readFormat " ++ printJson f ++ " decided wrong")) badDecl
      traverse_ (\p => putStrLn ("incorrect placement or conflict for " ++ show p)) badPairs
      traverse_ (\s => putStrLn ("read malformed source " ++ printJson s)) accepted
      if not declarationsRead then putStrLn "derivedPairs/emptyNext declaration parsing failed" else pure ()
      putStrLn ("undeclared v1 columns (generated carried past, plain refused): " ++ showLookup (fst generation) ++ " " ++ showLookup (snd generation))
      putStrLn ("emitted crossing SQL checks: " ++ showLookup emitted)
      exitFailure
  where
    showLookup : Lookup Bool -> String
    showLookup (Found b) = "Found " ++ show b
    showLookup Missing = "Missing"
