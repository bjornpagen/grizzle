||| An external publisher's committed publication interface (`grizzle.interface`, version 1): every checked fact a
||| consumer installation needs to type-check `g.import(..., g.pinnedDigest(...))`, lay cross-installation foreign keys
||| and commit-time laws, plan indexed seeks over base or derived publications, recode diverged enum/sum codebooks in
||| barrier views, and sequence independent migrations without loading or re-checking the publisher's schema source.
module Grizzle.Check.ExternalCatalog

import Data.List
import Data.List1
import Data.String
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.TypeSpelling
import Grizzle.Encoding.Sha256
import Grizzle.Json
import Grizzle.Name
import Grizzle.Sql.Ast
import Grizzle.Sql.Advice
import Grizzle.Desc.History
import Grizzle.Desc.Interface

%default total

||| A publication's source view at one definition: named by the publisher, the publication and its definition digest,
||| so each served definition has its own view and a definition the publisher no longer states keeps its view while a
||| committed reader generation reads it.
export
sourceViewName : (publisher : RootName) -> (publication : QualName) -> (definition : Digest) -> ContentName
sourceViewName pub q d =
  contentNameOf $ jsonDigest (digestDomain "grizzle.installation.source.v1" Refl) $
    JArray [JString (identNameText pub), JString (qualNameKey q), JString (digestHex d)]

------------------------------------------------------------------------------------------------------------------------
-- Boundary column layout (for diverged enum codebooks and sum composite conversion in ConsumerBarrierView)

mutual
  ||| How one published column (or nested sum arm field) is physically laid out on its publisher for cross-installation
  ||| barrier-view conversion: plain scalar/refinement/range/vector/text/bytea (direct projection), enumeration (live
  ||| and retired codebook slots), or sum type (arm handles, integer tag codes, and per-arm field layouts).
  public export
  data ExternalColLayout : Type where
    ExtColPlain : ExternalColLayout
    ExtColEnum  : List Slot -> ExternalColLayout
    ExtColSum   : List ExternalArmLayout -> ExternalColLayout

  public export
  data ExternalArmFields : Type where
    ExtFieldless : ExternalArmFields
    ExtSlotted   : (slot : Nat) -> (fields : List (String, ExternalColLayout)) -> ExternalArmFields

  public export
  record ExternalArmLayout where
    constructor MkExternalArmLayout
    handle : String
    code   : Nat
    fields : ExternalArmFields

mutual
  eqLayout : ExternalColLayout -> ExternalColLayout -> Bool
  eqLayout ExtColPlain ExtColPlain = True
  eqLayout (ExtColEnum a) (ExtColEnum b) = a == b
  eqLayout (ExtColSum a) (ExtColSum b) = eqArms a b
  eqLayout _ _ = False

  eqFields : ExternalArmFields -> ExternalArmFields -> Bool
  eqFields ExtFieldless ExtFieldless = True
  eqFields (ExtSlotted s1 fs1) (ExtSlotted s2 fs2) = s1 == s2 && eqNamed fs1 fs2
  eqFields _ _ = False

  eqNamed : List (String, ExternalColLayout) -> List (String, ExternalColLayout) -> Bool
  eqNamed [] [] = True
  eqNamed ((n1, l1) :: r1) ((n2, l2) :: r2) = n1 == n2 && eqLayout l1 l2 && eqNamed r1 r2
  eqNamed _ _ = False

  eqArms : List ExternalArmLayout -> List ExternalArmLayout -> Bool
  eqArms [] [] = True
  eqArms (MkExternalArmLayout h1 c1 f1 :: as) (MkExternalArmLayout h2 c2 f2 :: bs) =
    h1 == h2 && c1 == c2 && eqFields f1 f2 && eqArms as bs
  eqArms _ _ = False

export
Eq ExternalColLayout where
  (==) = eqLayout

------------------------------------------------------------------------------------------------------------------------
-- External catalog types

||| One column of an external publication: its checked boundary column (name, spelling, domain pin) and physical layout.
public export
record ExternalColumn where
  constructor MkExternalColumn
  column : PublishedColumn
  layout : ExternalColLayout

||| One key of a base publication mapped to the publisher's B-tree index serving equality seeks on it.
public export
record ExternalKeyIndex where
  constructor MkExternalKeyIndex
  columns   : NonEmpty IdentName
  indexName : QualIdent

||| One key-prefix plan advice for a derived publication (bound leading columns of its primary key).
public export
record ExternalPrefixAdvice where
  constructor MkExternalPrefixAdvice
  bound  : Nat
  advice : List AdviceItem

||| How an external publication is physically backed on its publisher: a base table (with closedBase eligibility for
||| native cross-installation foreign keys, its physical relation name, primary key columns, and key indexes) or a
||| derived relation (with its primary key columns and publisher-planned `pg_plan_advice` for whole and prefix seeks).
public export
data ExternalBacking : Type where
  ExtBase : (closedBase : Bool) -> (relation : QualName) -> (primaryKey : NonEmpty IdentName)
         -> (keyIndexes : List ExternalKeyIndex) -> ExternalBacking
  ExtDerived : (primaryKey : NonEmpty IdentName) -> (wholeAdvice : List AdviceItem)
            -> (prefixAdvices : List ExternalPrefixAdvice) -> ExternalBacking

||| One publication exported by an external installation.
public export
record ExternalPublication where
  constructor MkExternalPublication
  publication : QualName
  definition  : Digest
  sourceView  : QualIdent
  columns     : NonEmpty ExternalColumn
  keys        : NonEmpty (NonEmpty Nat)
  recipients  : NonEmpty (RootName, IdentName)
  closedLaw   : Bool
  backing     : ExternalBacking
  barrier     : ViewBarrier

||| An external publisher's committed publication catalog (`grizzle.interface`, version 1).
public export
record ExternalCatalog where
  constructor MkExternalCatalog
  root         : RootName
  ordinal      : Nat
  contract     : Digest
  publications : NonEmpty ExternalPublication

||| Every `PublishedRelation` offer stated by `ext`, one per `(publication, recipient)` pair.
export
externalOffers : ExternalCatalog -> List PublishedRelation
externalOffers ext = concatMap one (neToList ext.publications)
  where
    one : ExternalPublication -> List PublishedRelation
    one p =
      let ref = MkPublishedRef p.publication (map (.column) (neToList p.columns)) p.keys in
      map (\(r, u) => Publish r u p.definition ref) (neToList p.recipients)

||| Look up one publication of `ext` by its qualified name.
export
findExternalPublication : QualName -> ExternalCatalog -> Lookup ExternalPublication
findExternalPublication q ext = findFirst (\p => p.publication == q) (neToList ext.publications)

||| Look up one published column's boundary layout in `ext` by publication name and column name.
export
externalColumnLayout : QualName -> String -> ExternalCatalog -> Lookup ExternalColLayout
externalColumnLayout pub col ext = case findExternalPublication pub ext of
  Missing => Missing
  Found p => mapLookup (.layout) (findFirst (\c => attrNameText c.column.columnName == col) (neToList p.columns))

||| The physical PostgreSQL schema identifier of an external base table: taken from its first key index's schema
||| (which `indexName` spells via `pgSchemaFor`), falling back to the logical layer name when `keyIndexes` is empty.
export
externalBasePgSchema : QualName -> List ExternalKeyIndex -> Lookup IdentName
externalBasePgSchema rel (kix :: _) = case identObj kix.indexName.schema of
  UserSchema u => Found u
  _ => case identName rel.schema.schemaText of
    IsIdentName u => Found u
    NotIdentName _ => Missing
externalBasePgSchema rel [] = case identName rel.schema.schemaText of
  IsIdentName u => Found u
  NotIdentName _ => Missing

------------------------------------------------------------------------------------------------------------------------
-- Canonical JSON encoding (`grizzle.interface`, version 1)

natJson : Nat -> Json
natJson n = JInt (natToInteger n)

dottedQual : QualName -> String
dottedQual q = q.schema.schemaText ++ "." ++ q.name.userNameText

encodeSlot : Slot -> Json
encodeSlot (Live label) = JObject [("kind", JString "live"), ("label", JString label)]
encodeSlot Retired = JObject [("kind", JString "retired")]

mutual
  encodeLayout : ExternalColLayout -> Json
  encodeLayout ExtColPlain = JObject [("kind", JString "plain")]
  encodeLayout (ExtColEnum slots) = JObject [("kind", JString "enum"), ("slots", JArray (map encodeSlot slots))]
  encodeLayout (ExtColSum arms) = JObject [("arms", JArray (encodeArms arms)), ("kind", JString "sum")]

  encodeArmFields : ExternalArmFields -> Json
  encodeArmFields ExtFieldless = JObject [("kind", JString "fieldless")]
  encodeArmFields (ExtSlotted s fs) =
    JObject [("fields", JArray (encodeNamed fs)), ("kind", JString "slotted"), ("slot", natJson s)]

  encodeNamed : List (String, ExternalColLayout) -> List Json
  encodeNamed [] = []
  encodeNamed ((n, l) :: rest) = JObject [("layout", encodeLayout l), ("name", JString n)] :: encodeNamed rest

  encodeArms : List ExternalArmLayout -> List Json
  encodeArms [] = []
  encodeArms (MkExternalArmLayout h c f :: rest) =
    JObject [("code", natJson c), ("fields", encodeArmFields f), ("handle", JString h)] :: encodeArms rest

encodePlanOf : PlanOf -> Json
encodePlanOf Outermost = JObject [("kind", JString "outermost")]
encodePlanOf (Subplan s) = JObject [("kind", JString "subplan"), ("name", JString (identText s))]
encodePlanOf (SubplanNth s n) =
  JObject [("index", JInt (cast n)), ("kind", JString "subplanNth"), ("name", JString (identText s))]

encodeTarget : AdviceTarget -> Json
encodeTarget t =
  let a = ("alias", JString (identText (targetAlias t)))
      p = ("planOf", encodePlanOf (targetPlan t))
      occ = targetOcc t in
  if occ > 1
    then JObject [a, ("occ", JInt (cast occ)), p]
    else JObject [a, p]

encodeInnerSide : InnerSide -> Json
encodeInnerSide (InnerRel t) = JObject [("kind", JString "rel"), ("target", encodeTarget t)]
encodeInnerSide (InnerSet ts) = JObject [("kind", JString "set"), ("targets", JArray (map encodeTarget (forget ts)))]

joinMethodTagText : JoinMethodTag -> String
joinMethodTagText HashJoinTag = "hash"
joinMethodTagText NestedLoopPlainTag = "nestedLoopPlain"
joinMethodTagText NestedLoopMaterializeTag = "nestedLoopMaterialize"
joinMethodTagText NestedLoopMemoizeTag = "nestedLoopMemoize"
joinMethodTagText MergeJoinPlainTag = "mergeJoinPlain"
joinMethodTagText MergeJoinMaterializeTag = "mergeJoinMaterialize"

mutual
  encodeOrderItem : JoinOrderItem -> Json
  encodeOrderItem (OrderRel t) = JObject [("kind", JString "rel"), ("target", encodeTarget t)]
  encodeOrderItem (OrderFixed (x ::: xs)) =
    JObject [("items", JArray (encodeOrderItem x :: encodeOrderItems xs)), ("kind", JString "fixed")]
  encodeOrderItem (OrderFree ts) = JObject [("kind", JString "free"), ("targets", JArray (map encodeTarget (forget ts)))]

  encodeOrderItems : List JoinOrderItem -> List Json
  encodeOrderItems [] = []
  encodeOrderItems (x :: xs) = encodeOrderItem x :: encodeOrderItems xs

encodeQualIdent : QualIdent -> Json
encodeQualIdent q = JObject [("name", JString (identText q.name)), ("schema", JString (identText q.schema))]

encodeAdviceItem : AdviceItem -> Json
encodeAdviceItem (JoinOrder (x ::: xs)) =
  JObject [("items", JArray (encodeOrderItem x :: encodeOrderItems xs)), ("kind", JString "joinOrder")]
encodeAdviceItem (JoinMethodItem m s) =
  JObject [("kind", JString "joinMethod"), ("method", JString (joinMethodTagText m)), ("side", encodeInnerSide s)]
encodeAdviceItem (IndexScanItem t q) =
  JObject [("index", encodeQualIdent q), ("kind", JString "indexScan"), ("target", encodeTarget t)]
encodeAdviceItem (IndexOnlyScanItem t q) =
  JObject [("index", encodeQualIdent q), ("kind", JString "indexOnlyScan"), ("target", encodeTarget t)]
encodeAdviceItem (BitmapHeapScanItem t) =
  JObject [("kind", JString "bitmapHeapScan"), ("target", encodeTarget t)]
encodeAdviceItem (SeqScanItem t) =
  JObject [("kind", JString "seqScan"), ("target", encodeTarget t)]
encodeAdviceItem (TidScanItem t) =
  JObject [("kind", JString "tidScan"), ("target", encodeTarget t)]
encodeAdviceItem (SemijoinUniqueItem s) =
  JObject [("kind", JString "semijoinUnique"), ("side", encodeInnerSide s)]
encodeAdviceItem (SemijoinNonUniqueItem s) =
  JObject [("kind", JString "semijoinNonUnique"), ("side", encodeInnerSide s)]
encodeAdviceItem (NoGatherItem t) =
  JObject [("kind", JString "noGather"), ("target", encodeTarget t)]

encodeKeyIndex : ExternalKeyIndex -> Json
encodeKeyIndex k =
  JObject [ ("columns", JArray (map (JString . identNameText) (neToList k.columns)))
          , ("name", JString (identText k.indexName.name))
          , ("schema", JString (identText k.indexName.schema)) ]

encodePrefixAdvice : ExternalPrefixAdvice -> Json
encodePrefixAdvice a =
  JObject [ ("advice", JArray (map encodeAdviceItem a.advice))
          , ("bound", natJson a.bound) ]

encodeBacking : ExternalBacking -> Json
encodeBacking (ExtBase closedBase rel pk ixs) =
  JObject [ ("closedBase", JBool closedBase)
          , ("keyIndexes", JArray (map encodeKeyIndex ixs))
          , ("kind", JString "base")
          , ("primaryKey", JArray (map (JString . identNameText) (neToList pk)))
          , ("relation", JString (dottedQual rel)) ]
encodeBacking (ExtDerived pk whole prefixes) =
  JObject [ ("kind", JString "derived")
          , ("prefixAdvice", JArray (map encodePrefixAdvice prefixes))
          , ("primaryKey", JArray (map (JString . identNameText) (neToList pk)))
          , ("wholeAdvice", JArray (map encodeAdviceItem whole)) ]

encodeColumn : ExternalColumn -> Json
encodeColumn c =
  JObject [ ("layout", encodeLayout c.layout)
          , ("name", JString (attrNameText c.column.columnName))
          , ("pin", JString (digestHex c.column.columnPin))
          , ("type", JString (spellingText c.column.columnType)) ]

encodeRecipient : (RootName, IdentName) -> Json
encodeRecipient (r, u) =
  JObject [("installation", JString (identNameText r)), ("principal", JString (identNameText u))]

encodePublication : ExternalPublication -> Json
encodePublication p =
  JObject [ ("backing", encodeBacking p.backing)
          , ("closedLaw", JBool p.closedLaw)
          , ("columns", JArray (map encodeColumn (neToList p.columns)))
          , ("definition", JString (digestHex p.definition))
          , ("keys", JArray (map (\k => JArray (map natJson (neToList k))) (neToList p.keys)))
          , ("publication", JString (dottedQual p.publication))
          , ("recipients", JArray (map encodeRecipient (neToList p.recipients)))
          , ("securityBarrier", JBool (p.barrier == Barriered))
          , ("sourceView", JString (identText p.sourceView.name)) ]

||| Canonical JSON representation of `ExternalCatalog` (`grizzle.interface`, version 1).
export
encodeExternalCatalog : ExternalCatalog -> Json
encodeExternalCatalog c =
  JObject [ ("format", JString "grizzle.interface")
          , ("generation", JObject [("contract", JString (digestHex c.contract)), ("ordinal", natJson c.ordinal)])
          , ("publications", JArray (map encodePublication (neToList c.publications)))
          , ("root", JString (identNameText c.root))
          , ("version", JInt 1) ]

||| Canonical JSON text of `ExternalCatalog`.
export
externalCatalogText : ExternalCatalog -> String
externalCatalogText c = printJson (encodeExternalCatalog c)

------------------------------------------------------------------------------------------------------------------------
-- Strict canonical JSON decoding (`grizzle.interface`, version 1)

failAt : JsonPath -> String -> Either (JsonPath, String) a
failAt p m = Left (p, m)

expectKeys : JsonPath -> List String -> Json -> Either (JsonPath, String) (List (String, Json))
expectKeys at names (JObject ms) =
  if map fst ms == names then Right ms
  else failAt at ("expected object with exact keys " ++ joinBy ", " names)
expectKeys at _ _ = failAt at "expected JSON object"

expectKeysOneOf : JsonPath -> List (List String) -> Json -> Either (JsonPath, String) (List (String, Json))
expectKeysOneOf at allowed (JObject ms) =
  let ks = map fst ms in
  if any (== ks) allowed then Right ms
  else failAt at ("expected object with exact keys " ++ joinBy " or " (map (joinBy ", ") allowed))
expectKeysOneOf at _ _ = failAt at "expected JSON object"

reqField : JsonPath -> String -> List (String, Json) -> Either (JsonPath, String) Json
reqField at k ms = case member k ms of
  Found v => Right v
  Missing => failAt at ("missing field " ++ k)

readStr : JsonPath -> Json -> Either (JsonPath, String) String
readStr _ (JString s) = Right s
readStr at _ = failAt at "expected string"

readBool : JsonPath -> Json -> Either (JsonPath, String) Bool
readBool _ (JBool b) = Right b
readBool at _ = failAt at "expected boolean"

readNat : JsonPath -> Json -> Either (JsonPath, String) Nat
readNat at (JInt n) = if n >= 0 then Right (integerToNat n) else failAt at "expected non-negative integer"
readNat at _ = failAt at "expected non-negative integer"

readBits32Val : JsonPath -> Json -> Either (JsonPath, String) Bits32
readBits32Val at (JInt n) =
  if n >= 0 && n <= 4294967295 then Right (cast n) else failAt at "expected uint32 integer"
readBits32Val at _ = failAt at "expected uint32 integer"

readIdent : JsonPath -> Json -> Either (JsonPath, String) IdentName
readIdent at v = do
  s <- readStr at v
  case identName s of
    IsIdentName u => Right u
    NotIdentName _ => failAt at ("not a valid identifier name: " ++ s)

readDigest : JsonPath -> Json -> Either (JsonPath, String) Digest
readDigest at v = do
  s <- readStr at v
  case digestOfHex (unpack s) of
    Found d => Right d
    Missing => failAt at ("not a 64-hex SHA-256 digest: " ++ s)

readQualName : JsonPath -> Json -> Either (JsonPath, String) QualName
readQualName at v = do
  s <- readStr at v
  case break (== '.') (unpack s) of
    (sch, '.' :: nm) =>
      case (identName (pack sch), identName (pack nm)) of
        (IsIdentName su, IsIdentName nu) => Right (MkQualName (MkSchemaName (identNameText su)) (identUser nu))
        _ => failAt at ("not a valid schema.name identifier: " ++ s)
    _ => failAt at ("not a schema.name qualified identifier: " ++ s)

readArr : JsonPath -> (JsonPath -> Json -> Either (JsonPath, String) a) -> Json -> Either (JsonPath, String) (List a)
readArr at f (JArray xs) = go 0 xs
  where
    go : Nat -> List Json -> Either (JsonPath, String) (List a)
    go _ [] = Right []
    go i (y :: ys) = do
      a <- f (at ++ [AtIndex i]) y
      as <- go (S i) ys
      Right (a :: as)
readArr at _ _ = failAt at "expected array"

readNonEmptyArr : JsonPath -> (JsonPath -> Json -> Either (JsonPath, String) a) -> Json -> Either (JsonPath, String) (NonEmpty a)
readNonEmptyArr at f v = do
  xs <- readArr at f v
  case xs of
    [] => failAt at "expected non-empty array"
    (x :: rest) => Right (MkNonEmpty x rest)

readList1Arr : JsonPath -> (JsonPath -> Json -> Either (JsonPath, String) a) -> Json -> Either (JsonPath, String) (List1 a)
readList1Arr at f v = do
  MkNonEmpty x xs <- readNonEmptyArr at f v
  Right (x ::: xs)

parseIdentIn : List Space -> String -> Lookup SqlIdent
parseIdentIn [] _ = Missing
parseIdentIn (sp :: sps) raw = case parse sp raw of
  Found obj =>
    let ident = spell obj in
    if identText ident == raw then Found ident else parseIdentIn sps raw
  Missing => parseIdentIn sps raw

readSchemaSqlIdent : JsonPath -> Json -> Either (JsonPath, String) SqlIdent
readSchemaSqlIdent at v = do
  s <- readStr at v
  case parseIdentIn [SchemaSpace] s of
    Found i => Right i
    Missing => failAt at ("not a valid schema identifier: " ++ s)

readRelSqlIdent : JsonPath -> Json -> Either (JsonPath, String) SqlIdent
readRelSqlIdent at v = do
  s <- readStr at v
  case parseIdentIn [RelationSpace, InternalRelationSpace, PublishedSpace, ImportsSpace] s of
    Found i => Right i
    Missing => failAt at ("not a valid relation or index identifier: " ++ s)

readTargetSqlIdent : JsonPath -> Json -> Either (JsonPath, String) SqlIdent
readTargetSqlIdent at v = do
  s <- readStr at v
  case parseIdentIn [LocalSpace, RelationSpace, InternalRelationSpace, PublishedSpace, ImportsSpace] s of
    Found i => Right i
    Missing => failAt at ("not a valid advice alias or plan identifier: " ++ s)

readQualSqlIdent : JsonPath -> Json -> Either (JsonPath, String) QualIdent
readQualSqlIdent at v = do
  ms <- expectKeys at ["name", "schema"] v
  nm <- reqField at "name" ms >>= readRelSqlIdent (at ++ [AtKey "name"])
  sc <- reqField at "schema" ms >>= readSchemaSqlIdent (at ++ [AtKey "schema"])
  Right (MkQualIdent sc nm)

readSlot : JsonPath -> Json -> Either (JsonPath, String) Slot
readSlot at (JObject [("kind", JString "live"), ("label", JString s)]) = Right (Live s)
readSlot at (JObject [("kind", JString "retired")]) = Right Retired
readSlot at _ = failAt at "expected enum slot {kind: \"live\", label} or {kind: \"retired\"}"

-- Bounded structural recursion fuel for decoding arbitrarily nested sum layouts and join order trees.
readLayoutWith : Nat -> JsonPath -> Json -> Either (JsonPath, String) ExternalColLayout
readLayoutWith Z at _ = failAt at "column layout nesting depth exceeded"
readLayoutWith (S fuel) at (JObject [("kind", JString "plain")]) = Right ExtColPlain
readLayoutWith (S fuel) at (JObject [("kind", JString "enum"), ("slots", vs)]) =
  map ExtColEnum (readArr (at ++ [AtKey "slots"]) readSlot vs)
readLayoutWith (S fuel) at (JObject [("arms", vs), ("kind", JString "sum")]) =
  map ExtColSum (readArr (at ++ [AtKey "arms"]) readArm vs)
  where
    readNamedField : JsonPath -> Json -> Either (JsonPath, String) (String, ExternalColLayout)
    readNamedField p v = do
      ms <- expectKeys p ["layout", "name"] v
      l <- reqField p "layout" ms >>= readLayoutWith fuel (p ++ [AtKey "layout"])
      n <- reqField p "name" ms >>= readStr (p ++ [AtKey "name"])
      Right (n, l)

    readArmFields : JsonPath -> Json -> Either (JsonPath, String) ExternalArmFields
    readArmFields p (JObject [("kind", JString "fieldless")]) = Right ExtFieldless
    readArmFields p (JObject [("fields", fs), ("kind", JString "slotted"), ("slot", sl)]) = do
      s <- readNat (p ++ [AtKey "slot"]) sl
      nf <- readArr (p ++ [AtKey "fields"]) readNamedField fs
      Right (ExtSlotted s nf)
    readArmFields p _ = failAt p "expected arm fields {kind: \"fieldless\"} or {fields, kind: \"slotted\", slot}"

    readArm : JsonPath -> Json -> Either (JsonPath, String) ExternalArmLayout
    readArm p v = do
      ms <- expectKeys p ["code", "fields", "handle"] v
      c <- reqField p "code" ms >>= readNat (p ++ [AtKey "code"])
      fs <- reqField p "fields" ms >>= readArmFields (p ++ [AtKey "fields"])
      h <- reqField p "handle" ms >>= readStr (p ++ [AtKey "handle"])
      Right (MkExternalArmLayout h c fs)
readLayoutWith (S _) at _ = failAt at "expected column layout (plain, enum or sum)"

readPlanOf : JsonPath -> Json -> Either (JsonPath, String) PlanOf
readPlanOf _ (JObject [("kind", JString "outermost")]) = Right Outermost
readPlanOf at (JObject [("kind", JString "subplan"), ("name", n)]) =
  map Subplan (readTargetSqlIdent (at ++ [AtKey "name"]) n)
readPlanOf at (JObject [("index", ix), ("kind", JString "subplanNth"), ("name", n)]) = do
  i <- readBits32Val (at ++ [AtKey "index"]) ix
  s <- readTargetSqlIdent (at ++ [AtKey "name"]) n
  Right (SubplanNth s i)
readPlanOf at _ = failAt at "expected planOf (outermost, subplan or subplanNth)"

readTarget : JsonPath -> Json -> Either (JsonPath, String) AdviceTarget
readTarget at v = do
  ms <- expectKeysOneOf at [["alias", "planOf"], ["alias", "occ", "planOf"]] v
  a <- reqField at "alias" ms >>= readTargetSqlIdent (at ++ [AtKey "alias"])
  occ <- case member "occ" ms of
    Found ov => do
      n <- readBits32Val (at ++ [AtKey "occ"]) ov
      if n >= 1 then Right n else failAt (at ++ [AtKey "occ"]) "expected positive occurrence number"
    Missing => Right 1
  p <- reqField at "planOf" ms >>= readPlanOf (at ++ [AtKey "planOf"])
  Right (mkAdviceTargetOcc a occ p)

readInnerSide : JsonPath -> Json -> Either (JsonPath, String) InnerSide
readInnerSide at (JObject [("kind", JString "rel"), ("target", t)]) =
  map InnerRel (readTarget (at ++ [AtKey "target"]) t)
readInnerSide at (JObject [("kind", JString "set"), ("targets", ts)]) =
  map InnerSet (readList1Arr (at ++ [AtKey "targets"]) readTarget ts)
readInnerSide at _ = failAt at "expected inner side (rel or set)"

readJoinMethod : JsonPath -> Json -> Either (JsonPath, String) JoinMethodTag
readJoinMethod at v = do
  s <- readStr at v
  case s of
    "hash" => Right HashJoinTag
    "nestedLoopPlain" => Right NestedLoopPlainTag
    "nestedLoopMaterialize" => Right NestedLoopMaterializeTag
    "nestedLoopMemoize" => Right NestedLoopMemoizeTag
    "mergeJoinPlain" => Right MergeJoinPlainTag
    "mergeJoinMaterialize" => Right MergeJoinMaterializeTag
    _ => failAt at ("unknown join method: " ++ s)

readOrderItemWith : Nat -> JsonPath -> Json -> Either (JsonPath, String) JoinOrderItem
readOrderItemWith Z at _ = failAt at "join order nesting depth exceeded"
readOrderItemWith (S fuel) at (JObject [("kind", JString "rel"), ("target", t)]) =
  map OrderRel (readTarget (at ++ [AtKey "target"]) t)
readOrderItemWith (S fuel) at (JObject [("items", is), ("kind", JString "fixed")]) =
  map OrderFixed (readList1Arr (at ++ [AtKey "items"]) (readOrderItemWith fuel) is)
readOrderItemWith (S fuel) at (JObject [("kind", JString "free"), ("targets", ts)]) =
  map OrderFree (readList1Arr (at ++ [AtKey "targets"]) readTarget ts)
readOrderItemWith (S _) at _ = failAt at "expected join order item (rel, fixed or free)"

readAdviceItem : JsonPath -> Json -> Either (JsonPath, String) AdviceItem
readAdviceItem at (JObject [("items", is), ("kind", JString "joinOrder")]) =
  map JoinOrder (readList1Arr (at ++ [AtKey "items"]) (readOrderItemWith 128) is)
readAdviceItem at (JObject [("kind", JString "joinMethod"), ("method", m), ("side", s)]) = do
  mt <- readJoinMethod (at ++ [AtKey "method"]) m
  sd <- readInnerSide (at ++ [AtKey "side"]) s
  Right (JoinMethodItem mt sd)
readAdviceItem at (JObject [("index", ix), ("kind", JString "indexScan"), ("target", t)]) = do
  q <- readQualSqlIdent (at ++ [AtKey "index"]) ix
  tg <- readTarget (at ++ [AtKey "target"]) t
  Right (IndexScanItem tg q)
readAdviceItem at (JObject [("index", ix), ("kind", JString "indexOnlyScan"), ("target", t)]) = do
  q <- readQualSqlIdent (at ++ [AtKey "index"]) ix
  tg <- readTarget (at ++ [AtKey "target"]) t
  Right (IndexOnlyScanItem tg q)
readAdviceItem at (JObject [("kind", JString "bitmapHeapScan"), ("target", t)]) =
  map BitmapHeapScanItem (readTarget (at ++ [AtKey "target"]) t)
readAdviceItem at (JObject [("kind", JString "seqScan"), ("target", t)]) =
  map SeqScanItem (readTarget (at ++ [AtKey "target"]) t)
readAdviceItem at (JObject [("kind", JString "tidScan"), ("target", t)]) =
  map TidScanItem (readTarget (at ++ [AtKey "target"]) t)
readAdviceItem at (JObject [("kind", JString "semijoinUnique"), ("side", s)]) =
  map SemijoinUniqueItem (readInnerSide (at ++ [AtKey "side"]) s)
readAdviceItem at (JObject [("kind", JString "semijoinNonUnique"), ("side", s)]) =
  map SemijoinNonUniqueItem (readInnerSide (at ++ [AtKey "side"]) s)
readAdviceItem at (JObject [("kind", JString "noGather"), ("target", t)]) =
  map NoGatherItem (readTarget (at ++ [AtKey "target"]) t)
readAdviceItem at _ = failAt at "unknown or malformed advice item"

readKeyIndex : JsonPath -> Json -> Either (JsonPath, String) ExternalKeyIndex
readKeyIndex at v = do
  ms <- expectKeys at ["columns", "name", "schema"] v
  cols <- reqField at "columns" ms >>= readNonEmptyArr (at ++ [AtKey "columns"]) readIdent
  nm <- reqField at "name" ms >>= readRelSqlIdent (at ++ [AtKey "name"])
  sc <- reqField at "schema" ms >>= readSchemaSqlIdent (at ++ [AtKey "schema"])
  Right (MkExternalKeyIndex cols (MkQualIdent sc nm))

readPrefixAdvice : JsonPath -> Json -> Either (JsonPath, String) ExternalPrefixAdvice
readPrefixAdvice at v = do
  ms <- expectKeys at ["advice", "bound"] v
  adv <- reqField at "advice" ms >>= readArr (at ++ [AtKey "advice"]) readAdviceItem
  bnd <- reqField at "bound" ms >>= readNat (at ++ [AtKey "bound"])
  Right (MkExternalPrefixAdvice bnd adv)

readBacking : JsonPath -> Json -> Either (JsonPath, String) ExternalBacking
readBacking at v@(JObject ms) = case member "kind" ms of
  Found (JString "base") => do
    _ <- expectKeys at ["closedBase", "keyIndexes", "kind", "primaryKey", "relation"] v
    cb <- reqField at "closedBase" ms >>= readBool (at ++ [AtKey "closedBase"])
    ixs <- reqField at "keyIndexes" ms >>= readArr (at ++ [AtKey "keyIndexes"]) readKeyIndex
    pk <- reqField at "primaryKey" ms >>= readNonEmptyArr (at ++ [AtKey "primaryKey"]) readIdent
    rel <- reqField at "relation" ms >>= readQualName (at ++ [AtKey "relation"])
    Right (ExtBase cb rel pk ixs)
  Found (JString "derived") => do
    _ <- expectKeys at ["kind", "prefixAdvice", "primaryKey", "wholeAdvice"] v
    prefixes <- reqField at "prefixAdvice" ms >>= readArr (at ++ [AtKey "prefixAdvice"]) readPrefixAdvice
    pk <- reqField at "primaryKey" ms >>= readNonEmptyArr (at ++ [AtKey "primaryKey"]) readIdent
    whole <- reqField at "wholeAdvice" ms >>= readArr (at ++ [AtKey "wholeAdvice"]) readAdviceItem
    Right (ExtDerived pk whole prefixes)
  _ => failAt at "expected backing kind \"base\" or \"derived\""
readBacking at _ = failAt at "expected backing object"

readColumn : JsonPath -> Json -> Either (JsonPath, String) ExternalColumn
readColumn at v = do
  ms <- expectKeys at ["layout", "name", "pin", "type"] v
  lay <- reqField at "layout" ms >>= readLayoutWith 64 (at ++ [AtKey "layout"])
  nm <- reqField at "name" ms >>= readIdent (at ++ [AtKey "name"])
  pin <- reqField at "pin" ms >>= readDigest (at ++ [AtKey "pin"])
  tyText <- reqField at "type" ms >>= readStr (at ++ [AtKey "type"])
  ty <- case readSpellingText tyText of
    Found sp => Right sp
    Missing => failAt (at ++ [AtKey "type"]) ("invalid type spelling: " ++ tyText)
  Right (MkExternalColumn (MkPublishedColumn (Authored nm) ty pin) lay)

readRecipient : JsonPath -> Json -> Either (JsonPath, String) (RootName, IdentName)
readRecipient at v = do
  ms <- expectKeys at ["installation", "principal"] v
  inst <- reqField at "installation" ms >>= readIdent (at ++ [AtKey "installation"])
  prin <- reqField at "principal" ms >>= readIdent (at ++ [AtKey "principal"])
  Right (inst, prin)

readKeyPositions : Nat -> JsonPath -> Json -> Either (JsonPath, String) (NonEmpty Nat)
readKeyPositions colCount at v = do
  ns <- readNonEmptyArr at readNat v
  if all (< colCount) (neToList ns)
    then Right ns
    else failAt at "key column index out of bounds"

readPublication : RootName -> JsonPath -> Json -> Either (JsonPath, String) ExternalPublication
readPublication root at v = do
  ms <- expectKeysOneOf at
          [ ["backing", "closedLaw", "columns", "definition", "keys", "publication", "recipients", "securityBarrier", "sourceView"]
          , ["backing", "closedLaw", "columns", "definition", "keys", "publication", "recipients", "sourceView"] ] v
  backing <- reqField at "backing" ms >>= readBacking (at ++ [AtKey "backing"])
  closedLaw <- reqField at "closedLaw" ms >>= readBool (at ++ [AtKey "closedLaw"])
  cols <- reqField at "columns" ms >>= readNonEmptyArr (at ++ [AtKey "columns"]) readColumn
  def <- reqField at "definition" ms >>= readDigest (at ++ [AtKey "definition"])
  keys <- reqField at "keys" ms >>= readNonEmptyArr (at ++ [AtKey "keys"]) (readKeyPositions (neLength cols))
  pub <- reqField at "publication" ms >>= readQualName (at ++ [AtKey "publication"])
  recs <- reqField at "recipients" ms >>= readNonEmptyArr (at ++ [AtKey "recipients"]) readRecipient
  barrier <- case member "securityBarrier" ms of
    Found sb => do
      b <- readBool (at ++ [AtKey "securityBarrier"]) sb
      case (backing, b) of
        (ExtDerived _ _ _, False) =>
          failAt (at ++ [AtKey "securityBarrier"]) "derived publications must keep securityBarrier = true"
        _ => Right (if b then Barriered else Barrierless)
    Missing => Right Barriered
  svText <- reqField at "sourceView" ms >>= readStr (at ++ [AtKey "sourceView"])
  let expectedSv = spellIn (PublishedSchema root) (Content SourceContent (sourceViewName root pub def))
  if svText /= identText expectedSv.name
    then failAt (at ++ [AtKey "sourceView"])
           ("sourceView " ++ svText ++ " does not match computed content name " ++ identText expectedSv.name)
    else Right (MkExternalPublication pub def expectedSv cols keys recs closedLaw backing barrier)

distinctPubNames : List ExternalPublication -> Bool
distinctPubNames ps =
  let names = map (qualNameKey . (.publication)) ps in
  length (nub names) == length names

||| Strictly decode a `grizzle.interface` version 1 JSON object, verifying format, version, content-addressed source
||| view names, key bounds, unique publication names, and typed `Name`/`TypeSpelling`/`AdviceItem` fields.
export
readExternalCatalog : Json -> Either (JsonPath, String) ExternalCatalog
readExternalCatalog v = do
  ms <- expectKeys [] ["format", "generation", "publications", "root", "version"] v
  fmt <- reqField [] "format" ms >>= readStr [AtKey "format"]
  if fmt /= "grizzle.interface" then failAt [AtKey "format"] "expected format \"grizzle.interface\"" else Right ()
  ver <- reqField [] "version" ms >>= readNat [AtKey "version"]
  if ver /= 1 then failAt [AtKey "version"] "expected version 1 of grizzle.interface" else Right ()
  root <- reqField [] "root" ms >>= readIdent [AtKey "root"]
  genMs <- reqField [] "generation" ms >>= expectKeys [AtKey "generation"] ["contract", "ordinal"]
  contract <- reqField [AtKey "generation"] "contract" genMs >>= readDigest [AtKey "generation", AtKey "contract"]
  ordinal <- reqField [AtKey "generation"] "ordinal" genMs >>= readNat [AtKey "generation", AtKey "ordinal"]
  pubs <- reqField [] "publications" ms >>= readNonEmptyArr [AtKey "publications"] (readPublication root)
  if distinctPubNames (neToList pubs)
    then Right (MkExternalCatalog root ordinal contract pubs)
    else failAt [AtKey "publications"] "duplicate publication name in external catalog"
