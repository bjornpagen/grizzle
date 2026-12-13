||| The analyses' checks. Each states a rule of docs/limits.md or AGENTS.md and the plan or proof it forces, on a
||| schema small enough to read; each fails if the rule it states is dropped.
module IndexTest

import Data.List
import System
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Analysis.Closure
import Grizzle.Analysis.Cover
import Grizzle.Analysis.Index

%default total

record Failure where
  constructor MkFailure
  check : String

-- Item(id, title, sku): key (id), a second key (sku); title is a text of no byte bound.
item : QualName
item = MkQualName (MkSchemaName "s") "Item"

deps : Dependencies
deps = MkDependencies
  (mapFromList [(item, MkRelDeps ["id", "title", "sku"] (MkNonEmpty (MkNonEmpty 0 []) [MkNonEmpty 2 []]) [] [1])])
  []

nodeAt : JsonPath
nodeAt = [AtKey "queries", AtIndex 0]

origin : DeclPath
origin = MkDeclPath DeclQuery item

demand : List Bits32 -> SeekDemand
demand eqs = MkSeekDemand item eqs [] (ReadsColumns [0, 1, 2]) origin nodeAt

isUndigested : Refusal -> Bool
isUndigested r = case (r.at, r.kind) of
  (InDescription p, UndigestedText q a) => p == nodeAt && q == item && a == "title"
  _ => False

-- No planned index holds title, the column of no byte bound.
noTitleIndex : Planned ds -> Bool
noTitleIndex p = all (\ix => not (elem 1 (neToList ix.indexCols))) p.plan.indexes

-- docs/limits.md "Keys and indexes": a read binding a text of no byte bound by equality, with no key among its other
-- equalities, is refused UndigestedText at its node (no btree entry holds the text).
undigestedRefused : List Failure
undigestedRefused = case planIndexes deps [demand [1]] of
  Refused (MkNonEmpty r []) => if isUndigested r then [] else [MkFailure "title = $1 refused, but not as UndigestedText title"]
  _ => [MkFailure "title = $1 alone was planned or refused more than once: it must be refused UndigestedText"]

-- The exception: the read's other equalities bind a key (sku), so the text is a filter after a keyed seek.
keyedTextPlanned : List Failure
keyedTextPlanned = case planIndexes deps [demand [1, 2]] of
  Done p => if noTitleIndex p then [] else [MkFailure "title = $1 and sku = $2 planned an index holding title"]
  _ => [MkFailure "title = $1 and sku = $2 binds the key sku: it must be planned, not refused"]

-- Ordering by the unbounded text needs a btree over it: refused the same way.
orderedTextRefused : List Failure
orderedTextRefused = case planIndexes deps [MkSeekDemand item [] [1] (ReadsColumns [0, 1, 2]) origin nodeAt] of
  Refused (MkNonEmpty r []) => if isUndigested r then [] else [MkFailure "ORDER BY title refused, but not as UndigestedText title"]
  _ => [MkFailure "ORDER BY title alone must be refused UndigestedText"]

-- Tag(tid, item) joined to Item on Tag.item = Item.id, with Tag.tid = $1 and Item.title = $2: Item is reached by its
-- key from Tag's row, so the title is a filter after a keyed seek; nothing is refused and no index holds title.
tag : QualName
tag = MkQualName (MkSchemaName "s") "Tag"

joinDeps : Dependencies
joinDeps = MkDependencies
  (mapFromList [ (item, MkRelDeps ["id", "title", "sku"] (MkNonEmpty (MkNonEmpty 0 []) [MkNonEmpty 2 []]) [] [1])
               , (tag, MkRelDeps ["tid", "item"] (MkNonEmpty (MkNonEmpty 0 []) []) [] []) ])
  []

joinRegion : Region
joinRegion = MkRegion
  [ MkRegionAtom (Table tag) 2 [MkNonEmpty 0 []] Distinct Unbounded
  , MkRegionAtom (Table item) 3 [MkNonEmpty 0 [], MkNonEmpty 2 []] Distinct Unbounded ]
  [ (TSlot (MkSlot 0 1), TSlot (MkSlot 1 0))
  , (TSlot (MkSlot 0 0), TParam "tid" "int8")
  , (TSlot (MkSlot 1 1), TParam "title" "text") ]
  []

joinPlanned : List Failure
joinPlanned = case closeRegion joinRegion of
  Consistent f => case demandsOfRegion joinDeps origin nodeAt f of
    Done ds => case planIndexes joinDeps ds of
      Done p => if noTitleIndex p then [] else [MkFailure "the join planned an index holding Item.title"]
      _ => [MkFailure "Item reached by its key from Tag must not be refused UndigestedText"]
    _ => [MkFailure "the join's demands must not be refused: Item is reached by its key"]
  _ => [MkFailure "the join region did not close consistently"]

-- A bounded column is never refused.
boundedPlanned : List Failure
boundedPlanned = case planIndexes deps [demand [0]] of
  Done _ => []
  _ => [MkFailure "id = $1 is a bounded key: it must be planned"]

allChecks : List Failure
allChecks = undigestedRefused ++ keyedTextPlanned ++ orderedTextRefused ++ joinPlanned ++ boundedPlanned

main : IO ()
main = case allChecks of
  [] => putStrLn "IndexTest: every check held"
  fs => do
    putStrLn ("IndexTest: " ++ show (length fs) ++ " checks failed")
    traverse_ (\f => putStrLn ("  " ++ check f)) fs
    exitWith (ExitFailure 1)
