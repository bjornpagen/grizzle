module CrossingTest

import Data.List
import System
import Data.List.Quantifiers
import Grizzle.Base.Prelude
import Grizzle.Ddl.Key
import Grizzle.Ddl.Codec
import Grizzle.Migrate.Crossing
import Grizzle.Json
import Grizzle.Desc.Ast

%default total

v1Column : V1Column
v1Column = case readCatalogName "url_digest" of
  Found n => MkV1Column n (V1Base (MkName "bytea" Refl))
  Missing => assert_total (idris_crash "no name")

-- A supplied column is copied; a generated one recomputed (the positive controls of the blocks below).
copiedSupplied : Move (MkStoredColumn n t nn FillSupplied)
copiedSupplied = Copied v1Column Refl

recomputedGenerated : Move (MkStoredColumn n t nn (FillGenerated e))
recomputedGenerated = Recomputed v1Column ItIsGenerated

-- A generated column copied from v1 would overwrite what Next computes: unwritable.
failing "FillGenerated"
  copiedGenerated : Move (MkStoredColumn n t nn (FillGenerated e))
  copiedGenerated = Copied v1Column Refl

-- A supplied column "recomputed" would drop v1's values: unwritable.
failing "Mismatch between: FillGenerated ?e and FillSupplied"
  recomputedSupplied : Move (MkStoredColumn n t nn FillSupplied)
  recomputedSupplied = Recomputed v1Column ItIsGenerated

-- A column the database clock fills has no move at all.
failing "FillXact"
  copiedClock : Move (MkStoredColumn n t nn FillXact)
  copiedClock = Copied v1Column Refl

spellings : List (String, String)
spellings =
  [ ("urlDigest", "url_digest"), ("MediaAddress", "media_address"), ("HTTPRoute", "http_route")
  , ("contentName", "content_name"), ("s3NoSuchKey", "s_3_no_such_key"), ("version2Item", "version_2_item")
  , ("a", "a") ]

declared : List (Json, Bool)
declared =
  [ (JString "14:ba4b9a812d7619ee6027fa6b4f054d3c70463c41659d5330e7973ee3c6915e04", True)
  , (JString "14:763fef4f100b2e18ced2bb2509e76bb1f41ac3090e48c2b217b1c67d4864f325", True)
  , (JString "14:0000", False), (JInt 14, False) ]

isDeclared : V1Format -> Bool
isDeclared (FormatOf _) = True
isDeclared FormatUndeclared = False

main : IO ()
main = do
  let badSpell = filter (\(n, want) => v1Spelled n /= want) spellings
      badDecl = filter (\(f, want) => isDeclared (readFormat f) /= want) declared
  case (badSpell, badDecl) of
    ([], []) => putStrLn ("crossing: " ++ show (length spellings) ++ " spellings, " ++ show (length declared) ++ " formats")
    _ => do
      traverse_ (\(n, want) => putStrLn ("v1Spelled " ++ n ++ " = " ++ v1Spelled n ++ ", not " ++ want)) badSpell
      traverse_ (\(f, _) => putStrLn ("readFormat " ++ printJson f ++ " decided wrong")) badDecl
      exitFailure
