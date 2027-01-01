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
import Grizzle.Json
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
    ++ "],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"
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
  demand eqs = MkSeekDemand fx.itemRel (colsAt fx.schema fx.itemRel eqs) NoRange [] (ReadsColumns (MkReadProbe 0 0 BoundAlone []) [0, 1, 2]) origin nodeAt [] BtreeSeek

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
    case planIndexes fx.schema fx.deps [MkSeekDemand fx.itemRel [] NoRange (map (\c => (c, False)) (colsAt fx.schema fx.itemRel [2])) (ReadsColumns (MkReadProbe 0 0 BoundAlone []) [0, 1, 2]) origin nodeAt [] BtreeSeek] of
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
  HeadItem = MkHeading [MkAttribute (Authored (identLit (userNameLit "id"))) TyInt8, MkAttribute (Authored (identLit (userNameLit "sku"))) TyText, MkAttribute (Authored (identLit (userNameLit "title"))) TyText] Refl

  HeadTag : (Heading r)
  HeadTag = MkHeading [MkAttribute (Authored (identLit (userNameLit "item"))) TyInt8, MkAttribute (Authored (identLit (userNameLit "tid"))) TyInt8] Refl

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

  -- A functional equality onto an unbounded text with no key beside it is still refused UndigestedText.
  fnUndigestedRefused : List Failure
  fnUndigestedRefused =
    let r = rosterOf (envOf fx.schema)
        lowerSku : Lookup (Expr {r} [HeadItem, HeadItem] TyText)
        lowerSku = case applyFn (FnText LowerAscii) [MkAnyExpr TyText (ECol (MkRowIx 1 Refl) (MkColIx 1 TyText Refl))] of
          Found x => case asTyped TyText x of
            IsTyped e => Found e
            NotTyped _ => Missing
          Missing => Missing
     in case lowerSku of
          Missing => [MkFailure "lowerAscii did not apply"]
          Found ls =>
            let q : Rel {r} [] [] HeadItem
                q = mkJoin HeadItem (AtomsSnoc (AtomsSnoc AtomsNil (AtomRel RefItem)) (AtomRel RefItem))
                      [ eqOf TyInt8 (ECol (MkRowIx 1 Refl) (MkColIx 0 TyInt8 Refl)) (EParam "id" TyInt8)
                      , eqOf TyText itemTitle ls ]
                      itemHead SetHead
             in case demandsOfRel fx.schema fx.deps noScans origin nodeAt q of
                  Refused rs => if all isUndigested (neToList rs) then [] else [MkFailure "Item.title = lowerAscii(Item0.sku) was refused, but not as UndigestedText title"]
                  _ => [MkFailure "Item.title = lowerAscii(Item0.sku) with no key on Item must be refused UndigestedText"]

  allChecks : List Failure
  allChecks = undigestedRefused fx ++ keyedTextPlanned fx ++ orderedTextRefused fx ++ regionUndigestedRefused ++ joinPlanned
           ++ probesCarried ++ selfJoinRefused ++ emptyWalked ++ boundedPlanned fx ++ keyIndexesHeld ++ fnUndigestedRefused

-- Speech-shaped fixture: Input(id int8, script text unbounded) keyed by id; Other(oid int8, script text unbounded) keyed
-- by oid; Spoken(recording sha256, text sha256) keyed by text (attributes ascend by name: Input id 0, script 1; Other oid
-- 0, script 1; Spoken recording 0, text 1).
speechDesc : String
speechDesc =
  "{\"description\":{\"root\":\"Speech\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Speech\",\"policies\":[],\"principals\":[],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":["
    ++ relation "Input" [("id", int8), ("script", unboundedText)] "id" ++ ","
    ++ relation "Other" [("oid", int8), ("script", unboundedText)] "oid" ++ ","
    ++ relation "Spoken" [("recording", sha256Ty), ("text", sha256Ty)] "text"
    ++ "],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"
  where
    int8 : String
    int8 = "{\"kind\":\"int8\"}"
    sha256Ty : String
    sha256Ty = "{\"kind\":\"sha256\"}"
    unboundedText : String
    unboundedText = "{\"bytes\":{\"kind\":\"unbounded\"},\"kind\":\"text\",\"patterns\":[]}"
    attribute : (String, String) -> String
    attribute (n, t) = "{\"name\":\"" ++ n ++ "\",\"type\":" ++ t ++ ",\"writing\":{\"kind\":\"caller\"}}"
    relation : String -> List (String, String) -> String -> String
    relation n as k =
      "{\"definition\":{\"attributes\":[" ++ joinBy "," (map attribute as) ++ "],\"key\":[\"" ++ k
        ++ "\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"" ++ n ++ "\"}"

speechInputRel, speechOtherRel, speechSpokenRel : QualName
speechInputRel = MkQualName (MkSchemaName "Speech") (userNameLit "Input")
speechOtherRel = MkQualName (MkSchemaName "Speech") (userNameLit "Other")
speechSpokenRel = MkQualName (MkSchemaName "Speech") (userNameLit "Spoken")

speechChecks : (0 pg : Pg19Assumed) -> List Failure
speechChecks pg = case decodeInputBytes (bytesFromUtf8 speechDesc) of
  NotDecoded _ => [MkFailure "speechDesc does not decode"]
  Decoded i => case mapOutcome fst ((checkSchema pg) i) of
    Done s => case (dependenciesOf s, relationNamed s speechSpokenRel) of
      (Done deps, Found spokenDecl) => runChecks s deps spokenDecl
      _ => [MkFailure "speech fixture dependencies or Spoken relation missing"]
    _ => [MkFailure "speechDesc is not admitted"]
  where
    runChecks : (s : CheckedSchema) -> Dependencies -> Decl (envOf s) KRelation -> List Failure
    runChecks s deps spokenDecl =
      let r = rosterOf (envOf s)
          hIn : Heading r
          hIn = MkHeading [MkAttribute (Authored (identLit (userNameLit "id"))) TyInt8, MkAttribute (Authored (identLit (userNameLit "script"))) TyText] Refl
          hOther : Heading r
          hOther = MkHeading [MkAttribute (Authored (identLit (userNameLit "oid"))) TyInt8, MkAttribute (Authored (identLit (userNameLit "script"))) TyText] Refl
          hSpoken : Heading r
          hSpoken = MkHeading [MkAttribute (Authored (identLit (userNameLit "recording"))) TySha256, MkAttribute (Authored (identLit (userNameLit "text"))) TySha256] Refl
          refIn = MkRelRef speechInputRel hIn (MkNonEmpty (MkNonEmpty 0 []) []) []
          refOther = MkRelRef speechOtherRel hOther (MkNonEmpty (MkNonEmpty 0 []) []) []
          refSpoken = MkRelRef speechSpokenRel hSpoken (MkNonEmpty (MkNonEmpty 1 []) []) []
          sha256Expr : {ctx : List (Heading r)} -> Expr {r} ctx TyText -> Lookup (Expr {r} ctx TySha256)
          sha256Expr e = case applyFn (FnText Sha256Text) [MkAnyExpr TyText e] of
            Found x => case asTyped TySha256 x of
              IsTyped d => Found d
              NotTyped _ => Missing
            Missing => Missing
          concatExpr : {ctx : List (Heading r)} -> Expr {r} ctx TyText -> Expr {r} ctx TyText -> Lookup (Expr {r} ctx TyText)
          concatExpr a b = case applyFn (FnText Concat) [MkAnyExpr TyText a, MkAnyExpr TyText b] of
            Found x => case asTyped TyText x of
              IsTyped d => Found d
              NotTyped _ => Missing
            Missing => Missing
          spokenHead : {ctx : List (Heading r)} -> Proj {r} (hSpoken :: ctx) (attributes hSpoken)
          spokenHead = ProjCons (ECol (MkRowIx 0 Refl) (MkColIx 0 TySha256 Refl))
                                (ProjCons (ECol (MkRowIx 0 Refl) (MkColIx 1 TySha256 Refl)) ProjNil)
          spokenText0 : {ctx : List (Heading r)} -> Expr {r} (hSpoken :: ctx) TySha256
          spokenText0 = ECol (MkRowIx 0 Refl) (MkColIx 1 TySha256 Refl)
          -- Positive: Input(id = $1) join Spoken(text = sha256(Input.script)).
          -- Spoken must be probed by BoundByAtom 0 on text (col 1), NOT BoundAlone, and with 0 GZ0307.
          posCheck : List Failure
          posCheck = case sha256Expr (ECol (MkRowIx 1 Refl) (MkColIx 1 TyText Refl)) of
            Missing => [MkFailure "sha256Expr did not apply"]
            Found sh =>
              let posQ : Rel {r} [] [] hSpoken
                  posQ = mkJoin hSpoken (AtomsSnoc (AtomsSnoc AtomsNil (AtomRel refIn)) (AtomRel refSpoken))
                           [ eqOf TyInt8 (ECol (MkRowIx 1 Refl) (MkColIx 0 TyInt8 Refl)) (EParam "id" TyInt8)
                           , eqOf TySha256 spokenText0 sh ]
                           spokenHead SetHead
               in case demandsOfRel s deps noScans origin nodeAt posQ of
                    Done ds =>
                      let spProbes = concatMap (\d => case d.fetch of
                                                        ReadsColumns p _ => if d.demandRel == spokenDecl then [(map columnAt d.eqCols, p.outer)] else []
                                                        TargetRow => []) ds
                          aloneUnbound = any (\(eqs, o) => case o of { BoundAlone => isNil eqs; _ => False }) spProbes
                          fromInput = any (\(eqs, o) => case o of { BoundByAtom 0 => eqs == [1]; _ => False }) spProbes
                       in (if aloneUnbound then [] else [MkFailure "Spoken must not be bound BoundAlone through Input.script"])
                          ++ (if fromInput then [] else [MkFailure "Spoken must be probed by BoundByAtom 0 via sha256(Input.script)"])
                          ++ (case planIndexes s deps ds of
                                Done _ => []
                                _ => [MkFailure "planIndexes must plan Spoken's sha256 key seek"])
                    _ => [MkFailure "Input join Spoken on text = sha256(Input.script) must not be refused (GZ0307)"]
          -- Negative control: Input(id = $1) join Other(oid = $2, script = Input.script) join Spoken(text = sha256(Input.script)).
          -- Spoken must be probed ONLY by BoundByAtom 0 (Input), NEVER by BoundByAtom 1 (Other), because PostgreSQL
          -- does not rewrite sha256(Input.script) into sha256(Other.script).
          wrongOuterCheck : List Failure
          wrongOuterCheck = case sha256Expr (ECol (MkRowIx 2 Refl) (MkColIx 1 TyText Refl)) of
            Missing => [MkFailure "wrongOuter: sha256Expr did not apply"]
            Found sh =>
              let wrongOuterQ : Rel {r} [] [] hSpoken
                  wrongOuterQ = mkJoin hSpoken (AtomsSnoc (AtomsSnoc (AtomsSnoc AtomsNil (AtomRel refIn)) (AtomRel refOther)) (AtomRel refSpoken))
                                  [ eqOf TyInt8 (ECol (MkRowIx 2 Refl) (MkColIx 0 TyInt8 Refl)) (EParam "id" TyInt8)
                                  , eqOf TyInt8 (ECol (MkRowIx 1 Refl) (MkColIx 0 TyInt8 Refl)) (EParam "oid" TyInt8)
                                  , eqOf TyText (ECol (MkRowIx 1 Refl) (MkColIx 1 TyText Refl)) (ECol (MkRowIx 2 Refl) (MkColIx 1 TyText Refl))
                                  , eqOf TySha256 spokenText0 sh ]
                                  spokenHead SetHead
               in case demandsOfRel s deps noScans origin nodeAt wrongOuterQ of
                    Done ds =>
                      let spProbes = concatMap (\d => case d.fetch of
                                                        ReadsColumns p _ => if d.demandRel == spokenDecl then [(map columnAt d.eqCols, p.outer)] else []
                                                        TargetRow => []) ds
                          fromInput = any (\(eqs, o) => case o of { BoundByAtom 0 => eqs == [1]; _ => False }) spProbes
                          fromOther = any (\(_, o) => case o of { BoundByAtom 1 => True; _ => False }) spProbes
                       in (if fromInput then [] else [MkFailure "wrongOuter: Spoken must still be probed by BoundByAtom 0 (Input)"])
                          ++ (if not fromOther then [] else [MkFailure "wrongOuter: Spoken must NOT be probed by BoundByAtom 1 (Other)"])
                    _ => [MkFailure "wrongOuter: query must be planned via Input"]
          -- Negative control: two-atom expression sha256(Input.script || Other.script) cannot bind Spoken from a
          -- single outer atom, so without declared scans it must still be refused UndeclaredScan (GZ0307).
          twoAtomCheck : List Failure
          twoAtomCheck = case concatExpr (ECol (MkRowIx 2 Refl) (MkColIx 1 TyText Refl)) (ECol (MkRowIx 1 Refl) (MkColIx 1 TyText Refl)) of
            Missing => [MkFailure "twoAtom: concatExpr did not apply"]
            Found cat => case sha256Expr cat of
              Missing => [MkFailure "twoAtom: sha256Expr did not apply"]
              Found sh =>
                let twoAtomQ : Rel {r} [] [] hSpoken
                    twoAtomQ = mkJoin hSpoken (AtomsSnoc (AtomsSnoc (AtomsSnoc AtomsNil (AtomRel refIn)) (AtomRel refOther)) (AtomRel refSpoken))
                                 [ eqOf TyInt8 (ECol (MkRowIx 2 Refl) (MkColIx 0 TyInt8 Refl)) (EParam "id" TyInt8)
                                 , eqOf TyInt8 (ECol (MkRowIx 1 Refl) (MkColIx 0 TyInt8 Refl)) (EParam "oid" TyInt8)
                                 , eqOf TySha256 spokenText0 sh ]
                                 spokenHead SetHead
                 in case demandsOfRel s deps noScans origin nodeAt twoAtomQ of
                      Refused (MkNonEmpty rg []) => case rg.kind of
                        UndeclaredScan _ rel => if rel == speechSpokenRel then [] else [MkFailure "twoAtom: UndeclaredScan named wrong relation"]
                        _ => [MkFailure "twoAtom: refused, but not UndeclaredScan"]
                      _ => [MkFailure "twoAtom: sha256(Input.script || Other.script) must still be refused UndeclaredScan"]
       in posCheck ++ wrongOuterCheck ++ twoAtomCheck

-- B-tree limit fixture:
-- Doc(a text(1500), b text(1500), blob bytea(10000), body text(10000), digest sha256 PK,
--     edgeFit text(2689), edgeOver text(2690), id int8, refBody LongTextRef(text 10000)).
-- Heading order ascends by name: a 0, b 1, blob 2, body 3, digest 4, edgeFit 5, edgeOver 6, id 7, refBody 8.
-- Meta(depth int8, identifier int8, path text(200), seq int8, value text(10000), valueDigest sha256),
-- keyed by (identifier, seq, depth, path, valueDigest). Heading: depth 0, identifier 1, path 2, seq 3, value 4, valueDigest 5.
-- Clause(cid int8 PK, depth int8, path text(200), value text(10000)). Heading: cid 0, depth 1, path 2, value 3.
-- Live(identifier int8 PK, seq int8). Heading: identifier 0, seq 1.
-- ManyCols(c00..c33 int8), keyed by c00 (34 columns total).
btreeLimitsJson : String
btreeLimitsJson =
  "{\"description\":{\"root\":\"Limits\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Limits\",\"policies\":[],\"principals\":[],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":["
    ++ "{\"base\":" ++ textAtMost 10000 ++ ",\"check\":{\"kind\":\"none\"},\"name\":\"LongTextRef\"}"
    ++ "],\"relations\":["
    ++ relation "Doc"
         [ ("a", textAtMost 1500)
         , ("b", textAtMost 1500)
         , ("blob", byteaAtMost 10000)
         , ("body", textAtMost 10000)
         , ("digest", sha256Ty)
         , ("edgeFit", textAtMost 2689)
         , ("edgeOver", textAtMost 2690)
         , ("id", int8)
         , ("refBody", "{\"kind\":\"refinement\",\"name\":\"LongTextRef\"}") ]
         ["digest"] ++ ","
    ++ relation "ManyCols" (map (\n => (colName n, int8)) (nats 34)) ["c00"] ++ ","
    ++ relation "Clause"
         [ ("cid", int8)
         , ("depth", int8)
         , ("path", textAtMost 200)
         , ("value", textAtMost 10000) ]
         ["cid"] ++ ","
    ++ relation "Meta"
         [ ("depth", int8)
         , ("identifier", int8)
         , ("path", textAtMost 200)
         , ("seq", int8)
         , ("value", textAtMost 10000)
         , ("valueDigest", sha256Ty) ]
         ["identifier", "seq", "depth", "path", "valueDigest"] ++ ","
    ++ relation "Live"
         [ ("identifier", int8)
         , ("seq", int8) ]
         ["identifier"]
    ++ "],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"
  where
    int8 : String
    int8 = "{\"kind\":\"int8\"}"
    sha256Ty : String
    sha256Ty = "{\"kind\":\"sha256\"}"
    textAtMost : Nat -> String
    textAtMost n = "{\"bytes\":{\"bytes\":" ++ show n ++ ",\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]}"
    byteaAtMost : Nat -> String
    byteaAtMost n = "{\"bytes\":{\"bytes\":" ++ show n ++ ",\"kind\":\"atMost\"},\"content\":{\"kind\":\"opaque\"},\"kind\":\"bytea\"}"
    colName : Nat -> String
    colName n = if n < 10 then "c0" ++ show n else "c" ++ show n
    nats : Nat -> List Nat
    nats k = go k 0
      where
        go : Nat -> Nat -> List Nat
        go Z _ = []
        go (S j) i = i :: go j (S i)
    attribute : (String, String) -> String
    attribute (n, t) = "{\"name\":\"" ++ n ++ "\",\"type\":" ++ t ++ ",\"writing\":{\"kind\":\"caller\"}}"
    relation : String -> List (String, String) -> List String -> String
    relation n as ks =
      "{\"definition\":{\"attributes\":[" ++ joinBy "," (map attribute as) ++ "],\"key\":["
        ++ joinBy "," (map (\k => "\"" ++ k ++ "\"") ks)
        ++ "],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"" ++ n ++ "\"}"

limitsDocRel, limitsMetaRel, limitsClauseRel, limitsLiveRel, limitsManyRel : QualName
limitsDocRel = MkQualName (MkSchemaName "Limits") (userNameLit "Doc")
limitsMetaRel = MkQualName (MkSchemaName "Limits") (userNameLit "Meta")
limitsClauseRel = MkQualName (MkSchemaName "Limits") (userNameLit "Clause")
limitsLiveRel = MkQualName (MkSchemaName "Limits") (userNameLit "Live")
limitsManyRel = MkQualName (MkSchemaName "Limits") (userNameLit "ManyCols")

btreeLimitChecks : (0 pg : Pg19Assumed) -> List Failure
btreeLimitChecks pg = case decodeInputBytes (bytesFromUtf8 btreeLimitsJson) of
  NotDecoded u => [MkFailure ("btreeLimitsJson does not decode: " ++ u.message)]
  Decoded i => case mapOutcome fst ((checkSchema pg) i) of
    Done s => case (dependenciesOf s, relationNamed s limitsDocRel, relationNamed s limitsMetaRel, relationNamed s limitsManyRel) of
      (Done deps, Found docDecl, Found metaDecl, Found manyDecl) => runChecks s deps docDecl metaDecl manyDecl
      _ => [MkFailure "btree limits fixture dependencies or relations missing"]
    _ => [MkFailure "btreeLimitsJson is not admitted"]
  where
    runChecks : (s : CheckedSchema) -> Dependencies -> Decl (envOf s) KRelation -> Decl (envOf s) KRelation -> Decl (envOf s) KRelation -> List Failure
    runChecks s deps docDecl metaDecl manyDecl =
      let r = rosterOf (envOf s)
          hDocSimple : Heading r
          hDocSimple = MkHeading
            [ MkAttribute (Authored (identLit (userNameLit "a"))) TyText
            , MkAttribute (Authored (identLit (userNameLit "b"))) TyText
            , MkAttribute (Authored (identLit (userNameLit "blob"))) TyBytea
            , MkAttribute (Authored (identLit (userNameLit "body"))) TyText
            , MkAttribute (Authored (identLit (userNameLit "digest"))) TySha256
            , MkAttribute (Authored (identLit (userNameLit "edgeFit"))) TyText
            , MkAttribute (Authored (identLit (userNameLit "edgeOver"))) TyText
            , MkAttribute (Authored (identLit (userNameLit "id"))) TyInt8 ] Refl
          refDoc = MkRelRef limitsDocRel hDocSimple (MkNonEmpty (MkNonEmpty 4 []) []) []
          docA : {ctx : List (Heading r)} -> Expr {r} (hDocSimple :: ctx) TyText
          docA = ECol (MkRowIx 0 Refl) (MkColIx 0 TyText Refl)
          docB : {ctx : List (Heading r)} -> Expr {r} (hDocSimple :: ctx) TyText
          docB = ECol (MkRowIx 0 Refl) (MkColIx 1 TyText Refl)
          docBody : {ctx : List (Heading r)} -> Expr {r} (hDocSimple :: ctx) TyText
          docBody = ECol (MkRowIx 0 Refl) (MkColIx 3 TyText Refl)
          docDigest : {ctx : List (Heading r)} -> Expr {r} (hDocSimple :: ctx) TySha256
          docDigest = ECol (MkRowIx 0 Refl) (MkColIx 4 TySha256 Refl)
          docEdgeFit : {ctx : List (Heading r)} -> Expr {r} (hDocSimple :: ctx) TyText
          docEdgeFit = ECol (MkRowIx 0 Refl) (MkColIx 5 TyText Refl)
          docEdgeOver : {ctx : List (Heading r)} -> Expr {r} (hDocSimple :: ctx) TyText
          docEdgeOver = ECol (MkRowIx 0 Refl) (MkColIx 6 TyText Refl)
          docId : {ctx : List (Heading r)} -> Expr {r} (hDocSimple :: ctx) TyInt8
          docId = ECol (MkRowIx 0 Refl) (MkColIx 7 TyInt8 Refl)
          hDocOut : Heading r
          hDocOut = MkHeading [MkAttribute (Authored (identLit (userNameLit "id"))) TyInt8] Refl
          docProj : Proj {r} [hDocSimple] (attributes hDocOut)
          docProj = ProjCons docId ProjNil
          docRead : List (Expr {r} [hDocSimple] TyBool) -> Rel [] [] hDocOut
          docRead sel = mkJoin hDocOut (AtomsSnoc AtomsNil (AtomRel refDoc)) sel docProj SetHead
          docOrdered : List (Expr {r} [hDocSimple] TyBool) -> Rel [] [] hDocSimple
          docOrdered sel =
            let proj = ProjCons docA (ProjCons docB (ProjCons (ECol (MkRowIx 0 Refl) (MkColIx 2 TyBytea Refl))
                       (ProjCons docBody (ProjCons docDigest (ProjCons docEdgeFit (ProjCons docEdgeOver (ProjCons docId ProjNil)))))))
             in mkOrderLimit (mkJoin hDocSimple (AtomsSnoc AtomsNil (AtomRel refDoc)) sel proj SetHead)
                  (ExactOrder (MkOrderBy (MkOrderKey docB Asc) []) Unlimited)
          allIndexesFit : IndexPlan s -> Bool
          allIndexesFit p = all (\ix => columnsFitBtree s (neToList ix.indexCols)) p.indexes
          holdsCol : Decl (envOf s) KRelation -> Bits32 -> Index s -> Bool
          holdsCol relDecl colPos ix = ix.indexRel == relDecl && elem colPos (map columnAt (neToList ix.indexCols))
          docDemand : List Nat -> SeekDemand s
          docDemand eqs = MkSeekDemand docDecl (colsAt s docDecl eqs) NoRange []
                            (ReadsColumns (MkReadProbe 0 0 BoundAlone []) [0, 1, 2, 3, 4, 5, 6, 7, 8]) origin nodeAt [] BtreeSeek
          -- 1. Cover.dependenciesOf classifies blob(2), body(3), edgeOver(6), refBody(8) as exceeding a B-tree entry,
          --    and keeps a(0), b(1), digest(4), edgeFit(5), id(7) indexable.
          depsCheck : List Failure
          depsCheck = case lookupMap limitsDocRel deps.relations of
            Missing => [MkFailure "btreeLimits: Doc missing from dependencies"]
            Found rd =>
              if sort rd.noByteBound == [2, 3, 6, 8] then []
                else [MkFailure ("btreeLimits: expected Doc.noByteBound == [2, 3, 6, 8], got " ++ show rd.noByteBound)]
          -- 2. AtMostBytes 10000 text sought alone is refused UndigestedText (both region and direct planIndexes).
          bodyAloneRefused : List Failure
          bodyAloneRefused =
            let isBodyUndig : Refusal -> Bool
                isBodyUndig rg = case (rg.at, rg.kind) of
                  (InDescription p, UndigestedText q a) => p == nodeAt && q == limitsDocRel && a == "body"
                  _ => False
                reg : List Failure
                reg = case demandsOfRel s deps noScans origin nodeAt (docRead [eqOf TyText docBody (EParam "body" TyText)]) of
                        Refused (MkNonEmpty rg []) => if isBodyUndig rg then [] else [MkFailure "body(10000) alone region refused, not UndigestedText body"]
                        _ => [MkFailure "body(10000) alone region must be refused UndigestedText"]
                dir : List Failure
                dir = case planIndexes s deps [docDemand [3]] of
                        Refused (MkNonEmpty rg []) => if isBodyUndig rg then [] else [MkFailure "body(10000) alone direct refused, not UndigestedText body"]
                        _ => [MkFailure "body(10000) alone direct must be refused UndigestedText"]
             in reg ++ dir
          -- 3. AtMostBytes 10000 text beside PK digest is admitted, excluded from all B-tree indexes, and kept in residual.
          bodyKeyedResidual : List Failure
          bodyKeyedResidual =
            case demandsOfRel s deps noScans origin nodeAt
                   (docRead [eqOf TySha256 docDigest (EParam "d" TySha256), eqOf TyText docBody (EParam "body" TyText)]) of
              Done ds =>
                let hasResidual : Bool
                    hasResidual = any (\d => case d.fetch of
                                    ReadsColumns p _ => map columnAt d.eqCols == [4] && p.residual == [3]
                                    TargetRow => False) ds
                    planRes : List Failure
                    planRes = case planIndexes s deps ds of
                                Done p => (if all (not . holdsCol docDecl 3) p.plan.indexes then []
                                             else [MkFailure "body(10000) beside digest planned an index holding body"])
                                          ++ (if allIndexesFit p.plan then []
                                                else [MkFailure "body(10000) beside digest produced an oversized index"])
                                _ => [MkFailure "body(10000) beside digest must be planned"]
                 in (if hasResidual then [] else [MkFailure "body(10000) beside digest must seek digest(4) with body(3) in residual"]) ++ planRes
              _ => [MkFailure "body(10000) beside digest must not be refused"]
          -- 4. Exact single-column boundary: AtMostBytes 2689 fits (2704B), AtMostBytes 2690 exceeds (2712B).
          edgeBoundaryCheck : List Failure
          edgeBoundaryCheck =
            let fitRes : List Failure
                fitRes = case demandsOfRel s deps noScans origin nodeAt (docRead [eqOf TyText docEdgeFit (EParam "f" TyText)]) of
                           Done ds => case planIndexes s deps ds of
                             Done p => (if any (holdsCol docDecl 5) p.plan.indexes then []
                                          else [MkFailure "edgeFit(2689) must be indexed in a secondary B-tree index"])
                                       ++ (if allIndexesFit p.plan then []
                                             else [MkFailure "edgeFit(2689) plan produced an index violating columnsFitBtree"])
                             _ => [MkFailure "edgeFit(2689) must be planned"]
                           _ => [MkFailure "edgeFit(2689) must not be refused"]
                overRes : List Failure
                overRes = case demandsOfRel s deps noScans origin nodeAt (docRead [eqOf TyText docEdgeOver (EParam "o" TyText)]) of
                            Refused (MkNonEmpty rg []) => case rg.kind of
                              UndigestedText q a => if q == limitsDocRel && a == "edgeOver" then [] else [MkFailure "edgeOver(2690) refused wrong column"]
                              _ => [MkFailure "edgeOver(2690) refused, not UndigestedText"]
                            _ => [MkFailure "edgeOver(2690) alone must be refused UndigestedText"]
             in fitRes ++ overRes
          -- 5. Oversized bytea(10000) and refinement over text(10000) sought alone are refused UndigestedText.
          byteaAndRefRefused : List Failure
          byteaAndRefRefused =
            let blobRes : List Failure
                blobRes = case planIndexes s deps [docDemand [2]] of
                            Refused (MkNonEmpty rg []) => case rg.kind of
                              UndigestedText q a => if q == limitsDocRel && a == "blob" then [] else [MkFailure "blob(10000) refused wrong column"]
                              _ => [MkFailure "blob(10000) refused, not UndigestedText"]
                            _ => [MkFailure "blob(10000) alone must be refused UndigestedText"]
                refRes : List Failure
                refRes = case planIndexes s deps [docDemand [8]] of
                           Refused (MkNonEmpty rg []) => case rg.kind of
                             UndigestedText q a => if q == limitsDocRel && a == "refBody" then [] else [MkFailure "refBody(10000) refused wrong column"]
                             _ => [MkFailure "refBody(10000) refused, not UndigestedText"]
                           _ => [MkFailure "refBody(10000) alone must be refused UndigestedText"]
             in blobRes ++ refRes
          -- 6. Multi-column secondary index synthesis: two 1500B columns (each fits alone, combined 3024B > 2704B).
          --    (a) Region read binding a = $1 AND b = $2 trims excess wide column to residual and plans without ICE.
          --    (b) Region read binding a = $1 ORDER BY b trims order column so index stays <= 2704B without ICE.
          --    (c) Direct planIndexes call with unkeyed [a, b] refuses KeyTooWide cleanly (no IndexMissesDemand ICE).
          --    (d) Direct planIndexes call with keyed [digest, a, b] is admitted on PrimaryKeyIndex (no >2704B index).
          multiColWideChecks : List Failure
          multiColWideChecks =
            let regionEq : List Failure
                regionEq = case demandsOfRel s deps noScans origin nodeAt
                                  (docRead [eqOf TyText docA (EParam "a" TyText), eqOf TyText docB (EParam "b" TyText)]) of
                             Done ds =>
                               let trimmed : Bool
                                   trimmed = any (\d => case d.fetch of
                                               ReadsColumns p _ => map columnAt d.eqCols == [0] && p.residual == [1]
                                               TargetRow => False) ds
                                   planned : List Failure
                                   planned = case planIndexes s deps ds of
                                               Done p => if allIndexesFit p.plan then []
                                                           else [MkFailure "a(1500)+b(1500) region synthesized an index > 2704B"]
                                               _ => [MkFailure "a(1500)+b(1500) trimmed region must plan cleanly without ICE"]
                                in (if trimmed then [] else [MkFailure "a(1500)+b(1500) region must trim b(1) into residual and seek a(0)"]) ++ planned
                             _ => [MkFailure "a(1500)+b(1500) region must be admitted by trimming wide equality to residual"]
                regionOrd : List Failure
                regionOrd = case demandsOfRel s deps noScans origin nodeAt
                                   (docOrdered [eqOf TyText docA (EParam "a" TyText)]) of
                              Done ds =>
                                let orderTrimmed : Bool
                                    orderTrimmed = all (\d => isNil d.orderCols) ds
                                    planned : List Failure
                                    planned = case planIndexes s deps ds of
                                                Done p => if allIndexesFit p.plan then []
                                                            else [MkFailure "a(1500) ORDER BY b(1500) synthesized an index > 2704B"]
                                                _ => [MkFailure "a(1500) ORDER BY b(1500) must plan cleanly without ICE"]
                                 in (if orderTrimmed then [] else [MkFailure "a(1500) ORDER BY b(1500) must trim b from orderCols"]) ++ planned
                              _ => [MkFailure "a(1500) ORDER BY b(1500) must not be refused"]
                directWide : List Failure
                directWide = case planIndexes s deps [docDemand [0, 1]] of
                               Refused (MkNonEmpty rg []) => case rg.kind of
                                 KeyTooWide q _ bytes lim _ =>
                                   if q == limitsDocRel && bytes > lim && lim == pgBtreeMaxItemBytes then []
                                     else [MkFailure "direct [a(1500), b(1500)] KeyTooWide had unexpected relation or limit"]
                                 _ => [MkFailure "direct [a(1500), b(1500)] refused, but not KeyTooWide"]
                               _ => [MkFailure "direct unkeyed [a(1500), b(1500)] must be refused KeyTooWide, never ICE or oversized index"]
                directKeyed : List Failure
                directKeyed = case planIndexes s deps [docDemand [0, 1, 4]] of
                                Done p => if allIndexesFit p.plan then []
                                            else [MkFailure "keyed [digest, a, b] synthesized an oversized index"]
                                _ => [MkFailure "keyed [digest, a, b] must be admitted on PrimaryKeyIndex"]
             in regionEq ++ regionOrd ++ directWide ++ directKeyed
          -- 7. 33 non-key columns exceed pgIndexMaxKeys (32): direct planIndexes refuses KeyTooManyAttributes cleanly.
          tooManyKeysCheck : List Failure
          tooManyKeysCheck =
            let cols33 = colsAt s manyDecl [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33]
                dem = MkSeekDemand manyDecl cols33 NoRange [] TargetRow origin nodeAt [] BtreeSeek
             in case planIndexes s deps [dem] of
                  Refused (MkNonEmpty rg []) => case rg.kind of
                    KeyTooManyAttributes q cnt lim _ =>
                      if q == limitsManyRel && cnt == 33 && lim == pgIndexMaxKeys then []
                        else [MkFailure "33-column demand KeyTooManyAttributes had unexpected count or limit"]
                    _ => [MkFailure "33-column demand refused, but not KeyTooManyAttributes"]
                  _ => [MkFailure "33-column direct demand must be refused KeyTooManyAttributes"]
          -- 8. metaEquals-shaped 3-atom natural join: Clause ⋈ Live ⋈ Meta.
          --    With valueDigest = sha256(Clause.value): admitted, value(4) excluded from indexes and kept in residual.
          --    Without valueDigest: refused UndigestedText Meta "value".
          metaEqualsChecks : List Failure
          metaEqualsChecks =
            let hClause : Heading r
                hClause = MkHeading
                  [ MkAttribute (Authored (identLit (userNameLit "cid"))) TyInt8
                  , MkAttribute (Authored (identLit (userNameLit "depth"))) TyInt8
                  , MkAttribute (Authored (identLit (userNameLit "path"))) TyText
                  , MkAttribute (Authored (identLit (userNameLit "value"))) TyText ] Refl
                hLive : Heading r
                hLive = MkHeading
                  [ MkAttribute (Authored (identLit (userNameLit "identifier"))) TyInt8
                  , MkAttribute (Authored (identLit (userNameLit "seq"))) TyInt8 ] Refl
                hMeta : Heading r
                hMeta = MkHeading
                  [ MkAttribute (Authored (identLit (userNameLit "depth"))) TyInt8
                  , MkAttribute (Authored (identLit (userNameLit "identifier"))) TyInt8
                  , MkAttribute (Authored (identLit (userNameLit "path"))) TyText
                  , MkAttribute (Authored (identLit (userNameLit "seq"))) TyInt8
                  , MkAttribute (Authored (identLit (userNameLit "value"))) TyText
                  , MkAttribute (Authored (identLit (userNameLit "valueDigest"))) TySha256 ] Refl
                refClause = MkRelRef limitsClauseRel hClause (MkNonEmpty (MkNonEmpty 0 []) []) []
                refLive = MkRelRef limitsLiveRel hLive (MkNonEmpty (MkNonEmpty 0 []) []) []
                refMeta = MkRelRef limitsMetaRel hMeta (MkNonEmpty (MkNonEmpty 1 [3, 0, 2, 5]) []) []
                sha256Expr : {ctx : List (Heading r)} -> Expr {r} ctx TyText -> Lookup (Expr {r} ctx TySha256)
                sha256Expr e = case applyFn (FnText Sha256Text) [MkAnyExpr TyText e] of
                  Found x => case asTyped TySha256 x of
                    IsTyped d => Found d
                    NotTyped _ => Missing
                  Missing => Missing
                hOut : Heading r
                hOut = MkHeading [MkAttribute (Authored (identLit (userNameLit "identifier"))) TyInt8] Refl
                outProj : Proj {r} [hMeta, hLive, hClause] (attributes hOut)
                outProj = ProjCons (ECol (MkRowIx 1 Refl) (MkColIx 0 TyInt8 Refl)) ProjNil
                -- Row indices in [hMeta, hLive, hClause]: Meta is 0, Live is 1, Clause is 2.
                baseSel : List (Expr {r} [hMeta, hLive, hClause] TyBool)
                baseSel =
                  [ eqOf TyInt8 (ECol (MkRowIx 2 Refl) (MkColIx 0 TyInt8 Refl)) (EParam "cid" TyInt8)
                  , eqOf TyInt8 (ECol (MkRowIx 1 Refl) (MkColIx 0 TyInt8 Refl)) (EParam "id" TyInt8)
                  , eqOf TyInt8 (ECol (MkRowIx 0 Refl) (MkColIx 1 TyInt8 Refl)) (ECol (MkRowIx 1 Refl) (MkColIx 0 TyInt8 Refl))
                  , eqOf TyInt8 (ECol (MkRowIx 0 Refl) (MkColIx 3 TyInt8 Refl)) (ECol (MkRowIx 1 Refl) (MkColIx 1 TyInt8 Refl))
                  , eqOf TyInt8 (ECol (MkRowIx 0 Refl) (MkColIx 0 TyInt8 Refl)) (ECol (MkRowIx 2 Refl) (MkColIx 1 TyInt8 Refl))
                  , eqOf TyText (ECol (MkRowIx 0 Refl) (MkColIx 2 TyText Refl)) (ECol (MkRowIx 2 Refl) (MkColIx 2 TyText Refl))
                  , eqOf TyText (ECol (MkRowIx 0 Refl) (MkColIx 4 TyText Refl)) (ECol (MkRowIx 2 Refl) (MkColIx 3 TyText Refl)) ]
                atoms3 : Atoms {r} [] [] [hMeta, hLive, hClause]
                atoms3 = AtomsSnoc (AtomsSnoc (AtomsSnoc AtomsNil (AtomRel refClause)) (AtomRel refLive)) (AtomRel refMeta)
                withoutDigest : List Failure
                withoutDigest =
                  let q : Rel {r} [] [] hOut
                      q = mkJoin hOut atoms3 baseSel outProj SetHead in
                  case demandsOfRel s deps noScans origin nodeAt q of
                    Refused (MkNonEmpty rg []) => case rg.kind of
                      UndigestedText qn col => if qn == limitsMetaRel && col == "value" then [] else [MkFailure "metaEquals without valueDigest refused wrong column"]
                      _ => [MkFailure "metaEquals without valueDigest refused, not UndigestedText"]
                    _ => [MkFailure "metaEquals without valueDigest must be refused UndigestedText"]
                withDigest : List Failure
                withDigest = case sha256Expr (ECol (MkRowIx 2 Refl) (MkColIx 3 TyText Refl)) of
                  Missing => [MkFailure "metaEquals: sha256Expr did not apply"]
                  Found sh =>
                    let q : Rel {r} [] [] hOut
                        q = mkJoin hOut atoms3 (eqOf TySha256 (ECol (MkRowIx 0 Refl) (MkColIx 5 TySha256 Refl)) sh :: baseSel) outProj SetHead in
                    case demandsOfRel s deps noScans origin nodeAt q of
                      Done ds =>
                        let valueInRes : Bool
                            valueInRes = any (\d => case d.fetch of
                                           ReadsColumns p _ => d.demandRel == metaDecl && elem 4 p.residual && not (elem 4 (map columnAt d.eqCols))
                                           TargetRow => False) ds
                            planRes : List Failure
                            planRes = case planIndexes s deps ds of
                                        Done p => (if all (not . holdsCol metaDecl 4) p.plan.indexes then []
                                                     else [MkFailure "metaEquals with valueDigest planned an index holding Meta.value"])
                                                  ++ (if allIndexesFit p.plan then []
                                                        else [MkFailure "metaEquals with valueDigest synthesized an oversized index"])
                                        _ => [MkFailure "metaEquals with valueDigest must plan cleanly"]
                         in (if valueInRes then [] else [MkFailure "metaEquals with valueDigest must keep Meta.value(4) in residual"]) ++ planRes
                      _ => [MkFailure "metaEquals with valueDigest must not be refused"]
             in withoutDigest ++ withDigest
       in depsCheck ++ bodyAloneRefused ++ bodyKeyedResidual ++ edgeBoundaryCheck ++ byteaAndRefRefused
          ++ multiColWideChecks ++ tooManyKeysCheck ++ metaEqualsChecks

-- Index subsumption & single-generation minimality fixture:
-- Grid(a, b, c, d, e, f, flag, pk1, pk2, u1, u2), all int8 except flag bool.
-- Heading positions ascend by name: a 0, b 1, c 2, d 3, e 4, f 5, flag 6, pk1 7, pk2 8, u1 9, u2 10.
-- Primary key: (pk1, pk2); UNIQUE: (u1, u2); Partial keys: (e, f) WHERE flag = true, and (flag, d) WHERE flag = true.
subsumptionJson : String
subsumptionJson =
  "{\"description\":{\"root\":\"Sub\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":["
    ++ "{\"disclosure\":\"hidden\",\"name\":\"GridPartial\",\"rule\":{\"kind\":\"key\",\"side\":{\"relation\":\"Grid\",\"terms\":[{\"attribute\":\"e\",\"kind\":\"attribute\"},{\"attribute\":\"f\",\"kind\":\"attribute\"}],\"where\":[{\"kind\":\"compare\",\"left\":{\"attribute\":\"flag\",\"kind\":\"field\"},\"op\":\"eq\",\"right\":{\"kind\":\"literal\",\"value\":{\"boolean\":true,\"kind\":\"boolean\"}}}]}}},"
    ++ "{\"disclosure\":\"hidden\",\"name\":\"GridPartialFixed\",\"rule\":{\"kind\":\"key\",\"side\":{\"relation\":\"Grid\",\"terms\":[{\"attribute\":\"flag\",\"kind\":\"attribute\"},{\"attribute\":\"d\",\"kind\":\"attribute\"}],\"where\":[{\"kind\":\"compare\",\"left\":{\"attribute\":\"flag\",\"kind\":\"field\"},\"op\":\"eq\",\"right\":{\"kind\":\"literal\",\"value\":{\"boolean\":true,\"kind\":\"boolean\"}}}]}}},"
    ++ "{\"disclosure\":\"hidden\",\"name\":\"GridU\",\"rule\":{\"kind\":\"key\",\"side\":{\"relation\":\"Grid\",\"terms\":[{\"attribute\":\"u1\",\"kind\":\"attribute\"},{\"attribute\":\"u2\",\"kind\":\"attribute\"}],\"where\":[]}}}"
    ++ "],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Sub\",\"policies\":[],\"principals\":[],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":["
    ++ "{\"definition\":{\"attributes\":["
    ++ joinBy "," (map attr [("a", int8), ("b", int8), ("c", int8), ("d", int8), ("e", int8), ("f", int8), ("flag", boolTy), ("pk1", int8), ("pk2", int8), ("u1", int8), ("u2", int8)])
    ++ "],\"key\":[\"pk1\",\"pk2\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Grid\"}"
    ++ "],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"
  where
    int8 : String
    int8 = "{\"kind\":\"int8\"}"
    boolTy : String
    boolTy = "{\"kind\":\"bool\"}"
    attr : (String, String) -> String
    attr (n, t) = "{\"name\":\"" ++ n ++ "\",\"type\":" ++ t ++ ",\"writing\":{\"kind\":\"caller\"}}"

subGridRel : QualName
subGridRel = MkQualName (MkSchemaName "Sub") (userNameLit "Grid")

subsumptionChecks : (0 pg : Pg19Assumed) -> List Failure
subsumptionChecks pg = case decodeInputBytes (bytesFromUtf8 subsumptionJson) of
  NotDecoded u => [MkFailure ("subsumptionJson does not decode: " ++ u.message)]
  Decoded i => case mapOutcome fst ((checkSchema pg) i) of
    Done s => case (dependenciesOf s, relationNamed s subGridRel) of
      (Done deps, Found gridDecl) => runChecks s deps gridDecl
      _ => [MkFailure "subsumption fixture dependencies or Grid relation missing"]
    Refused rs => [MkFailure ("subsumptionJson refused: " ++ show (length (neToList rs)))]
    Internal _ => [MkFailure "subsumptionJson internal error"]
  where
    runChecks : (s : CheckedSchema) -> Dependencies -> Decl (envOf s) KRelation -> List Failure
    runChecks s deps gridDecl =
      let colAt : Nat -> Lookup (Column s gridDecl)
          colAt n = indexList n (neToList (columns s gridDecl))
          ordCols : List (Nat, Bool) -> List (Column s gridDecl, Bool)
          ordCols = concatMap (\(n, d) => case colAt n of { Found c => [(c, d)]; Missing => [] })
          mkDem : List Nat -> List (Nat, Bool) -> SeekDemand s
          mkDem eqs ords =
            MkSeekDemand gridDecl (colsAt s gridDecl eqs) NoRange (ordCols ords)
              (ReadsColumns (MkReadProbe 0 0 BoundAlone []) [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) origin nodeAt [] BtreeSeek
          mkRangedDem : List Nat -> Nat -> List (Nat, Bool) -> SeekDemand s
          mkRangedDem eqs rng ords =
            let rg = case colAt rng of { Found c => RangeOn c; Missing => NoRange } in
            MkSeekDemand gridDecl (colsAt s gridDecl eqs) rg (ordCols ords)
              (ReadsColumns (MkReadProbe 0 0 BoundAlone []) [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) origin nodeAt [] BtreeSeek
          mkFlaggedDem : List Nat -> List (Nat, Bool) -> SeekDemand s
          mkFlaggedDem eqs ords =
            let lits = case colAt 6 of
                         Found flagCol => [MkLiteralBound flagCol CmpEq True (LitBool True)]
                         Missing => [] in
            MkSeekDemand gridDecl (colsAt s gridDecl eqs) NoRange (ordCols ords)
              (ReadsColumns (MkReadProbe 0 0 BoundAlone []) [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) origin nodeAt lits BtreeSeek
          plannedOf : IndexPlan s -> List (Index s)
          plannedOf p = filter (\ix => case ix.indexKind of { PlannedIndex _ _ => True; _ => False }) p.indexes
          ixSpec : Index s -> List (Bits32, Bool)
          ixSpec ix = map (\c => (columnAt c, elem c (descendingOf ix))) (neToList ix.indexCols)
          flipSpec : List (Bits32, Bool) -> List (Bits32, Bool)
          flipSpec = map (\(c, d) => (c, not d))
          nonPartialBtree : Index s -> Bool
          nonPartialBtree ix = case ix.indexKind of
            PrimaryKeyIndex => True
            UniqueKeyIndex _ => True
            PlannedIndex _ _ => True
            PartialKeyIndex _ _ => False
            PartialSumKeyIndex _ _ _ => False
            GinIndexKind _ _ => False
            SumFieldIndexKind _ _ _ => False
          -- Every planned non-unique B-tree index must be strictly necessary, used in Round 1, and never a left-prefix
          -- (same or reverse direction) of another non-partial B-tree index on the same relation.
          checkInvariants : String -> List (SeekDemand s) -> List Failure
          checkInvariants label ds = case planIndexes s deps ds of
            Done (MkPlanned plan seeks) =>
              let used = seekIndexes seeks
                  unused = unusedIndexes plan used
                  pIxs = plannedOf plan
                  allBtree = filter nonPartialBtree plan.indexes
                  redundantPrefix = any (\ix1 =>
                    any (\ix2 => ix1 /= ix2 && ix1.indexRel == ix2.indexRel
                                   && (isPrefixOf (ixSpec ix1) (ixSpec ix2)
                                       || isPrefixOf (flipSpec (ixSpec ix1)) (ixSpec ix2)))
                        allBtree) pIxs
                  droppable = any (\ix1 =>
                    let without1 = MkIndexPlan (filter (/= ix1) plan.indexes) in
                    all (coveredByPlan without1) ds) pIxs
               in (if isNil unused then [] else [MkFailure (label ++ ": Round 1 emitted unused planned index(es)")])
                  ++ (if not redundantPrefix then [] else [MkFailure (label ++ ": emitted left-prefix redundant B-tree index")])
                  ++ (if not droppable then [] else [MkFailure (label ++ ": emitted non-minimal droppable planned index")])
            _ => [MkFailure (label ++ ": planIndexes failed")]
          expectPlanned : String -> List (SeekDemand s) -> List (List (Bits32, Bool)) -> List Failure
          expectPlanned label ds expected =
            checkInvariants label ds ++ case planIndexes s deps ds of
              Done (MkPlanned plan _) =>
                let got = sortBy compare (map ixSpec (plannedOf plan))
                    want = sortBy compare expected
                 in if got == want then []
                      else [MkFailure (label ++ ": expected planned indexes " ++ show want ++ ", got " ++ show got)]
              _ => [MkFailure (label ++ ": planIndexes failed")]
          -- 1. Core Round-1 subsumption: (WHERE a=$1 ORDER BY b, c) + (WHERE a=$1 AND b=$2) -> ONE index (a, b, c).
          c1 : List Failure
          c1 = expectPlanned "order-subsumes-eq"
                 [mkDem [0] [(1, False), (2, False)], mkDem [0, 1] []]
                 [[(0, False), (1, False), (2, False)]]
          -- 2. Longer remaining tail: (WHERE a=$1 ORDER BY b, c, d) + (WHERE a=$1 AND b=$2 ORDER BY c) -> ONE index (a, b, c, d).
          c2 : List Failure
          c2 = expectPlanned "longer-tail-subsumption"
                 [mkDem [0] [(1, False), (2, False), (3, False)], mkDem [0, 1] [(2, False)]]
                 [[(0, False), (1, False), (2, False), (3, False)]]
          -- 3. Reverse-scan subsumption: (WHERE a=$1 ORDER BY b ASC, c DESC) + (WHERE a=$1 AND b=$2 ORDER BY c ASC)
          --    -> ONE index (a ASC, b ASC, c DESC), scanned backward for the second demand.
          c3 : List Failure
          c3 = expectPlanned "reverse-scan-subsumption"
                 [mkDem [0] [(1, False), (2, True)], mkDem [0, 1] [(2, False)]]
                 [[(0, False), (1, False), (2, True)]]
          -- 4. Reverse-scan extension: (WHERE a=$1 ORDER BY b ASC, c DESC) + (WHERE a=$1 AND b=$2 ORDER BY c ASC, d DESC)
          --    -> ONE index (a ASC, b ASC, c DESC, d ASC), aligning the second tail backward.
          c4 : List Failure
          c4 = expectPlanned "reverse-scan-extension"
                 [mkDem [0] [(1, False), (2, True)], mkDem [0, 1] [(2, False), (3, True)]]
                 [[(0, False), (1, False), (2, True), (3, False)]]
          -- 5. 3-step alternating reverse-scan chain:
          --    ([a], [(b,F),(c,T)]) + ([a,b], [(c,F),(d,T)]) + ([a,b,c], [(d,F),(e,T)]) -> (a, b, c DESC, d, e DESC).
          c5 : List Failure
          c5 = expectPlanned "reverse-scan-3chain"
                 [ mkDem [0] [(1, False), (2, True)]
                 , mkDem [0, 1] [(2, False), (3, True)]
                 , mkDem [0, 1, 2] [(3, False), (4, True)] ]
                 [[(0, False), (1, False), (2, True), (3, False), (4, True)]]
          -- 6. Direction preservation in chainIndex: ([a], [(b,F),(c,T)]) + ([a,b,c,d], []) -> ONE index (a, b, c DESC, d).
          c6 : List Failure
          c6 = expectPlanned "chainIndex-preserves-desc"
                 [mkDem [0] [(1, False), (2, True)], mkDem [0, 1, 2, 3] []]
                 [[(0, False), (1, False), (2, True), (3, False)]]
          -- 7. Non-transitive trap: ([a], [b,c,d]) + ([a,b], []) + ([a,b,e], []) -> TWO indexes (a,b,c,d) and (a,b,e).
          c7 : List Failure
          c7 = expectPlanned "non-transitive-trap"
                 [mkDem [0] [(1, False), (2, False), (3, False)], mkDem [0, 1] [], mkDem [0, 1, 4] []]
                 [[(0, False), (1, False), (2, False), (3, False)], [(0, False), (1, False), (4, False)]]
          -- 8. 3-shape trap: ([a], [(b,F),(c,T)]) + ([a,b], [(c,F),(d,F)]) + ([a,b,c], []) -> ONE index (a, b, c DESC, d DESC).
          c8 : List Failure
          c8 = expectPlanned "three-shape-reverse-merge"
                 [mkDem [0] [(1, False), (2, True)], mkDem [0, 1] [(2, False), (3, False)], mkDem [0, 1, 2] []]
                 [[(0, False), (1, False), (2, True), (3, True)]]
          -- 9. Empty-eq walk + eq + reverse order: ([], [(a,F),(b,T)]) + ([a], [(b,F),(c,F)]) + ([a,b], []) -> ONE index (a, b DESC, c DESC).
          c9 : List Failure
          c9 = expectPlanned "empty-eq-reverse-merge"
                 [mkDem [] [(0, False), (1, True)], mkDem [0] [(1, False), (2, False)], mkDem [0, 1] []]
                 [[(0, False), (1, True), (2, True)]]
          -- 10. PK, UNIQUE, and PartialKey subsumption (zero redundant planned indexes).
          c10 : List Failure
          c10 =
            expectPlanned "pk-subsumed"
              [mkDem [7] [], mkDem [7] [(8, False)], mkDem [7, 8] [(0, False)], mkDem [7, 8, 0] []]
              []
            ++ expectPlanned "unique-subsumed"
              [mkDem [9] [], mkDem [9] [(10, False)], mkDem [9, 10, 0] []]
              []
            ++ expectPlanned "partial-key-subsumed"
              [mkFlaggedDem [4, 6] [(5, False)], mkFlaggedDem [4, 5, 6] []]
              []
            ++ expectPlanned "partial-key-fixed-col-in-key"
              [mkFlaggedDem [3, 6] []]
              []
            ++ expectPlanned "partial-key-not-implied-needs-index"
              [mkDem [4, 6] []]
              [[(4, False), (6, False)]]
          -- 11. Exhaustive invariant sweep over all pairs, all triples, and core 4-tuples of a rich shape basis on {a,b,c,d,pk,u}.
          basis : List (String, SeekDemand s)
          basis =
            [ ("walk-a", mkDem [] [(0, False)])
            , ("walk-ab", mkDem [] [(0, False), (1, False)])
            , ("walk-abT", mkDem [] [(0, False), (1, True)])
            , ("eq-a", mkDem [0] [])
            , ("eq-b", mkDem [1] [])
            , ("eq-a-ord-b", mkDem [0] [(1, False)])
            , ("eq-a-ord-bc", mkDem [0] [(1, False), (2, False)])
            , ("eq-a-ord-bcT", mkDem [0] [(1, False), (2, True)])
            , ("eq-a-ord-bcd", mkDem [0] [(1, False), (2, False), (3, False)])
            , ("eq-a-rng-b", mkRangedDem [0] 1 [])
            , ("eq-ab", mkDem [0, 1] [])
            , ("eq-ac", mkDem [0, 2] [])
            , ("eq-ab-ord-c", mkDem [0, 1] [(2, False)])
            , ("eq-ab-ord-cd", mkDem [0, 1] [(2, False), (3, False)])
            , ("eq-ab-ord-cdT", mkDem [0, 1] [(2, False), (3, True)])
            , ("eq-abc", mkDem [0, 1, 2] [])
            , ("eq-abd", mkDem [0, 1, 3] [])
            , ("eq-pk1", mkDem [7] [])
            , ("eq-u1-ord-u2", mkDem [9] [(10, False)]) ]
          pairsOf : List a -> List (a, a)
          pairsOf [] = []
          pairsOf (x :: xs) = map (\y => (x, y)) xs ++ pairsOf xs
          triplesOf : List a -> List (a, a, a)
          triplesOf [] = []
          triplesOf (x :: xs) = map (\(y, z) => (x, y, z)) (pairsOf xs) ++ triplesOf xs
          quadsOf : List a -> List (a, a, a, a)
          quadsOf [] = []
          quadsOf (x :: xs) = map (\(y, z, w) => (x, y, z, w)) (triplesOf xs) ++ quadsOf xs
          pairChecks : List Failure
          pairChecks = concatMap (\((n1, d1), (n2, d2)) =>
            checkInvariants ("pair(" ++ n1 ++ "," ++ n2 ++ ")") [d1, d2]) (pairsOf basis)
          tripleChecks : List Failure
          tripleChecks = concatMap (\((n1, d1), (n2, d2), (n3, d3)) =>
            checkInvariants ("triple(" ++ n1 ++ "," ++ n2 ++ "," ++ n3 ++ ")") [d1, d2, d3]) (triplesOf basis)
          quadChecks : List Failure
          quadChecks = concatMap (\((n1, d1), (n2, d2), (n3, d3), (n4, d4)) =>
            checkInvariants ("quad(" ++ n1 ++ "," ++ n2 ++ "," ++ n3 ++ "," ++ n4 ++ ")") [d1, d2, d3, d4]) (quadsOf (take 12 basis))
       in c1 ++ c2 ++ c3 ++ c4 ++ c5 ++ c6 ++ c7 ++ c8 ++ c9 ++ c10 ++ pairChecks ++ tripleChecks ++ quadChecks

-- History-aware index planning fixture:
-- Row(a int8, b int8, c int8, d int8, id int8) keyed by id.
-- Heading order ascends by name: a 0, b 1, c 2, d 3, id 4.
historyDescJson : String
historyDescJson =
  "{\"description\":{\"root\":\"Hist\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Hist\",\"policies\":[],\"principals\":[],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":["
    ++ "{\"definition\":{\"attributes\":["
    ++ "{\"name\":\"a\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}},"
    ++ "{\"name\":\"b\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}},"
    ++ "{\"name\":\"c\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}},"
    ++ "{\"name\":\"d\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}},"
    ++ "{\"name\":\"id\",\"type\":{\"kind\":\"int8\"},\"writing\":{\"kind\":\"caller\"}}"
    ++ "],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Row\"}"
    ++ "],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"

histRowRel : QualName
histRowRel = MkQualName (MkSchemaName "Hist") (userNameLit "Row")

historyChecks : (0 pg : Pg19Assumed) -> List Failure
historyChecks pg = case decodeInputBytes (bytesFromUtf8 historyDescJson) of
  NotDecoded u => [MkFailure ("historyDescJson does not decode: " ++ u.message)]
  Decoded i => case mapOutcome fst ((checkSchema pg) i) of
    Done s => case (dependenciesOf s, relationNamed s histRowRel) of
      (Done deps, Found rowDecl) => runChecks s deps rowDecl
      _ => [MkFailure "history fixture dependencies or Row relation missing"]
    _ => [MkFailure "historyDescJson is not admitted"]
  where
    runChecks : (s : CheckedSchema) -> Dependencies -> Decl (envOf s) KRelation -> List Failure
    runChecks s deps rowDecl =
      let aId = identLit (userNameLit "a")
          bId = identLit (userNameLit "b")
          cId = identLit (userNameLit "c")
          dId = identLit (userNameLit "d")
          idId = identLit (userNameLit "id")
          ghostId = identLit (userNameLit "ghost")
          mkPrior : List (IdentName, Bool) -> PriorIndex
          mkPrior cs = MkPriorIndex histRowRel cs
          mkDem : List Nat -> List (Nat, Bool) -> SeekDemand s
          mkDem eqs ords =
            let ordCols = concatMap (\(p, desc) => map (\col => (col, desc)) (colsAt s rowDecl [p])) ords in
            MkSeekDemand rowDecl (colsAt s rowDecl eqs) NoRange ordCols
              (ReadsColumns (MkReadProbe 0 0 BoundAlone []) [0, 1, 2, 3, 4]) origin nodeAt [] BtreeSeek
          -- Secondary planned B-tree index shapes (positions and descending flags) on Row, in plan order.
          secondaryShapes : IndexPlan s -> List (List (Bits32, Bool))
          secondaryShapes p = concatMap (\ix => case ix.indexKind of
            PlannedIndex _ ds =>
              if ix.indexRel == rowDecl
                then [map (\col => (columnAt col, elem col ds)) (neToList ix.indexCols)]
                else []
            _ => []) p.indexes
          seekShapes : {ds : List (SeekDemand s)} -> Seeks plan ds -> List (List (Bits32, Bool))
          seekShapes [] = []
          seekShapes (sk :: ss) =
            let ix = seekIndex sk
                dsCols = descendingOf ix in
            map (\col => (columnAt col, elem col dsCols)) (neToList ix.indexCols) :: seekShapes ss
          seekShapes (Lost ss) = seekShapes ss
          expectPlan : String -> IndexHistory -> List (SeekDemand s) -> List (List (Bits32, Bool)) -> List Failure
          expectPlan label hist dems want = case planIndexesWith hist s deps dems of
            Done p =>
              let got = secondaryShapes p.plan in
              if got == want then []
                else [MkFailure (label ++ ": expected " ++ show want ++ ", got " ++ show got)]
            _ => [MkFailure (label ++ ": planIndexesWith failed unexpectedly")]
          -- Fixed-point check: planning once with `h1` yields plan P and seeks S1; re-planning with `ReuseWider`
          -- over P union any retained prior subset K yields the EXACT same plan P and EXACT same seeks S1.
          expectFixedPoint : String -> IndexHistory -> List PriorIndex -> List (SeekDemand s) -> List Failure
          expectFixedPoint label h1 keptExtra dems = case planIndexesWith h1 s deps dems of
            Done p1 =>
              let s1 = seekShapes p1.seeks
                  emittedPriors = concatMap (\ix => case ix.indexKind of
                    PlannedIndex _ ds =>
                      [MkPriorIndex (declName (envOf s) ix.indexRel)
                        (map (\col => (columnName s col, elem col ds)) (neToList ix.indexCols))]
                    _ => []) p1.plan.indexes
                  h2 = ReuseWider (emittedPriors ++ keptExtra) in
              case planIndexesWith h2 s deps dems of
                Done p2 =>
                  let okPlan = secondaryShapes p1.plan == secondaryShapes p2.plan
                      okSeeks = s1 == seekShapes p2.seeks in
                  if okPlan && okSeeks then []
                    else [MkFailure (label ++ ": fixed-point diverged: P1=" ++ show (secondaryShapes p1.plan)
                            ++ " P2=" ++ show (secondaryShapes p2.plan)
                            ++ " S1=" ++ show s1 ++ " S2=" ++ show (seekShapes p2.seeks))]
                _ => [MkFailure (label ++ ": second pass failed unexpectedly")]
            _ => [MkFailure (label ++ ": first pass failed unexpectedly")]
          pABC = mkPrior [(aId, False), (bId, False), (cId, False)]
          pBAC = mkPrior [(bId, False), (aId, False), (cId, False)]
          pBACD = mkPrior [(bId, False), (aId, False), (cId, False), (dId, False)]
          pBA = mkPrior [(bId, False), (aId, False)]
          pAB = mkPrior [(aId, False), (bId, False)]
          pABDesc = mkPrior [(aId, False), (bId, False), (cId, True)]
          pABDI = mkPrior [(aId, False), (bId, False), (dId, False), (idId, False)]
          pGhost = mkPrior [(ghostId, False), (aId, False)]
       in -- 1. Fresh compile stays deterministic in heading order.
          expectPlan "fresh (a,b,c)" FreshIndexes [mkDem [0, 1, 2] []] [[(0, False), (1, False), (2, False)]]
          -- 2. Column-order stability: prior (b,a,c) is preserved for {a,b,c} under BOTH ReuseWider and PreserveOrder.
          ++ expectPlan "ReuseWider preserves (b,a,c)" (ReuseWider [pBAC]) [mkDem [0, 1, 2] []]
               [[(1, False), (0, False), (2, False)]]
          ++ expectPlan "PreserveOrder preserves (b,a,c)" (PreserveOrder [pBAC]) [mkDem [0, 1, 2] []]
               [[(1, False), (0, False), (2, False)]]
          -- 3. Expand-window wider-index reuse: prior (a,b,c) reused for {a,b} under ReuseWider; narrowed to (a,b) under PreserveOrder.
          ++ expectPlan "ReuseWider reuses (a,b,c) for {a,b}" (ReuseWider [pABC]) [mkDem [0, 1] []]
               [[(0, False), (1, False), (2, False)]]
          ++ expectPlan "PreserveOrder narrows (a,b,c) to (a,b)" (PreserveOrder [pABC]) [mkDem [0, 1] []]
               [[(0, False), (1, False)]]
          -- 4. Wider permuted prior (b,a,c,d) for {a,b,c}: reused whole under ReuseWider; narrowed to (b,a,c) under PreserveOrder.
          ++ expectPlan "ReuseWider reuses (b,a,c,d) for {a,b,c}" (ReuseWider [pBACD]) [mkDem [0, 1, 2] []]
               [[(1, False), (0, False), (2, False), (3, False)]]
          ++ expectPlan "PreserveOrder narrows (b,a,c,d) to (b,a,c)" (PreserveOrder [pBACD]) [mkDem [0, 1, 2] []]
               [[(1, False), (0, False), (2, False)]]
          -- 5. Narrower prior (b,a) when query widens to {a,b,c} preserves leading (b,a) prefix -> (b,a,c).
          ++ expectPlan "ReuseWider preserves (b,a) prefix for {a,b,c}" (ReuseWider [pBA]) [mkDem [0, 1, 2] []]
               [[(1, False), (0, False), (2, False)]]
          -- 6. Narrowest covering prior wins when both exact (a,b) and wider (a,b,c) exist in snapshot.
          ++ expectPlan "ReuseWider prefers narrowest (a,b) over (a,b,c)" (ReuseWider [pABC, pAB]) [mkDem [0, 1] []]
               [[(0, False), (1, False)]]
          -- 7. Mixed direction: (a, b, c DESC) serves (a eq, order b ASC c DESC) and is NOT falsely reused for (a eq, order b ASC c ASC).
          ++ expectPlan "ReuseWider reuses (a,b,c DESC) when tail aligns" (ReuseWider [pABDesc])
               [mkDem [0] [(1, False), (2, True)]] [[(0, False), (1, False), (2, True)]]
          ++ expectPlan "ReuseWider rejects (a,b,c DESC) when tail direction differs" (ReuseWider [pABDesc])
               [mkDem [0] [(1, False), (2, False)]] [[(0, False), (1, False), (2, False)]]
          -- 8. Unknown/dropped column in PriorIndex is safely ignored.
          ++ expectPlan "unknown column in PriorIndex ignored" (ReuseWider [pGhost]) [mkDem [0, 1] []]
               [[(0, False), (1, False)]]
          -- 9. Fixed-point idempotence (Theorems 1 & 2) across expand, contract, chained demands, and incomparable chains.
          ++ expectFixedPoint "fp expand wider reuse" (ReuseWider [pABC]) [pABC] [mkDem [0, 1] []]
          ++ expectFixedPoint "fp contract with retained wider prior" (PreserveOrder [pABC]) [pABC] [mkDem [0, 1] []]
          ++ expectFixedPoint "fp contract permuted wider prior" (PreserveOrder [pBACD]) [pBACD] [mkDem [0, 1, 2] []]
          ++ expectFixedPoint "fp chain {a,b} + {a,b,d} beside prior (a,b,c)" (ReuseWider [pABC]) [pABC]
               [mkDem [0, 1] [], mkDem [0, 1, 3] []]
          ++ expectFixedPoint "fp incomparable ({a}, order [b,c]) + ({a,b}) beside wider prior (a,b,d,id)"
               (ReuseWider [pABDI]) [pABDI] [mkDem [0] [(1, False), (2, False)], mkDem [0, 1] []]

main : IO ()
main = do
  pg <- assumePg19
  case fixtureOf pg of
    Left why => do
      putStrLn ("IndexTest: " ++ why)
      exitWith (ExitFailure 1)
    Right fx => case allChecks fx ++ speechChecks pg ++ btreeLimitChecks pg ++ subsumptionChecks pg ++ historyChecks pg of
      [] => putStrLn "IndexTest: every check held"
      fs => do
        putStrLn ("IndexTest: " ++ show (length fs) ++ " checks failed")
        traverse_ (\f => putStrLn ("  " ++ check f)) fs
        exitWith (ExitFailure 1)
