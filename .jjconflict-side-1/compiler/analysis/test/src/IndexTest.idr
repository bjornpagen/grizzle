||| Index planning's checks. Each states the rule it holds and the plan or refusal it forces, on a
||| schema small enough to read; each fails if the rule it states is dropped.
module IndexTest

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import Data.List
import System
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Refusal
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.UserName.Literal
import Data.List
import Data.String
import System
import Grizzle.PgAxiom
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Desc.Decode
import Grizzle.Check.Schema
import Grizzle.Schema.Env
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Scalar.Registry
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Analysis.Cover
import Grizzle.Analysis.Index
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
import Grizzle.Logical.Scan
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
import Grizzle.Logical.Scan
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
import Grizzle.Logical.Scan
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Grizzle.Logical.Scan
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

%default total

record Failure where
  constructor MkFailure
  check : String

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
-- Item(id, title, sku): key (id), a second key (sku); title is a text of no byte bound.
item : QualName
item = MkQualName (MkSchemaName "s") "Item"

deps : Dependencies
deps = MkDependencies
  (mapFromList [(item, MkRelDeps ["id", "title", "sku"] (MkNonEmpty (MkNonEmpty 0 []) [MkNonEmpty 2 []]) [1])])
  []
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- Item(id int8, sku text of at most 200 bytes, title text of no byte bound) keyed by id and by a declared key on sku;
-- Tag(item int8, tid int8) keyed by tid. A heading's attributes ascend by name: Item's id 0, sku 1, title 2; Tag's
-- item 0, tid 1.
desc : String
desc =
  "{\"description\":{\"root\":\"Metis\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":["
    ++ "{\"disclosure\":\"hidden\",\"name\":\"ItemSku\",\"rule\":{\"kind\":\"key\",\"side\":{\"relation\":\"Item\",\"terms\":[{\"attribute\":\"sku\",\"kind\":\"attribute\"}],\"where\":[]}}}"
    ++ "],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Metis\",\"policies\":[],\"principals\":[],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":["
    ++ relation "Item" [("id", int8), ("sku", boundedText), ("title", unboundedText)] "id" ++ ","
    ++ relation "Tag" [("item", int8), ("tid", int8)] "tid"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
    ++ "],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":42}"
=======
    ++ "],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":43}"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    ++ "],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":43}"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    ++ "],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  where
    int8 : String
    int8 = "{\"kind\":\"int8\"}"
    boundedText : String
    boundedText = "{\"bytes\":{\"bytes\":200,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]}"
    unboundedText : String
    unboundedText = "{\"bytes\":{\"kind\":\"unbounded\"},\"kind\":\"text\",\"patterns\":[]}"
    attribute : (String, String) -> String
    attribute (n, t) = "{\"name\":\"" ++ n ++ "\",\"type\":" ++ t ++ ",\"writing\":{\"kind\":\"caller\"}}"
    relation : String -> List (String, String) -> String -> String
    relation n as k =
      "{\"definition\":{\"attributes\":[" ++ joinBy "," (map attribute as) ++ "],\"key\":[\"" ++ k
        ++ "\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"" ++ n ++ "\"}"

item : QualName
item = MkQualName (MkSchemaName "Metis") "Item"

tag : QualName
tag = MkQualName (MkSchemaName "Metis") "Tag"

||| The checked schema, its dependencies and its two relations.
record Fixture where
  constructor MkFixture
  schema : CheckedSchema
  deps : Dependencies
  itemRel : Decl (envOf schema) KRelation
  tagRel : Decl (envOf schema) KRelation

fixtureOf : (0 pg : Pg19Assumed) -> Either String Fixture
fixtureOf pg = case decodeInputBytes (bytesFromUtf8 desc) of
  NotDecoded _ => Left "the fixture's description does not decode"
  Decoded i => case mapOutcome fst ((checkSchema pg) i) of
    Done s => case (dependenciesOf s, relationNamed s item, relationNamed s tag) of
      (Done d, Found it, Found tg) => Right (MkFixture s d it tg)
      _ => Left "the fixture's dependencies or relations are not held"
    _ => Left "the fixture's description is not admitted"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

nodeAt : JsonPath
nodeAt = [AtKey "queries", AtIndex 0]

origin : DeclPath
origin = MkDeclPath DeclQuery item

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
demand : List Bits32 -> SeekDemand
demand eqs = MkSeekDemand item eqs [] (ReadsColumns [0, 1, 2]) origin nodeAt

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
orderedTextRefused = case planIndexes deps [MkSeekDemand item [] [1] (ReadsColumns [0, 1, 2]) origin nodeAt] of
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

allChecks : List Failure
allChecks = undigestedRefused ++ keyedTextPlanned ++ orderedTextRefused ++ regionUndigestedRefused ++ joinPlanned ++ emptyWalked
         ++ boundedPlanned

main : IO ()
main = case allChecks of
  [] => putStrLn "IndexTest: every check held"
  fs => do
    putStrLn ("IndexTest: " ++ show (length fs) ++ " checks failed")
    traverse_ (\f => putStrLn ("  " ++ check f)) fs
    exitWith (ExitFailure 1)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- The columns of a relation at heading positions (each one the relation holds).
colsAt : (s : CheckedSchema) -> (rg : Decl (envOf s) KRelation) -> List Nat -> List (Column s rg)
colsAt s rg ns = concatMap (\n => case indexList n (neToList (columns s rg)) of { Found c => [c]; Missing => [] }) ns

isUndigested : Refusal -> Bool
isUndigested rg = case (rg.at, rg.kind) of
  (InDescription p, UndigestedText q a) => p == nodeAt && q == item && a == "title"
  _ => False

-- Whether an index is Item's and holds title, the column of no byte bound.
holdsTitle : (fx : Fixture) -> Index fx.schema -> Bool
holdsTitle fx ix = ix.indexRel == fx.itemRel && elem 2 (map columnAt (neToList ix.indexCols))

parameters (fx : Fixture)
  demand : List Nat -> SeekDemand fx.schema
  demand eqs = MkSeekDemand fx.itemRel (colsAt fx.schema fx.itemRel eqs) NoRange [] (ReadsColumns (MkReadProbe 0 0 BoundAlone []) [0, 1, 2]) origin nodeAt

  noTitleIndex : Planned fx.schema ds -> Bool
  noTitleIndex p = all (not . holdsTitle fx) p.plan.indexes

  -- A read binding a text of no byte bound by equality, with no key among its other
  -- equalities, is refused UndigestedText at its node (no btree entry holds the text).
  undigestedRefused : List Failure
  undigestedRefused = case planIndexes fx.schema fx.deps [demand [2]] of
    Refused (MkNonEmpty rg []) => if isUndigested rg then [] else [MkFailure "title = $1 refused, but not as UndigestedText title"]
    _ => [MkFailure "title = $1 alone was planned or refused more than once: it must be refused UndigestedText"]

  -- The exception: the read's other equalities bind a key (sku), so the text is a filter after a keyed seek.
  keyedTextPlanned : List Failure
  keyedTextPlanned = case planIndexes fx.schema fx.deps [demand [1, 2]] of
    Done p => if noTitleIndex p then [] else [MkFailure "title = $1 and sku = $2 planned an index holding title"]
    _ => [MkFailure "title = $1 and sku = $2 binds the key sku: it must be planned, not refused"]

  -- Ordering by the unbounded text needs a btree over it: refused the same way.
  orderedTextRefused : List Failure
  orderedTextRefused =
    case planIndexes fx.schema fx.deps [MkSeekDemand fx.itemRel [] NoRange (map (\c => (c, False)) (colsAt fx.schema fx.itemRel [2])) (ReadsColumns (MkReadProbe 0 0 BoundAlone []) [0, 1, 2]) origin nodeAt] of
      Refused (MkNonEmpty rg []) => if isUndigested rg then [] else [MkFailure "ORDER BY title refused, but not as UndigestedText title"]
      _ => [MkFailure "ORDER BY title alone must be refused UndigestedText"]

  -- A bounded column is never refused.
  boundedPlanned : List Failure
  boundedPlanned = case planIndexes fx.schema fx.deps [demand [0]] of
    Done _ => []
    _ => [MkFailure "id = $1 is a bounded key: it must be planned"]

parameters {0 r : Roster}
  -- Regions as Logical.Rel builds them, over the fixture's Item and Tag.
  HeadItem : (Heading r)
  HeadItem = MkHeading [MkAttribute (Authored (userNameLit "id")) TyInt8, MkAttribute (Authored (userNameLit "sku")) TyText, MkAttribute (Authored (userNameLit "title")) TyText] Refl

  HeadTag : (Heading r)
  HeadTag = MkHeading [MkAttribute (Authored (userNameLit "item")) TyInt8, MkAttribute (Authored (userNameLit "tid")) TyInt8] Refl

  RefItem : RelRef {r} HeadItem
  RefItem = MkRelRef item HeadItem (MkNonEmpty (MkNonEmpty 0 []) [MkNonEmpty 1 []]) []

  RefTag : RelRef {r} HeadTag
  RefTag = MkRelRef tag HeadTag (MkNonEmpty (MkNonEmpty 1 []) []) []

  eqOf : (t : (ScalarTy r)) -> Expr {r} ctx t -> Expr ctx t -> Expr ctx TyBool
  eqOf t a b = case applyFn (FnCompare CmpEq t) [MkAnyExpr t a, MkAnyExpr t b] of
    Found x => case asTyped TyBool x of
      IsTyped e => e
      NotTyped _ => ELit TyBool (LitBool False)
    Missing => ELit TyBool (LitBool False)

  -- Item's columns at row 0.
  itemId : Expr {r} (HeadItem :: ctx) TyInt8
  itemId = ECol (MkRowIx 0 Refl) (MkColIx 0 TyInt8 Refl)

  itemSku : Expr {r} (HeadItem :: ctx) TyText
  itemSku = ECol (MkRowIx 0 Refl) (MkColIx 1 TyText Refl)

  itemTitle : Expr {r} (HeadItem :: ctx) TyText
  itemTitle = ECol (MkRowIx 0 Refl) (MkColIx 2 TyText Refl)

  itemHead : Proj {r} (HeadItem :: ctx) (attributes HeadItem)
  itemHead = ProjCons (itemId) (ProjCons (itemSku) (ProjCons (itemTitle) ProjNil))

  -- Item alone, read under the given selection.
  itemRead : List (Expr {r} [HeadItem] TyBool) -> Rel [] [] HeadItem
  itemRead sel = mkJoin HeadItem (AtomsSnoc AtomsNil (AtomRel RefItem)) sel itemHead SetHead

  -- Tag joined to Item on Tag.item = Item.id, with Tag.tid = $1 and Item.title = $2: Item is reached by its key from
  -- Tag's row, so the title is a filter after a keyed seek; nothing is refused and no index holds title.
  joinRead : Rel {r} [] [] HeadItem
  joinRead =
    mkJoin HeadItem (AtomsSnoc (AtomsSnoc AtomsNil (AtomRel RefTag)) (AtomRel RefItem))
      [ eqOf TyInt8 (ECol (MkRowIx 1 Refl) (MkColIx 0 TyInt8 Refl)) (itemId)
      , eqOf TyInt8 (ECol (MkRowIx 1 Refl) (MkColIx 1 TyInt8 Refl)) (EParam "tid" TyInt8)
      , eqOf TyText (itemTitle) (EParam "title" TyText) ]
      itemHead SetHead

  -- Item joined to itself on its title alone: whichever row binds it, a text of no byte bound bound by equality with
  -- no key beside it is refused UndigestedText, never a probe that drops it.
  selfJoin : Rel {r} [] [] HeadItem
  selfJoin =
    mkJoin HeadItem (AtomsSnoc (AtomsSnoc AtomsNil (AtomRel RefItem)) (AtomRel RefItem))
      [eqOf TyText (ECol (MkRowIx 1 Refl) (MkColIx 2 TyText Refl)) itemTitle] itemHead SetHead

parameters (fx : Fixture)
  planRel : Rel {r} [] [] h -> Outcome (IndexPlan fx.schema)
  planRel rg = andThen (demandsOfRel fx.schema fx.deps noScans origin nodeAt rg) (\ds => mapOutcome (.plan) (planIndexes fx.schema fx.deps ds))

  -- The same rule through a region: Item.title = $1 alone is refused at the read's node.
  regionUndigestedRefused : List Failure
  regionUndigestedRefused = case demandsOfRel fx.schema fx.deps noScans origin nodeAt (itemRead {r = rosterOf (envOf fx.schema)} [eqOf TyText (itemTitle) (EParam "title" TyText)]) of
    Refused (MkNonEmpty rg []) => if isUndigested rg then [] else [MkFailure "a region binding Item.title alone was refused, but not as UndigestedText title"]
    _ => [MkFailure "a region binding Item.title alone must be refused UndigestedText"]

  joinPlanned : List Failure
  joinPlanned = case planRel (joinRead {r = rosterOf (envOf fx.schema)}) of
    Done p => if all (not . holdsTitle fx) p.indexes then [] else [MkFailure "the join planned an index holding Item.title"]
    _ => [MkFailure "Item reached by its key from Tag must not be refused UndigestedText"]

  -- The join's probes carry what the planner reads, derived once: Item probed alone (no seek column, Item.title its
  -- residual) and probed by its key from Tag's row (seek on id, Item.title still its residual), so Item can be walked
  -- under its residual with Tag probed from it, or probed by its key from Tag; never a seek on the title.
  probesCarried : List Failure
  probesCarried = case demandsOfRel fx.schema fx.deps noScans origin nodeAt (joinRead {r = rosterOf (envOf fx.schema)}) of
    Done ds =>
      let itemProbes = concatMap (\d => case d.fetch of
                                          ReadsColumns p _ => if d.demandRel == fx.itemRel then [(map columnAt d.eqCols, p.outer, p.residual)] else []
                                          TargetRow => []) ds
          alone = any (\(eqs, o, rg) => case o of { BoundAlone => andB (isNil eqs) (rg == [2]); _ => False }) itemProbes
          fromTag = any (\(eqs, o, rg) => case o of { BoundByAtom 0 => andB (eqs == [0]) (rg == [2]); _ => False }) itemProbes
       in (if alone then [] else [MkFailure "Item lost its own probe (a walk filtered by its title)"])
          ++ (if fromTag then [] else [MkFailure "Item lost its probe by its key from Tag (the title its residual)"])
    _ => [MkFailure "the join's demands must not be refused"]

  selfJoinRefused : List Failure
  selfJoinRefused =
    case demandsOfRel fx.schema fx.deps noScans origin nodeAt (selfJoin {r = rosterOf (envOf fx.schema)}) of
      Refused rs => if all isUndigested (neToList rs) then [] else [MkFailure "Item joined on its title alone was refused, but not as UndigestedText title"]
      _ => [MkFailure "Item joined to itself on its title alone must be refused UndigestedText"]

  -- A region proved empty (Item.id = 1 and Item.id = 2) still runs: Item is walked, one demand binding no column.
  emptyWalked : List Failure
  emptyWalked =
    case demandsOfRel fx.schema fx.deps noScans origin nodeAt
           (itemRead {r = rosterOf (envOf fx.schema)} [ eqOf TyInt8 (itemId) (ELit TyInt8 (LitInteger 1))
                     , eqOf TyInt8 (itemId) (ELit TyInt8 (LitInteger 2)) ]) of
      Done [d] => if d.demandRel == fx.itemRel && isNil d.eqCols then [] else [MkFailure "the empty region's demand is not a walk of Item"]
      Done _ => [MkFailure "the empty region must ask exactly one walk of Item"]
      _ => [MkFailure "the empty region's walk must not be refused"]

  -- Every key's index is planned on its own relation's columns, by its Decl: Item's primary key (id) and its declared
  -- key (sku), Tag's (tid), and no other.
  keyIndexesHeld : List Failure
  keyIndexesHeld =
    let held = map (\ix => (ix.indexRel == fx.itemRel, map columnAt (neToList ix.indexCols))) (keyIndexesOf fx.schema)
     in if sortBy compare held == sortBy compare [(True, [0]), (True, [1]), (False, [1])] then []
          else [MkFailure "the key indexes are not exactly Item's (id), Item's (sku) and Tag's (tid)"]

  allChecks : List Failure
  allChecks = undigestedRefused fx ++ keyedTextPlanned fx ++ orderedTextRefused fx ++ regionUndigestedRefused ++ joinPlanned
           ++ probesCarried ++ selfJoinRefused ++ emptyWalked ++ boundedPlanned fx ++ keyIndexesHeld

main : IO ()
main = do
  pg <- assumePg19
  case fixtureOf pg of
    Left why => do
      putStrLn ("IndexTest: " ++ why)
      exitWith (ExitFailure 1)
    Right fx => case allChecks fx of
      [] => putStrLn "IndexTest: every check held"
      fs => do
        putStrLn ("IndexTest: " ++ show (length fs) ++ " checks failed")
        traverse_ (\f => putStrLn ("  " ++ check f)) fs
        exitWith (ExitFailure 1)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
