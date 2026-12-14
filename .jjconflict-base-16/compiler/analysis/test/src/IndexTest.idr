||| Index planning's checks. Each states the rule it holds and the plan or refusal it forces, on a
||| schema small enough to read; each fails if the rule it states is dropped.
module IndexTest

import Data.List
import System
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Scalar.Registry
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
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
  (mapFromList [(item, MkRelDeps ["id", "title", "sku"] (MkNonEmpty (MkNonEmpty 0 []) [MkNonEmpty 2 []]) [1])])
  []

nodeAt : JsonPath
nodeAt = [AtKey "queries", AtIndex 0]

origin : DeclPath
origin = MkDeclPath DeclQuery item

demand : List Bits32 -> SeekDemand
demand eqs = MkSeekDemand item eqs [] (ReadsColumns (MkReadProbe 0 0 BoundAlone []) [0, 1, 2]) origin nodeAt

isUndigested : Refusal -> Bool
isUndigested r = case (r.at, r.kind) of
  (InDescription p, UndigestedText q a) => p == nodeAt && q == item && a == "title"
  _ => False

-- No planned index holds title, the column of no byte bound.
noTitleIndex : Planned ds -> Bool
noTitleIndex p = all (\ix => not (elem 1 (neToList ix.indexCols))) p.plan.indexes

-- A read binding a text of no byte bound by equality, with no key among its other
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
orderedTextRefused = case planIndexes deps [MkSeekDemand item [] [1] (ReadsColumns (MkReadProbe 0 0 BoundAlone []) [0, 1, 2]) origin nodeAt] of
  Refused (MkNonEmpty r []) => if isUndigested r then [] else [MkFailure "ORDER BY title refused, but not as UndigestedText title"]
  _ => [MkFailure "ORDER BY title alone must be refused UndigestedText"]

-- Regions as Logical.Rel builds them. Item(id int8, sku text, title text) keyed by id and by sku, title of no byte
-- bound; Tag(item int8, tid int8) keyed by tid. (A heading's attributes ascend by name.)
tag : QualName
tag = MkQualName (MkSchemaName "s") "Tag"

relDeps : Dependencies
relDeps = MkDependencies
  (mapFromList [ (item, MkRelDeps ["id", "sku", "title"] (MkNonEmpty (MkNonEmpty 0 []) [MkNonEmpty 1 []]) [2])
               , (tag, MkRelDeps ["item", "tid"] (MkNonEmpty (MkNonEmpty 1 []) []) []) ])
  []

HeadItem : Heading
HeadItem = MkHeading item [MkAttribute "id" TyInt8, MkAttribute "sku" TyText, MkAttribute "title" TyText] Refl

HeadTag : Heading
HeadTag = MkHeading tag [MkAttribute "item" TyInt8, MkAttribute "tid" TyInt8] Refl

RefItem : RelRef HeadItem
RefItem = MkRelRef item HeadItem (MkNonEmpty (MkNonEmpty 0 []) [MkNonEmpty 1 []])

RefTag : RelRef HeadTag
RefTag = MkRelRef tag HeadTag (MkNonEmpty (MkNonEmpty 1 []) [])

eqOf : (t : ScalarTy) -> Expr ctx t -> Expr ctx t -> Expr ctx TyBool
eqOf t a b = case applyFn (FnCompare CmpEq t) [MkAnyExpr t a, MkAnyExpr t b] of
  Found x => case asTyped TyBool x of
    IsTyped e => e
    NotTyped _ => ELit TyBool (LitBool False)
  Missing => ELit TyBool (LitBool False)

-- Item's columns at row 0.
itemId : Expr (HeadItem :: ctx) TyInt8
itemId = ECol (MkRowIx 0 Refl) (MkColIx 0 TyInt8 Refl)

itemSku : Expr (HeadItem :: ctx) TyText
itemSku = ECol (MkRowIx 0 Refl) (MkColIx 1 TyText Refl)

itemTitle : Expr (HeadItem :: ctx) TyText
itemTitle = ECol (MkRowIx 0 Refl) (MkColIx 2 TyText Refl)

itemHead : Proj (HeadItem :: ctx) (attributes HeadItem)
itemHead = ProjCons (itemId) (ProjCons (itemSku) (ProjCons (itemTitle) ProjNil))

-- Item alone, read under the given selection.
itemRead : List (Expr [HeadItem] TyBool) -> Rel [] [] HeadItem
itemRead sel = mkJoin HeadItem (AtomsSnoc AtomsNil (AtomRel RefItem)) sel itemHead SetHead

planRel : Rel [] [] h -> Outcome (Planned [])
planRel r = andThen (demandsOfRel relDeps origin nodeAt r) (\ds => mapOutcome (\p => MkPlanned p.plan []) (planIndexes relDeps ds))

-- The same rule through a region: Item.title = $1 alone is refused at the read's node.
regionUndigestedRefused : List Failure
regionUndigestedRefused = case demandsOfRel relDeps origin nodeAt (itemRead [eqOf TyText (itemTitle) (EParam "title" TyText)]) of
  Refused (MkNonEmpty r []) => if isUndigested r then [] else [MkFailure "a region binding Item.title alone was refused, but not as UndigestedText title"]
  _ => [MkFailure "a region binding Item.title alone must be refused UndigestedText"]

-- Tag joined to Item on Tag.item = Item.id, with Tag.tid = $1 and Item.title = $2: Item is reached by its key from
-- Tag's row, so the title is a filter after a keyed seek; nothing is refused and no index holds title.
joinRead : Rel [] [] HeadItem
joinRead =
  mkJoin HeadItem (AtomsSnoc (AtomsSnoc AtomsNil (AtomRel RefTag)) (AtomRel RefItem))
    [ eqOf TyInt8 (ECol (MkRowIx 1 Refl) (MkColIx 0 TyInt8 Refl)) (itemId)
    , eqOf TyInt8 (ECol (MkRowIx 1 Refl) (MkColIx 1 TyInt8 Refl)) (EParam "tid" TyInt8)
    , eqOf TyText (itemTitle) (EParam "title" TyText) ]
    itemHead SetHead

joinPlanned : List Failure
joinPlanned = case planRel joinRead of
  Done p => if noTitleIndex' p then [] else [MkFailure "the join planned an index holding Item.title"]
  _ => [MkFailure "Item reached by its key from Tag must not be refused UndigestedText"]
  where
    noTitleIndex' : Planned [] -> Bool
    noTitleIndex' p = all (\ix => not (ix.indexRel == item && elem 2 (neToList ix.indexCols))) p.plan.indexes

-- The join's probes carry what the planner reads, derived once: Item probed alone (no seek column, Item.title its
-- residual) and probed by its key from Tag's row (seek on id, Item.title still its residual), so Item can be walked
-- under its residual with Tag probed from it, or probed by its key from Tag; never a seek on the title.
probesCarried : List Failure
probesCarried = case demandsOfRel relDeps origin nodeAt joinRead of
  Done ds =>
    let itemProbes = concatMap (\d => case d.fetch of
                                        ReadsColumns p _ => if d.demandRel == item then [(d.eqCols, p.outer, p.residual)] else []
                                        TargetRow => []) ds
        alone = any (\(eqs, o, r) => case o of { BoundAlone => andB (isNil eqs) (r == [2]); _ => False }) itemProbes
        fromTag = any (\(eqs, o, r) => case o of { BoundByAtom 0 => andB (eqs == [0]) (r == [2]); _ => False }) itemProbes
     in (if alone then [] else [MkFailure "Item lost its own probe (a walk filtered by its title)"])
        ++ (if fromTag then [] else [MkFailure "Item lost its probe by its key from Tag (the title its residual)"])
  _ => [MkFailure "the join's demands must not be refused"]

-- Item joined to itself on its title alone: whichever row binds it, a text of no byte bound bound by equality with
-- no key beside it is refused UndigestedText, never a probe that drops it.
selfJoin : Rel [] [] HeadItem
selfJoin =
  mkJoin HeadItem (AtomsSnoc (AtomsSnoc AtomsNil (AtomRel RefItem)) (AtomRel RefItem))
    [eqOf TyText (ECol (MkRowIx 1 Refl) (MkColIx 2 TyText Refl)) itemTitle] itemHead SetHead

selfJoinRefused : List Failure
selfJoinRefused =
  case demandsOfRel relDeps origin nodeAt selfJoin of
    Refused rs => if all isUndigested (neToList rs) then [] else [MkFailure "Item joined on its title alone was refused, but not as UndigestedText title"]
    _ => [MkFailure "Item joined to itself on its title alone must be refused UndigestedText"]

-- A region proved empty (Item.id = 1 and Item.id = 2) still runs: Item is walked, one demand binding no column.
emptyWalked : List Failure
emptyWalked =
  case demandsOfRel relDeps origin nodeAt
         (itemRead [ eqOf TyInt8 (itemId) (ELit TyInt8 (LitInteger 1))
                   , eqOf TyInt8 (itemId) (ELit TyInt8 (LitInteger 2)) ]) of
    Done [d] => if d.demandRel == item && isNil d.eqCols then [] else [MkFailure "the empty region's demand is not a walk of Item"]
    Done _ => [MkFailure "the empty region must ask exactly one walk of Item"]
    _ => [MkFailure "the empty region's walk must not be refused"]

-- A bounded column is never refused.
boundedPlanned : List Failure
boundedPlanned = case planIndexes deps [demand [0]] of
  Done _ => []
  _ => [MkFailure "id = $1 is a bounded key: it must be planned"]

-- Item's keys (id), (id, sku) and (sku): (id, sku) holds (id)'s columns, so PostgreSQL builds no index of its own for it
-- (Check.Schema.Keys.indexedKeys), and no seek may be planned on one; (sku), a key of its own, keeps its index.
impliedKeyUnindexed : List Failure
impliedKeyUnindexed =
  let keyed = MkDependencies (mapFromList [(item, MkRelDeps ["id", "title", "sku"]
                (MkNonEmpty (MkNonEmpty 0 []) [MkNonEmpty 0 [2], MkNonEmpty 2 []]) [1])]) [] in
  case planIndexes keyed [demand [0, 2]] of
    Done p => if map (\ix => neToList ix.indexCols) p.plan.indexes == [[0], [2]] then []
              else [MkFailure "an implied key (id, sku) was given an index of its own, or a key lost its own"]
    _ => [MkFailure "id = $1 and sku = $2 over keyed columns must be planned"]

allChecks : List Failure
allChecks = undigestedRefused ++ keyedTextPlanned ++ orderedTextRefused ++ regionUndigestedRefused ++ joinPlanned ++ probesCarried
         ++ selfJoinRefused ++ emptyWalked
         ++ boundedPlanned ++ impliedKeyUnindexed

main : IO ()
main = case allChecks of
  [] => putStrLn "IndexTest: every check held"
  fs => do
    putStrLn ("IndexTest: " ++ show (length fs) ++ " checks failed")
    traverse_ (\f => putStrLn ("  " ++ check f)) fs
    exitWith (ExitFailure 1)
