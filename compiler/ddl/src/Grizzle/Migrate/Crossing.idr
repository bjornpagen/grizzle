||| The crossing of a v1 installation into Next (AGENTS.md, "Format crossings carry the data"): one declared, typed step
||| from a v1 layout to a Next installation, drafted as a migration folder `<n>_crossing` that `grizzle migrate` applies
||| in its one transaction and records in the installation's history like any folder, so it runs once and a replay is a
||| no-op.
|||
||| Its inputs are the Next installation's committed snapshot (its description, objects and codebook; the folder that
||| installed it fresh, 1_init, came before) and the v1 source the command line read: the v1 snapshot's format, its
||| relations each with the table and the columns the restored catalogue holds for it, its enumerations' rosters, and
||| the author's renames of v1 layers to Next ones. The source is one of the declared ones (`V1Layout`, each pinned by
||| the format text its v1 snapshot states): T1 (grizzle 2248ec04, QTI's folder 2_f) and C4 (grizzle 644629db, QTI's
||| renamed layout 3_crossing + 4_v1). Any other is refused, naming what to migrate to first.
|||
||| It derives, for every Next base relation, either a carry from exactly one v1 relation, each of its columns moved
||| (`Move`, indexed by the Next column: copied at the same base type, recoded from v1's enumeration codes to Next's by
||| their handles, or recomputed by Next where the column is generated, then held equal), or nothing to carry (a
||| relation v1 does not hold); every v1 relation Next holds no relation for must be empty, checked in the folder's
||| transaction. Or it refuses, with every refusal at once: a v1 relation whose columns are not exactly the Next
||| attributes, a type that differs, a v1 handle Next has no code for, a relation it does not fill yet. It never drops,
||| truncates or rewrites a row: v1's tables are read and left as they are.
|||
||| The folder is two files, run in one transaction (v1's writers stopped: the crossing is offline): `01-cross.sql`
||| refuses (raising) when a v1 relation without a Next counterpart holds rows or a carried Next relation already holds any, then copies
||| each carried relation set-wise (`INSERT INTO next SELECT ... FROM v1`, in foreign-key order, no row leaving the
||| server); `02-verify.sql` holds each carried relation equal to its v1 source as multisets, both ways, every column
||| compared at v1's type (so a cast that loses anything is refused) and each recoded column at Next's codes. After them, each
||| declared v1 login the installation's logins replace must reach no moved table any more, or the crossing is refused
||| with the REVOKE statements v1's owner runs (loginsEnded): the crossing carries no secret and revokes nothing itself.
module Grizzle.Migrate.Crossing

import Data.List
import Data.List.Quantifiers
import Data.List1
import Data.String
import Decidable.Equality
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Json
import Grizzle.Refusal
import Grizzle.Name
import Grizzle.Desc.Ast
import Grizzle.Desc.History
import Grizzle.Check.Codebook
import Grizzle.Encoding.Sha256
import Grizzle.Ddl.Key
import Grizzle.Ddl.Codec
import Grizzle.Ddl.Snapshot

%default total

-- The declared sources -----------------------------------------------------------------------------------------------

||| The v1 layouts a crossing reads, each its own declared source.
public export
data V1Layout = T1 | C4

||| The format text a v1 snapshot of the layout states: v1's own pin of its snapshot format (grizzle 2248ec04 for T1,
||| 644629db for C4), never a version this compiler chose.
public export
layoutFormat : V1Layout -> String
layoutFormat T1 = "14:ba4b9a812d7619ee6027fa6b4f054d3c70463c41659d5330e7973ee3c6915e04"
layoutFormat C4 = "14:763fef4f100b2e18ced2bb2509e76bb1f41ac3090e48c2b217b1c67d4864f325"

||| A v1 snapshot's format that is a declared source's: which one, by construction.
public export
data Declared : String -> Type where
  DeclaredAs : (l : V1Layout) -> Declared (layoutFormat l)

||| The layout a declared format is the pin of.
export
layoutOf : Declared f -> V1Layout
layoutOf (DeclaredAs l) = l

||| The declared source a format is the pin of, or none.
export
declaredOf : (f : String) -> Lookup (Declared f)
declaredOf f with (decEq f (layoutFormat T1))
  declaredOf _ | Yes Refl = Found (DeclaredAs T1)
  declaredOf f | No _ with (decEq f (layoutFormat C4))
    declaredOf _ | No _ | Yes Refl = Found (DeclaredAs C4)
    declaredOf _ | No _ | No _ = Missing

-- The v1 source, as the request states it ----------------------------------------------------------------------------

||| How a v1 column is stored, as the restored catalogue holds it: a base type (pg_type.typname), or a domain (its
||| schema-qualified name) over a base type.
public export
data V1Stored : Type where
  V1Base : (base : String) -> V1Stored
  V1Domain : (domain : QualCatalog) -> (base : String) -> V1Stored

v1BaseOf : V1Stored -> String
v1BaseOf (V1Base b) = b
v1BaseOf (V1Domain _ b) = b

public export
record V1Column where
  constructor MkV1Column
  column : CatalogName
  stored : V1Stored

||| Where v1 stores a relation: in its layer's schema, or in the installation's internals schema (C4's `__grizzle_qti`,
||| which holds stored derived relations by their relation alone).
public export
data V1Placement = InLayer String | InInternals

placementText : V1Placement -> String
placementText (InLayer l) = l
placementText InInternals = "internals"

||| A v1 relation: its layer and name as v1's snapshot states them (derived.tables), the table holding it and its
||| columns as the restored catalogue holds them, and its node in the request's source.
public export
record V1Relation where
  constructor MkV1Relation
  at : JsonPath
  placement : V1Placement
  relation : String
  table : QualCatalog
  columns : List V1Column

||| A v1 enumeration's code: its position in the roster, live or retired, each with its handle.
public export
data V1Slot = V1Live String | V1Retired String

public export
record V1Roster where
  constructor MkV1Roster
  name : String
  slots : List V1Slot

public export
record Rename where
  constructor MkRename
  at : JsonPath
  from : String
  to : String

||| The source as read, before its format is held against the declared ones.
public export
record SourceRead where
  constructor MkSourceRead
  format : String
  layers : List String
  logins : List Rename
  relations : List V1Relation
  renames : List Rename
  rosters : List V1Roster

-- Reading the source (the request's `source`, canonical JSON) ---------------------------------------------------------

||| Where the source does not read: the node, and what was expected there.
public export
record SourceUnreadable where
  constructor MkSourceUnreadable
  at : JsonPath
  expected : String

Reading : Type -> Type
Reading = Either SourceUnreadable

bad : JsonPath -> String -> Reading a
bad p e = Left (MkSourceUnreadable p e)

readText : JsonPath -> Json -> Reading String
readText _ (JString s) = Right s
readText p _ = bad p "a string"

readCatalog : JsonPath -> Json -> Reading CatalogName
readCatalog p j = do
  s <- readText p j
  case readCatalogName s of
    Found c => Right c
    Missing => bad p "a name PostgreSQL holds"

readEach : JsonPath -> (JsonPath -> Json -> Reading a) -> Json -> Reading (List a)
readEach p one (JArray xs) = go 0 xs
  where
    go : Nat -> List Json -> Reading (List a)
    go _ [] = Right []
    go i (y :: ys) = [| one (p ++ [AtIndex i]) y :: go (S i) ys |]
readEach p _ _ = bad p "an array"

readStored : JsonPath -> Json -> Reading V1Stored
readStored p (JObject [("base", b), ("kind", JString "base")]) = map V1Base (readText (p ++ [AtKey "base"]) b)
readStored p (JObject [("base", b), ("kind", JString "domain"), ("name", n), ("schema", s)]) = do
  base <- readText (p ++ [AtKey "base"]) b
  name <- readCatalog (p ++ [AtKey "name"]) n
  schema <- readCatalog (p ++ [AtKey "schema"]) s
  Right (V1Domain (MkQualCatalog schema name) base)
readStored p _ = bad p "{base, kind: base} or {base, kind: domain, name, schema}"

readColumn : JsonPath -> Json -> Reading V1Column
readColumn p (JObject [("column", c), ("stored", s)]) =
  [| MkV1Column (readCatalog (p ++ [AtKey "column"]) c) (readStored (p ++ [AtKey "stored"]) s) |]
readColumn p _ = bad p "{column, stored}"

readPlacement : JsonPath -> Json -> Reading V1Placement
readPlacement p (JObject [("kind", JString "layer"), ("name", n)]) = map InLayer (readText (p ++ [AtKey "name"]) n)
readPlacement p (JObject [("kind", JString "internals")]) = Right InInternals
readPlacement p _ = bad p "{kind: layer, name} or {kind: internals}"

readRelation : JsonPath -> Json -> Reading V1Relation
readRelation p (JObject [("columns", cs), ("placement", l), ("relation", r), ("schema", s), ("table", t)]) = do
  columns <- readEach (p ++ [AtKey "columns"]) readColumn cs
  layer <- readPlacement (p ++ [AtKey "placement"]) l
  rel <- readText (p ++ [AtKey "relation"]) r
  schema <- readCatalog (p ++ [AtKey "schema"]) s
  table <- readCatalog (p ++ [AtKey "table"]) t
  Right (MkV1Relation p layer rel (MkQualCatalog schema table) columns)
readRelation p _ = bad p "{columns, placement, relation, schema, table}"

readRename : JsonPath -> Json -> Reading Rename
readRename p (JObject [("from", f), ("to", t)]) = do
  from <- readText (p ++ [AtKey "from"]) f
  to <- readText (p ++ [AtKey "to"]) t
  Right (MkRename p from to)
readRename p _ = bad p "{from, to}"

readSlot : JsonPath -> Json -> Reading V1Slot
readSlot p (JObject [("handle", h), ("kind", JString "live")]) = map V1Live (readText (p ++ [AtKey "handle"]) h)
readSlot p (JObject [("handle", h), ("kind", JString "retired")]) = map V1Retired (readText (p ++ [AtKey "handle"]) h)
readSlot p _ = bad p "{handle, kind: live or retired}"

readRoster : JsonPath -> Json -> Reading V1Roster
readRoster p (JObject [("name", n), ("slots", ss)]) =
  [| MkV1Roster (readText (p ++ [AtKey "name"]) n) (readEach (p ++ [AtKey "slots"]) readSlot ss) |]
readRoster p _ = bad p "{name, slots}"

||| The request's `source`, its paths from the source's root: `{format, layers, logins, relations, renames, rosters}`;
||| a login is a `{from, to}` pair: the v1 login role `from` that the installation's login role `to` replaces.
export
readSource : Json -> Either SourceUnreadable SourceRead
readSource (JObject [("format", f), ("layers", ls), ("logins", gs), ("relations", rs), ("renames", ns), ("rosters", os)]) =
  [| MkSourceRead (readText [AtKey "format"] f) (readEach [AtKey "layers"] readText ls) (readEach [AtKey "logins"] readRename gs) (readEach [AtKey "relations"] readRelation rs)
                  (readEach [AtKey "renames"] readRename ns) (readEach [AtKey "rosters"] readRoster os) |]
readSource _ = bad [] "a crossing source: {format, layers, logins, relations, renames, rosters}"

-- v1's spelling of a name -------------------------------------------------------------------------------------------

isUpperC, isLowerC, isDigitC : Char -> Bool
isUpperC c = c >= 'A' && c <= 'Z'
isLowerC c = c >= 'a' && c <= 'z'
isDigitC c = c >= '0' && c <= '9'

isWordC : Char -> Bool
isWordC c = isUpperC c || isLowerC c || isDigitC c

-- Where a segment ends before `c`: a digit run's edge, a lowercase letter or digit before a capital, or the last
-- capital of a run before a small letter.
breaksBefore : (prev : Char) -> (c : Char) -> (next : List Char) -> Bool
breaksBefore prev c next =
  isDigitC c /= isDigitC prev
    || (isUpperC c && isLowerC prev)
    || (isUpperC c && isUpperC prev && (case next of { (n :: _) => isLowerC n; [] => False }))

segmentsOf : List Char -> List (List Char)
segmentsOf cs = go [] [] cs
  where
    flush : List Char -> List (List Char) -> List (List Char)
    flush [] acc = acc
    flush seg acc = reverse seg :: acc
    go : (seg : List Char) -> (acc : List (List Char)) -> List Char -> List (List Char)
    go seg acc [] = reverse (flush seg acc)
    go seg acc (c :: rest) =
      if not (isWordC c) then go [] (flush seg acc) rest
      else case seg of
        [] => go [c] acc rest
        (prev :: _) => if breaksBefore prev c rest then go [c] (flush seg acc) rest else go (c :: seg) acc rest

||| v1's readable spelling of a declared name (grizzle 2248ec04 core/identity.ts nameSegments, frozen with v1): its
||| segments, split at case boundaries and digit runs and at every character outside ASCII letters and digits,
||| lowercased and joined by single underscores. A name v1 spelled otherwise (hashed) misses the catalogue's columns
||| and is refused there, never guessed.
export
v1Spelled : String -> String
v1Spelled n = joinBy "_" (map (pack . map toLower) (segmentsOf (unpack n)))

-- The Next side ------------------------------------------------------------------------------------------------------

||| A Next column's stored type, as the crossing reads it: an enumeration (its codes, from the snapshot's codebook)
||| or a base type (pg_type.typname: a domain's base, or the column's own type).
public export
data NextStored : Type where
  NextEnum : EnumCodes -> NextStored
  NextBase : (base : String) -> NextStored

nextBaseOf : NextStored -> String
nextBaseOf (NextEnum _) = "int2"
nextBaseOf (NextBase b) = b

||| A Next base relation the snapshot installs as a table: its name, its table, its columns and the tables its
||| foreign keys reference.
public export
record NextRelation where
  constructor MkNextRelation
  name : QualName
  table : QualCatalog
  columns : NonEmpty StoredColumn
  references : List QualCatalog

quoteIdent : String -> String
quoteIdent s = "\"" ++ concatMap (\c => if c == '"' then "\"\"" else singleton c) (unpack s) ++ "\""

||| A catalog name as a statement spells it: quoted, its quotes doubled.
sqlName : CatalogName -> String
sqlName = quoteIdent . catalogText

sqlQual : QualCatalog -> String
sqlQual q = sqlName q.schema ++ "." ++ sqlName q.name

||| A text as a string literal (standard_conforming_strings, PostgreSQL 19's only setting): quotes doubled.
sqlLiteral : String -> String
sqlLiteral s = "'" ++ concatMap (\c => if c == '\'' then "''" else singleton c) (unpack s) ++ "'"

layerNames : SemanticDesc -> List String
layerNames d = map (\s => s.name.text) (neToList (layerList d))

isBaseDef : DefinitionDesc -> Bool
isBaseDef (DefinitionBase _ _ _) = True
isBaseDef _ = False

||| The description's relations as (layer, relation, base?).
relationsOf : SemanticDesc -> List (String, String, Bool)
relationsOf d = concatMap (\s => map (\r => (s.name.text, r.name.text, isBaseDef r.definition)) s.relations) (neToList (layerList d))

||| The column type text of an enumeration's domain as the DDL spells it.
enumSpelled : EnumCodes -> String
enumSpelled e = quoteIdent e.name.schema.schemaText ++ "." ++ quoteIdent e.name.name

domainBase : List StoredObject -> String -> Lookup String
domainBase os t = go os
  where
    go : List StoredObject -> Lookup String
    go [] = Missing
    go (MkStoredObject (TypeRelKey q) KDomain _ _ _ (DomainParts base _) _ _ _ :: rest) =
      if sqlQual q == t then Found base else go rest
    go (_ :: rest) = go rest

nextStoredOf : Codebook -> List StoredObject -> StoredColumn -> NextStored
nextStoredOf cb os c = case findFirst (\e => enumSpelled e == c.type) (codebookEnums cb) of
  Found e => NextEnum e
  Missing => NextBase (lookupOr c.type (domainBase os c.type))

referencedBy : List StoredObject -> QualCatalog -> List QualCatalog
referencedBy os t = concatMap refs os
  where
    refs : StoredObject -> List QualCatalog
    refs (MkStoredObject _ KForeignKey deps _ _ _ (OwnedBy _ (TypeRelKey owner)) _ _) =
      if owner == t then concatMap (\k => case k of { TypeRelKey q => if q == t then [] else [q]; _ => [] }) deps else []
    refs _ = []

||| The snapshot's base relations that are tables, each found by its table (so a base relation is carried only through
||| the table the snapshot installs for it), with the content-named stored tables (stored derived relations) apart.
nextRelationsOf : Snapshot -> List NextRelation
nextRelationsOf s = concatMap one (snapshotObjects s)
  where
    bases : List (String, String, Bool)
    bases = relationsOf (snapshotDesc s)
    one : StoredObject -> List NextRelation
    one (MkStoredObject (TypeRelKey q) KTable _ _ _ (TableParts _ cols _ _) _ AuthorNamed _) =
      let l = catalogText q.schema
          r = catalogText q.name in
      if any (\(l', r', b) => b && l' == l && r' == r) bases
        then [MkNextRelation (MkQualName (MkSchemaName l) r) q cols (referencedBy (snapshotObjects s) q)]
        else []
    one _ = []

||| The stored derived relations' tables (content-named `d_…` of the internals schema): the crossing does not fill them.
storedDerived : Snapshot -> List QualCatalog
storedDerived s = concatMap one (snapshotObjects s)
  where
    one : StoredObject -> List QualCatalog
    one (MkStoredObject (TypeRelKey q) KTable _ _ _ _ _ ContentNamed _) =
      if isPrefixOf (contentPrefix StoredTable ++ "_") (catalogText q.name) then [q] else []
    one _ = []

-- The moves ----------------------------------------------------------------------------------------------------------

||| What a generated column's fill is: the snapshot's generation expression.
public export
data IsGenerated : StoredFill -> Type where
  ItIsGenerated : IsGenerated (FillGenerated e)

||| How one Next column is filled from its v1 column, indexed by the Next column: copied at the same base type, recoded
||| from v1's codes to Next's by each live handle (the list maps each v1 code to its Next code), or recomputed by Next's
||| generation expression (and then held equal to v1's). A column the database clock fills has no move: it is refused.
public export
data Move : StoredColumn -> Type where
  Copied : (from : V1Column) -> (0 supplied : c.fill = FillSupplied) -> Move c
  Recoded : (from : V1Column) -> (codes : List (Nat, Nat)) -> (0 supplied : c.fill = FillSupplied) -> Move c
  Recomputed : (from : V1Column) -> (0 generated : IsGenerated c.fill) -> Move c

moveFrom : Move c -> V1Column
moveFrom (Copied v _) = v
moveFrom (Recoded v _ _) = v
moveFrom (Recomputed v _) = v

||| A carried relation: its Next relation, its one v1 source and a move for each of its columns, in the table's order.
public export
record Carry where
  constructor MkCarry
  next : NextRelation
  source : V1Relation
  moves : All Move (neToList next.columns)

||| A drafted crossing: the carries in foreign-key order (each after every relation it references), and the v1
||| relations that must be empty (Next holds no relation for them), and the v1 logins the installation's logins replace.
public export
record Crossing where
  constructor MkCrossing
  layout : V1Layout
  carries : List Carry
  empty : List V1Relation
  ||| Each declared replacement: the v1 login, and the installation's login (held in its contract) that replaces it.
  logins : List Rename

-- Deciding -----------------------------------------------------------------------------------------------------------

-- A text a refusal names, as a Name: every text it is given is a catalog name, a declared name or a type's name, none
-- empty; an empty one would print as `(empty)`, and the refusal stands either way.
textName : String -> Name
textName t = case mkName t of
  IsName n => n
  EmptyName => MkName "(empty)" Refl

cross : JsonPath -> CrossFault -> Refusal
cross p f = MkRefusal (InSource p) (CrossRefused f)

||| A decision: its value, or every refusal it met.
public export
CrossDecided : Type -> Type
CrossDecided = Either (List Refusal)

-- Every refusal of each part, or every part's value.
allOf : List (CrossDecided a) -> CrossDecided (List a)
allOf ds = case concatMap (either id (const [])) ds of
  [] => Right (concatMap (either (const []) (\x => [x])) ds)
  rs => Left rs

renamed : List Rename -> String -> String
renamed rs l = case findFirst (\r => r.from == l) rs of
  Found r => r.to
  Missing => l

recodes : String -> V1Roster -> EnumCodes -> CrossDecided (List (Nat, Nat))
recodes enum r e = map concat (allOf (go 0 r.slots))
  where
    go : Nat -> List V1Slot -> List (CrossDecided (List (Nat, Nat)))
    go _ [] = []
    go i (V1Retired _ :: rest) = go (S i) rest
    go i (V1Live h :: rest) = (case codeOf e h of
      Found n => Right [(i, n)]
      Missing => Left [cross [AtKey "rosters"] (CrossHandleUnheld (textName enum) (textName h))]) :: go (S i) rest

v1Text : V1Stored -> String
v1Text (V1Base b) = b
v1Text (V1Domain d b) = sqlQual d ++ " over " ++ b

-- A column stored at another type in v1 than in Next.
differs : NextRelation -> V1Relation -> StoredColumn -> V1Column -> String -> Refusal
differs nr vr c v n = cross vr.at (CrossTypeDiffers nr.name (textName (catalogText c.name)) (textName (v1Text v.stored)) (textName n))

||| The move of one Next column from its v1 column.
moveOf : List V1Roster -> NextRelation -> V1Relation -> List StoredObject -> Codebook -> (c : StoredColumn) -> V1Column
      -> CrossDecided (Move c)
moveOf rosters nr vr os cb c v with (c.fill) proof fill
  _ | FillXact = Left [cross vr.at (CrossNotCarried nr.name (ClockFilled (textName (catalogText c.name))))]
  _ | FillGenerated _ =
    let n = nextStoredOf cb os c in
    if nextBaseOf n == v1BaseOf v.stored then Right (Recomputed v (rewrite fill in ItIsGenerated))
      else Left [differs nr vr c v (nextBaseOf n)]
  _ | FillSupplied = case nextStoredOf cb os c of
    NextBase b => if b == v1BaseOf v.stored then Right (Copied v fill) else Left [differs nr vr c v b]
    NextEnum e => case (v.stored, findFirst (\r => r.name == e.name.name) rosters) of
      (V1Domain d "int2", Found r) =>
        if catalogText d.name == v1Spelled e.name.name
          then map (\cs => Recoded v cs fill) (recodes e.name.name r e)
          else Left [differs nr vr c v (enumSpelled e)]
      _ => Left [differs nr vr c v (enumSpelled e)]

-- The moves of every column, in the table's order.
movesOf : List V1Roster -> NextRelation -> V1Relation -> List StoredObject -> Codebook -> (cs : List StoredColumn)
       -> CrossDecided (All Move cs)
movesOf _ _ _ _ _ [] = Right []
movesOf rosters nr vr os cb (c :: cs) =
  case (findFirst (\v => catalogText v.column == v1Spelled (catalogText c.name)) vr.columns) of
    Missing => Left [cross vr.at (CrossColumnsDiffer nr.name [] [textName (v1Spelled (catalogText c.name))])]
    Found v => case (moveOf rosters nr vr os cb c v, movesOf rosters nr vr os cb cs) of
      (Right m, Right ms) => Right (m :: ms)
      (Left a, Left b) => Left (a ++ b)
      (Left a, Right _) => Left a
      (Right _, Left b) => Left b

||| The columns check: v1's columns are exactly the Next attributes as v1 spells them.
columnsCheck : NextRelation -> V1Relation -> CrossDecided ()
columnsCheck nr vr =
  let wanted = map (\c => v1Spelled (catalogText c.name)) (neToList nr.columns)
      held = map (\v => catalogText v.column) vr.columns
      v1Only = filter (\h => not (elem h wanted)) held
      nextOnly = filter (\w => not (elem w held)) wanted in
  case (v1Only, nextOnly) of
    ([], []) => Right ()
    _ => Left [cross vr.at (CrossColumnsDiffer nr.name (map textName v1Only) (map textName nextOnly))]

carryOf : List V1Roster -> List StoredObject -> Codebook -> NextRelation -> V1Relation -> CrossDecided Carry
carryOf rosters os cb nr vr = case columnsCheck nr vr of
  Left rs => Left rs
  Right () => case movesOf rosters nr vr os cb (neToList nr.columns) of
    Right ms => Right (MkCarry nr vr ms)
    Left rs => Left rs

-- Foreign-key order: each carry after every carried relation it references; a cycle is refused (no Next foreign key is
-- deferrable). Kahn's algorithm, its fuel the count of carries, each round placing at least one.
ordered : List Carry -> CrossDecided (List Carry)
ordered cs = go (length cs) [] cs
  where
    ready : List Carry -> Carry -> Bool
    ready pending c = all (\q => not (any (\p => p.next.table == q) pending)) c.next.references
    go : Nat -> List Carry -> List Carry -> CrossDecided (List Carry)
    go _ done [] = Right (reverse done)
    go Z _ pending = Left (map (\c => cross c.source.at (CrossNotCarried c.next.name ReferenceCycle)) pending)
    go (S k) done pending =
      let others = \c => filter (\p => p.next.table /= c.next.table) pending
          now = filter (\c => ready (others c) c) pending in
      case now of
        [] => Left (map (\c => cross c.source.at (CrossNotCarried c.next.name ReferenceCycle)) pending)
        _ => go k (reverse now ++ done) (filter (\p => not (any (\n => n.next.table == p.next.table) now)) pending)

||| The crossing of the source into the installation the snapshot holds, or every refusal.
export
crossingOf : Snapshot -> SourceRead -> CrossDecided Crossing
crossingOf s src = case declaredOf src.format of
  Missing => Left [cross [AtKey "format"] CrossSourceUndeclared]
  Found d =>
    case (renameFaults ++ derivedFaults ++ twice ++ loginFaults, allOf (map carriedOf next)) of
      ([], Right cs) => map (\o => MkCrossing (layoutOf d) o (filter mustBeEmpty src.relations) src.logins) (ordered (concat cs))
      (rs, Left more) => Left (rs ++ more)
      (rs, Right _) => Left rs
  where
    next : List NextRelation
    next = nextRelationsOf s
    relations : List (String, String, Bool)
    relations = relationsOf (snapshotDesc s)
    -- The Next relation a v1 relation of a layer lands on (its layer renamed); one of the internals lands on none.
    target : V1Relation -> Lookup (String, String)
    target v = case v.placement of
      InLayer l => Found (renamed src.renames l, v.relation)
      InInternals => Missing
    named : NextRelation -> (String, String)
    named n = (n.name.schema.schemaText, n.name.name)
    sourcesOf : NextRelation -> List V1Relation
    sourcesOf n = filter (\v => target v == Found (named n)) src.relations
    renameFaults : List Refusal
    renameFaults =
      concatMap (\r => (if elem r.from src.layers then [] else [cross r.at (CrossRenameUnheld (textName r.from))])
                       ++ (if elem r.to (layerNames (snapshotDesc s)) then [] else [cross r.at (CrossRenameUnheld (textName r.to))]))
                src.renames
    derivedFaults : List Refusal
    derivedFaults =
      map (\q => cross [] (CrossNotCarried (MkQualName (MkSchemaName (catalogText q.schema)) (catalogText q.name)) StoredDerived))
          (storedDerived s)
    -- Every login a contract the installation accepts holds, by its role name.
    contractLogins : List String
    contractLogins = concatMap (\c => map (\m => catalogText m.login) (forget (contractMembers c))) (snapshotAccepted s)
    loginFaults : List Refusal
    loginFaults = concatMap (\g => if elem g.to contractLogins then [] else [cross g.at (CrossLoginUnheld (textName g.to))]) src.logins
    twice : List Refusal
    twice = concatMap (\n => case sourcesOf n of { (_ :: v :: _) => [cross v.at (CrossSourceTwice n.name)]; _ => [] }) next
    carriedOf : NextRelation -> CrossDecided (List Carry)
    carriedOf n = case sourcesOf n of
      [v] => map (\c => [c]) (carryOf src.rosters (snapshotObjects s) (snapshotCodebook s) n v)
      _ => Right []
    -- A v1 relation Next computes (a derived or imported relation of its description): its rows are Next's to derive.
    computed : V1Relation -> Bool
    computed v = case target v of
      Found t => any (\(l, r, b) => not b && (l, r) == t) relations
      Missing => any (\(_, r, b) => not b && r == v.relation) relations
    -- What is neither carried into a Next table nor computed by Next must hold no row.
    mustBeEmpty : V1Relation -> Bool
    mustBeEmpty v = not (computed v) && not (any (\n => Found (named n) == target v) next)

-- The folder's statements --------------------------------------------------------------------------------------------

v1Col : V1Column -> String
v1Col v = sqlName v.column

||| A recoded column read at Next's codes: each v1 code mapped to its Next code, the identity where they agree.
recodeExpr : V1Column -> List (Nat, Nat) -> String
recodeExpr v cs =
  if all (\(a, b) => a == b) cs then v1Col v ++ "::int2"
    else "(CASE " ++ v1Col v ++ "::int2 " ++ concatMap (\(a, b) => "WHEN " ++ show a ++ " THEN " ++ show b ++ " ") cs ++ "END)::int2"

-- Each move's INSERT column and the v1 expression it is filled by (a recomputed column is filled by Next).
inserted : (cs : List StoredColumn) -> All Move cs -> List (String, String)
inserted [] [] = []
inserted (c :: cs) (Copied v _ :: ms) = (sqlName c.name, v1Col v ++ "::" ++ c.type) :: inserted cs ms
inserted (c :: cs) (Recoded v codes _ :: ms) = (sqlName c.name, recodeExpr v codes ++ "::" ++ c.type) :: inserted cs ms
inserted (c :: cs) (Recomputed _ _ :: ms) = inserted cs ms

-- Each move's compared pair: the Next column and the v1 column, each read at v1's type (a recoded one at Next's codes),
-- so a value no cast carries back unchanged differs.
compared : (cs : List StoredColumn) -> All Move cs -> List (String, String)
compared [] [] = []
compared (c :: cs) (Recoded v codes _ :: ms) = (sqlName c.name ++ "::int2", recodeExpr v codes) :: compared cs ms
compared (c :: cs) (m :: ms) =
  let v = moveFrom m
      base = v1BaseOf v.stored in
  (sqlName c.name ++ "::" ++ base, v1Col v ++ "::" ++ base) :: compared cs ms

commas : List String -> String
commas = joinBy ", "

relationText : QualName -> String
relationText q = q.schema.schemaText ++ "." ++ q.name

insertOf : Carry -> List String
insertOf c = case inserted (neToList c.next.columns) c.moves of
  [] => []
  ps => ["INSERT INTO " ++ sqlQual c.next.table ++ " (" ++ commas (map fst ps) ++ ") SELECT " ++ commas (map snd ps)
         ++ " FROM " ++ sqlQual c.source.table ++ ";"]

raise : String -> String
raise m = "RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = " ++ sqlLiteral m ++ ";"

guardEmpty : V1Relation -> String
guardEmpty v =
  "  IF EXISTS (SELECT FROM " ++ sqlQual v.table ++ ") THEN "
  ++ raise ("grizzle crossing: v1's " ++ placementText v.placement ++ "." ++ v.relation ++ " (" ++ sqlQual v.table
            ++ ") holds rows, and the Next installation holds no relation for them: migrate them at v1, or declare the relation in Next, first")
  ++ " END IF;"

guardFresh : Carry -> String
guardFresh c =
  "  IF EXISTS (SELECT FROM " ++ sqlQual c.next.table ++ ") THEN "
  ++ raise ("grizzle crossing: Next's " ++ relationText c.next.name ++ " already holds rows: the crossing fills a fresh installation once")
  ++ " END IF;"

verifyOf : Carry -> String
verifyOf c =
  let ps = compared (neToList c.next.columns) c.moves
      nextSide = "SELECT " ++ commas (map fst ps) ++ " FROM " ++ sqlQual c.next.table
      v1Side = "SELECT " ++ commas (map snd ps) ++ " FROM " ++ sqlQual c.source.table in
  "  IF EXISTS ((" ++ nextSide ++ " EXCEPT ALL " ++ v1Side ++ ") UNION ALL (" ++ v1Side ++ " EXCEPT ALL " ++ nextSide ++ ")) THEN "
  ++ raise ("grizzle crossing: Next's " ++ relationText c.next.name ++ " does not hold exactly the rows of v1's "
            ++ placementText c.source.placement ++ "." ++ c.source.relation ++ " (" ++ sqlQual c.source.table ++ ")")
  ++ " END IF;"

block : List String -> List String
block [] = []
block ls = ["DO $grizzle$ BEGIN"] ++ ls ++ ["END $grizzle$;"]

layoutName : V1Layout -> String
layoutName T1 = "T1"
layoutName C4 = "C4"

-- The v1 logins the installation's logins replace: each must reach no moved v1 table any more. A login reaches a table
-- through a privilege of its own, of a role it is a member of (inherited or by SET ROLE: pg_has_role MEMBER), or of
-- PUBLIC. While one does, the crossing is refused with the REVOKE statements v1's owner runs to end it, read from the
-- catalogue: each membership through which it reaches one, each table granted to it directly, each table granted to
-- PUBLIC. The installer revokes nothing of v1's: it owns nothing outside its installation (the owner fence).
movedTables : Crossing -> String
movedTables x =
  "(VALUES " ++ commas (map (\c => "(" ++ sqlLiteral (sqlQual c.source.table) ++ "::pg_catalog.regclass)") x.carries)
  ++ ") AS moved(tbl)"

accessEnded : Crossing -> Rename -> String
accessEnded x g =
  let l = sqlLiteral g.from
      self = "(SELECT oid FROM pg_catalog.pg_roles WHERE rolname = " ++ l ++ ")"
      dml = "'SELECT, INSERT, UPDATE, DELETE'"
      moved = movedTables x
      holds = \who => "EXISTS (SELECT FROM pg_catalog.pg_roles r WHERE pg_catalog.pg_has_role(" ++ who ++ ", r.oid, 'MEMBER') AND pg_catalog.has_table_privilege(r.oid, moved.tbl, " ++ dml ++ "))"
      memberships = "SELECT pg_catalog.format('REVOKE %I FROM %I;', g.rolname, " ++ l ++ ") FROM pg_catalog.pg_auth_members m JOIN pg_catalog.pg_roles g ON g.oid = m.roleid CROSS JOIN " ++ moved
                    ++ " WHERE m.member = " ++ self ++ " AND " ++ holds "g.oid"
      direct = "SELECT pg_catalog.format('REVOKE ALL ON TABLE %s FROM %I;', moved.tbl, " ++ l ++ ") FROM " ++ moved
               ++ " CROSS JOIN LATERAL pg_catalog.aclexplode(coalesce((SELECT relacl FROM pg_catalog.pg_class WHERE oid = moved.tbl), pg_catalog.acldefault('r', (SELECT relowner FROM pg_catalog.pg_class WHERE oid = moved.tbl)))) AS a WHERE a.grantee = " ++ self
      toPublic = "SELECT pg_catalog.format('REVOKE ALL ON TABLE %s FROM PUBLIC;', moved.tbl) FROM " ++ moved
               ++ " WHERE pg_catalog.has_table_privilege('public', moved.tbl, " ++ dml ++ ")"
      reach = "SELECT FROM " ++ moved ++ " WHERE " ++ holds l ++ " OR pg_catalog.has_table_privilege('public', moved.tbl, " ++ dml ++ ")"
      what = "the v1 login " ++ g.from ++ ", which " ++ g.to ++ " replaces" in
  "  IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = " ++ l ++ ") THEN "
  ++ raise ("grizzle crossing: no role is named " ++ g.from ++ ", the v1 login " ++ g.to ++ " is declared to replace") ++ " END IF;\n"
  ++ "  SELECT pg_catalog.string_agg(s, E'\\n' ORDER BY s) INTO fix FROM (" ++ memberships ++ " UNION " ++ direct ++ " UNION " ++ toPublic ++ ") AS fixes(s);\n"
  ++ "  IF EXISTS (" ++ reach ++ ") THEN reached := reached || E'\\n' || "
  ++ sqlLiteral (what ++ ":") ++ " || E'\\n' || coalesce(fix, "
  ++ sqlLiteral "(no grant or membership reaches them: it owns them, or is a superuser)" ++ "); END IF;"

||| The access proof of the declared logins, one block: none when nothing moved or no login is declared.
loginsEnded : Crossing -> List String
loginsEnded x = case (x.carries, x.logins) of
  (_ :: _, _ :: _) =>
    ["DO $grizzle$ DECLARE fix text; reached text := ''; BEGIN"] ++ map (accessEnded x) x.logins
    ++ ["  IF reached <> '' THEN RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = "
        ++ sqlLiteral "grizzle crossing: v1 logins the installation's logins replace can still read or write the moved v1 tables; as v1's owner, run each login's statements:"
        ++ " || reached; END IF;", "END $grizzle$;"]
  _ => []

||| The folder's two files, by name: the crossing and its verification.
export
crossingFiles : Crossing -> List (String, String)
crossingFiles x =
  let header = "-- grizzle crossing of a v1 installation (" ++ layoutName x.layout ++ ", " ++ layoutFormat x.layout ++ ") into Next."
      crossing = [header] ++ block (map guardEmpty x.empty ++ map guardFresh x.carries) ++ concatMap insertOf x.carries
      verify = [header] ++ block (map verifyOf x.carries ++ map guardEmpty x.empty) ++ loginsEnded x in
  [("01-cross.sql", unlines crossing), ("02-verify.sql", unlines verify)]

-- The snapshot after the folder ------------------------------------------------------------------------------------

||| The committed snapshot at the next generation: the same root, description, plan-advice mode, contracts, objects and
||| codebook, its ordinal one more, so the crossing's folder is recorded as the installation's next generation and
||| `grizzle migrate new` after it sees one history. (To be Ddl.Snapshot's nextOrdinal, N-MIGRATE2's S1.)
export
nextGeneration : Snapshot -> SnapshotBuild
nextGeneration s =
  let g = snapshotGeneration s
      accepted = snapshotAccepted s in
  case findFirst (\c => contractId c == g.contract) accepted of
    Found own => mkSnapshot (snapshotRoot s) (snapshotDesc s) (snapshotAdviceMode s) (S g.ordinal) own
                   (filter (\c => contractId c /= g.contract) accepted) (snapshotObjects s) (snapshotCodebook s)
    Missing => DuplicateContract g.contract
