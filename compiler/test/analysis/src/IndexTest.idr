||| Index planning's checks. Each states the rule it holds and the plan or refusal it forces, on a
||| schema small enough to read; each fails if the rule it states is dropped.
module IndexTest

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
import Grizzle.Scalar.Registry
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Analysis.Cover
import Grizzle.Analysis.Index
import Grizzle.Logical.Scan

%default total

record Failure where
  constructor MkFailure
  check : String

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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa:compiler/test/analysis/src/IndexTest.idr
<<<<<<< a2b13ec1e44d39d68606b950b25e1fccd7526c73:compiler/test/analysis/src/IndexTest.idr
<<<<<<< 49a0d51f6d32621556b9c98d61c500f0484e301a:compiler/test/analysis/src/IndexTest.idr
<<<<<<< c83d9c0a332eb70feda55b16b6fbcf495975e1a4:compiler/test/analysis/src/IndexTest.idr
<<<<<<< 54e92009e35794fd20c088d53537146b011776c1:compiler/test/analysis/src/IndexTest.idr
<<<<<<< 9081eaf5d997b2b82a59ded335e18c33a379f163:compiler/test/analysis/src/IndexTest.idr
<<<<<<< 6ab4023aae1396377facf1228a370c04d75dbddf
    ++ "],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":43}"
=======
    ++ "],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"
>>>>>>> b2509acc6c5c8681e147207074cbd648bada79c2
=======
    ++ "],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"
>>>>>>> c0223d261ac628ae8e1bbf6855b0aa3fdcf5f789:compiler/analysis/test/src/IndexTest.idr
=======
    ++ "],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"
>>>>>>> 11c448151cafbcaf08ee0862f5bf6e790b593101:compiler/analysis/test/src/IndexTest.idr
=======
    ++ "],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"
>>>>>>> ef716beba05743d5e764c39ca41045466f9b7b60:compiler/analysis/test/src/IndexTest.idr
=======
    ++ "],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"
>>>>>>> 8938cedc8e5291555071084add3a0e144a9970b3:compiler/analysis/test/src/IndexTest.idr
=======
    ++ "],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"
>>>>>>> aeb74b250566cacf1509da245658c34e6fdacc8b:compiler/analysis/test/src/IndexTest.idr
=======
    ++ "],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162:compiler/analysis/test/src/IndexTest.idr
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
item = MkQualName (MkSchemaName "Metis") (userNameLit "Item")

tag : QualName
tag = MkQualName (MkSchemaName "Metis") (userNameLit "Tag")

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

nodeAt : JsonPath
nodeAt = [AtKey "queries", AtIndex 0]

origin : DeclPath
origin = MkDeclPath DeclQuery item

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
  demand eqs = MkSeekDemand fx.itemRel (colsAt fx.schema fx.itemRel eqs) NoRange [] (ReadsColumns (MkReadProbe 0 0 BoundAlone []) [0, 1, 2]) origin nodeAt []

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
    case planIndexes fx.schema fx.deps [MkSeekDemand fx.itemRel [] NoRange (map (\c => (c, False)) (colsAt fx.schema fx.itemRel [2])) (ReadsColumns (MkReadProbe 0 0 BoundAlone []) [0, 1, 2]) origin nodeAt []] of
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
<<<<<<< a76059a9bd4809c00233b3a36df8e8d6878aec07:compiler/test/analysis/src/IndexTest.idr
  HeadItem = MkHeading [MkAttribute (Authored (identNameLit "id")) TyInt8, MkAttribute (Authored (identNameLit "sku")) TyText, MkAttribute (Authored (identNameLit "title")) TyText] Refl

  HeadTag : (Heading r)
  HeadTag = MkHeading [MkAttribute (Authored (identNameLit "item")) TyInt8, MkAttribute (Authored (identNameLit "tid")) TyInt8] Refl
=======
  HeadItem = MkHeading [MkAttribute (Authored (identLit (userNameLit "id"))) TyInt8, MkAttribute (Authored (identLit (userNameLit "sku"))) TyText, MkAttribute (Authored (identLit (userNameLit "title"))) TyText] Refl

  HeadTag : (Heading r)
  HeadTag = MkHeading [MkAttribute (Authored (identLit (userNameLit "item"))) TyInt8, MkAttribute (Authored (identLit (userNameLit "tid"))) TyInt8] Refl
>>>>>>> 80974e9f6c25ef7bfde492b5e5e32d3c6f16d2ed:compiler/analysis/test/src/IndexTest.idr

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
