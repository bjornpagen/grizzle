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
||| each carried relation set-wise (`INSERT INTO next SELECT ... FROM v1`, no row leaving the server) into tables whose
||| secondary indexes and foreign keys it dropped first and makes again after (Rebuilt: each index one sort, each foreign
||| key one validating pass, the catalogue left the install's); `02-verify.sql` holds each carried relation equal to its
||| v1 source by a FULL JOIN on its key (verifyOf), every column compared at v1's type (so a cast that loses anything is
||| refused) and each recoded column at Next's codes. After them, no declared v1 login the installation's logins replace
||| may still WRITE a moved table, or the crossing is refused with the REVOKE statements v1's owner runs (loginsEnded): a
||| login that only reads keeps reading v1 until the readers move; the crossing carries no secret and revokes nothing
||| itself.
module Grizzle.Migrate.Crossing

import Data.List
import Data.List.Quantifiers
import Data.List1
import Data.String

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
import Grizzle.Ddl.Objects
import Grizzle.Schema.Env
import Grizzle.Check.Catalogue
import Grizzle.Check.Schema.Stamp
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
import Grizzle.Check.Schema.Fold
import Grizzle.Logical.Write
import Grizzle.Ddl.Law
import Grizzle.Sql.Print
=======
import Grizzle.Logical.Write
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
import Grizzle.Logical.Write
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

%default total

-- The declared sources -----------------------------------------------------------------------------------------------

||| The v1 layouts a crossing reads, each its own declared source.
public export
data V1Layout = T1 | C4

||| A v1 snapshot's format: a declared source's, each pinned by the format text its v1 snapshot states (v1's own pin of
||| its snapshot format: grizzle 2248ec04 for T1, 644629db for C4, never a version this compiler chose), or another.
public export
data V1Format = FormatOf V1Layout | FormatUndeclared

||| The format a v1 snapshot's `format` member states.
export
readFormat : Json -> V1Format
readFormat (JString "14:ba4b9a812d7619ee6027fa6b4f054d3c70463c41659d5330e7973ee3c6915e04") = FormatOf T1
readFormat (JString "14:763fef4f100b2e18ced2bb2509e76bb1f41ac3090e48c2b217b1c67d4864f325") = FormatOf C4
readFormat _ = FormatUndeclared

-- A text a refusal names, as a Name: every text it is given is a catalog name, a declared name or a type's name, none
-- empty; an empty one would print as `(empty)`, and the refusal stands either way.
textName : String -> Name
textName t = case mkName t of
  IsName n => n
  EmptyName => MkName "(empty)" Refl

-- The v1 source, as the request states it ----------------------------------------------------------------------------

||| How a v1 column is stored, as the restored catalogue holds it: a base type (pg_type.typname), or a domain (its
||| schema-qualified name) over a base type.
public export
data V1Stored : Type where
  V1Base : (base : Name) -> V1Stored
  V1Domain : (domain : QualCatalog) -> (base : Name) -> V1Stored

v1BaseOf : V1Stored -> Name
v1BaseOf (V1Base b) = b
v1BaseOf (V1Domain _ b) = b

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
||| Whether v1's catalogue generates a column (pg_attribute.attgenerated = 's'): its data is a function of the row's
||| other columns, so a generated column the v1 snapshot does not declare loses nothing when the crossing leaves it.
public export
data V1Generation = V1Plain | V1Generated

=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
public export
record V1Column where
  constructor MkV1Column
  column : CatalogName
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
  generation : V1Generation
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  stored : V1Stored

||| Where v1 stores a relation: in its layer's schema, or in the installation's internals schema (C4's `__grizzle_qti`,
||| which holds stored derived relations by their relation alone).
public export
data V1Placement = InLayer Name | InInternals

placementName : V1Placement -> Name
placementName (InLayer l) = l
placementName InInternals = MkName "internals" Refl

||| A v1 relation: its layer and name as v1's snapshot states them (derived.tables), the table holding it and its
||| columns as the restored catalogue holds them, and its node in the request's source.
public export
record V1Relation where
  constructor MkV1Relation
  at : JsonPath
  placement : V1Placement
  relation : Name
  table : QualCatalog
  columns : List V1Column

||| A v1 enumeration's code: its position in the roster, live or retired, each with its handle.
public export
data V1Slot = V1Live Name | V1Retired Name

public export
record V1Roster where
  constructor MkV1Roster
  name : Name
  slots : List V1Slot

public export
record Rename where
  constructor MkRename
  at : JsonPath
  from : Name
  to : Name

||| One binding for every declared layer, including layers that hold only views.
public export
record V1Layer where
  constructor MkV1Layer
  at : JsonPath
  name : Name
  schema : CatalogName

||| The source as read, before its format is held against the declared ones.
public export
record SourceRead where
  constructor MkSourceRead
  format : V1Format
  layers : List V1Layer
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

readName : JsonPath -> Json -> Reading Name
readName p (JString s) = case mkName s of
  IsName n => Right n
  EmptyName => bad p "a name, not empty"
readName p _ = bad p "a string"

readCatalog : JsonPath -> Json -> Reading CatalogName
readCatalog p (JString s) = case readCatalogName s of
  Found c => Right c
  Missing => bad p "a name PostgreSQL holds"
readCatalog p _ = bad p "a string"

readEach : JsonPath -> (JsonPath -> Json -> Reading a) -> Json -> Reading (List a)
readEach p one (JArray xs) = go 0 xs
  where
    go : Nat -> List Json -> Reading (List a)
    go _ [] = Right []
    go i (y :: ys) = [| one (p ++ [AtIndex i]) y :: go (S i) ys |]
readEach p _ _ = bad p "an array"

readStored : JsonPath -> Json -> Reading V1Stored
readStored p (JObject [("base", b), ("kind", JString "base")]) = map V1Base (readName (p ++ [AtKey "base"]) b)
readStored p (JObject [("base", b), ("kind", JString "domain"), ("name", n), ("schema", s)]) = do
  base <- readName (p ++ [AtKey "base"]) b
  name <- readCatalog (p ++ [AtKey "name"]) n
  schema <- readCatalog (p ++ [AtKey "schema"]) s
  Right (V1Domain (MkQualCatalog schema name) base)
readStored p _ = bad p "{base, kind: base} or {base, kind: domain, name, schema}"

readColumn : JsonPath -> Json -> Reading V1Column
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
readColumn p (JObject [("column", c), ("generation", JString "plain"), ("stored", s)]) =
  [| MkV1Column (readCatalog (p ++ [AtKey "column"]) c) (pure V1Plain) (readStored (p ++ [AtKey "stored"]) s) |]
readColumn p (JObject [("column", c), ("generation", JString "generated"), ("stored", s)]) =
  [| MkV1Column (readCatalog (p ++ [AtKey "column"]) c) (pure V1Generated) (readStored (p ++ [AtKey "stored"]) s) |]
readColumn p _ = bad p "{column, generation: plain | generated, stored}"
=======
readColumn p (JObject [("column", c), ("stored", s)]) =
  [| MkV1Column (readCatalog (p ++ [AtKey "column"]) c) (readStored (p ++ [AtKey "stored"]) s) |]
readColumn p _ = bad p "{column, stored}"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
readColumn p (JObject [("column", c), ("stored", s)]) =
  [| MkV1Column (readCatalog (p ++ [AtKey "column"]) c) (readStored (p ++ [AtKey "stored"]) s) |]
readColumn p _ = bad p "{column, stored}"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

readLayer : JsonPath -> Json -> Reading V1Layer
readLayer p (JObject [("name", n), ("schema", s)]) =
  [| MkV1Layer (pure p) (readName (p ++ [AtKey "name"]) n) (readCatalog (p ++ [AtKey "schema"]) s) |]
readLayer p _ = bad p "{name, schema}"

uniqueLayers : List V1Layer -> Reading ()
uniqueLayers [] = Right ()
uniqueLayers (l :: ls) = case findFirst (\x => x.schema == l.schema || x.name == l.name) ls of
  Found x => bad x.at "a distinct layer and PostgreSQL schema"
  Missing => uniqueLayers ls

readRelation : List V1Layer -> JsonPath -> Json -> Reading V1Relation
readRelation layers p (JObject [("columns", cs), ("relation", r), ("schema", s), ("table", t)]) = do
  columns <- readEach (p ++ [AtKey "columns"]) readColumn cs
  rel <- readName (p ++ [AtKey "relation"]) r
  schema <- readCatalog (p ++ [AtKey "schema"]) s
  table <- readCatalog (p ++ [AtKey "table"]) t
  let placement = case findFirst (\l => l.schema == schema) layers of
        Found l => InLayer l.name
        Missing => InInternals
  Right (MkV1Relation p placement rel (MkQualCatalog schema table) columns)
readRelation _ p _ = bad p "{columns, relation, schema, table}"

readRename : JsonPath -> Json -> Reading Rename
readRename p (JObject [("from", f), ("to", t)]) = do
  from <- readName (p ++ [AtKey "from"]) f
  to <- readName (p ++ [AtKey "to"]) t
  Right (MkRename p from to)
readRename p _ = bad p "{from, to}"

readSlot : JsonPath -> Json -> Reading V1Slot
readSlot p (JObject [("handle", h), ("kind", JString "live")]) = map V1Live (readName (p ++ [AtKey "handle"]) h)
readSlot p (JObject [("handle", h), ("kind", JString "retired")]) = map V1Retired (readName (p ++ [AtKey "handle"]) h)
readSlot p _ = bad p "{handle, kind: live or retired}"

readRoster : JsonPath -> Json -> Reading V1Roster
readRoster p (JObject [("name", n), ("slots", ss)]) =
  [| MkV1Roster (readName (p ++ [AtKey "name"]) n) (readEach (p ++ [AtKey "slots"]) readSlot ss) |]
readRoster p _ = bad p "{name, slots}"

||| The request's `source`, its paths from the source's root: `{format, layers, logins, relations, renames, rosters}`;
||| a login is a `{from, to}` pair: the v1 login role `from` that the installation's login role `to` replaces.
export
readSource : Json -> Either SourceUnreadable SourceRead
readSource (JObject [("format", f), ("layers", ls), ("logins", gs), ("relations", rs), ("renames", ns), ("rosters", os)]) = do
  layers <- readEach [AtKey "layers"] readLayer ls
  uniqueLayers layers
  [| MkSourceRead (pure (readFormat f)) (pure layers) (readEach [AtKey "logins"] readRename gs) (readEach [AtKey "relations"] (readRelation layers) rs)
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
  NextBase : (base : Name) -> NextStored

nextBaseOf : NextStored -> Name
nextBaseOf (NextEnum _) = MkName "int2" Refl
nextBaseOf (NextBase b) = b

||| A Next base relation the snapshot installs as a table: its name, its table, its columns and its key's columns (every Next relation has one, so each side of a crossing is a set: the
||| verification joins the two on it).
public export
record NextRelation where
  constructor MkNextRelation
  name : QualName
  table : QualCatalog
  columns : NonEmpty StoredColumn
  key : NonEmpty CatalogName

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

layerNames : SemanticDesc -> List Name
layerNames d = map (\s => s.name) (neToList (layerList d))

isBaseDef : DefinitionDesc -> Bool
isBaseDef (DefinitionBase _ _ _) = True
isBaseDef _ = False

||| The description's relations as (layer, relation, base?).
relationsOf : SemanticDesc -> List (Name, Name, Bool)
relationsOf d = concatMap (\s => map (\r => (s.name, r.name, isBaseDef r.definition)) s.relations) (neToList (layerList d))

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
  Missing => NextBase (textName (lookupOr c.type (domainBase os c.type)))

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
-- Every pair's two columns found, or Missing.
allFound : List (Lookup CatalogName, Lookup CatalogName) -> Lookup (List (CatalogName, CatalogName))
allFound [] = Found []
allFound ((Found a, Found b) :: rest) = mapLookup ((a, b) ::) (allFound rest)
allFound _ = Missing

=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
keyIn : QualCatalog -> List (QualCatalog, NonEmpty CatalogName) -> Lookup (NonEmpty CatalogName)
keyIn q ks = case findFirst (\(t, _) => t == q) ks of
  Found (_, k) => Found k
  Missing => Missing

||| The snapshot's base relations that are tables, each found by its table (so a base relation is carried only through
||| the table the snapshot installs for it), with the content-named stored tables (stored derived relations) apart.
nextRelationsOf : Snapshot -> List (QualCatalog, NonEmpty CatalogName) -> List NextRelation
nextRelationsOf s keys = concatMap one (snapshotObjects s)
  where
    bases : List (Name, Name, Bool)
    bases = relationsOf (snapshotDesc s)
    one : StoredObject -> List NextRelation
    one (MkStoredObject (TypeRelKey q) KTable _ _ _ (TableParts _ cols _ _ _) _ AuthorNamed _) =
      let l = catalogText q.schema
          r = catalogText q.name in
      -- Its key is the checked installation's (CarryFacts.keys): every base relation's table has one, so the
      -- relations it keeps are exactly the base relations' tables.
      if Prelude.any (\(l', r', b) => b && l'.text == l && r'.text == r) bases
        then (case keyIn q keys of
                Found k => [MkNextRelation (MkQualName (MkSchemaName l) r) q cols k]
                Missing => [])
        else []
    one _ = []

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| The stored derived relations' tables (content-named `d_…` of the internals schema): the crossing does not fill them.
storedDerived : Snapshot -> List QualCatalog
storedDerived s = concatMap one (snapshotObjects s)
  where
    one : StoredObject -> List QualCatalog
    one (MkStoredObject (TypeRelKey q) KTable _ _ _ _ _ ContentNamed _) =
      if isPrefixOf (contentPrefix StoredTable ++ "_") (catalogText q.name) then [q] else []
    one _ = []

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- The moves ----------------------------------------------------------------------------------------------------------

||| What a generated column's fill is: the snapshot's generation expression.
public export
data IsGenerated : StoredFill -> Type where
  ItIsGenerated : IsGenerated (FillGenerated e)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
||| How an owner's accumulated column is folded from its members: one each (a count), or the sum or greatest of a
||| member column (its v1 column).
public export
data AccFold = FoldCount | FoldSum CatalogName | FoldMax CatalogName

||| An owner's accumulated column, as the crossing fills it: the family's monoid folded over the member's v1 rows the
||| owner's key pairs with (each pair a member column and the owner column it lands on, both v1's), the monoid's
||| identity where it has none; the member's v1 table Missing where Next's member relation has no v1 source (every
||| owner then holds the identity). Read at the column's base type by the verification.
public export
record Accumulating where
  constructor MkAccumulating
  owner : QualCatalog
  member : Lookup QualCatalog
  on : List (CatalogName, CatalogName)
  fold : AccFold
  identity : Integer
  base : Name

=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| How one Next column is filled from its v1 column, indexed by the Next column: copied at the same base type, recoded
||| from v1's codes to Next's by each live handle (the list maps each v1 code to its Next code), or recomputed by Next's
||| generation expression (and then held equal to v1's). A column the database clock fills has no move: it is refused.
public export
data Move : StoredColumn -> Type where
  Copied : (from : V1Column) -> (0 supplied : c.fill = FillSupplied) -> Move c
  Recoded : (from : V1Column) -> (codes : List (Nat, Nat)) -> (0 supplied : c.fill = FillSupplied) -> Move c
  Recomputed : (from : V1Column) -> (0 generated : IsGenerated c.fill) -> Move c
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
  ||| An accumulator no v1 column holds: folded from the carried members (the family's facts, from the checked
  ||| installation), so the laws stating it hold at the crossing's commit.
  Accumulated : (acc : Accumulating) -> (0 supplied : c.fill = FillSupplied) -> Move c
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

moveFrom : Move c -> V1Column
moveFrom (Copied v _) = v
moveFrom (Recoded v _ _) = v
moveFrom (Recomputed v _) = v
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| A carried relation: its Next relation, its one v1 source and a move for each of its columns, in the table's order.
public export
record Carry where
  constructor MkCarry
  next : NextRelation
  source : V1Relation
  moves : All Move (neToList next.columns)

||| One relation stamping on its own clock (Check.Schema.Stamp's OwnClock): its table, the columns holding the clock's
||| key (in the head's order) and its stamped column. A stamp copied from a parent (Reference) follows the parent's head.
public export
record StampFrom where
  constructor MkStampFrom
  table : QualCatalog
  keys : NonEmpty CatalogName
  stamp : CatalogName

||| A clock's head table (Ddl.Objects.clockObjects: the key, the last stamp taken there and the transaction that took
||| it), seeded from the carried rows so every later stamp at a key lands after every carried one (the stamp function
||| takes greatest(now, head + 1)).
public export
record HeadSeed where
  constructor MkHeadSeed
  head : QualCatalog
  keys : NonEmpty CatalogName
  sources : List StampFrom

||| A write-once lock group's founding table (Ddl.Objects.foundingObjects: one row per key, the transaction that founded
||| it), seeded with every key its carried members hold, founded by the crossing's own transaction, so no later
||| transaction can found a carried unit again and append to it.
public export
record FoundSeed where
  constructor MkFoundSeed
  table : QualCatalog
  keys : NonEmpty CatalogName
  members : List (QualCatalog, NonEmpty CatalogName)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
||| An owner's accumulated column as the checked installation states it, every name Next's: the owner's table and
||| column, the member's table, the family's pairs (member column, owner column), the fold and its identity.
public export
record Accumulation where
  constructor MkAccumulation
  owner : QualCatalog
  column : CatalogName
  member : QualCatalog
  on : NonEmpty (CatalogName, CatalogName)
  fold : AccFold
  identity : Integer

=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| What the checked installation states that the snapshot's objects do not: the clocks' heads and the founding tables
||| the carried rows bind, and each base relation's table with its key's columns.
public export
record CarryFacts where
  constructor MkCarryFacts
  heads : List HeadSeed
  foundings : List FoundSeed
  keys : List (QualCatalog, NonEmpty CatalogName)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
  ||| Each owner's accumulated column (a sequence's count, a fold's end), with its member's table, the pairs of its
  ||| family (member column, owner column) and its monoid, all Next's.
  accumulations : List Accumulation
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| The carried tables' secondary indexes and every foreign key that holds or names one of them, as the snapshot
||| installs them: the crossing drops them before its copy and makes them again after it, each from its own stored
||| statements, so the rows land in tables that maintain nothing but their keys, each index is built once by one sort,
||| and each foreign key is checked once by one validating pass; the catalogue it leaves is the install's.
public export
record Rebuilt where
  constructor MkRebuilt
  indexes : List StoredObject
  foreignKeys : List StoredObject
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
  ||| Every stored derived relation's table, filled by its own definition (its snapshot's fill, the statement the
  ||| install ran over empty relations), in the snapshot's order, a table after every one it reads.
  fills : List StoredObject
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

||| A drafted crossing: the carries (in any order: no foreign key stands during the copy), and the v1
||| relations that must be empty (Next holds no relation for them), and the v1 logins the installation's logins replace.
public export
record Crossing where
  constructor MkCrossing
  layout : V1Layout
  carries : List Carry
  empty : List V1Relation
  ||| Each declared replacement: the v1 login, and the installation's login (held in its contract) that replaces it.
  logins : List Rename
  ||| The clocks' heads and the write-once groups' founding tables the carried rows bind.
  heads : List HeadSeed
  foundings : List FoundSeed
  rebuilt : Rebuilt
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
  ||| Every law no FOREIGN KEY checks (Lower.LawCheck) whose child or parent is a carried table: the copy wrote rows
  ||| no program's probe saw, so the verification holds each law over them.
  laws : List LawCheck
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- Deciding -----------------------------------------------------------------------------------------------------------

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

||| A shared layer name is harmless. A shared physical schema would let the two owners alter each other's data.
||| Check view-only layers and the internal schemas present only on stored tables as well.
export
namespaceConflicts : List CatalogName -> SourceRead -> List Refusal
namespaceConflicts targets src = concatMap overlap (nub targets)
  where
    overlap : CatalogName -> List Refusal
    overlap n =
      let refuseAt = \p => [cross (p ++ [AtKey "schema"]) (CrossSchemaOverlap (textName (catalogText n)))] in
      case findFirst (\l => l.schema == n) src.layers of
        Found l => refuseAt l.at
        Missing => case findFirst (\v => v.table.schema == n) src.relations of
          Found v => refuseAt v.at
          Missing => []

renamed : List Rename -> Name -> Name
renamed rs l = case findFirst (\r => r.from == l) rs of
  Found r => r.to
  Missing => l

recodes : Name -> V1Roster -> EnumCodes -> CrossDecided (List (Nat, Nat))
recodes enum r e = map concat (allOf (go 0 r.slots))
  where
    go : Nat -> List V1Slot -> List (CrossDecided (List (Nat, Nat)))
    go _ [] = []
    go i (V1Retired _ :: rest) = go (S i) rest
    go i (V1Live h :: rest) = (case codeOf e h.text of
      Found n => Right [(i, n)]
      Missing => Left [cross [AtKey "rosters"] (CrossHandleUnheld enum h)]) :: go (S i) rest

v1Text : V1Stored -> Name
v1Text (V1Base b) = b
v1Text (V1Domain d b) = textName (sqlQual d ++ " over " ++ b.text)

-- A column stored at another type in v1 than in Next.
differs : NextRelation -> V1Relation -> StoredColumn -> V1Column -> Name -> Refusal
differs nr vr c v n = cross vr.at (CrossTypeDiffers nr.name (textName (catalogText c.name)) (v1Text v.stored) n)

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
    NextEnum e => case (v.stored, findFirst (\r => r.name.text == e.name.name) rosters) of
      (V1Domain d b, Found r) =>
        if b.text == "int2" && catalogText d.name == v1Spelled e.name.name
          then map (\cs => Recoded v cs fill) (recodes r.name r e)
          else Left [differs nr vr c v (textName (enumSpelled e))]
      _ => Left [differs nr vr c v (textName (enumSpelled e))]

-- The moves of every column, in the table's order.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
-- A column no v1 column holds: an accumulator the family folds from its members, a supplied column, or none.
accumulatedMove : (c : StoredColumn) -> Lookup Accumulating -> Lookup (Move c)
accumulatedMove c Missing = Missing
accumulatedMove c (Found a) with (c.fill) proof fill
  _ | FillSupplied = Found (Accumulated a fill)
  _ | _ = Missing

movesOf : List V1Roster -> NextRelation -> V1Relation -> List StoredObject -> Codebook -> (StoredColumn -> Lookup Accumulating)
       -> (cs : List StoredColumn) -> CrossDecided (All Move cs)
movesOf _ _ _ _ _ _ [] = Right []
movesOf rosters nr vr os cb acc (c :: cs) =
  case (findFirst (\v => catalogText v.column == v1Spelled (catalogText c.name)) vr.columns) of
    Missing => case (accumulatedMove c (acc c), movesOf rosters nr vr os cb acc cs) of
      (Found m, Right ms) => Right (m :: ms)
      (Found _, Left b) => Left b
      (Missing, _) => Left [cross vr.at (CrossColumnsDiffer nr.name [] [textName (v1Spelled (catalogText c.name))])]
    Found v => case (moveOf rosters nr vr os cb c v, movesOf rosters nr vr os cb acc cs) of
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
movesOf : List V1Roster -> NextRelation -> V1Relation -> List StoredObject -> Codebook -> (cs : List StoredColumn)
       -> CrossDecided (All Move cs)
movesOf _ _ _ _ _ [] = Right []
movesOf rosters nr vr os cb (c :: cs) =
  case (findFirst (\v => catalogText v.column == v1Spelled (catalogText c.name)) vr.columns) of
    Missing => Left [cross vr.at (CrossColumnsDiffer nr.name [] [textName (v1Spelled (catalogText c.name))])]
    Found v => case (moveOf rosters nr vr os cb c v, movesOf rosters nr vr os cb cs) of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      (Right m, Right ms) => Right (m :: ms)
      (Left a, Left b) => Left (a ++ b)
      (Left a, Right _) => Left a
      (Right _, Left b) => Left b

||| The columns check: v1's columns are exactly the Next attributes as v1 spells them.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
plain : V1Generation -> Bool
plain V1Plain = True
plain V1Generated = False

export
columnsCheck : NextRelation -> V1Relation -> (StoredColumn -> Lookup Accumulating) -> CrossDecided ()
columnsCheck nr vr acc =
  -- an accumulator no v1 column holds is filled from its members (accumulatedMove), never asked of v1
  let wanted = map (\c => v1Spelled (catalogText c.name)) (filter (\c => isMissing (acc c)) (neToList nr.columns))
      held = map (\v => catalogText v.column) vr.columns
      -- a v1 column Next does not declare refuses the crossing, but one v1's catalogue generates (its data the row's
      -- other columns determine: C4's `__pred_…`, `__floor_…`, `__identifier_…`), which is neither carried nor compared
      v1Only = map (\v => catalogText v.column) (filter (\v => plain v.generation && not (elem (catalogText v.column) wanted)) vr.columns)
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
columnsCheck : NextRelation -> V1Relation -> CrossDecided ()
columnsCheck nr vr =
  let wanted = map (\c => v1Spelled (catalogText c.name)) (neToList nr.columns)
      held = map (\v => catalogText v.column) vr.columns
      v1Only = filter (\h => not (elem h wanted)) held
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      nextOnly = filter (\w => not (elem w held)) wanted in
  case (v1Only, nextOnly) of
    ([], []) => Right ()
    _ => Left [cross vr.at (CrossColumnsDiffer nr.name (map textName v1Only) (map textName nextOnly))]

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
carryOf : List V1Roster -> List StoredObject -> Codebook -> (StoredColumn -> Lookup Accumulating) -> NextRelation -> V1Relation
       -> CrossDecided Carry
carryOf rosters os cb acc nr vr = case columnsCheck nr vr acc of
  Left rs => Left rs
  Right () => case movesOf rosters nr vr os cb acc (neToList nr.columns) of
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
carryOf : List V1Roster -> List StoredObject -> Codebook -> NextRelation -> V1Relation -> CrossDecided Carry
carryOf rosters os cb nr vr = case columnsCheck nr vr of
  Left rs => Left rs
  Right () => case movesOf rosters nr vr os cb (neToList nr.columns) of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    Right ms => Right (MkCarry nr vr ms)
    Left rs => Left rs

-- The clocks and founding tables the carried rows bind ----------------------------------------------------------------

columnIn : (cs : CheckedSchema) -> {0 r : Decl (envOf cs) KRelation} -> Column cs r -> CatalogName
columnIn cs c = catalogName (spell (UserColumn (columnName cs c)))

tableOf : (cs : CheckedSchema) -> Decl (envOf cs) KRelation -> Lookup QualCatalog
tableOf cs r =
  let q = declName (envOf cs) r in
  case (readCatalogName (schemaText q.schema), readCatalogName q.name) of
    (Found s, Found n) => Found (MkQualCatalog s n)
    _ => Missing

ownClock : StampSource s r c clk key -> Bool
ownClock (OwnClock _) = True
ownClock (Reference _ _ _ _) = False

||| Every clock's head seed and every write-once group's founding seed of the checked installation `root`, named as its
||| lowering names them (Ddl.Objects), or the stamped relation whose table it cannot name (a refusal: its clock).
export
seedsOf : RootName -> (cs : CheckedSchema) -> CheckedStamps cs -> CrossDecided CarryFacts
seedsOf root cs stamps = case (allOf (map head (clockHeads stamps)), allOf (map founding (writeOnceGroups cs))) of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
  (Right hs, Right fs) => Right (MkCarryFacts (concat hs) (concat fs) keys accumulations)
=======
  (Right hs, Right fs) => Right (MkCarryFacts (concat hs) (concat fs) keys)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  (Right hs, Right fs) => Right (MkCarryFacts (concat hs) (concat fs) keys)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  (Left a, Left b) => Left (a ++ b)
  (Left a, _) => Left a
  (_, Left b) => Left b
  where
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
    familyOn : ResolvedInclusion cs -> NonEmpty (CatalogName, CatalogName)
    familyOn i = neMap (\pr => (columnIn cs pr.childColumn, columnIn cs pr.parentColumn)) (nativePairs i)
    owned : (o : Decl (envOf cs) KRelation) -> Decl (envOf cs) KRelation -> ResolvedInclusion cs -> Column cs o -> AccFold
         -> Integer -> List Accumulation
    owned o m inc col f z = case (tableOf cs o, tableOf cs m) of
      (Found ot, Found mt) => [MkAccumulation ot (columnIn cs col) mt (familyOn inc) f z]
      _ => []
    foldOf : CheckedFold cs -> AccFold
    foldOf (MkCheckedFold _ _ _ MonoidCount _ _ _ _ _) = FoldCount
    foldOf (MkCheckedFold _ _ _ MonoidSum _ _ (StepOf _ c) _ _) = FoldSum (columnIn cs c)
    foldOf (MkCheckedFold _ _ _ MonoidMax _ _ (StepOf _ c) _ _) = FoldMax (columnIn cs c)
    accumulations : List Accumulation
    accumulations =
      concatMap (\q => owned q.owner q.member q.inclusion q.count FoldCount 0) (checkedSequences cs)
      ++ concatMap (\f => case findFirst (\q => nativePath q.inclusion == f.family) (checkedSequences cs) of
                             Found q => owned f.owner f.member q.inclusion f.end (foldOf f) (identity f.admits)
                             Missing => []) (checkedFolds cs)
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    keys : List (QualCatalog, NonEmpty CatalogName)
    keys = concatMap (\r => case tableOf cs r of
                               Found t => [(t, neMap (columnIn cs) (primaryKey cs r))]
                               Missing => []) (declarations (envOf cs) KRelation)
    unnamed : Decl (envOf cs) KRelation -> Refusal
    unnamed r = let q = declName (envOf cs) r in cross [] (CrossNotCarried q (ClockFilled (textName q.name)))
    stampFrom : Stamped cs -> CrossDecided (List StampFrom)
    stampFrom st = if not (ownClock (stampSource st)) then Right [] else
      case tableOf cs (stampRelation st) of
        Found t => Right [MkStampFrom t (neMap (columnIn cs) (stampKey st)) (columnIn cs (stampColumn st))]
        Missing => Left [unnamed (stampRelation st)]
    head : (clk : Clock cs ** ClockHead cs clk) -> CrossDecided (List HeadSeed)
    head (clk ** _) = case clockKeyOf (clockNameOf clk) of
      Missing => Right []
      Found k =>
        let mine = filter (\st => clockKeyOf (clockNameOf (stampClock st)) == Found k) (stampedColumns stamps) in
        case mine of
          [] => Right []
          (st :: _) => map (\ss => [MkHeadSeed (catalogQual (spellIn (InternalsSchema root) (ClockHead k)))
                                                (neMap (columnIn cs) (stampKey st)) (concat ss)])
                           (allOf (map stampFrom mine))
    founding : Decl (envOf cs) KLockGroup -> CrossDecided (List FoundSeed)
    founding g = case (foundingNames cs g, writeOnceMembers cs g) of
      (Found (l, n), ms@((_ ** lead) :: _)) =>
        map (\mems => [MkFoundSeed (catalogQual (spellIn (InternalsSchema root) (Founding l n))) (neMap (columnIn cs) lead) (concat mems)])
            (allOf (map (\(r ** ld) => case tableOf cs r of
                                         Found t => Right [(t, neMap (columnIn cs) ld)]
                                         Missing => Left [unnamed r]) ms))
      _ => Right []

||| The crossing of the source into the installation the snapshot holds, or every refusal.
export
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
crossingOf : Snapshot -> CarryFacts -> List LawCheck -> SourceRead -> CrossDecided Crossing
crossingOf s facts laws src = case src.format of
  FormatUndeclared => Left [cross [AtKey "format"] CrossSourceUndeclared]
  FormatOf layout =>
    case (namespaceConflicts schemas src ++ renameFaults ++ twice ++ loginFaults, allOf (map carriedOf next)) of
      ([], Right cs) => map (\o => MkCrossing layout o (filter mustBeEmpty src.relations) src.logins facts.heads facts.foundings (bulkOf o) (touching o)) (Right (concat cs))
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
crossingOf : Snapshot -> CarryFacts -> SourceRead -> CrossDecided Crossing
crossingOf s facts src = case src.format of
  FormatUndeclared => Left [cross [AtKey "format"] CrossSourceUndeclared]
  FormatOf layout =>
    case (namespaceConflicts schemas src ++ renameFaults ++ derivedFaults ++ twice ++ loginFaults, allOf (map carriedOf next)) of
      ([], Right cs) => map (\o => MkCrossing layout o (filter mustBeEmpty src.relations) src.logins facts.heads facts.foundings (bulkOf o)) (Right (concat cs))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      (rs, Left more) => Left (rs ++ more)
      (rs, Right _) => Left rs
  where
    schemas : List CatalogName
    -- The database-wide extension schema is installed outside the per-root snapshot.
    schemas = catalogName (spell (Fixed ExtensionsSchema)) ::
              mapMaybe (\o => case o.key of { SchemaKey n => Just n; _ => Nothing }) (snapshotObjects s)
    next : List NextRelation
    next = nextRelationsOf s facts.keys
    onAny : List QualCatalog -> ObjKey -> Bool
    onAny ts (TypeRelKey q) = elem q ts
    onAny _ _ = False
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
    touching : List Carry -> List LawCheck
    touching cs = let ts = map (\c => c.next.table) cs in
      filter (\l => elem (catalogQual l.child) ts || elem (catalogQual l.parent) ts) laws
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    bulkOf : List Carry -> Rebuilt
    bulkOf cs =
      let ts = map (\c => c.next.table) cs
          index : StoredObject -> Bool
          index (MkStoredObject _ KIndex _ _ _ _ (OwnedBy _ owner) _ _) = onAny ts owner
          index _ = False
          foreignKey : StoredObject -> Bool
          foreignKey (MkStoredObject _ KForeignKey deps _ _ _ (OwnedBy _ owner) _ _) = onAny ts owner || any (onAny ts) deps
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
          foreignKey _ = False
          filled : StoredObject -> Bool
          filled (MkStoredObject _ KTable _ _ _ (TableParts _ _ _ _ (TableFilled _)) _ _ _) = True
          filled _ = False in
      MkRebuilt (filter index (snapshotObjects s)) (filter foreignKey (snapshotObjects s)) (filter filled (snapshotObjects s))
=======
          foreignKey _ = False in
      MkRebuilt (filter index (snapshotObjects s)) (filter foreignKey (snapshotObjects s))
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
          foreignKey _ = False in
      MkRebuilt (filter index (snapshotObjects s)) (filter foreignKey (snapshotObjects s))
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    relations : List (Name, Name, Bool)
    relations = relationsOf (snapshotDesc s)
    -- The Next relation a v1 relation of a layer lands on (its layer renamed); one of the internals lands on none.
    target : V1Relation -> Lookup (Name, Name)
    target v = case v.placement of
      InLayer l => Found (renamed src.renames l, v.relation)
      InInternals => Missing
    named : NextRelation -> (Name, Name)
    named n = (textName n.name.schema.schemaText, textName n.name.name)
    sourcesOf : NextRelation -> List V1Relation
    sourcesOf n = filter (\v => target v == Found (named n)) src.relations
    renameFaults : List Refusal
    renameFaults =
      concatMap (\r => (if any (\l => r.from == l.name) src.layers then [] else [cross r.at (CrossRenameUnheld r.from)])
                       ++ (if elem r.to (layerNames (snapshotDesc s)) then [] else [cross r.at (CrossRenameUnheld r.to)]))
                src.renames
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    derivedFaults : List Refusal
    derivedFaults =
      map (\q => cross [] (CrossNotCarried (MkQualName (MkSchemaName (catalogText q.schema)) (catalogText q.name)) StoredDerived))
          (storedDerived s)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    -- A replacement login must belong to the contract that survives this crossing.
    contractLogins : List CatalogName
    contractLogins = map (.login) (forget (contractMembers (snapshotCurrent s)))
    loginFaults : List Refusal
    loginFaults = concatMap (\g => if any (\l => catalogText l == g.to.text) contractLogins then [] else [cross g.at (CrossLoginUnheld g.to)]) src.logins
    twice : List Refusal
    twice = concatMap (\n => case sourcesOf n of { (_ :: v :: _) => [cross v.at (CrossSourceTwice n.name)]; _ => [] }) next
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
    -- A v1 relation's column of a Next column, by v1's spelling of its name.
    v1ColumnOf : V1Relation -> CatalogName -> Lookup CatalogName
    v1ColumnOf v n = case findFirst (\c => catalogText c.column == v1Spelled (catalogText n)) v.columns of
      Found c => Found c.column
      Missing => Missing
    -- An owner column's accumulation, read against the owner's and its member's v1 sources: Missing where the column is
    -- no accumulator, or a pair's column has no v1 column (then the column is refused as one v1 does not hold).
    accumulating : NextRelation -> V1Relation -> StoredColumn -> Lookup Accumulating
    accumulating n v c = case findFirst (\a => a.owner == n.table && a.column == c.name) facts.accumulations of
      Missing => Missing
      Found a =>
        let members = case findFirst (\m => m.table == a.member) next of
              Found mr => sourcesOf mr
              Missing => []
            base = nextBaseOf (nextStoredOf (snapshotCodebook s) (snapshotObjects s) c) in
        case members of
          [mv] =>
            let pairs = map (\(mc, oc) => (v1ColumnOf mv mc, v1ColumnOf v oc)) (neToList a.on)
                fold = case a.fold of { FoldCount => Found FoldCount; FoldSum x => mapLookup FoldSum (v1ColumnOf mv x); FoldMax x => mapLookup FoldMax (v1ColumnOf mv x) } in
            case (allFound pairs, fold) of
              (Found ps, Found f) => Found (MkAccumulating v.table (Found mv.table) ps f a.identity base)
              _ => Missing
          _ => Found (MkAccumulating v.table Missing [] FoldCount a.identity base)
    carriedOf : NextRelation -> CrossDecided (List Carry)
    carriedOf n = case sourcesOf n of
      [v] => map (\c => [c]) (carryOf src.rosters (snapshotObjects s) (snapshotCodebook s) (accumulating n v) n v)
=======
    carriedOf : NextRelation -> CrossDecided (List Carry)
    carriedOf n = case sourcesOf n of
      [v] => map (\c => [c]) (carryOf src.rosters (snapshotObjects s) (snapshotCodebook s) n v)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    carriedOf : NextRelation -> CrossDecided (List Carry)
    carriedOf n = case sourcesOf n of
      [v] => map (\c => [c]) (carryOf src.rosters (snapshotObjects s) (snapshotCodebook s) n v)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      _ => Right []
    -- A v1 relation Next computes (a derived or imported relation of its description): its rows are Next's to derive.
    computed : V1Relation -> Bool
    computed v = case target v of
      Found t => any (\(l, r, b) => not b && (l, r) == t) relations
      Missing => any (\(_, r, b) => not b && r == v.relation) relations
    -- What is neither carried into a Next table nor computed by Next must hold no row.
    mustBeEmpty : V1Relation -> Bool
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
    -- A v1 stored derived relation (its internals) never: its rows are a function of v1's base rows, which are carried,
    -- and Next derives what it declares from them; none of them is data the crossing could lose.
    mustBeEmpty v = case v.placement of
      InInternals => False
      InLayer _ => not (computed v) && not (any (\n => Found (named n) == target v) next)
=======
    mustBeEmpty v = not (computed v) && not (any (\n => Found (named n) == target v) next)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    mustBeEmpty v = not (computed v) && not (any (\n => Found (named n) == target v) next)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- The folder's statements --------------------------------------------------------------------------------------------

v1Col : V1Column -> String
v1Col v = sqlName v.column

||| A recoded column read at Next's codes: each v1 code mapped to its Next code, the identity where they agree.
recodeExpr : V1Column -> List (Nat, Nat) -> String
recodeExpr v cs =
  if all (\(a, b) => a == b) cs then v1Col v ++ "::int2"
    else "(CASE " ++ v1Col v ++ "::int2 " ++ concatMap (\(a, b) => "WHEN " ++ show a ++ " THEN " ++ show b ++ " ") cs ++ "END)::int2"

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
-- An accumulator's value for the v1 owner row the INSERT reads: the monoid over the member's v1 rows its key pairs
-- with (one index seek of the member's key per owner), the identity over none.
accumulatedExpr : Accumulating -> String
accumulatedExpr a = case (a.member, a.on) of
  (Found m, p :: ps) =>
    let agg = case a.fold of { FoldCount => "pg_catalog.count(*)"; FoldSum c => "pg_catalog.sum(m." ++ sqlName c ++ ")"; FoldMax c => "pg_catalog.max(m." ++ sqlName c ++ ")" }
        eq = \(mc, oc) => "m." ++ sqlName mc ++ " = " ++ sqlQual a.owner ++ "." ++ sqlName oc in
    "coalesce((SELECT " ++ agg ++ " FROM " ++ sqlQual m ++ " AS m WHERE " ++ joinBy " AND " (map eq (p :: ps)) ++ "), " ++ show a.identity ++ ")"
  _ => show a.identity

=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- Each move's INSERT column and the v1 expression it is filled by (a recomputed column is filled by Next).
inserted : (cs : List StoredColumn) -> All Move cs -> List (CatalogName, String)
inserted [] [] = []
inserted (c :: cs) (Copied v _ :: ms) = (c.name, v1Col v ++ "::" ++ c.type) :: inserted cs ms
inserted (c :: cs) (Recoded v codes _ :: ms) = (c.name, recodeExpr v codes ++ "::" ++ c.type) :: inserted cs ms
inserted (c :: cs) (Recomputed _ _ :: ms) = inserted cs ms
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
inserted (c :: cs) (Accumulated a _ :: ms) = (c.name, accumulatedExpr a ++ "::" ++ c.type) :: inserted cs ms
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- Each move's compared pair: the Next column and the v1 column, each read at v1's type (a recoded one at Next's codes),
-- so a value no cast carries back unchanged differs.
compared : (cs : List StoredColumn) -> All Move cs -> List (String, String)
compared [] [] = []
compared (c :: cs) (Recoded v codes _ :: ms) = (sqlName c.name ++ "::int2", recodeExpr v codes) :: compared cs ms
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
compared (c :: cs) (Accumulated a _ :: ms) = (sqlName c.name ++ "::" ++ a.base.text, accumulatedExpr a ++ "::" ++ a.base.text) :: compared cs ms
compared (c :: cs) (Copied v _ :: ms) = let base = (v1BaseOf v.stored).text in (sqlName c.name ++ "::" ++ base, v1Col v ++ "::" ++ base) :: compared cs ms
compared (c :: cs) (Recomputed v _ :: ms) = let base = (v1BaseOf v.stored).text in (sqlName c.name ++ "::" ++ base, v1Col v ++ "::" ++ base) :: compared cs ms
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
compared (c :: cs) (m :: ms) =
  let v = moveFrom m
      base = (v1BaseOf v.stored).text in
  (sqlName c.name ++ "::" ++ base, v1Col v ++ "::" ++ base) :: compared cs ms
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

commas : List String -> String
commas = joinBy ", "

insertOf : Carry -> List String
insertOf c = case inserted (neToList c.next.columns) c.moves of
  [] => []
  ps => ["INSERT INTO " ++ sqlQual c.next.table ++ " (" ++ commas (map (sqlName . fst) ps) ++ ") SELECT " ++ commas (map snd ps)
         ++ " FROM " ++ sqlQual c.source.table ++ ";"]

raise : String -> String
raise m = "RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = " ++ sqlLiteral m ++ ";"

guardEmpty : V1Relation -> String
guardEmpty v =
  "  IF EXISTS (SELECT FROM " ++ sqlQual v.table ++ ") THEN "
  ++ raise ("grizzle crossing: v1's " ++ (placementName v.placement).text ++ "." ++ v.relation.text ++ " (" ++ sqlQual v.table
            ++ ") holds rows, and the Next installation holds no relation for them: migrate them at v1, or declare the relation in Next, first")
  ++ " END IF;"

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
guardFresh : Carry -> String
guardFresh c =
  "  IF EXISTS (SELECT FROM " ++ sqlQual c.next.table ++ ") THEN "
  ++ raise ("grizzle crossing: Next's " ++ c.next.name.schema.schemaText ++ "." ++ c.next.name.name ++ " already holds rows: the crossing fills a fresh installation once")
  ++ " END IF;"

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- Each side of a carried relation is a set (its key is Next's key, and a v1 row twice under it would have failed the
-- copy), so the two hold the same rows exactly when the FULL JOIN on the key leaves no row unmatched and every matched
-- pair agrees on every column, each read at v1's type: a lost, invented or changed row shows as an unmatched key or a
-- differing pair. The join reads each side once (merged along both key indexes, or hashed): no sort of the rows, and
-- no hash of its own. Only a relation that differs is read again, by EXCEPT ALL both ways, to name its rows.
verifyOf : Carry -> String
verifyOf c =
  let ps = compared (neToList c.next.columns) c.moves
      cols = map (\i => "c" ++ show i) [1 .. length ps]
      at = \k => case findFirst (\(_, col) => col.name == k) (zip [1 .. length ps] (neToList c.next.columns)) of
                   Found (i, _) => "c" ++ show i
                   Missing => "c0"
      MkNonEmpty firstKey restKeys = neMap at c.next.key
      keyed = firstKey :: restKeys
      nextSide = "SELECT " ++ commas (map fst ps) ++ " FROM " ++ sqlQual c.next.table
      v1Side = "SELECT " ++ commas (map snd ps) ++ " FROM " ++ sqlQual c.source.table
      on = joinBy " AND " (map (\k => "n." ++ k ++ " = v." ++ k) keyed)
      row = \side => "(" ++ commas (map (\x => side ++ "." ++ x) cols) ++ ")"
      what = "grizzle crossing: Next's " ++ c.next.name.schema.schemaText ++ "." ++ c.next.name.name ++ " does not hold exactly the rows of v1's "
             ++ (placementName c.source.placement).text ++ "." ++ c.source.relation.text ++ " (" ++ sqlQual c.source.table ++ ")" in
  "  IF EXISTS (SELECT FROM (" ++ nextSide ++ ") AS n(" ++ commas cols ++ ") FULL JOIN (" ++ v1Side ++ ") AS v(" ++ commas cols ++ ") ON "
  ++ on ++ " WHERE n." ++ firstKey ++ " IS NULL OR v." ++ firstKey ++ " IS NULL OR " ++ row "n" ++ " IS DISTINCT FROM " ++ row "v" ++ ") THEN "
  ++ "SELECT pg_catalog.string_agg(d, E'\\n') INTO differs FROM (SELECT 'only in Next: ' || r::text FROM ((" ++ nextSide ++ ") EXCEPT ALL (" ++ v1Side
  ++ ")) AS r UNION ALL SELECT 'only in v1: ' || r::text FROM ((" ++ v1Side ++ ") EXCEPT ALL (" ++ nextSide ++ ")) AS r LIMIT 20) AS ds(d); "
  ++ "RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = " ++ sqlLiteral (what ++ ", first differing rows:") ++ " || E'\\n' || differs;"
  ++ " END IF;"

-- What a block declares: nothing, or the verification's one variable (a differing relation's first rows, for its refusal).
data Declares = DeclaresNothing | DeclaresDiffers

block : Declares -> List String -> List String
block _ [] = []
block d ls = [case d of { DeclaresNothing => "DO $grizzle$ BEGIN"; DeclaresDiffers => "DO $grizzle$ DECLARE differs text; BEGIN" }] ++ ls ++ ["END $grizzle$;"]

layoutName : V1Layout -> Name
layoutName T1 = textName "T1, grizzle 2248ec04"
layoutName C4 = textName "C4, grizzle 644629db"

-- The v1 logins the installation's logins replace: none may WRITE a moved v1 table any more, so Next's writers are the
-- one writer from the commit on. A login writes a table through a write privilege (INSERT, UPDATE, DELETE, TRUNCATE)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
-- of any role it can act as (its own, an inherited one's, one it can SET ROLE to, transitively, or PUBLIC's), or by
-- EXECUTE, as any of those, on a VOLATILE SECURITY DEFINER function, not a trigger's, whose owner may write one (PostgreSQL refuses a write in a
=======
-- of its own, of a role it is a member of (inherited or by SET ROLE: pg_has_role MEMBER), or of PUBLIC, or by EXECUTE
-- on a VOLATILE SECURITY DEFINER function, not a trigger's, whose owner may write one (PostgreSQL refuses a write in a
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
-- of its own, of a role it is a member of (inherited or by SET ROLE: pg_has_role MEMBER), or of PUBLIC, or by EXECUTE
-- on a VOLATILE SECURITY DEFINER function, not a trigger's, whose owner may write one (PostgreSQL refuses a write in a
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- function that is not volatile, and a trigger function is never called), but the session functions the v1 format
-- itself grants every login, in a schema of v1's owner (sessionFunctions: none of them writes a carried table). While one can, the crossing is refused
-- with the REVOKE statements v1's owner runs to end ALL of that login's reach, read from the catalogue: each membership
-- through which it reaches a moved table, each moved table granted to it directly, each granted to PUBLIC. A login that
-- only reads (v1's reader and scan) keeps reading v1 through the copy and is revoked when the readers move. The
-- installer revokes nothing of v1's: it owns nothing outside its installation (the owner fence).

||| The v1 format's own session functions a reading login executes (its internals schema's): each sets its session's
||| claims, checks its snapshot, refuses, or takes its borrow's advisory locks, and none writes a table the crossing
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
||| carries (each format's seal_session writes only its sessions table). C4 keeps T1's, renamed by its 3_crossing.
sessionFunctions : V1Layout -> List Name
sessionFunctions T1 = map textName ["__claims", "__enter_claims", "__seal_session", "__snapshot_guard", "__refuse", "__borrow", "__borrow_escalating", "__borrow_counts"]
sessionFunctions C4 = map textName ["claims", "enter_claims", "seal_session", "snapshot_guard", "refuse", "borrow", "borrow_escalating", "borrow_counts"]
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| carries (each format's seal_session writes only its sessions table).
sessionFunctions : V1Layout -> List Name
sessionFunctions T1 = map textName ["__claims", "__enter_claims", "__seal_session", "__snapshot_guard", "__refuse", "__borrow", "__borrow_escalating", "__borrow_counts"]
sessionFunctions C4 = map textName ["claims", "enter_claims", "seal_session", "snapshot_guard"]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
accessEnded : Crossing -> Rename -> String
accessEnded x g =
  let l = sqlLiteral g.from.text
      self = "(SELECT oid FROM pg_catalog.pg_roles WHERE rolname = " ++ l ++ ")"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
      -- A privilege on the moved table held as `who`: a row privilege granted on the table or on any of its columns
      -- (has_any_column_privilege: a column-only INSERT or UPDATE writes), or one only a table holds (DELETE, TRUNCATE).
      reachHeld = \who => "(pg_catalog.has_any_column_privilege(" ++ who ++ ", moved.tbl, 'SELECT, INSERT, UPDATE') OR pg_catalog.has_table_privilege(" ++ who ++ ", moved.tbl, 'DELETE, TRUNCATE'))"
      writeHeld = \who => "(pg_catalog.has_any_column_privilege(" ++ who ++ ", moved.tbl, 'INSERT, UPDATE') OR pg_catalog.has_table_privilege(" ++ who ++ ", moved.tbl, 'DELETE, TRUNCATE'))"
      moved = "(VALUES " ++ commas (map (\c => "(" ++ sqlLiteral (sqlQual c.source.table) ++ "::pg_catalog.regclass)") x.carries)
              ++ ") AS moved(tbl)"
      -- The one set of roles a role can act as: those whose privileges it holds (pg_has_role USAGE, through INHERIT
      -- memberships) and those it can SET ROLE to (SET, through set_option memberships, transitively), itself among
      -- them. v1's logins are NOINHERIT and reach their groups by SET ROLE alone, so a check of the login's own
      -- privileges would see none of what it can do; every check below reads this set, and PUBLIC's grants with it
      -- (has_*_privilege counts PUBLIC for every role).
      actsAs = \who => "SELECT r.oid FROM pg_catalog.pg_roles r WHERE pg_catalog.pg_has_role(" ++ who ++ ", r.oid, 'USAGE') OR pg_catalog.pg_has_role(" ++ who ++ ", r.oid, 'SET')"
      sessions = "ARRAY[" ++ commas (map (\n => sqlLiteral n.text) (sessionFunctions x.layout)) ++ "]::text[]"
      -- what a role acting as `a.oid` can do to the moved table: the table privilege `priv`, or EXECUTE on a volatile
      -- definer function (no trigger's) whose owner may write it, but the format's session functions
      can = \held => "(" ++ held ++ " OR EXISTS (SELECT FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace ns ON ns.oid = p.pronamespace"
                     ++ " WHERE p.prosecdef AND p.provolatile = 'v' AND p.prorettype <> 'pg_catalog.trigger'::pg_catalog.regtype AND NOT (p.proname = ANY (" ++ sessions ++ ") AND ns.nspowner = (SELECT relowner FROM pg_catalog.pg_class WHERE oid = moved.tbl))"
                     ++ " AND pg_catalog.has_function_privilege(a.oid, p.oid, 'EXECUTE') AND " ++ writeHeld "p.proowner" ++ "))"
      actsTo = \held, who => "EXISTS (SELECT FROM (" ++ actsAs who ++ ") AS a(oid) WHERE " ++ can held ++ ")"
      memberships = "SELECT pg_catalog.format('REVOKE %I FROM %I;', g.rolname, " ++ l ++ ") FROM pg_catalog.pg_auth_members m JOIN pg_catalog.pg_roles g ON g.oid = m.roleid CROSS JOIN " ++ moved
                    ++ " WHERE m.member = " ++ self ++ " AND " ++ actsTo (reachHeld "a.oid") "g.oid"
      direct = "SELECT pg_catalog.format('REVOKE ALL ON TABLE %s FROM %I;', moved.tbl, " ++ l ++ ") FROM " ++ moved
               ++ " WHERE EXISTS (SELECT FROM pg_catalog.aclexplode(coalesce((SELECT relacl FROM pg_catalog.pg_class WHERE oid = moved.tbl), pg_catalog.acldefault('r', (SELECT relowner FROM pg_catalog.pg_class WHERE oid = moved.tbl)))) AS a WHERE a.grantee = " ++ self ++ ")"
               -- a column's own grant (revoking the table's privilege revokes the columns' too)
               ++ " OR EXISTS (SELECT FROM pg_catalog.pg_attribute att CROSS JOIN LATERAL pg_catalog.aclexplode(att.attacl) AS a WHERE att.attrelid = moved.tbl AND att.attacl IS NOT NULL AND a.grantee = " ++ self ++ ")"
      toPublic = "SELECT pg_catalog.format('REVOKE ALL ON TABLE %s FROM PUBLIC;', moved.tbl) FROM " ++ moved
               ++ " WHERE " ++ reachHeld "'public'"
      writing = "SELECT FROM " ++ moved ++ " WHERE " ++ actsTo (writeHeld "a.oid") l
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      dml = "'SELECT, INSERT, UPDATE, DELETE, TRUNCATE'"
      writes = "'INSERT, UPDATE, DELETE, TRUNCATE'"
      moved = "(VALUES " ++ commas (map (\c => "(" ++ sqlLiteral (sqlQual c.source.table) ++ "::pg_catalog.regclass)") x.carries)
              ++ ") AS moved(tbl)"
      holdsBy = \priv, who => "EXISTS (SELECT FROM pg_catalog.pg_roles r WHERE pg_catalog.pg_has_role(" ++ who ++ ", r.oid, 'MEMBER') AND pg_catalog.has_table_privilege(r.oid, moved.tbl, " ++ priv ++ "))"
      holds = holdsBy dml
      sessions = "ARRAY[" ++ commas (map (\n => sqlLiteral n.text) (sessionFunctions x.layout)) ++ "]::text[]"
      definers = "SELECT FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace ns ON ns.oid = p.pronamespace CROSS JOIN " ++ moved
                 ++ " WHERE p.prosecdef AND p.provolatile = 'v' AND p.prorettype <> 'pg_catalog.trigger'::pg_catalog.regtype AND NOT (p.proname = ANY (" ++ sessions ++ ") AND ns.nspowner = (SELECT relowner FROM pg_catalog.pg_class WHERE oid = moved.tbl))"
                 ++ " AND pg_catalog.has_function_privilege(" ++ self ++ ", p.oid, 'EXECUTE') AND pg_catalog.has_table_privilege(p.proowner, moved.tbl, " ++ writes ++ ")"
      memberships = "SELECT pg_catalog.format('REVOKE %I FROM %I;', g.rolname, " ++ l ++ ") FROM pg_catalog.pg_auth_members m JOIN pg_catalog.pg_roles g ON g.oid = m.roleid CROSS JOIN " ++ moved
                    ++ " WHERE m.member = " ++ self ++ " AND " ++ holds "g.oid"
      direct = "SELECT pg_catalog.format('REVOKE ALL ON TABLE %s FROM %I;', moved.tbl, " ++ l ++ ") FROM " ++ moved
               ++ " CROSS JOIN LATERAL pg_catalog.aclexplode(coalesce((SELECT relacl FROM pg_catalog.pg_class WHERE oid = moved.tbl), pg_catalog.acldefault('r', (SELECT relowner FROM pg_catalog.pg_class WHERE oid = moved.tbl)))) AS a WHERE a.grantee = " ++ self
      toPublic = "SELECT pg_catalog.format('REVOKE ALL ON TABLE %s FROM PUBLIC;', moved.tbl) FROM " ++ moved
               ++ " WHERE pg_catalog.has_table_privilege('public', moved.tbl, " ++ dml ++ ")"
      writing = "SELECT FROM " ++ moved ++ " WHERE " ++ holdsBy writes l ++ " OR pg_catalog.has_table_privilege('public', moved.tbl, " ++ writes ++ ") UNION ALL " ++ definers
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      what = "the v1 login " ++ g.from.text ++ ", which " ++ g.to.text ++ " replaces" in
  "  IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = " ++ l ++ ") THEN "
  ++ raise ("grizzle crossing: no role is named " ++ g.from.text ++ ", the v1 login " ++ g.to.text ++ " is declared to replace") ++ " END IF;\n"
  ++ "  SELECT pg_catalog.string_agg(s, E'\\n' ORDER BY s) INTO fix FROM (" ++ memberships ++ " UNION " ++ direct ++ " UNION " ++ toPublic ++ ") AS fixes(s);\n"
  ++ "  IF EXISTS (" ++ writing ++ ") THEN reached := reached || E'\\n' || "
  ++ sqlLiteral (what ++ ":") ++ " || E'\\n' || coalesce(fix, "
  ++ sqlLiteral "(no grant or membership reaches them: it owns them, or is a superuser)" ++ "); END IF;"

||| The access proof of the declared logins, one block: none when nothing moved or no login is declared.
loginsEnded : Crossing -> List String
loginsEnded x = case (x.carries, x.logins) of
  (_ :: _, _ :: _) =>
    ["DO $grizzle$ DECLARE fix text; reached text := ''; BEGIN"] ++ map (accessEnded x) x.logins
    ++ ["  IF reached <> '' THEN RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = "
        ++ sqlLiteral "grizzle crossing: v1 logins the installation's logins replace can still write the moved v1 tables; as v1's owner, run each login's statements, which end all of its reach:"
        ++ " || reached; END IF;", "END $grizzle$;"]
  _ => []

-- A head seed's statements: the key's greatest carried stamp, taken by the crossing's transaction; and its check.
xactName : CatalogName
xactName = catalogName (spell (Fixed XactColumn))

headName : CatalogName
headName = catalogName (spell (Fixed ClockHeadColumn))

-- Every source's key and stamp, as one set of rows (k1 .. kn, s).
stampRows : HeadSeed -> String
stampRows h = joinBy " UNION ALL " (map (\src => "SELECT " ++ commas (map sqlName (neToList src.keys) ++ [sqlName src.stamp])
                                                  ++ " FROM " ++ sqlQual src.table) h.sources)

-- Key columns, listed.
columnsOf : NonEmpty CatalogName -> String
columnsOf ks = commas (map sqlName (neToList ks))

headHeld : HeadSeed -> List String
headHeld h = case h.sources of
  [] => []
  _ => let want = "SELECT " ++ columnsOf h.keys ++ ", pg_catalog.max(s) FROM (" ++ stampRows h ++ ") AS stamps(" ++ columnsOf h.keys ++ ", s) GROUP BY " ++ columnsOf h.keys
           have = "SELECT " ++ columnsOf h.keys ++ ", " ++ sqlName headName ++ " FROM " ++ sqlQual h.head in
       ["  IF EXISTS ((" ++ want ++ " EXCEPT " ++ have ++ ") UNION ALL (" ++ have ++ " EXCEPT " ++ want ++ ")) THEN "
        ++ raise ("grizzle crossing: the clock head " ++ sqlQual h.head ++ " does not hold each key's greatest carried stamp") ++ " END IF;"]

-- The seeds the carried rows bind: each clock head's greatest carried stamp per key, and each founding table's carried
-- keys, both taken by the crossing's own transaction.
seeds : Crossing -> List String
seeds x =
  concatMap (\h => case h.sources of
                     [] => []
                     _ => ["INSERT INTO " ++ sqlQual h.head ++ " (" ++ columnsOf h.keys ++ ", " ++ sqlName headName ++ ", " ++ sqlName xactName ++ ") SELECT " ++ columnsOf h.keys
                           ++ ", pg_catalog.max(s), pg_catalog.pg_current_xact_id() FROM (" ++ stampRows h ++ ") AS stamps(" ++ columnsOf h.keys ++ ", s) GROUP BY "
                           ++ columnsOf h.keys ++ ";"]) x.heads
  ++ concatMap (\fs => case fs.members of
                         [] => []
                         ms => ["INSERT INTO " ++ sqlQual fs.table ++ " (" ++ columnsOf fs.keys ++ ", " ++ sqlName xactName ++ ") SELECT " ++ columnsOf fs.keys
                                ++ ", pg_catalog.pg_current_xact_id() FROM (" ++ joinBy " UNION " (map (\(t, ks) => "SELECT " ++ commas (map sqlName (neToList ks)) ++ " FROM " ++ sqlQual t) ms)
                                ++ ") AS founded(" ++ columnsOf fs.keys ++ ");"]) x.foundings

||| The folder's two files, by name: the crossing and its verification.
export
crossingFiles : Crossing -> List (String, String)
crossingFiles x =
  let header = "-- grizzle crossing of a v1 installation (" ++ (layoutName x.layout).text ++ ") into Next."
      ended = \t => t ++ ";"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
      crossing = [header] ++ block DeclaresNothing (map guardEmpty x.empty ++ map (\c => "  IF EXISTS (SELECT FROM " ++ sqlQual c.next.table ++ ") THEN "
                    ++ raise ("grizzle crossing: Next's " ++ c.next.name.schema.schemaText ++ "." ++ c.next.name.name ++ " already holds rows: the crossing fills a fresh installation once")
                    ++ " END IF;") x.carries)
=======
      crossing = [header] ++ block DeclaresNothing (map guardEmpty x.empty ++ map guardFresh x.carries)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      crossing = [header] ++ block DeclaresNothing (map guardEmpty x.empty ++ map guardFresh x.carries)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
                 ++ map (ended . (.drop)) x.rebuilt.foreignKeys
                 ++ map (ended . (.drop)) x.rebuilt.indexes
                 ++ concatMap insertOf x.carries
                 ++ concatMap (\o => map ended (neToList o.statements)) x.rebuilt.indexes
                 ++ concatMap (\o => map ended (neToList o.statements)) x.rebuilt.foreignKeys
                 ++ seeds x
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
                 -- each stored derived relation from the carried rows by its own definition: the statement is the
                 -- definition, in this transaction's snapshot, so the table holds exactly it (no check of it reads it again)
                 ++ concatMap (\o => case o of
                                       MkStoredObject _ KTable _ _ _ (TableParts _ _ _ _ (TableFilled f)) _ _ _ => [ended f]
                                       _ => []) x.rebuilt.fills
      -- each law no foreign key checks, over the carried rows: refused by its name, its first breaking rows named
      lawHeld = \l => "  IF (" ++ render l.exists ++ ") THEN SELECT pg_catalog.string_agg(r::text, E'\\n') INTO differs FROM ("
                      ++ render l.violations ++ " LIMIT 20) AS r; RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = "
                      ++ sqlLiteral ("grizzle crossing: the carried rows break the law " ++ printIdent l.name ++ " (" ++ printQual l.child
                                     ++ " in " ++ printQual l.parent ++ "), first breaking rows:")
                      ++ " || E'\\n' || differs; END IF;"
      verify = [header] ++ block DeclaresDiffers (map verifyOf x.carries ++ map lawHeld x.laws ++ map guardEmpty x.empty ++ concatMap headHeld x.heads) ++ loginsEnded x in
=======
      verify = [header] ++ block DeclaresDiffers (map verifyOf x.carries ++ map guardEmpty x.empty ++ concatMap headHeld x.heads) ++ loginsEnded x in
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      verify = [header] ++ block DeclaresDiffers (map verifyOf x.carries ++ map guardEmpty x.empty ++ concatMap headHeld x.heads) ++ loginsEnded x in
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  [("01-cross.sql", unlines crossing), ("02-verify.sql", unlines verify)]
