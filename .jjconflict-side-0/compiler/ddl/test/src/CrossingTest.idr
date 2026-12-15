module CrossingTest

import Data.List
import System
import Data.List.Quantifiers
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Ddl.Key
import Grizzle.Ddl.Codec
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

source : List Json -> String -> List (String, Json) -> Json
source ls s extras =
  let stored = JObject [("base", JString "int4"), ("kind", JString "base")]
      col = JObject [("column", JString "id"), ("stored", stored)]
      rel = JObject ([("columns", JArray [col])] ++ extras ++
                     [("relation", JString "Item"), ("schema", JString s), ("table", JString "item")]) in
  JObject [("format", c4), ("layers", JArray ls), ("logins", JArray []), ("relations", JArray [rel]),
           ("renames", JArray []), ("rosters", JArray [])]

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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
-- A v1 relation of one key column `id` beside one column Next does not declare (`__pred_id`), of the given generation,
-- held against Next's relation of `id` alone: a generated column is skipped (its data the row's other columns
-- determine), a plain one refuses CrossColumnsDiffer whatever its name. Missing where a name does not read.
undeclared : V1Generation -> Lookup Bool
undeclared gen = case (readCatalogName "t", readCatalogName "s", readCatalogName "id", readCatalogName "__pred_id") of
  (Found t, Found sc, Found idc, Found pred) =>
    let int8 = V1Base (MkName "int8" Refl)
        nr = MkNextRelation (MkQualName (MkSchemaName "s") "t") (MkQualCatalog sc t) (MkNonEmpty (MkStoredColumn idc "int8" idc FillSupplied) [])
                            (MkNonEmpty idc [])
        vr = MkV1Relation [] (InLayer (MkName "L" Refl)) (MkName "T" Refl) (MkQualCatalog sc t)
                          [MkV1Column idc V1Plain int8, MkV1Column pred gen int8] in
    Found (either (const False) (const True) (columnsCheck nr vr (const Missing)))
  _ => Missing

=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
main : IO ()
main = do
  let badSpell = filter (\(n, want) => v1Spelled n /= want) spellings
      badDecl = filter (\(f, want) => isDeclared (readFormat f) /= want) declared
      pairs = [(s, t) | s <- ["qti_history", "qti_archive", "__grizzle_qti"],
                        t <- ["History", "Archive", "qti_history", "qti_archive", "__grizzle_qti", "fresh"]]
      badPairs = filter (not . uncurry namespaces) pairs
      accepted = filter (either (const False) (const True) . readSource) malformed
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
      generation = (undeclared V1Generated, undeclared V1Plain)
  case (badSpell, badDecl, badPairs, accepted, generation) of
    ([], [], [], [], (Found True, Found False)) => putStrLn ("crossing: " ++ show (length spellings) ++ " spellings, " ++ show (length declared) ++ " formats, "
                                   ++ show (length pairs) ++ " namespaces, " ++ show (length malformed) ++ " malformed sources, an undeclared generated column skipped, a plain one refused")
=======
  case (badSpell, badDecl, badPairs, accepted) of
    ([], [], [], []) => putStrLn ("crossing: " ++ show (length spellings) ++ " spellings, " ++ show (length declared) ++ " formats, "
                                   ++ show (length pairs) ++ " namespaces, " ++ show (length malformed) ++ " malformed sources")
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  case (badSpell, badDecl, badPairs, accepted) of
    ([], [], [], []) => putStrLn ("crossing: " ++ show (length spellings) ++ " spellings, " ++ show (length declared) ++ " formats, "
                                   ++ show (length pairs) ++ " namespaces, " ++ show (length malformed) ++ " malformed sources")
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    _ => do
      traverse_ (\(n, want) => putStrLn ("v1Spelled " ++ n ++ " = " ++ v1Spelled n ++ ", not " ++ want)) badSpell
      traverse_ (\(f, _) => putStrLn ("readFormat " ++ printJson f ++ " decided wrong")) badDecl
      traverse_ (\p => putStrLn ("incorrect placement or conflict for " ++ show p)) badPairs
      traverse_ (\s => putStrLn ("read malformed source " ++ printJson s)) accepted
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
      putStrLn ("undeclared v1 columns (generated carried past, plain refused): " ++ show (map (const ()) (fst generation)) ++ " " ++ show (map (const ()) (snd generation)))
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      exitFailure
