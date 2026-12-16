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

main : IO ()
main = do
  pg <- assumePg19
  case fixtureOf pg of
    Left why => do
      putStrLn ("IndexTest: " ++ why)
      exitWith (ExitFailure 1)
    Right fx => case allChecks fx ++ speechChecks pg of
      [] => putStrLn "IndexTest: every check held"
      fs => do
        putStrLn ("IndexTest: " ++ show (length fs) ++ " checks failed")
        traverse_ (\f => putStrLn ("  " ++ check f)) fs
        exitWith (ExitFailure 1)
