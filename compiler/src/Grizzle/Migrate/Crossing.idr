||| The crossing of a v1 installation into Next (AGENTS.md, "Format crossings carry the data"): one declared, typed step
||| from a v1 layout to a Next installation, drafted as a migration folder `<n>_crossing` that `grizzle migrate` applies
||| in its one transaction and records in the installation's history like any folder, so it runs once and a replay is a
||| no-op.
|||
||| Its inputs are the Next installation's committed snapshot (its description, objects and codebook; the folder that
||| installed it fresh, 1_init, came before) and the v1 source the command line read: the v1 snapshot's format, its
||| relations each with the table and the columns the restored catalogue holds for it, its enumerations' rosters, the
||| author's renames of v1 layers to Next ones, explicit newly-empty Next base relations, and explicit v1-to-Next stored
||| derived pairings. The source is one of the declared ones (`V1Layout`, each pinned by the format text its v1 snapshot
||| states): T1 (grizzle 2248ec04, QTI's folder 2_f), C4 (grizzle 644629db, QTI's renamed layout 3_crossing + 4_v1),
||| and H14 (grizzle 187ffed3c, whose removed enumeration slots have no handle).
||| Any other is refused, naming what to migrate to first.
|||
||| It derives, for every Next base relation, either a carry from exactly one v1 relation, each of its columns moved
||| (`Move`, indexed by the Next column: copied at the same base type, recoded from v1's enumeration codes to Next's by
||| their handles, recomputed by Next where the column is generated and then held equal, or accumulated from carried
||| members), or an explicitly declared newly-empty relation; every unmatched Next base relation not declared empty is
||| refused, and every v1 relation Next holds no relation for must be empty, checked in the folder's transaction. Or it
||| refuses, with every refusal at once: a v1 relation whose columns are not exactly the Next attributes, a type that
||| differs, a v1 handle Next has no code for, a relation it does not fill yet. It never drops, truncates or rewrites a
||| row: v1's tables are read and left as they are.
|||
||| The folder is two files, carrying `-- grizzle-crossing-parallel: 1` and `-- grizzle-phase: <name>` markers so
||| `grizzle migrate` can execute parallel phases across workers while both files remain valid standalone SQL runnable
||| directly in `psql` (v1's writers stopped: the crossing is offline): `01-cross.sql` runs `prepare` (empty-source and
||| empty-destination guards, fail-fast `loginsEnded` checking replaced v1 logins' write privileges, live non-reader
||| sessions in `pg_stat_activity` and uncommitted `pg_prepared_xacts`, fail-fast live `pg_attribute` checks for
||| undeclared non-generated v1 columns, and dropping FKs, secondary indexes, CHECK/refinement constraints, UNIQUE
||| constraints and PRIMARY KEYs so every carried table is a bare heap), `copy` (set-wise `INSERT INTO next SELECT ...
||| FROM v1;` with clean `FROM <src>;` endings for parallel block-range slicing), `indexes` (parallel `CREATE UNIQUE
||| INDEX` for plain PKs and UNIQUEs plus secondary indexes), `attach-keys` (O(1) `USING INDEX` attachment for plain
||| PKs/UNIQUEs and direct `ADD` for temporal `WITHOUT OVERLAPS` keys), `attach-not-valid` (O(1) grouped per-table
||| `CHECK`/`RefinementConstraint` and FK attachment with `NOT VALID`), `validate` (parallel grouped single-scan CHECK
||| validation and per-FK `VALIDATE CONSTRAINT`), `analyze`, `seeds` and `seed-analyze` (clocks and foundings), and
||| level-by-level DAG refill waves (`refill-drop <k>`, `refill-copy <k>`, `refill-indexes <k>`, `refill-analyze <k>`);
||| `02-verify.sql` runs `verify` (standalone per-table `DO` blocks comparing each carried base relation and paired
||| stored derived relation to its v1 source via a parallel-safe 192-bit `hashtextextended` multiset hash aggregate with
||| `EXCEPT ALL` diagnostics on mismatch plus live `pg_attribute` checks, and standalone `DO` blocks for every non-FK
||| law in `Lower.LawCheck`, clock head and write-once founding table) and `finalize` (newly-empty target and empty-v1
||| guards plus a final `loginsEnded` check). A login role that only reads keeps reading v1 until the readers move; the
||| crossing carries no secret and revokes nothing itself.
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
import Grizzle.Check.Schema.Fold
import Grizzle.Logical.Tuple
import Grizzle.Logical.Write
import Grizzle.Ddl.Law
import Grizzle.Sql.Print
import Grizzle.Migrate.Variant

%default total

-- The declared sources -----------------------------------------------------------------------------------------------

||| The v1 layouts a crossing reads, each its own declared source.
public export
data V1Layout = T1 | C4 | H14

||| A v1 snapshot's format: a declared source's, each pinned by the format text its v1 snapshot states (v1's own pin of
||| its snapshot format: grizzle 2248ec04 for T1, 644629db for C4, 187ffed3c for H14, never a version this compiler chose), or another.
public export
data V1Format = FormatOf V1Layout | FormatUndeclared

||| The format a v1 snapshot's `format` member states.
export
readFormat : Json -> V1Format
readFormat (JString "14:ba4b9a812d7619ee6027fa6b4f054d3c70463c41659d5330e7973ee3c6915e04") = FormatOf T1
readFormat (JString "14:763fef4f100b2e18ced2bb2509e76bb1f41ac3090e48c2b217b1c67d4864f325") = FormatOf C4
readFormat (JString "14:863d47e543f2048983e64ab0cca07d2a8c2cf4e02e1837d188605b9e3dffa98b") = FormatOf H14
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
  V1Variant : QualCatalog -> Name -> List V1Field -> V1Stored

v1BaseOf : V1Stored -> Name
v1BaseOf (V1Base b) = b
v1BaseOf (V1Domain _ b) = b
v1BaseOf (V1Variant _ b _) = b

||| Whether v1's catalogue generates a column (pg_attribute.attgenerated = 's'): its data is a function of the row's
||| other columns, so a generated column the v1 snapshot does not declare loses nothing when the crossing leaves it.
public export
data V1Generation = V1Plain | V1Generated

public export
record V1Column where
  constructor MkV1Column
  column : CatalogName
  generation : V1Generation
  stored : V1Stored

||| Where v1 stores a relation: in its layer's schema, or in the installation's internals schema (C4's `__grizzle_qti`,
||| which holds stored derived relations by their relation alone).
public export
data V1Placement = InLayer Name | InInternals

placementName : V1Placement -> Name
placementName (InLayer l) = l
placementName InInternals = MkName "internals" Refl

||| The two H14 foreign keys sharing the member key. Names of count, member
||| keys, steps and totals come from the snapshot. The three ordered vectors
||| come from PostgreSQL's validated, enforced foreign keys.
public export
record V1Chain where
  constructor MkV1Chain
  countName : Name
  headColumns : List CatalogName
  keyNames : List Name
  linkColumns : List CatalogName
  ownerTable : CatalogName
  sums : List (List Name, Name, Name)
  targetColumns : List CatalogName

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
  chains : List V1Chain

||| A v1 enumeration's code: its position in the roster, live, retired with a handle, or a hole without a handle.
public export
data V1Slot = V1Live Name | V1Retired Name | V1Hole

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

||| A Next base relation declared newly empty by design (no v1 source).
public export
record EmptyTarget where
  constructor MkEmptyTarget
  at : JsonPath
  layer : Name
  relation : Name

||| An explicit pairing of a v1 stored table with a Next stored derived table, verified equal in 02-verify.sql.
public export
record DerivedPair where
  constructor MkDerivedPair
  at : JsonPath
  v1 : QualCatalog
  next : QualCatalog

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
  derivedPairs : List DerivedPair
  emptyNext : List EmptyTarget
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

readField : JsonPath -> Json -> Reading V1Field
readField p (JObject [("column", n), ("type", t)]) =
  [| MkV1Field (readCatalog (p ++ [AtKey "column"]) n) (readName (p ++ [AtKey "type"]) t) |]
readField p _ = bad p "an H14 variant field"

readStored : JsonPath -> Json -> Reading V1Stored
readStored p (JObject [("base", b), ("kind", JString "base")]) = map V1Base (readName (p ++ [AtKey "base"]) b)
readStored p (JObject [("base", b), ("kind", JString "domain"), ("name", n), ("schema", s)]) = do
  base <- readName (p ++ [AtKey "base"]) b
  name <- readCatalog (p ++ [AtKey "name"]) n
  schema <- readCatalog (p ++ [AtKey "schema"]) s
  Right (V1Domain (MkQualCatalog schema name) base)
readStored p (JObject [("base", b), ("fields", fs), ("kind", JString "variant"), ("name", n), ("schema", sc)]) = do
  base <- readName (p ++ [AtKey "base"]) b
  fields <- readEach (p ++ [AtKey "fields"]) readField fs
  name <- readCatalog (p ++ [AtKey "name"]) n
  schema <- readCatalog (p ++ [AtKey "schema"]) sc
  Right (V1Variant (MkQualCatalog schema name) base fields)
readStored p _ = bad p "{base, kind: base} or {base, kind: domain, name, schema}"

readColumn : JsonPath -> Json -> Reading V1Column
readColumn p (JObject [("column", c), ("generation", JString "plain"), ("stored", s)]) =
  [| MkV1Column (readCatalog (p ++ [AtKey "column"]) c) (pure V1Plain) (readStored (p ++ [AtKey "stored"]) s) |]
readColumn p (JObject [("column", c), ("generation", JString "generated"), ("stored", s)]) =
  [| MkV1Column (readCatalog (p ++ [AtKey "column"]) c) (pure V1Generated) (readStored (p ++ [AtKey "stored"]) s) |]
readColumn p _ = bad p "{column, generation: plain | generated, stored}"

readLayer : JsonPath -> Json -> Reading V1Layer
readLayer p (JObject [("name", n), ("schema", s)]) =
  [| MkV1Layer (pure p) (readName (p ++ [AtKey "name"]) n) (readCatalog (p ++ [AtKey "schema"]) s) |]
readLayer p _ = bad p "{name, schema}"

uniqueLayers : List V1Layer -> Reading ()
uniqueLayers [] = Right ()
uniqueLayers (l :: ls) = case findFirst (\x => x.schema == l.schema || x.name == l.name) ls of
  Found x => bad x.at "a distinct layer and PostgreSQL schema"
  Missing => uniqueLayers ls

readSum : JsonPath -> Json -> Reading (List Name, Name, Name)
readSum p (JObject [("parents", ps), ("step", s), ("total", t)]) = do
  parents <- readEach (p ++ [AtKey "parents"]) readName ps
  a <- readName (p ++ [AtKey "step"]) s
  b <- readName (p ++ [AtKey "total"]) t
  Right (parents, a, b)
readSum p _ = bad p "{parents, step, total}"

readChain : JsonPath -> Json -> Reading V1Chain
readChain p (JObject [("count", c), ("head", h), ("keys", ks), ("link", l), ("owner", o), ("sums", ss), ("target", t)]) =
  [| MkV1Chain (readName (p ++ [AtKey "count"]) c)
               (readEach (p ++ [AtKey "head"]) readCatalog h)
               (readEach (p ++ [AtKey "keys"]) readName ks)
               (readEach (p ++ [AtKey "link"]) readCatalog l)
               (readCatalog (p ++ [AtKey "owner"]) o)
               (readEach (p ++ [AtKey "sums"]) readSum ss)
               (readEach (p ++ [AtKey "target"]) readCatalog t) |]
readChain p _ = bad p "an H14 counted family"

relationOf : List V1Layer -> JsonPath -> List V1Chain -> Json -> Json -> Json -> Json -> Reading V1Relation
relationOf layers p chains cs r s t = do
  columns <- readEach (p ++ [AtKey "columns"]) readColumn cs
  rel <- readName (p ++ [AtKey "relation"]) r
  schema <- readCatalog (p ++ [AtKey "schema"]) s
  table <- readCatalog (p ++ [AtKey "table"]) t
  let placement = case findFirst (\l => l.schema == schema) layers of
        Found l => InLayer l.name
        Missing => InInternals
  Right (MkV1Relation p placement rel (MkQualCatalog schema table) columns chains)

readRelation : V1Format -> List V1Layer -> JsonPath -> Json -> Reading V1Relation
readRelation (FormatOf H14) layers p (JObject [("chains", hs), ("columns", cs), ("relation", r), ("schema", s), ("table", t)]) = do
  chains <- readEach (p ++ [AtKey "chains"]) readChain hs
  relationOf layers p chains cs r s t
readRelation _ layers p (JObject [("columns", cs), ("relation", r), ("schema", s), ("table", t)]) =
  relationOf layers p [] cs r s t
readRelation _ _ p _ = bad p "{columns, relation, schema, table} or an H14 relation with chains"

readRename : JsonPath -> Json -> Reading Rename
readRename p (JObject [("from", f), ("to", t)]) = do
  from <- readName (p ++ [AtKey "from"]) f
  to <- readName (p ++ [AtKey "to"]) t
  Right (MkRename p from to)
readRename p _ = bad p "{from, to}"

readEmptyTarget : JsonPath -> Json -> Reading EmptyTarget
readEmptyTarget p (JObject [("layer", l), ("relation", r)]) = do
  layer <- readName (p ++ [AtKey "layer"]) l
  relation <- readName (p ++ [AtKey "relation"]) r
  Right (MkEmptyTarget p layer relation)
readEmptyTarget p _ = bad p "{layer, relation}"

readDerivedPair : JsonPath -> Json -> Reading DerivedPair
readDerivedPair p (JObject [("nextSchema", ns), ("nextTable", nt), ("v1Schema", vs), ("v1Table", vt)]) = do
  nextSchema <- readCatalog (p ++ [AtKey "nextSchema"]) ns
  nextTable <- readCatalog (p ++ [AtKey "nextTable"]) nt
  v1Schema <- readCatalog (p ++ [AtKey "v1Schema"]) vs
  v1Table <- readCatalog (p ++ [AtKey "v1Table"]) vt
  Right (MkDerivedPair p (MkQualCatalog v1Schema v1Table) (MkQualCatalog nextSchema nextTable))
readDerivedPair p _ = bad p "{nextSchema, nextTable, v1Schema, v1Table}"

readSlot : V1Format -> JsonPath -> Json -> Reading V1Slot
readSlot _ p (JObject [("handle", h), ("kind", JString "live")]) = map V1Live (readName (p ++ [AtKey "handle"]) h)
readSlot (FormatOf H14) _ (JObject [("kind", JString "hole")]) = Right V1Hole
readSlot (FormatOf H14) p _ = bad p "{handle, kind: live} or {kind: hole}"
readSlot _ p (JObject [("handle", h), ("kind", JString "retired")]) = map V1Retired (readName (p ++ [AtKey "handle"]) h)
readSlot _ p _ = bad p "{handle, kind: live or retired}"

readRoster : V1Format -> JsonPath -> Json -> Reading V1Roster
readRoster fmt p (JObject [("name", n), ("slots", ss)]) =
  [| MkV1Roster (readName (p ++ [AtKey "name"]) n) (readEach (p ++ [AtKey "slots"]) (readSlot fmt) ss) |]
readRoster _ p _ = bad p "{name, slots}"

||| The request's `source`, its paths from the source's root:
||| `{derivedPairs, emptyNext, format, layers, logins, relations, renames, rosters}`;
||| a login is a `{from, to}` pair: the v1 login role `from` that the installation's login role `to` replaces.
export
readSource : Json -> Either SourceUnreadable SourceRead
readSource (JObject [("derivedPairs", dps), ("emptyNext", ems), ("format", f), ("layers", ls), ("logins", gs), ("relations", rs), ("renames", ns), ("rosters", os)]) = do
  derivedPairs <- readEach [AtKey "derivedPairs"] readDerivedPair dps
  emptyNext <- readEach [AtKey "emptyNext"] readEmptyTarget ems
  layers <- readEach [AtKey "layers"] readLayer ls
  uniqueLayers layers
  [| MkSourceRead (pure derivedPairs) (pure emptyNext) (pure (readFormat f)) (pure layers)
                  (readEach [AtKey "logins"] readRename gs) (readEach [AtKey "relations"] (readRelation (readFormat f) layers) rs)
                  (readEach [AtKey "renames"] readRename ns) (readEach [AtKey "rosters"] (readRoster (readFormat f)) os) |]
readSource _ = bad [] "a crossing source: {derivedPairs, emptyNext, format, layers, logins, relations, renames, rosters}"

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

||| A Next relation the snapshot installs as a table: its name, its table, its columns and its key's columns (every Next
||| relation has one, so each side of a crossing is a set: the verification joins the two on it).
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
enumSpelled e = quoteIdent e.name.schema.schemaText ++ "." ++ quoteIdent e.name.name.userNameText

domainBase : List StoredObject -> StoredColumn -> Lookup Name
domainBase os col = go os
  where
    go : List StoredObject -> Lookup Name
    go [] = Missing
    go (MkStoredObject (TypeRelKey q) KDomain _ _ _ (DomainParts base _) _ _ _ :: rest) =
      if sqlQual q == col.type then Found (textName base) else go rest
    go (_ :: rest) = go rest

nextStoredOf : Codebook -> List StoredObject -> StoredColumn -> NextStored
nextStoredOf cb os c = case findFirst (\e => enumSpelled e == c.type) (codebookEnums cb) of
  Found e => NextEnum e
  Missing => NextBase (lookupOr (textName c.type) (domainBase os c))

-- Every pair's two columns found, or Missing.
allFound : List (Lookup CatalogName, Lookup CatalogName) -> Lookup (List (CatalogName, CatalogName))
allFound [] = Found []
allFound ((Found a, Found b) :: rest) = mapLookup ((a, b) ::) (allFound rest)
allFound _ = Missing

keyIn : QualCatalog -> List (QualCatalog, NonEmpty CatalogName) -> Lookup (NonEmpty CatalogName)
keyIn q ks = case findFirst (\(t, _) => t == q) ks of
  Found (_, k) => Found k
  Missing => Missing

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

-- Snapshot tables matching either base relations (`wantBase = True`) or filled stored derived relations (`wantBase =
-- False`), each resolved against CarryFacts.keys: a missing primary key, a key column absent from the table's stored
-- columns, or an unparseable relation name refuses at the snapshot instead of silently dropping the relation.
snapshotRelationsOf : (wantBase : Bool) -> SemanticDesc -> Snapshot -> List (QualCatalog, NonEmpty CatalogName) -> CrossDecided (List NextRelation)
snapshotRelationsOf wantBase desc s keys = map concat (allOf (map one (snapshotObjects s)))
  where
    rels : List (Name, Name, Bool)
    rels = relationsOf desc
    matches : QualCatalog -> StoredTableFill -> Bool
    matches q fill =
      let l = catalogText q.schema
          r = catalogText q.name
          fillOk = if wantBase then True else case fill of { TableFilled _ => True; TableWritten => False } in
      fillOk && Prelude.any (\(l', r', b) => b == wantBase && l'.text == l && r'.text == r) rels
    snapshotFault : String -> Refusal
    snapshotFault expected = MkRefusal (InSnapshot [AtKey "objects"]) (SnapshotUnreadable expected)
    one : StoredObject -> CrossDecided (List NextRelation)
    one (MkStoredObject (TypeRelKey q) KTable _ _ _ (TableParts _ cols _ _ fill) _ AuthorNamed _) =
      if matches q fill
        then let label = catalogText q.schema ++ "." ++ catalogText q.name in
          case (keyIn q keys, textUserName (catalogText q.name)) of
            (Found k, Found u) =>
              if all (\kc => any (\c => c.name == kc) (neToList cols)) (neToList k)
                then Right [MkNextRelation (MkQualName (MkSchemaName (catalogText q.schema)) u) q cols k]
                else Left [snapshotFault ("primary key columns of " ++ label ++ " present in its stored table")]
            (Missing, _) => Left [snapshotFault ("primary key in CarryFacts for table " ++ label)]
            (_, Missing) => Left [snapshotFault ("author relation name for table " ++ label)]
        else Right []
    one _ = Right []

||| The snapshot's base relations that are tables, each found by its table (so a base relation is carried only through
||| the table the snapshot installs for it), with stored derived tables apart; refuses if a table lacks its key.
export
nextRelationsOf : Snapshot -> List (QualCatalog, NonEmpty CatalogName) -> CrossDecided (List NextRelation)
nextRelationsOf s = snapshotRelationsOf True (snapshotDesc s) s

||| The snapshot's stored derived relations that are filled tables, each with its primary key from CarryFacts.keys;
||| refuses if a filled table lacks its key.
export
storedDerivedOf : Snapshot -> List (QualCatalog, NonEmpty CatalogName) -> CrossDecided (List NextRelation)
storedDerivedOf s = snapshotRelationsOf False (snapshotDesc s) s

-- The moves ----------------------------------------------------------------------------------------------------------

||| What a generated column's fill is: the snapshot's generation expression.
public export
data IsGenerated : StoredFill -> Type where
  ItIsGenerated : IsGenerated (FillGenerated e)

||| How an owner's accumulated column is folded from its members: one each (a count), or the sum or greatest of a
||| member column (its v1 column).
public export
data AccFold = FoldCount | FoldSum CatalogName | FoldMax CatalogName

||| Which member rows an owner's accumulator folds: every row of the member relation (sequences and folds), or a
||| hierarchy's non-root members (rows whose start column is above 0, excluding the root where start = parent = 0).
public export
data MemberScope = AllMembers | HierarchyMembers CatalogName

||| An owner's accumulated column, as the crossing fills it: the family's monoid folded over the member's v1 rows the
||| owner's key pairs with (each pair a member column and the owner column it lands on, both v1's), restricted by
||| `scope`, the monoid's identity where it has none; the member's v1 table Missing where Next's member relation is
||| declared newly empty (every owner then holds the identity). Read at the column's base type by the verification.
public export
record Accumulating where
  constructor MkAccumulating
  owner : QualCatalog
  member : Lookup QualCatalog
  on : List (CatalogName, CatalogName)
  scope : MemberScope
  fold : AccFold
  identity : Integer
  base : Name

||| A sum whose H14 columns coincide with one checked Next sum.
public export
record MemberSum where
  constructor MkMemberSum
  stepColumn : CatalogName
  beforeColumn : CatalogName
  afterColumn : CatalogName

||| The physical chain tied to one Next count. Its columns never supply Next
||| data. Their full meaning must be established again on the fenced rows.
public export
record Membership where
  constructor MkMembership
  counter : Accumulating
  countColumn : CatalogName
  lastColumn : CatalogName
  position : CatalogName
  successor : CatalogName
  predecessor : CatalogName
  totals : List MemberSum

chainColumns : Membership -> List CatalogName
chainColumns m = m.position :: m.successor :: concatMap (\x => [x.beforeColumn, x.afterColumn]) m.totals

SourceAccumulations : Type
SourceAccumulations = List (CatalogName, Accumulating)

sameFamily : QualCatalog -> QualCatalog -> Accumulating -> Bool
sameFamily owner member a = case (a.member, a.scope) of
  (Found t, AllMembers) => t == member && owner == a.owner && a.identity == 0
  _ => False

h14Column : V1Relation -> Bool -> CatalogName -> Bool
h14Column v generated col = case findFirst (\c => c.column == col) v.columns of
  Found c => case c.stored of
    V1Base b => b.text == "int8" && (case c.generation of { V1Generated => generated; V1Plain => not generated })
    _ => False
  Missing => False

matchesName : CatalogName -> Name -> Bool
matchesName c n = catalogText c == v1Spelled n.text

chainSums : SourceAccumulations -> V1Relation -> Accumulating -> List (List Name, Name, Name)
         -> List CatalogName -> List CatalogName -> List CatalogName -> Lookup (List MemberSum)
chainSums _ _ _ [] [] [] [] = Found []
chainSums accs v count sums (t :: ts) (b :: bs) (e :: es) =
  case (findFirst (\p => matchesName t (snd (snd p))) sums, findFirst (\p => fst p == t && (snd p).owner == count.owner) accs) of
    (Found (parents, input, _), Found (_, a)) => case a.fold of
      FoldSum x =>
        if matchesName x input && map (catalogText . snd) count.on == map (\k => v1Spelled k.text) parents
           && sameFamily count.owner v.table a && a.on == count.on
          then mapLookup (MkMemberSum x b e ::) (chainSums accs v count (filter (\p => not (matchesName t (snd (snd p)))) sums) ts bs es)
          else Missing
      _ => Missing
    _ => Missing
chainSums _ _ _ _ _ _ _ = Missing

membership : List V1Relation -> SourceAccumulations -> V1Relation -> V1Chain -> Lookup Membership
membership vs accs v ch =
  let own = MkQualCatalog v.table.schema ch.ownerTable
      n = length ch.keyNames
      keys = take n ch.targetColumns
      parents = take n ch.headColumns
      tails = (drop n ch.headColumns, drop n ch.linkColumns, drop n ch.targetColumns) in
  case (findFirst (\r => r.table == own) vs,
        findFirst (\p => matchesName (fst p) ch.countName && (snd p).owner == own) accs,
        tails) of
    (Found o, Found (col, a), (last :: alsoLast :: ts, prev :: idx :: bs, pos :: succ :: es)) =>
      case (a.fold, chainSums accs v a ch.sums ts bs es) of
        (FoldCount, Found totals) =>
          let m = MkMembership a col last pos succ prev totals in
          if n > 0 && sameFamily own v.table a && a.on == zip keys parents
             && last == alsoLast && idx == pos && keys == take n ch.linkColumns
             && map catalogText keys == map (\k => v1Spelled k.text) ch.keyNames
             && h14Column o True last && h14Column v True prev && all (h14Column v False) (chainColumns m)
            then Found m else Missing
        _ => Missing
    _ => Missing

||| How a v1 enumeration column's codes map to Next's codes:
||| - `CodeIdentity`: every slot of v1's roster is live (no retired entries or holes) and maps to the exact same numeric
|||   code in Next, so bare `v::int2` is an exact bijection and can never reinterpret a retired v1 slot.
||| - `CodeMap`: at least one v1 slot is retired, a hole or changes numeric code; emitted as an explicit `CASE` over live codes
|||   with no `ELSE` clause, so any retired or unmapped v1 code yields `NULL::int2` and is refused by `NOT NULL` (23502).
||| - `CodeNone`: v1's roster holds zero live slots (all retired or empty); emitted as `NULL::int2` so any live v1 row
|||   is refused by `NOT NULL` (23502) while an empty table crosses cleanly without invalid `CASE ... END` SQL.
public export
data CodeRecode : Type where
  CodeIdentity : CodeRecode
  CodeMap : (pairs : NonEmpty (Nat, Nat)) -> CodeRecode
  CodeNone : CodeRecode

||| How one Next column is filled from its v1 column, indexed by the Next column: copied at the same base type, recoded
||| from v1's codes to Next's by each live handle (`CodeRecode`), recomputed by Next's generation expression (and then
||| held equal to v1's), or accumulated from carried members. A column the database clock fills has no move: it is
||| refused.
public export
data Move : StoredColumn -> Type where
  Copied : (from : V1Column) -> (0 supplied : c.fill = FillSupplied) -> Move c
  Converted : V1Column -> VariantMove -> (0 supplied : c.fill = FillSupplied) -> Move c
  Recoded : (from : V1Column) -> (codes : CodeRecode) -> (0 supplied : c.fill = FillSupplied) -> Move c
  Recomputed : (from : V1Column) -> (0 generated : IsGenerated c.fill) -> Move c
  ||| An accumulator no v1 column holds: folded from the carried members (the family's facts, from the checked
  ||| installation), so the laws stating it hold at the crossing's commit.
  Accumulated : (acc : Accumulating) -> (0 supplied : c.fill = FillSupplied) -> Move c
  ||| The owner already holds the total. Refuse a discrepancy before loading and at verification.
  ||| Populate Next by folding the members and compare its output against the original stored value.
  Reconciled : (from : V1Column) -> (acc : Accumulating) -> (0 supplied : c.fill = FillSupplied) -> Move c

||| A carried relation: its Next relation, its one v1 source and a move for each of its columns, in the table's order.
public export
record Carry where
  constructor MkCarry
  next : NextRelation
  source : V1Relation
  moves : All Move (neToList next.columns)
  memberships : List Membership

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

||| An owner's accumulated column as the checked installation states it, every name Next's: the owner's table and
||| column, the member's table, the family's pairs (member column, owner column), its member scope, the fold and its
||| identity.
public export
record Accumulation where
  constructor MkAccumulation
  owner : QualCatalog
  column : CatalogName
  member : QualCatalog
  on : NonEmpty (CatalogName, CatalogName)
  scope : MemberScope
  fold : AccFold
  identity : Integer

||| What the checked installation states that the snapshot's objects do not: the clocks' heads and the founding tables
||| the carried rows bind, each relation's table with its key's columns, and every owner's accumulated column.
public export
record CarryFacts where
  constructor MkCarryFacts
  heads : List HeadSeed
  foundings : List FoundSeed
  keys : List (QualCatalog, NonEmpty CatalogName)
  ||| Each owner's accumulated column (a sequence's count, a hierarchy's count, a fold's end), with its member's table,
  ||| the pairs of its family (member column, owner column), its member scope and its monoid, all Next's.
  accumulations : List Accumulation
  variants : List VariantLayout

||| A carried table's own inline constraints (primary key, UNIQUE constraints, CHECK and refinement constraints) from its
||| snapshot `TableParts`: dropped in `prepare` so the table is a bare heap during bulk copy, then rebuilt via parallel
||| unique indexes, O(1) `USING INDEX` attachment, `NOT VALID` attachment, and parallel single-scan `VALIDATE CONSTRAINT`.
public export
record TableConstraints where
  constructor MkTableConstraints
  table : QualCatalog
  primaryKey : StoredPart
  constraints : List StoredConstraint

||| One refilled table (stored derived relation or rank node table, excluding watch_floor), with its own secondary
||| indexes: grouped into DAG topological waves so all tables in wave `k` refill in parallel after waves `< k`,
||| dropping and rebuilding their secondary indexes and running `ANALYZE` per wave.
public export
record FilledTable where
  constructor MkFilledTable
  table : StoredObject
  indexes : List StoredObject

||| The carried tables' inline constraints, secondary indexes, every foreign key that holds or names a carried table, and
||| every filled table (stored derived relations and rank node tables, excluding watch_floor) partitioned into
||| level-by-level topological refill waves.
public export
record Rebuilt where
  constructor MkRebuilt
  tableConstraints : List TableConstraints
  indexes : List StoredObject
  foreignKeys : List StoredObject
  ||| Level-by-level topological waves of refilled tables (stored derived relations and rank node tables, excluding
  ||| watch_floor): every table in wave `k` depends only on tables in waves `< k`.
  fillWaves : List (List FilledTable)

||| A drafted crossing: the carries (in any order: no foreign key stands during the copy), the newly-empty Next base
||| relations, the explicitly paired stored derived verifications, the v1 relations that must be empty (Next holds no
||| relation for them), the v1 logins the installation's logins replace, the clock/founding seeds, rebuilt objects, and
||| every non-FK law over the carried and refilled tables.
public export
record Crossing where
  constructor MkCrossing
  layout : V1Layout
  carries : List Carry
  ||| Next base relations explicitly declared newly empty (guarded empty in 01-cross.sql and verified empty in 02-verify.sql).
  emptyTargets : List NextRelation
  ||| Explicitly paired refilled stored derived tables verified equal to their v1 counterparts in 02-verify.sql.
  derivedChecks : List Carry
  empty : List V1Relation
  ||| Each declared replacement: the v1 login, and the installation's login (held in its contract) that replaces it.
  logins : List Rename
  ||| The clocks' heads and the write-once groups' founding tables the carried rows bind.
  heads : List HeadSeed
  foundings : List FoundSeed
  rebuilt : Rebuilt
  ||| Every law no FOREIGN KEY checks (Lower.LawCheck) whose child or parent is a carried or refilled table: the copy
  ||| wrote rows no program's probe saw, so the verification holds each law over them.
  laws : List LawCheck

-- Deciding -----------------------------------------------------------------------------------------------------------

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

hasGap : List V1Slot -> Bool
hasGap [] = False
hasGap (V1Hole :: _) = True
hasGap (V1Retired _ :: _) = True
hasGap (V1Live _ :: rest) = hasGap rest

||| Decide how a v1 enumeration's roster recodes to Next's codes: `CodeIdentity` only when v1's roster holds zero
||| retired slots or holes, at least one live slot, and every live slot keeps its exact numeric code in Next.
export
recodes : Name -> V1Roster -> EnumCodes -> CrossDecided CodeRecode
recodes enum r e = map classify (map concat (allOf (go 0 r.slots)))
  where
    go : Nat -> List V1Slot -> List (CrossDecided (List (Nat, Nat)))
    go _ [] = []
    go i (V1Hole :: rest) = go (S i) rest
    go i (V1Retired _ :: rest) = go (S i) rest
    go i (V1Live h :: rest) = (case codeOf e h.text of
      Found n => Right [(i, n)]
      Missing => Left [cross [AtKey "rosters"] (CrossHandleUnheld enum h)]) :: go (S i) rest
    classify : List (Nat, Nat) -> CodeRecode
    classify [] = CodeNone
    classify (p :: ps) =
      if not (hasGap r.slots) && all (\(a, b) => a == b) (p :: ps)
        then CodeIdentity
        else CodeMap (MkNonEmpty p ps)

v1Text : V1Stored -> Name
v1Text (V1Base b) = b
v1Text (V1Variant d b _) = textName (sqlQual d ++ " over " ++ b.text)
v1Text (V1Domain d b) = textName (sqlQual d ++ " over " ++ b.text)

-- A column stored at another type in v1 than in Next.
differs : NextRelation -> V1Relation -> StoredColumn -> V1Column -> Name -> Refusal
differs nr vr c v n = cross vr.at (CrossTypeDiffers nr.name (textName (catalogText c.name)) (v1Text v.stored) n)

||| The move of one Next column from its v1 column.
variantRosters : List V1Roster -> VariantRosters
variantRosters rs = map (\r => (r.name, live 0 r.slots)) rs
  where
    live : Nat -> List V1Slot -> List (Nat, Name)
    live _ [] = []
    live i (V1Live n :: rest) = (i, n) :: live (S i) rest
    live i (_ :: rest) = live (S i) rest

moveOf : List VariantLayout -> List V1Roster -> NextRelation -> V1Relation -> List StoredObject -> Codebook -> (c : StoredColumn) -> V1Column
      -> CrossDecided (Move c)
moveOf layouts rosters nr vr os cb c v with (c.fill) proof fill
  _ | FillXact = Left [cross vr.at (CrossNotCarried nr.name (ClockFilled (textName (catalogText c.name))))]
  _ | FillGenerated _ =
    let n = nextStoredOf cb os c in
    if nextBaseOf n == v1BaseOf v.stored then Right (Recomputed v (rewrite fill in ItIsGenerated))
      else Left [differs nr vr c v (nextBaseOf n)]
  _ | FillSupplied = case nextStoredOf cb os c of
    NextBase b => case v.stored of
      V1Variant d row fs => case variantMove (\n => readCatalogName (v1Spelled n.text)) (variantRosters rosters) cb layouts (textName c.type) d row fs of
        Found m => Right (Converted v m fill)
        Missing => Left [differs nr vr c v b]
      _ => if b == v1BaseOf v.stored then Right (Copied v fill) else Left [differs nr vr c v b]
    NextEnum e => case (v.stored, findFirst (\r => r.name.text == e.name.name.userNameText) rosters) of
      (V1Domain d b, Found r) =>
        if b.text == "int2" && catalogText d.name == v1Spelled e.name.name.userNameText
          then map (\cs => Recoded v cs fill) (recodes r.name r e)
          else Left [differs nr vr c v (textName (enumSpelled e))]
      _ => Left [differs nr vr c v (textName (enumSpelled e))]

-- Every accumulation is rebuilt from the source members. A same-named v1 column adds a proof
-- obligation, never an alternative input. A different base type cannot serve as evidence.
accumulatedMove : NextRelation -> V1Relation -> (c : StoredColumn) -> Accumulating -> Lookup V1Column -> CrossDecided (Move c)
accumulatedMove nr vr c a old with (c.fill) proof fill
  _ | FillSupplied = case old of
    Missing => Right (Accumulated a fill)
    Found v => if v1BaseOf v.stored == a.base then Right (Reconciled v a fill)
               else Left [differs nr vr c v a.base]
  _ | _ = Left [cross vr.at (CrossNotCarried nr.name (UnresolvedAccumulation (textName (catalogText c.name))))]

movesOf : List VariantLayout -> List V1Roster -> NextRelation -> V1Relation -> List StoredObject -> Codebook -> (StoredColumn -> Lookup Accumulating)
       -> (cs : List StoredColumn) -> CrossDecided (All Move cs)
movesOf _ _ _ _ _ _ _ [] = Right []
movesOf layouts rosters nr vr os cb acc (c :: cs) =
  let name = v1Spelled (catalogText c.name)
      old = findFirst (\v => catalogText v.column == name) vr.columns
      first = case acc c of
        Found a => accumulatedMove nr vr c a old
        Missing => case old of
          Missing => Left [cross vr.at (CrossColumnsDiffer nr.name [] [textName name])]
          Found v => moveOf layouts rosters nr vr os cb c v in
  case (first, movesOf layouts rosters nr vr os cb acc cs) of
    (Right m, Right ms) => Right (m :: ms)
    (Left a, Left b) => Left (a ++ b)
    (Left a, Right _) => Left a
    (Right _, Left b) => Left b

||| The columns check: v1's columns are exactly the Next attributes as v1 spells them.
plain : V1Generation -> Bool
plain V1Plain = True
plain V1Generated = False

export
columnsCheck : List Membership -> NextRelation -> V1Relation -> (StoredColumn -> Lookup Accumulating) -> CrossDecided ()
columnsCheck chains nr vr acc =
  -- Only a known accumulation can lack its source column. Any stored total is checked by accumulatedMove.
  let known = map (\c => v1Spelled (catalogText c.name)) (neToList nr.columns)
      helpers = concatMap chainColumns chains
      distinct = length helpers == length (nub helpers) && not (any (\h => elem (catalogText h) known) helpers)
      wanted = map (\c => v1Spelled (catalogText c.name)) (filter (\c => isMissing (acc c)) (neToList nr.columns))
      held = map (\v => catalogText v.column) vr.columns
      -- a v1 column Next does not declare refuses the crossing, but one v1's catalogue generates (its data the row's
      -- other columns determine: C4's `__pred_…`, `__floor_…`, `__identifier_…`), which is neither carried nor compared
      v1Only = map (\v => catalogText v.column) (filter (\v => plain v.generation && not (elem (catalogText v.column) known) && not (distinct && elem v.column helpers)) vr.columns)
      nextOnly = filter (\w => not (elem w held)) wanted in
  case (v1Only, nextOnly) of
    ([], []) => Right ()
    _ => Left [cross vr.at (CrossColumnsDiffer nr.name (map textName v1Only) (map textName nextOnly))]

carryOf : List VariantLayout -> List Membership -> List V1Roster -> List StoredObject -> Codebook -> (StoredColumn -> Lookup Accumulating) -> NextRelation -> V1Relation
       -> CrossDecided Carry
carryOf layouts chains rosters os cb acc nr vr = case columnsCheck chains nr vr acc of
  Left rs => Left rs
  Right () => case movesOf layouts rosters nr vr os cb acc (neToList nr.columns) of
    Right ms => Right (MkCarry nr vr ms chains)
    Left rs => Left rs

-- The clocks and founding tables the carried rows bind ----------------------------------------------------------------

columnIn : (cs : CheckedSchema) -> {0 r : Decl (envOf cs) KRelation} -> Column cs r -> CatalogName
columnIn cs c = catalogName (spell (UserColumn (columnName cs c)))

tableOf : (cs : CheckedSchema) -> Decl (envOf cs) KRelation -> Lookup QualCatalog
tableOf cs r =
  let q = declName (envOf cs) r in
  case (readCatalogName (schemaText q.schema), readCatalogName q.name.userNameText) of
    (Found s, Found n) => Found (MkQualCatalog s n)
    _ => Missing

ownClock : StampSource s r c clk key -> Bool
ownClock (OwnClock _) = True
ownClock (Reference _ _ _ _) = False

||| Every clock's head seed, every write-once group's founding seed, every relation's key and every owner accumulator
||| (sequences, hierarchies and folds) of the checked installation `root`, named as its lowering names them
||| (Ddl.Objects), or the relation whose table it cannot name.
export
seedsOf : List VariantLayout -> RootName -> (cs : CheckedSchema) -> CheckedStamps cs -> CrossDecided CarryFacts
seedsOf layouts root cs stamps =
  case (allOf (map head (clockHeads stamps)), allOf (map founding (writeOnceGroups cs)), allOf (map keyOf (declarations (envOf cs) KRelation)), allOf (map hierarchyAcc (checkedHierarchies cs))) of
    (Right hs, Right fs, Right ks, Right hAccs) => Right (MkCarryFacts (concat hs) (concat fs) (concat ks) (seqAndFoldAccs ++ concat hAccs) layouts)
    (a, b, k, c) => Left (either id (const []) a ++ either id (const []) b ++ either id (const []) k ++ either id (const []) c)
  where
    unnamed : Decl (envOf cs) KRelation -> Refusal
    unnamed r = let q = declName (envOf cs) r in cross [] (CrossNotCarried q (ClockFilled (textName q.name.userNameText)))
    keyOf : Decl (envOf cs) KRelation -> CrossDecided (List (QualCatalog, NonEmpty CatalogName))
    keyOf r = case tableOf cs r of
      Found t => Right [(t, neMap (columnIn cs) (primaryKey cs r))]
      Missing => Left [unnamed r]
    familyOn : ResolvedInclusion cs -> NonEmpty (CatalogName, CatalogName)
    familyOn i = neMap (\pr => (columnIn cs pr.childColumn, columnIn cs pr.parentColumn)) (nativePairs i)
    owned : (o : Decl (envOf cs) KRelation) -> Decl (envOf cs) KRelation -> ResolvedInclusion cs -> Column cs o -> AccFold
         -> Integer -> List Accumulation
    owned o m inc col f z = case (tableOf cs o, tableOf cs m) of
      (Found ot, Found mt) => [MkAccumulation ot (columnIn cs col) mt (familyOn inc) AllMembers f z]
      _ => []
    foldOf : CheckedFold cs -> Lookup AccFold
    foldOf (MkCheckedFold _ _ _ MonoidCount _ _ _ Nothing _ _) = Found FoldCount
    foldOf (MkCheckedFold _ _ _ MonoidSum _ _ (StepOf _ c) Nothing _ _) = Found (FoldSum (columnIn cs c))
    foldOf (MkCheckedFold _ _ _ MonoidMax _ _ (StepOf _ c) Nothing _ _) = Found (FoldMax (columnIn cs c))
    foldOf _ = Missing
    seqAndFoldAccs : List Accumulation
    seqAndFoldAccs =
      concatMap (\q => owned q.owner q.member q.inclusion q.count FoldCount 0) (checkedSequences cs)
      ++ concatMap (\f => case (foldOf f, findFirst (\q => nativePath q.inclusion == f.family) (checkedSequences cs)) of
                             (Found af, Found q) => owned f.owner f.member q.inclusion f.end af (identity f.admits)
                             _ => []) (checkedFolds cs)
    -- A hierarchy's group ends with (parent, start), the unique pair whose child and parent columns differ; start > 0
    -- picks non-root members so the root row (start = 0, parent = 0) never counts itself.
    hierarchyAcc : CheckedHierarchy cs -> CrossDecided (List Accumulation)
    hierarchyAcc q =
      let startCol = findFirst (\pr => columnPos pr.childColumn /= columnPos pr.parentColumn) (neToList q.group) in
      case (tableOf cs q.relation, startCol) of
        (Found t, Found pr) =>
          let pairs = neMap (\p => (columnIn cs p.childColumn, columnIn cs p.parentColumn)) q.group in
          Right [MkAccumulation t (columnIn cs q.count) t pairs (HierarchyMembers (columnIn cs pr.parentColumn)) FoldCount 0]
        _ => Left [unnamed q.relation]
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

||| Level-by-level Kahn topological waves of filled tables over their snapshot dependencies (`o.deps`): every table in wave
||| `k` depends only on tables in waves `< k`, so all tables in one wave refill in parallel regardless of `ObjKey`
||| order. Refuses a dependency cycle in the snapshot with `SnapshotUnreadable`.
export
fillWaves : List FilledTable -> CrossDecided (List (List FilledTable))
fillWaves [] = Right []
fillWaves fs =
  let keys = map (\ft => ft.table.key) fs
      keySet = foldl (\m, k => insertMap k () m) emptyMap keys
      edges = concatMap (\ft => map (\d => (d, ft.table.key))
                                    (filter (\d => d /= ft.table.key && memberMap d keySet) ft.table.deps)) fs
      g = graphFromEdges keys edges
      vs = vertices g
      succs = \k => lookupOr [] (lookupSuccessors k g)
      indeg0 = foldl (\m, u => foldl (\m', v => insertWithMap (\_, old => S old) v 1 m') m (succs u))
                     (foldl (\m, v => insertMap v 0 m) emptyMap vs) vs
      ready0 = filter (\v => lookupOr 0 (lookupMap v indeg0) == 0) vs
      objsOf = \k => filter (\ft => ft.table.key == k) fs in
  case runWaves (S (length vs)) succs ready0 indeg0 [] of
    Found ws => Right (map (concatMap objsOf) ws)
    Missing => Left [MkRefusal (InSnapshot [AtKey "objects"]) (SnapshotUnreadable "acyclic stored derived fill dependencies")]
  where
    releaseSuccs : List ObjKey -> TotalMap ObjKey Nat -> TotalMap ObjKey () -> (TotalMap ObjKey Nat, TotalMap ObjKey ())
    releaseSuccs [] dm nr = (dm, nr)
    releaseSuccs (v :: vs) dm nr = case lookupMap v dm of
      Found (S Z) => releaseSuccs vs (insertMap v 0 dm) (insertMap v () nr)
      Found (S k) => releaseSuccs vs (insertMap v k dm) nr
      _ => releaseSuccs vs dm nr
    releaseWave : (ObjKey -> List ObjKey) -> List ObjKey -> TotalMap ObjKey Nat -> TotalMap ObjKey ()
               -> (TotalMap ObjKey Nat, TotalMap ObjKey ())
    releaseWave _ [] dm nr = (dm, nr)
    releaseWave succs (u :: us) dm nr =
      let (dm', nr') = releaseSuccs (succs u) dm nr in
      releaseWave succs us dm' nr'
    -- Fuel: at most |V| non-empty waves plus one final empty-wave check.
    runWaves : Nat -> (ObjKey -> List ObjKey) -> List ObjKey -> TotalMap ObjKey Nat -> List (List ObjKey)
            -> Lookup (List (List ObjKey))
    runWaves Z _ _ _ _ = Missing
    runWaves (S f) succs [] dm acc =
      if reduceMap (\hasPos, _, deg => hasPos || deg > 0) False dm
        then Missing
        else Found (reverse acc)
    runWaves (S f) succs wave@(_ :: _) dm acc =
      let (dm', nextReady) = releaseWave succs wave dm emptyMap in
      runWaves f succs (mapKeys nextReady) dm' (wave :: acc)

||| The crossing of the source into the installation the snapshot holds, or every refusal.
||| Accepts the expanded description (`desc`, with den flows lowered) so den base and derived tables are accounted for.
export
crossingOfDesc : SemanticDesc -> Snapshot -> CarryFacts -> List LawCheck -> SourceRead -> CrossDecided Crossing
crossingOfDesc desc s facts laws src = case src.format of
  FormatUndeclared => Left [cross [AtKey "format"] CrossSourceUndeclared]
  FormatOf layout =>
    case (snapshotRelationsOf True desc s facts.keys, snapshotRelationsOf False desc s facts.keys) of
      (Right next, Right storedDerived) => decide layout next storedDerived
      (nRes, dRes) => Left (either id (const []) nRes ++ either id (const []) dRes)
  where
    schemas : List CatalogName
    -- The database-wide extension schema is installed outside the per-root snapshot.
    schemas = catalogName (spell (Fixed ExtensionsSchema)) ::
              mapMaybe (\o => case o.key of { SchemaKey n => Just n; _ => Nothing }) (snapshotObjects s)
    watchFloorKey : ObjKey
    watchFloorKey = TypeRelKey (catalogQual (spellIn (InternalsSchema (snapshotRoot s)) (Fixed WatchFloorTable)))
    onAny : List QualCatalog -> ObjKey -> Bool
    onAny ts (TypeRelKey q) = elem q ts
    onAny _ _ = False
    fillTables : List FilledTable -> List QualCatalog
    fillTables = mapMaybe (\ft => case ft.table.key of { TypeRelKey q => Just q; _ => Nothing })
    -- Every non-FK law whose underlying physical tables (base or Stored derived) overlap the carried, newly-empty or
    -- refilled tables (or read no physical table, e.g. constant-only derived relations): Computed/Elided derived sides
    -- are never dropped because LawCheck carries their expanded queries and transitive physical table dependencies.
    touching : List Carry -> List NextRelation -> List FilledTable -> List LawCheck
    touching cs emptyTs fills =
      let ts = map (\c => c.next.table) cs ++ map (.table) emptyTs ++ fillTables fills in
      filter (\l => let pts = lawPhysicalTables l in null pts || any (\t => elem (catalogQual t) ts) pts) laws
    indexesOf : StoredObject -> List StoredObject
    indexesOf o = filter (\ix => case ix of
                                   MkStoredObject _ KIndex _ _ _ _ (OwnedBy _ owner) _ _ => owner == o.key
                                   _ => False) (snapshotObjects s)
    bulkOf : List Carry -> CrossDecided Rebuilt
    bulkOf cs =
      let ts = map (\c => c.next.table) cs
          index : StoredObject -> Bool
          index (MkStoredObject _ KIndex _ _ _ _ (OwnedBy _ owner) _ _) = onAny ts owner
          index _ = False
          foreignKey : StoredObject -> Bool
          foreignKey (MkStoredObject _ KForeignKey deps _ _ _ (OwnedBy _ owner) _ _) = onAny ts owner || any (onAny ts) deps
          foreignKey _ = False
          -- Exclude watch_floor (populated once by 1_init with pg_current_xact_id(), reading no carried table).
          filled : StoredObject -> Bool
          filled (MkStoredObject k KTable _ _ _ (TableParts _ _ _ _ (TableFilled _)) _ _ _) = k /= watchFloorKey
          filled _ = False
          tableConstraintsFor : QualCatalog -> Lookup TableConstraints
          tableConstraintsFor q = firstFound (\o => case o of
            MkStoredObject k KTable _ _ _ (TableParts _ _ pk ks _) _ _ _ =>
              if k == TypeRelKey q then Found (MkTableConstraints q pk ks) else Missing
            _ => Missing) (snapshotObjects s)
          tcs = filterMapLookup (\c => tableConstraintsFor c.next.table) cs
          fts = map (\o => MkFilledTable o (indexesOf o)) (filter filled (snapshotObjects s)) in
      map (\ws => MkRebuilt tcs (filter index (snapshotObjects s)) (filter foreignKey (snapshotObjects s)) ws)
          (fillWaves fts)
    relations : List (Name, Name, Bool)
    relations = relationsOf desc
    -- The Next relation a v1 relation of a layer lands on (its layer renamed); one of the internals lands on none.
    target : V1Relation -> Lookup (Name, Name)
    target v = case v.placement of
      InLayer l => Found (renamed src.renames l, v.relation)
      InInternals => Missing
    named : NextRelation -> (Name, Name)
    named n = (textName n.name.schema.schemaText, textName n.name.name.userNameText)
    sourcesOf : NextRelation -> List V1Relation
    sourcesOf n = filter (\v => target v == Found (named n)) src.relations
    matchesEmpty : EmptyTarget -> NextRelation -> Bool
    matchesEmpty e n = e.layer.text == n.name.schema.schemaText && e.relation.text == n.name.name.userNameText
    isDeclaredEmpty : NextRelation -> Bool
    isDeclaredEmpty n = any (\e => matchesEmpty e n) src.emptyNext
    renameFaults : List Refusal
    renameFaults =
      concatMap (\r => (if any (\l => r.from == l.name) src.layers then [] else [cross r.at (CrossRenameUnheld r.from)])
                       ++ (if elem r.to (layerNames desc) then [] else [cross r.at (CrossRenameUnheld r.to)]))
                src.renames
    -- A replacement login must belong to the contract that survives this crossing.
    contractLogins : List CatalogName
    contractLogins = map (.login) (forget (contractMembers (snapshotCurrent s)))
    loginFaults : List Refusal
    loginFaults = concatMap (\g => if any (\l => catalogText l == g.to.text) contractLogins then [] else [cross g.at (CrossLoginUnheld g.to)]) src.logins
    -- A v1 relation's column of a Next column, by v1's spelling of its name.
    v1ColumnOf : V1Relation -> CatalogName -> Lookup CatalogName
    v1ColumnOf v n = case findFirst (\c => catalogText c.column == v1Spelled (catalogText n)) v.columns of
      Found c => Found c.column
      Missing => Missing
    -- A v1 relation Next computes (a derived or imported relation of its description): its rows are Next's to derive.
    computed : V1Relation -> Bool
    computed v = case target v of
      Found t => any (\(l, r, b) => not b && (l, r) == t) relations
      Missing => any (\(_, r, b) => not b && r == v.relation) relations
    decide : V1Layout -> List NextRelation -> List NextRelation -> CrossDecided Crossing
    decide layout next storedDerived =
      let staticFaults = namespaceConflicts schemas src ++ renameFaults ++ emptyNextFaults ++ twice ++ derivedPairTwice ++ loginFaults in
      case (staticFaults, allOf (map carriedOf next), allOf (map derivedCheckOf src.derivedPairs)) of
        ([], Right cs, Right dcs) =>
          let carries = concat cs
              emptyTs = filter isDeclaredEmpty next in
          map (\rebuilt => MkCrossing layout carries emptyTs (concat dcs) (filter mustBeEmpty src.relations)
                                      src.logins facts.heads facts.foundings rebuilt (touching carries emptyTs (concat rebuilt.fillWaves)))
              (bulkOf carries)
        (rs, cRes, dRes) => Left (rs ++ either id (const []) cRes ++ either id (const []) dRes)
      where
        emptyNextFaults : List Refusal
        emptyNextFaults = go [] src.emptyNext
          where
            go : List (Name, Name) -> List EmptyTarget -> List Refusal
            go _ [] = []
            go seen (e :: es) =
              let key = (e.layer, e.relation)
                  label = textName (e.layer.text ++ "." ++ e.relation.text)
                  badEntry = elem key seen || case findFirst (matchesEmpty e) next of
                               Missing => True
                               Found n => not (null (sourcesOf n)) in
              (if badEntry then [cross e.at (CrossEmptyUnheld label)] else []) ++ go (key :: seen) es
        twice : List Refusal
        twice = concatMap (\n => case sourcesOf n of { (_ :: v :: _) => [cross v.at (CrossSourceTwice n.name)]; _ => [] }) next
        derivedPairTwice : List Refusal
        derivedPairTwice = go [] src.derivedPairs
          where
            go : List QualCatalog -> List DerivedPair -> List Refusal
            go _ [] = []
            go seen (dp :: dps) =
              let dup = if elem dp.next seen
                          then case findFirst (\nr => nr.table == dp.next) storedDerived of
                                 Found nr => [cross dp.at (CrossSourceTwice nr.name)]
                                 Missing => [cross dp.at (CrossDerivedPairUnheld (textName (catalogText dp.next.schema ++ "." ++ catalogText dp.next.name)))]
                          else [] in
              dup ++ go (dp.next :: seen) dps
        -- An owner column's accumulation, read against the owner's and its member's v1 sources: Missing where the column is
        -- no accumulator, or a pair's/scope's column has no v1 column, or the member has no v1 source and is not declared empty.
        accumulating : NextRelation -> V1Relation -> StoredColumn -> Lookup Accumulating
        accumulating n v c = case findFirst (\a => a.owner == n.table && a.column == c.name) facts.accumulations of
          Missing => Missing
          Found a =>
            let memberRel = findFirst (\m => m.table == a.member) next
                members = case memberRel of
                  Found mr => sourcesOf mr
                  Missing => []
                base = nextBaseOf (nextStoredOf (snapshotCodebook s) (snapshotObjects s) c) in
            case members of
              [mv] =>
                let pairs = map (\(mc, oc) => (v1ColumnOf mv mc, v1ColumnOf v oc)) (neToList a.on)
                    fold = case a.fold of { FoldCount => Found FoldCount; FoldSum x => mapLookup FoldSum (v1ColumnOf mv x); FoldMax x => mapLookup FoldMax (v1ColumnOf mv x) }
                    scope = case a.scope of { AllMembers => Found AllMembers; HierarchyMembers sc => mapLookup HierarchyMembers (v1ColumnOf mv sc) } in
                case (allFound pairs, fold, scope) of
                  (Found ps, Found f, Found sc) => Found (MkAccumulating v.table (Found mv.table) ps sc f a.identity base)
                  _ => Missing
              [] => case memberRel of
                Found mr => if isDeclaredEmpty mr then Found (MkAccumulating v.table Missing [] AllMembers FoldCount a.identity base) else Missing
                Missing => Missing
              (_ :: _ :: _) => Missing
        accsFor : NextRelation -> SourceAccumulations
        accsFor n = case sourcesOf n of
          [v] => filterMapLookup (\c => case (v1ColumnOf v c.name, accumulating n v c) of
                     (Found col, Found a) => Found (col, a)
                     _ => Missing) (neToList n.columns)
          _ => []
        sourceAccs : SourceAccumulations
        sourceAccs = concatMap accsFor next
        chainsFor : V1Relation -> List Membership
        chainsFor v = filterMapLookup (membership src.relations sourceAccs v) v.chains
        layouts : List VariantLayout
        layouts = case layout of { H14 => facts.variants; _ => [] }
        carriedOf : NextRelation -> CrossDecided (List Carry)
        carriedOf n = case sourcesOf n of
          [v] =>
            let unresolved : StoredColumn -> Bool
                unresolved = \c => any (\a => a.owner == n.table && a.column == c.name) facts.accumulations && isMissing (accumulating n v c) in
            case findFirst unresolved (neToList n.columns) of
              Found c => Left [cross v.at (CrossNotCarried n.name (UnresolvedAccumulation (textName (catalogText c.name))))]
              Missing => map (\c => [c]) (carryOf layouts (chainsFor v) src.rosters (snapshotObjects s) (snapshotCodebook s) (accumulating n v) n v)
          [] => if isDeclaredEmpty n then Right []
                else Left [cross [AtKey "relations"] (CrossSourceMissing n.name)]
          (_ :: _ :: _) => Right []
        derivedCheckOf : DerivedPair -> CrossDecided (List Carry)
        derivedCheckOf dp =
          let v1Label = textName (catalogText dp.v1.schema ++ "." ++ catalogText dp.v1.name)
              nextLabel = textName (catalogText dp.next.schema ++ "." ++ catalogText dp.next.name) in
          case (findFirst (\v => v.table == dp.v1) src.relations, findFirst (\nr => nr.table == dp.next) storedDerived) of
            (Found vr, Found nr) => map (\c => [c]) (carryOf layouts [] src.rosters (snapshotObjects s) (snapshotCodebook s) (const Missing) nr vr)
            (Missing, Found _) => Left [cross (dp.at ++ [AtKey "v1Table"]) (CrossDerivedPairUnheld v1Label)]
            (Found _, Missing) => Left [cross (dp.at ++ [AtKey "nextTable"]) (CrossDerivedPairUnheld nextLabel)]
            (Missing, Missing) => Left [cross (dp.at ++ [AtKey "v1Table"]) (CrossDerivedPairUnheld v1Label),
                                        cross (dp.at ++ [AtKey "nextTable"]) (CrossDerivedPairUnheld nextLabel)]
        -- What is neither carried into a Next table nor computed by Next must hold no row.
        -- A v1 stored derived relation (its internals) never: its rows are a function of v1's base rows, which are carried,
        -- and Next derives what it declares from them; none of them is data the crossing could lose.
        mustBeEmpty : V1Relation -> Bool
        mustBeEmpty v = case v.placement of
          InInternals => False
          InLayer _ => not (computed v) && not (any (\n => Found (named n) == target v) next)

export
crossingOf : Snapshot -> CarryFacts -> List LawCheck -> SourceRead -> CrossDecided Crossing
crossingOf s = crossingOfDesc (snapshotDesc s) s

-- The folder's statements --------------------------------------------------------------------------------------------

||| The same checked conversion supplies the value for insertion and comparison,
||| and a predicate for source validation. Empty arrays have an explicit type.
data VariantPart = SumValue | SourceValid

variantProjection : VariantPart -> V1Column -> VariantMove -> String
variantProjection part v m =
  let col = sqlName v.column
      tag = "(" ++ col ++ ").tag"
      attr = \f => "(" ++ col ++ ")." ++ sqlName (the PayloadField f).attribute
      mapped = \x, ps => "(CASE " ++ x ++ concatMap (\(a, b) => " WHEN " ++ show a ++ " THEN " ++ show b) (the (List (Nat, Nat)) ps) ++ " END)::int2"
      field = \f => case (the PayloadField f).conversion of { SameBase => attr f; MapCode ps => mapped (attr f) ps }
      casted = \f => field f ++ "::" ++ printType f.targetType
      held = \n, f => "(CASE WHEN " ++ tag ++ " = " ++ show (the Nat n) ++ " THEN " ++ field f
                       ++ " IS NOT NULL ELSE " ++ attr f ++ " IS NULL END)"
      slot = \n, p => ", CASE WHEN " ++ tag ++ " = " ++ show (the Nat n) ++ " THEN ARRAY[ROW("
                      ++ joinBy ", " (map casted (the Payload p).fields) ++ ")::" ++ printQual p.composite
                      ++ "] ELSE ARRAY[]::" ++ printQual p.composite ++ "[] END"
      arm = \c => concatMap (slot (the Choice c).sourceCode) c.slots in
  case part of
    SumValue =>
      let code = mapped tag (map (\c => (c.sourceCode, c.targetCode)) m.choices) in
      "ROW(" ++ code ++ "::" ++ printQual m.tagType ++ concatMap arm m.choices ++ ")::" ++ printQual m.domain
    SourceValid =>
      let guards = concatMap (\c => map (held c.sourceCode) (fieldsOf c)) m.choices in
      joinBy " AND " ((tag ++ " IN (" ++ joinBy ", " (map (show . (.sourceCode)) m.choices) ++ ")") :: guards)

||| A recoded column read at Next's codes: bare `v::int2` only when `CodeIdentity` (every v1 slot live and identical to
||| Next's code), an explicit `CASE` with no `ELSE` when `CodeMap` (mapping any retired/unmapped code to NULL so NOT NULL
||| refuses it), or `NULL::int2` when `CodeNone`.
export
recodeExpr : V1Column -> CodeRecode -> String
recodeExpr v CodeIdentity = sqlName v.column ++ "::int2"
recodeExpr v (CodeMap ps) =
  "(CASE " ++ sqlName v.column ++ "::int2 " ++ concatMap (\(a, b) => "WHEN " ++ show a ++ " THEN " ++ show b ++ " ") (neToList ps) ++ "END)::int2"
recodeExpr _ CodeNone = "NULL::int2"

-- An accumulator's value for the v1 owner row the INSERT reads: the monoid over the member's v1 rows its key pairs
-- with (restricted to start > 0 for hierarchies so a root row never counts itself), the identity over none.
accumulatedExpr : Accumulating -> String
accumulatedExpr a = case (a.member, a.on) of
  (Found m, p :: ps) =>
    let agg = case a.fold of { FoldCount => "pg_catalog.count(*)"; FoldSum c => "pg_catalog.sum(m." ++ sqlName c ++ ")"; FoldMax c => "pg_catalog.max(m." ++ sqlName c ++ ")" }
        eq = \(mc, oc) => "m." ++ sqlName mc ++ " = " ++ sqlQual a.owner ++ "." ++ sqlName oc
        scopePred = case a.scope of { AllMembers => []; HierarchyMembers sc => ["m." ++ sqlName sc ++ " > 0"] } in
    "coalesce((SELECT " ++ agg ++ " FROM " ++ sqlQual m ++ " AS m WHERE " ++ joinBy " AND " (scopePred ++ map eq (p :: ps)) ++ "), " ++ show a.identity ++ ")"
  _ => show a.identity

-- Keep the source of each value and the type at which it is read until rendering.
-- An insert casts to the stored column, whereas a comparison reads both sides at
-- the old base type (or at the new code for an enumeration).
data ReadValue
  = ReadColumn CatalogName
  | ReadVariant V1Column VariantMove
  | ReadCode V1Column CodeRecode
  | ReadTotal Accumulating

data Projection
  = Uncast ReadValue
  | ToColumn ReadValue StoredColumn
  | AtBase ReadValue Name
  | AtCode CatalogName

projectedValue : Projection -> String
projectedValue expr =
  let readValue = \v => case the ReadValue v of
        ReadColumn n => sqlName n
        ReadVariant v m => variantProjection SumValue v m
        ReadCode v codes => recodeExpr v codes
        ReadTotal a => accumulatedExpr a in
  case expr of
    Uncast v => readValue v
    ToColumn v c => readValue v ++ "::" ++ c.type
    AtBase v base => readValue v ++ "::" ++ base.text
    AtCode n => sqlName n ++ "::int2"

-- A recomputed column is filled by Next.
inserted : (cs : List StoredColumn) -> All Move cs -> List (CatalogName, Projection)
inserted [] [] = []
inserted (c :: cs) (Converted v m _ :: ms) = (c.name, Uncast (ReadVariant v m)) :: inserted cs ms
inserted (c :: cs) (Copied v _ :: ms) = (c.name, ToColumn (ReadColumn v.column) c) :: inserted cs ms
inserted (c :: cs) (Recoded v codes _ :: ms) = (c.name, ToColumn (ReadCode v codes) c) :: inserted cs ms
inserted (c :: cs) (Recomputed _ _ :: ms) = inserted cs ms
inserted (c :: cs) (Reconciled _ a _ :: ms) = (c.name, ToColumn (ReadTotal a) c) :: inserted cs ms
inserted (c :: cs) (Accumulated a _ :: ms) = (c.name, ToColumn (ReadTotal a) c) :: inserted cs ms

compared : (cs : List StoredColumn) -> All Move cs -> List (Projection, Projection)
compared [] [] = []
compared (c :: cs) (Converted v m _ :: ms) = (Uncast (ReadColumn c.name), Uncast (ReadVariant v m)) :: compared cs ms
compared (c :: cs) (Recoded v codes _ :: ms) = (AtCode c.name, Uncast (ReadCode v codes)) :: compared cs ms
compared (c :: cs) (Reconciled v a _ :: ms) = (AtBase (ReadColumn c.name) a.base, AtBase (ReadColumn v.column) a.base) :: compared cs ms
compared (c :: cs) (Accumulated a _ :: ms) = (AtBase (ReadColumn c.name) a.base, AtBase (ReadTotal a) a.base) :: compared cs ms
compared (c :: cs) (Copied v _ :: ms) = let base = v1BaseOf v.stored in (AtBase (ReadColumn c.name) base, AtBase (ReadColumn v.column) base) :: compared cs ms
compared (c :: cs) (Recomputed v _ :: ms) = let base = v1BaseOf v.stored in (AtBase (ReadColumn c.name) base, AtBase (ReadColumn v.column) base) :: compared cs ms

-- Each reconciled total reads the original owner column as well as folding its members.
carriedV1Cols : {0 cs : List StoredColumn} -> All Move cs -> List CatalogName
carriedV1Cols [] = []
carriedV1Cols (Converted v _ _ :: ms) = v.column :: carriedV1Cols ms
carriedV1Cols (Copied v _ :: ms) = v.column :: carriedV1Cols ms
carriedV1Cols (Recoded v _ _ :: ms) = v.column :: carriedV1Cols ms
carriedV1Cols (Recomputed v _ :: ms) = v.column :: carriedV1Cols ms
carriedV1Cols (Reconciled v _ _ :: ms) = v.column :: carriedV1Cols ms
carriedV1Cols (Accumulated _ _ :: ms) = carriedV1Cols ms

-- A phase accepts complete statements only. The body of a DO block stays together,
-- including its local variables, even when a phase is run by several workers.
data Declares = DeclaresNothing | DeclaresDiffers | DeclaresLogins

data Destination = FillTarget QualCatalog | SeedTarget QualCatalog | RelationTarget NextRelation

data Guard
  = EmptySource V1Relation
  | EmptyDestination Destination
  | CheckMembership QualCatalog Membership
  | CheckVariant QualCatalog V1Column VariantMove
  | CheckTotal V1Column Accumulating
  | CheckColumns Carry
  | CheckRows Carry
  | CheckHead HeadSeed
  | CheckFounding FoundSeed
  | CheckLaw LawCheck
  | CheckLogins Crossing

data PlainKind = PrimaryIndex | UniqueIndex

data Command
  = RunStored String
  | InsertRows QualCatalog (List (CatalogName, Projection)) QualCatalog
  | CheckBlock Declares (List Guard)
  | SeedHead HeadSeed
  | SeedFounding FoundSeed
  | CollectStats QualCatalog
  | DisableVacuum QualCatalog
  | RestoreVacuum QualCatalog
  | DropKey QualCatalog CatalogName
  | MakeIndex QualCatalog CatalogName (List Char)
  | UseIndex QualCatalog CatalogName PlainKind
  | AddStoredKey QualCatalog StoredPart
  | AddUnvalidated String
  | ValidateKey QualCatalog CatalogName

insertOf : Carry -> List Command
insertOf c = case inserted (neToList c.next.columns) c.moves of
  [] => []
  ps => [InsertRows c.next.table ps c.source.table]

raise : String -> String
raise m = "RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = " ++ sqlLiteral m ++ ";"

-- Each original stored total and the independently declared member fold that must justify it.
totalsOf : {0 cs : List StoredColumn} -> All Move cs -> List (V1Column, Accumulating)
totalsOf [] = []
totalsOf (Reconciled v a _ :: ms) = (v, a) :: totalsOf ms
totalsOf (_ :: ms) = totalsOf ms

block : Declares -> List Guard -> List Command
block _ [] = []
block d ls = [CheckBlock d ls]

variantMoves : {0 cs : List StoredColumn} -> All Move cs -> List (V1Column, VariantMove)
variantMoves [] = []
variantMoves (Converted v m _ :: ms) = (v, m) :: variantMoves ms
variantMoves (_ :: ms) = variantMoves ms

-- Live pg_attribute check refusing any non-dropped v1 column outside the carried set that is not STORED generated.
-- Check the catalog before using its columns in a proof. IS DISTINCT FROM refuses a missing
-- stored total. Never include a private row in the diagnostic.
sourceChecksOf : Carry -> List Guard
sourceChecksOf c =
  CheckColumns c :: (map (uncurry CheckTotal) (totalsOf c.moves)
                   ++ map (CheckMembership c.source.table) c.memberships
                   ++ map (uncurry (CheckVariant c.source.table)) (variantMoves c.moves))

data ComparisonSide = AtV1 | AtNext

hashAgg : ComparisonSide -> Carry -> String
hashAgg side c =
  let pairs = compared (neToList c.next.columns) c.moves
      (cols, tbl, alias) = case side of
        AtV1 => (joinBy ", " (map (projectedValue . snd) pairs), c.source.table, "v")
        AtNext => (joinBy ", " (map (projectedValue . fst) pairs), c.next.table, "n") in
  "(SELECT (pg_catalog.count(*)::bigint, "
  ++ "coalesce(pg_catalog.bit_xor(pg_catalog.hashtextextended(r, 0)), 0::bigint), "
  ++ "coalesce(pg_catalog.sum(pg_catalog.hashtextextended(r, 0)), 0::numeric), "
  ++ "coalesce(pg_catalog.sum(pg_catalog.hashtextextended(r, 1)), 0::numeric)) "
  ++ "FROM (SELECT ROW(" ++ cols ++ ")::text AS r FROM " ++ sqlQual tbl ++ ") AS " ++ alias ++ ")"

-- Compares Next's and v1's multisets of rows (every column cast to v1's base type, recoded columns at Next's codes)
-- via the parallel aggregate. On a mismatch report only per-side counts. The migration error can reach logs
-- outside the database and must never include private row values.
verifyBlockOf : Carry -> List Command
verifyBlockOf c = block DeclaresDiffers (sourceChecksOf c ++ [CheckRows c])

layoutName : V1Layout -> Name
layoutName T1 = textName "T1, grizzle 2248ec04"
layoutName C4 = textName "C4, grizzle 644629db"
layoutName H14 = textName "H14, grizzle 187ffed3c"

-- The v1 logins the installation's logins replace: none may WRITE a moved v1 table any more, so Next's writers are the
-- one writer from the commit on. A login writes a table through a write privilege (INSERT, UPDATE, DELETE, TRUNCATE)
-- of any role it can act as (its own, an inherited one's, one it can SET ROLE to, transitively, or PUBLIC's), or by
-- EXECUTE, as any of those, on a VOLATILE SECURITY DEFINER function, not a trigger's, whose owner may write one (PostgreSQL refuses a write in a
-- function that is not volatile, and a trigger function is never called), but the session functions the v1 format
-- itself grants every login, in a schema of v1's owner (sessionFunctions: none of them writes a carried table). While one can, the crossing is refused
-- with the REVOKE statements v1's owner runs to end ALL of that login's reach, read from the catalogue: each membership
-- through which it reaches a moved table, each moved table granted to it directly, each granted to PUBLIC. A login that
-- only reads (v1's reader and scan) keeps reading v1 through the copy and is revoked when the readers move. The
-- installer revokes nothing of v1's: it owns nothing outside its installation (the owner fence).

||| The v1 format's own session functions a reading login executes (its internals schema's): each sets its session's
||| claims, checks its snapshot, refuses, or takes its borrow's advisory locks, and none writes a table the crossing
||| carries (each format's seal_session writes only its sessions table). C4 keeps T1's, renamed by its 3_crossing.
sessionFunctions : V1Layout -> List Name
sessionFunctions T1 = map textName ["__claims", "__enter_claims", "__seal_session", "__snapshot_guard", "__refuse", "__borrow", "__borrow_escalating", "__borrow_counts"]
sessionFunctions H14 = map textName ["__claims", "__enter_claims", "__seal_session", "__snapshot_guard", "__refuse", "__borrow", "__borrow_escalating"]
sessionFunctions C4 = map textName ["claims", "enter_claims", "seal_session", "snapshot_guard", "refuse", "borrow", "borrow_escalating", "borrow_counts"]
||| The access, live-session, and prepared-transaction proof for a crossing: none when nothing moved.
||| Runs fail-fast in `01-cross.sql` (before any DROP or INSERT) and again at the end of `02-verify.sql` (before COMMIT):
||| 1. refuses when any uncommitted 2PC prepared transaction exists in `pg_prepared_xacts` for this database;
||| 2. for each declared replaced v1 login, refuses if it does not exist, if it can still write a moved v1 table (naming
|||    every REVOKE: memberships, direct table/column grants, PUBLIC table grants, and direct/PUBLIC
|||    `REVOKE EXECUTE ON FUNCTION` for VOLATILE SECURITY DEFINER writers), or if it is not a read-only login and still
|||    holds a live session in `pg_stat_activity`;
||| 3. refuses if any other live non-self session in `pg_stat_activity` on this database belongs to a role that can write
|||    a moved v1 table.
loginsEnded : Crossing -> List Command
loginsEnded x = case x.carries of
  [] => []
  (_ :: _) => block DeclaresLogins [CheckLogins x]

-- The names and OID expressions that a privilege test can read. A login is
-- always a literal, never interpreted as a catalog alias.
data Actor = GrantedGroup | ActiveSession | NamedLogin Name
data AccessTest = ReadOrWrite | WriteOnly
data Grantee = ActingRole | FunctionOwner | PublicRole

data LoginTest = PreparedTransactions | ReplacedLogin Rename | LiveWriters


loginBody : Crossing -> String
loginBody x =
  let checks = [PreparedTransactions] ++ map ReplacedLogin x.logins ++ [LiveWriters] in
  joinBy "\n" (map checkLogin checks
    ++ ["  IF reached <> '' THEN RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = "
        ++ sqlLiteral "grizzle crossing: v1 logins the installation's logins replace can still write the moved v1 tables, or live writer sessions remain connected; as v1's owner, run each login's statements (which end all of its reach) and end any live writer sessions:"
        ++ " || reached; END IF;"])
  where
    moved : String
    moved = "(VALUES " ++ joinBy ", " (map (\c => "(" ++ sqlLiteral (sqlQual c.source.table) ++ "::pg_catalog.regclass)") x.carries)
            ++ ") AS moved(tbl)"
    -- A privilege on the moved table held as `who`: a row privilege granted on the table or on any of its columns
    -- (has_any_column_privilege: a column-only INSERT or UPDATE writes), or one only a table holds (DELETE, TRUNCATE).
    privilege : AccessTest -> Grantee -> String
    privilege access grantee =
      let who = case grantee of { ActingRole => "a.oid"; FunctionOwner => "p.proowner"; PublicRole => "'public'" }
          rights = case access of { ReadOrWrite => "SELECT, INSERT, UPDATE"; WriteOnly => "INSERT, UPDATE" } in
      "(pg_catalog.has_any_column_privilege(" ++ who ++ ", moved.tbl, '" ++ rights ++ "') OR pg_catalog.has_table_privilege(" ++ who ++ ", moved.tbl, 'DELETE, TRUNCATE'))"
    sessions : String
    sessions = "ARRAY[" ++ joinBy ", " (map (\n => sqlLiteral n.text) (sessionFunctions x.layout)) ++ "]::text[]"
    -- A VOLATILE SECURITY DEFINER function (not a trigger's, and not one of the v1 format's own session functions)
    -- whose owner may write the moved table.
    definerFn : String
    definerFn = "p.prosecdef AND p.provolatile = 'v' AND p.prorettype <> 'pg_catalog.trigger'::pg_catalog.regtype AND NOT (p.proname = ANY (" ++ sessions ++ ") AND ns.nspowner = (SELECT relowner FROM pg_catalog.pg_class WHERE oid = moved.tbl)) AND " ++ privilege WriteOnly FunctionOwner
    -- The one set of roles a role can act as: those whose privileges it holds (pg_has_role USAGE, through INHERIT
    -- memberships) and those it can SET ROLE to (SET, through set_option memberships, transitively), itself among
    -- them. v1's logins are NOINHERIT and reach their groups by SET ROLE alone, so a check of the login's own
    -- privileges would see none of what it can do; every check below reads this set, and PUBLIC's grants with it
    -- (has_*_privilege counts PUBLIC for every role).
    actsTo : AccessTest -> Actor -> String
    actsTo held actor =
      let who = case actor of { GrantedGroup => "g.oid"; ActiveSession => "sa.usesysid"; NamedLogin n => sqlLiteral n.text } in
      let roles = "SELECT r.oid FROM pg_catalog.pg_roles r WHERE pg_catalog.pg_has_role(" ++ who ++ ", r.oid, 'USAGE') OR pg_catalog.pg_has_role(" ++ who ++ ", r.oid, 'SET')" in
      -- What a role acting as `a.oid` can do to the moved table: the table privilege `held`, or EXECUTE on a definer writer.
      let can = "(" ++ privilege held ActingRole ++ " OR EXISTS (SELECT FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace ns ON ns.oid = p.pronamespace WHERE "
               ++ definerFn ++ " AND pg_catalog.has_function_privilege(a.oid, p.oid, 'EXECUTE')))" in
      "EXISTS (SELECT FROM (" ++ roles ++ ") AS a(oid) WHERE " ++ can ++ ")"
    checkLogin : LoginTest -> String
    checkLogin PreparedTransactions =
      "  IF EXISTS (SELECT FROM pg_catalog.pg_prepared_xacts WHERE database = pg_catalog.current_database()) THEN "
      ++ "SELECT pg_catalog.string_agg(gid || ' (owner=' || owner::text || ')', ', ' ORDER BY prepared, gid) INTO active "
      ++ "FROM pg_catalog.pg_prepared_xacts WHERE database = pg_catalog.current_database(); "
      ++ "RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = "
      ++ sqlLiteral "grizzle crossing: prepared transactions exist in this database; commit or roll back every pg_prepared_xacts entry before crossing: "
      ++ " || coalesce(active, '(completed concurrently)'); END IF;"
    checkLogin (ReplacedLogin g) =
      let l = sqlLiteral g.from.text
          self = "(SELECT oid FROM pg_catalog.pg_roles WHERE rolname = " ++ l ++ ")"
          memberships = "SELECT pg_catalog.format('REVOKE %I FROM %I;', g.rolname, " ++ l ++ ") FROM pg_catalog.pg_auth_members m JOIN pg_catalog.pg_roles g ON g.oid = m.roleid CROSS JOIN " ++ moved
                        ++ " WHERE m.member = " ++ self ++ " AND " ++ actsTo ReadOrWrite GrantedGroup
          direct = "SELECT pg_catalog.format('REVOKE ALL ON TABLE %s FROM %I;', moved.tbl, " ++ l ++ ") FROM " ++ moved
                   ++ " WHERE EXISTS (SELECT FROM pg_catalog.aclexplode(coalesce((SELECT relacl FROM pg_catalog.pg_class WHERE oid = moved.tbl), pg_catalog.acldefault('r', (SELECT relowner FROM pg_catalog.pg_class WHERE oid = moved.tbl)))) AS a WHERE a.grantee = " ++ self ++ ")"
                   -- a column's own grant (revoking the table's privilege revokes the columns' too)
                   ++ " OR EXISTS (SELECT FROM pg_catalog.pg_attribute att CROSS JOIN LATERAL pg_catalog.aclexplode(att.attacl) AS a WHERE att.attrelid = moved.tbl AND att.attacl IS NOT NULL AND a.grantee = " ++ self ++ ")"
          toPublic = "SELECT pg_catalog.format('REVOKE ALL ON TABLE %s FROM PUBLIC;', moved.tbl) FROM " ++ moved
                   ++ " WHERE " ++ privilege ReadOrWrite PublicRole
          directFn = "SELECT pg_catalog.format('REVOKE EXECUTE ON FUNCTION %I.%I(%s) FROM %I;', ns.nspname, p.proname, pg_catalog.pg_get_function_identity_arguments(p.oid), " ++ l ++ ")"
                     ++ " FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace ns ON ns.oid = p.pronamespace CROSS JOIN " ++ moved
                     ++ " WHERE " ++ definerFn
                     ++ " AND EXISTS (SELECT FROM pg_catalog.aclexplode(coalesce(p.proacl, pg_catalog.acldefault('f', p.proowner))) AS a WHERE a.grantee = " ++ self ++ " AND a.privilege_type = 'EXECUTE')"
          publicFn = "SELECT pg_catalog.format('REVOKE EXECUTE ON FUNCTION %I.%I(%s) FROM PUBLIC;', ns.nspname, p.proname, pg_catalog.pg_get_function_identity_arguments(p.oid))"
                     ++ " FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace ns ON ns.oid = p.pronamespace CROSS JOIN " ++ moved
                     ++ " WHERE " ++ definerFn
                     ++ " AND pg_catalog.has_function_privilege('public', p.oid, 'EXECUTE')"
          writing = "SELECT FROM " ++ moved ++ " WHERE " ++ actsTo WriteOnly (NamedLogin g.from)
          reading = "SELECT FROM " ++ moved ++ " WHERE " ++ actsTo ReadOrWrite (NamedLogin g.from)
          liveOfLogin = "FROM pg_catalog.pg_stat_activity sa WHERE sa.datname = pg_catalog.current_database() AND sa.pid <> pg_catalog.pg_backend_pid() AND sa.leader_pid IS DISTINCT FROM pg_catalog.pg_backend_pid() AND sa.usename = " ++ l
          what = "the v1 login " ++ g.from.text ++ ", which " ++ g.to.text ++ " replaces" in
      "  IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = " ++ l ++ ") THEN "
      ++ raise ("grizzle crossing: no role is named " ++ g.from.text ++ ", the v1 login " ++ g.to.text ++ " is declared to replace") ++ " END IF;\n"
      ++ "  SELECT pg_catalog.string_agg(s, E'\\n' ORDER BY s) INTO fix FROM (" ++ memberships ++ " UNION " ++ direct ++ " UNION " ++ toPublic ++ " UNION " ++ directFn ++ " UNION " ++ publicFn ++ ") AS fixes(s);\n"
      ++ "  IF EXISTS (" ++ writing ++ ") THEN reached := reached || E'\\n' || "
      ++ sqlLiteral (what ++ ":") ++ " || E'\\n' || coalesce(fix, "
      ++ sqlLiteral "(no grant or membership reaches them: it owns them, or is a superuser)" ++ "); END IF;\n"
      ++ "  IF (EXISTS (" ++ writing ++ ") OR NOT EXISTS (" ++ reading ++ ")) AND EXISTS (SELECT " ++ liveOfLogin ++ ") THEN "
      ++ "SELECT pg_catalog.string_agg(sa.pid::text, ', ' ORDER BY sa.pid) INTO active " ++ liveOfLogin ++ "; "
      ++ "reached := reached || E'\\n' || " ++ sqlLiteral ("live session(s) of " ++ what ++ " still connected (pids: ")
      ++ " || coalesce(active, '(ended concurrently)') || " ++ sqlLiteral "); disconnect or terminate them before crossing" ++ "; END IF;\n"
      ++ "  IF EXISTS (" ++ reading ++ ") AND NOT EXISTS (" ++ writing ++ ") AND EXISTS (SELECT " ++ liveOfLogin ++ " AND sa.backend_xid IS NOT NULL) THEN "
      ++ "SELECT pg_catalog.string_agg(sa.pid::text, ', ' ORDER BY sa.pid) INTO active " ++ liveOfLogin ++ " AND sa.backend_xid IS NOT NULL; "
      ++ "reached := reached || E'\\n' || " ++ sqlLiteral ("live write-XID session(s) of read-retaining " ++ what ++ " still active (pids: ")
      ++ " || coalesce(active, '(ended concurrently)') || " ++ sqlLiteral "); disconnect or terminate them before crossing" ++ "; END IF;"
    checkLogin LiveWriters =
      let excl = case x.logins of
            [] => ""
            ls => " AND sa.usename::text <> ALL (ARRAY[" ++ joinBy ", " (map (\g => sqlLiteral g.from.text) ls) ++ "]::text[])" in
      "  SELECT pg_catalog.string_agg(sa.usename::text || ' (pid ' || sa.pid::text || ')', ', ' ORDER BY sa.usename, sa.pid) INTO active"
      ++ " FROM pg_catalog.pg_stat_activity sa"
      ++ " WHERE sa.datname = pg_catalog.current_database()"
      ++ " AND sa.pid <> pg_catalog.pg_backend_pid()"
      ++ " AND sa.leader_pid IS DISTINCT FROM pg_catalog.pg_backend_pid()"
      ++ " AND sa.usesysid IS NOT NULL"
      ++ " AND coalesce(sa.backend_type, 'client backend') = 'client backend'"
      ++ excl
      ++ " AND EXISTS (SELECT FROM " ++ moved ++ " WHERE " ++ actsTo WriteOnly ActiveSession ++ ");\n"
      ++ "  IF active IS NOT NULL THEN reached := reached || E'\\n' || "
      ++ sqlLiteral "live session(s) able to write moved v1 tables still connected: "
      ++ " || active || " ++ sqlLiteral "; disconnect or terminate them before crossing" ++ "; END IF;"

-- A head seed's statements: the key's greatest carried stamp, taken by the crossing's transaction; and its check.

xactName : CatalogName
xactName = catalogName (spell (Fixed XactColumn))

headName : CatalogName
headName = catalogName (spell (Fixed ClockHeadColumn))

-- Every source's key and stamp, as one set of rows (k1 .. kn, s).
stampRows : HeadSeed -> String
stampRows h = joinBy " UNION ALL " (map (\src => "SELECT " ++ joinBy ", " (map sqlName (neToList src.keys) ++ [sqlName src.stamp])
                                                  ++ " FROM " ++ sqlQual src.table) h.sources)

-- Key columns, listed.
columnsOf : NonEmpty CatalogName -> String
columnsOf ks = joinBy ", " (map sqlName (neToList ks))

-- Take each clock head's greatest carried stamp and each founding table's keys in the crossing transaction.
seeds : Crossing -> List Command
seeds x =
  concatMap (\h => case h.sources of { [] => []; _ => [SeedHead h] }) x.heads
  ++ concatMap (\fs => case fs.members of { [] => []; _ => [SeedFounding fs] }) x.foundings

-- Bare-heap constraint and index rebuild helpers ---------------------------------------------------------------------
-- Table CHECK and refinement constraints stay intact during the parallel copy so all workers evaluate them in parallel
-- in cache without a subsequent single-threaded full-table VALIDATE scan. Only keys (PK/UNIQUE), secondary indexes, and
-- foreign keys are dropped for bare-heap copy and rebuilt afterward.

isUniqueConstraint : StoredConstraint -> Bool
isUniqueConstraint (MkStoredConstraint UniqueConstraint _) = True
isUniqueConstraint (MkStoredConstraint CheckConstraint _) = False
isUniqueConstraint (MkStoredConstraint (RefinementConstraint _) _) = False

uniquesOf : TableConstraints -> List StoredConstraint
uniquesOf tc = filter isUniqueConstraint tc.constraints

isTemporalKey : StoredPart -> Bool
isTemporalKey p = isInfixOf "WITHOUT OVERLAPS" p.definition || isInfixOf "EXCLUDE USING gist" p.definition

keyWord : PlainKind -> String
keyWord PrimaryIndex = "PRIMARY KEY"
keyWord UniqueIndex = "UNIQUE"

-- Prefer the named and bare spellings before scanning a stored definition.
-- Keep the key suffix as input to MakeIndex. Temporal keys always use ADD.
plainKeyCols : PlainKind -> StoredPart -> Lookup (List Char)
plainKeyCols kind p =
  let kw = keyWord kind ++ " "
      named = unpack ("CONSTRAINT " ++ sqlName p.name ++ " " ++ kw)
      bare = unpack kw
      def = unpack p.definition in
  if isTemporalKey p then Missing else
    case matchPrefix named def of
      Found cols => Found cols
      Missing => case matchPrefix bare def of
        Found cols => Found cols
        Missing => afterInfix bare def
  where
    matchPrefix : List Char -> List Char -> Lookup (List Char)
    matchPrefix [] ys = Found ys
    matchPrefix _ [] = Missing
    matchPrefix (x :: xs) (y :: ys) = if x == y then matchPrefix xs ys else Missing
    afterInfix : List Char -> List Char -> Lookup (List Char)
    afterInfix _ [] = Missing
    afterInfix needle hay@(_ :: rest) = case matchPrefix needle hay of
      Found tail => Found tail
      Missing => afterInfix needle rest

dropTableConstraints : TableConstraints -> List Command
dropTableConstraints tc =
  map (\c => DropKey tc.table c.part.name) (uniquesOf tc)
  ++ [DropKey tc.table tc.primaryKey.name]

createPlainKeyIndex : QualCatalog -> PlainKind -> StoredPart -> List Command
createPlainKeyIndex tbl kind p = case plainKeyCols kind p of
  Found cols => [MakeIndex tbl p.name cols]
  Missing => []

attachKey : QualCatalog -> PlainKind -> StoredPart -> Command
attachKey tbl kind p = case plainKeyCols kind p of
  Found _ => UseIndex tbl p.name kind
  Missing => AddStoredKey tbl p

validateFk : StoredObject -> List Command
validateFk o = case o.key of
  ConstraintKey tbl fkName => [ValidateKey tbl fkName]
  _ => []

renderGuard : Guard -> String
renderGuard (EmptySource v) =
  "  IF EXISTS (SELECT FROM " ++ sqlQual v.table ++ ") THEN "
  ++ raise ("grizzle crossing: v1's " ++ (placementName v.placement).text ++ "." ++ v.relation.text ++ " (" ++ sqlQual v.table
            ++ ") holds rows, and the Next installation holds no relation for them: migrate them at v1, or declare the relation in Next, first")
  ++ " END IF;"

renderGuard (EmptyDestination target) =
  let (q, label) = case target of
        FillTarget q => (q, catalogText q.schema ++ "." ++ catalogText q.name)
        SeedTarget q => (q, sqlQual q)
        RelationTarget n => (n.table, n.name.schema.schemaText ++ "." ++ n.name.name.userNameText) in
  "  IF EXISTS (SELECT FROM " ++ sqlQual q ++ ") THEN "
  ++ raise ("grizzle crossing: Next's " ++ label ++ " already holds rows: the crossing fills a fresh installation once")
  ++ " END IF;"
-- The validated foreign keys establish which fields to read, never that their values
-- agree. Check every predecessor, successor, running sum and owner, including
-- the zero-member case. None of the diagnostics contains a private value.
renderGuard (CheckMembership table m) =
  let member = sqlQual table
      owner = sqlQual m.counter.owner
      pairs = m.counter.on
      key = joinBy ", " (map (\p => "m." ++ sqlName (fst p)) pairs)
      eq = joinBy " AND " (map (\(x, y) => "m." ++ sqlName x ++ " = o." ++ sqlName y) pairs)
      pos = "(pg_catalog.row_number() OVER w - 1)"
      size = "pg_catalog.count(*) OVER (PARTITION BY " ++ key ++ ")"
      indexed = "m." ++ sqlName m.position
      badSum = \s =>
        let step = "m." ++ sqlName s.stepColumn ++ "::pg_catalog.numeric"
            run = "pg_catalog.sum(" ++ step ++ ") OVER w" in
        step ++ " IS NULL OR m." ++ sqlName s.beforeColumn ++ " IS DISTINCT FROM " ++ run ++ " - " ++ step
        ++ " OR m." ++ sqlName s.afterColumn ++ " IS DISTINCT FROM " ++ run
      invalid = joinBy " OR " ([indexed ++ " IS DISTINCT FROM " ++ pos,
                 "m." ++ sqlName m.successor ++ " IS DISTINCT FROM least(" ++ pos ++ " + 1, " ++ size ++ " - 1)",
                 "m." ++ sqlName m.predecessor ++ " IS DISTINCT FROM nullif(" ++ pos ++ ", 0) - 1"] ++ map badSum m.totals) in
  "  IF EXISTS (SELECT FROM " ++ member ++ " m WHERE (SELECT pg_catalog.count(*) FROM " ++ owner ++ " o WHERE " ++ eq ++ ") <> 1)"
  ++ " OR EXISTS (SELECT FROM " ++ owner ++ " o WHERE o." ++ sqlName m.lastColumn
  ++ " IS DISTINCT FROM nullif(o." ++ sqlName m.countColumn ++ ", 0) - 1)"
  ++ " OR EXISTS (SELECT FROM (SELECT (" ++ invalid ++ ") AS wrong FROM " ++ member
  ++ " m WINDOW w AS (PARTITION BY " ++ key ++ " ORDER BY " ++ indexed ++ " ROWS UNBOUNDED PRECEDING)) ranked WHERE ranked.wrong) THEN "
  ++ raise ("grizzle crossing: inconsistent H14 membership of " ++ member ++ " in " ++ owner ++ "." ++ sqlName m.countColumn)
  ++ " END IF;"

renderGuard (CheckVariant tbl v m) =
        "  IF EXISTS (SELECT FROM " ++ sqlQual tbl ++ " WHERE (" ++ variantProjection SourceValid v m ++ ") IS NOT TRUE) THEN "
        ++ raise ("grizzle crossing: invalid H14 variant " ++ sqlQual tbl ++ "." ++ sqlName v.column) ++ " END IF;"
renderGuard (CheckTotal v a) =
        "  IF EXISTS (SELECT FROM " ++ sqlQual a.owner ++ " WHERE " ++ sqlName v.column ++ "::" ++ a.base.text
        ++ " IS DISTINCT FROM " ++ accumulatedExpr a ++ ") THEN "
        ++ raise ("grizzle crossing: stored total " ++ sqlQual a.owner ++ "." ++ sqlName v.column ++ " differs from its members")
        ++ " END IF;"
renderGuard (CheckColumns c) =
  let keptArr = "ARRAY[" ++ joinBy ", " (map (sqlLiteral . catalogText) (carriedV1Cols c.moves ++ concatMap chainColumns c.memberships)) ++ "]::text[]"
      undeclared = "FROM pg_catalog.pg_attribute a WHERE a.attrelid = " ++ sqlLiteral (sqlQual c.source.table)
                   ++ "::pg_catalog.regclass AND a.attnum > 0 AND NOT a.attisdropped AND a.attname::text <> ALL ("
                   ++ keptArr ++ ") AND a.attgenerated <> 's'" in
  "  IF EXISTS (SELECT " ++ undeclared ++ ") THEN "
  ++ "SELECT pg_catalog.string_agg(a.attname || ' (attgenerated=' || pg_catalog.quote_literal(a.attgenerated::text) || ')', ', ' ORDER BY a.attnum) INTO differs "
  ++ undeclared ++ "; "
  ++ "RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = "
  ++ sqlLiteral ("grizzle crossing: v1's " ++ (placementName c.source.placement).text ++ "." ++ c.source.relation.text
                 ++ " (" ++ sqlQual c.source.table ++ ") holds undeclared non-generated columns: ")
  ++ " || differs; END IF;"
renderGuard (CheckRows c) =
  let ps = compared (neToList c.next.columns) c.moves
      nextCols = joinBy ", " (map (projectedValue . fst) ps)
      v1Cols = joinBy ", " (map (projectedValue . snd) ps)
      nextSide = "SELECT " ++ nextCols ++ " FROM " ++ sqlQual c.next.table
      v1Side = "SELECT " ++ v1Cols ++ " FROM " ++ sqlQual c.source.table
      what = "grizzle crossing: Next's " ++ c.next.name.schema.schemaText ++ "." ++ c.next.name.name.userNameText ++ " does not hold exactly the rows of v1's "
             ++ (placementName c.source.placement).text ++ "." ++ c.source.relation.text ++ " (" ++ sqlQual c.source.table ++ ")" in
  "  IF " ++ hashAgg AtNext c
  ++ " IS DISTINCT FROM " ++ hashAgg AtV1 c ++ " THEN "
  ++ "SELECT 'only in Next: ' || (SELECT pg_catalog.count(*) FROM ((" ++ nextSide ++ ") EXCEPT ALL (" ++ v1Side
  ++ ")) AS n)::text || ', only in v1: ' || (SELECT pg_catalog.count(*) FROM ((" ++ v1Side ++ ") EXCEPT ALL ("
  ++ nextSide ++ ")) AS v)::text INTO differs; "
  ++ "RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = " ++ sqlLiteral (what ++ ", differing row counts, ") ++ " || differs;"
  ++ " END IF;"

-- Standalone verification DO block for one carried base relation or paired stored derived relation:
-- 192-bit multiset hash-aggregate check plus live pg_attribute check.
renderGuard (CheckHead h) =
       let want = "SELECT " ++ columnsOf h.keys ++ ", pg_catalog.max(s) FROM (" ++ stampRows h ++ ") AS stamps(" ++ columnsOf h.keys ++ ", s) GROUP BY " ++ columnsOf h.keys
           have = "SELECT " ++ columnsOf h.keys ++ ", " ++ sqlName headName ++ " FROM " ++ sqlQual h.head in
       "  IF EXISTS ((" ++ want ++ " EXCEPT " ++ have ++ ") UNION ALL (" ++ have ++ " EXCEPT " ++ want ++ "))"
        ++ " OR EXISTS (SELECT FROM " ++ sqlQual h.head ++ " WHERE " ++ sqlName xactName ++ " IS NULL OR " ++ sqlName xactName ++ " > pg_catalog.pg_current_xact_id()) THEN "
        ++ raise ("grizzle crossing: the clock head " ++ sqlQual h.head ++ " does not hold each key's greatest carried stamp") ++ " END IF;"
renderGuard (CheckFounding fs) =
    let ms = fs.members
        want = "SELECT " ++ columnsOf fs.keys ++ " FROM ("
               ++ joinBy " UNION " (map (\(t, ks) => "SELECT " ++ joinBy ", " (map sqlName (neToList ks)) ++ " FROM " ++ sqlQual t) ms)
               ++ ") AS founded(" ++ columnsOf fs.keys ++ ")"
        have = "SELECT " ++ columnsOf fs.keys ++ " FROM " ++ sqlQual fs.table in
    "  IF EXISTS ((" ++ want ++ " EXCEPT " ++ have ++ ") UNION ALL (" ++ have ++ " EXCEPT " ++ want ++ "))"
     ++ " OR EXISTS (SELECT FROM " ++ sqlQual fs.table ++ " WHERE " ++ sqlName xactName ++ " IS NULL OR " ++ sqlName xactName ++ " > pg_catalog.pg_current_xact_id()) THEN "
     ++ raise ("grizzle crossing: the founding table " ++ sqlQual fs.table ++ " does not hold exactly the carried write-once keys") ++ " END IF;"
renderGuard (CheckLaw l) = "  IF (" ++ render l.exists ++ ") THEN "
                      ++ raise ("grizzle crossing: the carried rows break the law " ++ printIdent l.name ++ " (" ++ printQual (sideLabel l.child)
                                ++ " in " ++ printQual (sideLabel l.parent) ++ ")")
                      ++ " END IF;"
renderGuard (CheckLogins x) = loginBody x

renderCommand : Command -> String
renderCommand (RunStored t) = t ++ ";"
renderCommand (InsertRows dest ps src) =
  "INSERT INTO " ++ sqlQual dest ++ " (" ++ joinBy ", " (map (sqlName . fst) ps) ++ ") SELECT " ++ joinBy ", " (map (projectedValue . snd) ps)
         ++ " FROM " ++ sqlQual src ++ ";"
renderCommand (CheckBlock d checks) =
  let start = case d of
        DeclaresNothing => "DO $grizzle$ BEGIN"
        DeclaresDiffers => "DO $grizzle$ DECLARE differs text; BEGIN"
        DeclaresLogins => "DO $grizzle$ DECLARE fix text; reached text := ''; active text; BEGIN" in
  joinBy "\n" ([start] ++ map renderGuard checks ++ ["END $grizzle$;"])
renderCommand (SeedHead h) =
  "INSERT INTO " ++ sqlQual h.head ++ " (" ++ columnsOf h.keys ++ ", " ++ sqlName headName ++ ", " ++ sqlName xactName ++ ") SELECT " ++ columnsOf h.keys
                           ++ ", pg_catalog.max(s), pg_catalog.pg_current_xact_id() FROM (" ++ stampRows h ++ ") AS stamps(" ++ columnsOf h.keys ++ ", s) GROUP BY "
                           ++ columnsOf h.keys ++ ";"
renderCommand (SeedFounding fs) =
  "INSERT INTO " ++ sqlQual fs.table ++ " (" ++ columnsOf fs.keys ++ ", " ++ sqlName xactName ++ ") SELECT " ++ columnsOf fs.keys
                                ++ ", pg_catalog.pg_current_xact_id() FROM (" ++ joinBy " UNION " (map (\(t, ks) => "SELECT " ++ joinBy ", " (map sqlName (neToList ks)) ++ " FROM " ++ sqlQual t) fs.members)
                                ++ ") AS founded(" ++ columnsOf fs.keys ++ ");"
renderCommand (CollectStats q) = "ANALYZE " ++ sqlQual q ++ ";"
renderCommand (DisableVacuum q) = "ALTER TABLE " ++ sqlQual q ++ " SET (autovacuum_enabled = false);"
renderCommand (RestoreVacuum q) = "ALTER TABLE " ++ sqlQual q ++ " RESET (autovacuum_enabled);"
renderCommand (DropKey q n) = "ALTER TABLE " ++ sqlQual q ++ " DROP CONSTRAINT " ++ sqlName n ++ ";"
renderCommand (MakeIndex q n cols) = "CREATE UNIQUE INDEX " ++ sqlName n ++ " ON " ++ sqlQual q ++ " " ++ pack cols ++ ";"
renderCommand (UseIndex q n kind) =
  "ALTER TABLE " ++ sqlQual q ++ " ADD CONSTRAINT " ++ sqlName n ++ " " ++ keyWord kind ++ " USING INDEX " ++ sqlName n ++ ";"
renderCommand (AddStoredKey q p) = "ALTER TABLE " ++ sqlQual q ++ " ADD " ++ p.definition ++ ";"
renderCommand (AddUnvalidated st) = st ++ " NOT VALID;"
renderCommand (ValidateKey q n) = "ALTER TABLE " ++ sqlQual q ++ " VALIDATE CONSTRAINT " ++ sqlName n ++ ";"

-- Only refill phases carry a wave number. Do not emit a marker for an empty phase.
data Stage
  = StagePrepare | StageCopy | StageIndexes | StageAttachKeys | StageAnalyze | StageAttachNotValid
  | StageValidate | StageSeeds | StageSeedAnalyze | StageVerify | StageFinalize
  | StageRefillDrop Nat | StageRefillCopy Nat | StageRefillIndexes Nat | StageRefillAnalyze Nat

stageName : Stage -> String
stageName StagePrepare = "prepare"
stageName StageCopy = "copy"
stageName StageIndexes = "indexes"
stageName StageAttachKeys = "attach-keys"
stageName StageAnalyze = "analyze"
stageName StageAttachNotValid = "attach-not-valid"
stageName StageValidate = "validate"
stageName StageSeeds = "seeds"
stageName StageSeedAnalyze = "seed-analyze"
stageName StageVerify = "verify"
stageName StageFinalize = "finalize"
stageName (StageRefillDrop k) = "refill-drop " ++ show k
stageName (StageRefillCopy k) = "refill-copy " ++ show k
stageName (StageRefillIndexes k) = "refill-indexes " ++ show k
stageName (StageRefillAnalyze k) = "refill-analyze " ++ show k

record Batch where
  constructor MkBatch
  stage : Stage
  commands : NonEmpty Command

phase : Stage -> List Command -> List Batch
phase _ [] = []
phase stage (c :: cs) = [MkBatch stage (MkNonEmpty c cs)]

renderBatch : Batch -> List String
renderBatch b = ("-- grizzle-phase: " ++ stageName b.stage) :: map renderCommand (neToList b.commands)

export
crossingFiles : Crossing -> List (String, String)
crossingFiles x =
  let parallelHeader = "-- grizzle-crossing-parallel: 1"
      header = "-- grizzle crossing of a v1 installation (" ++ (layoutName x.layout).text ++ ") into Next."
      allFills = concat x.rebuilt.fillWaves
      fillTables = concatMap (\ft => case ft.table.key of { TypeRelKey q => [q]; _ => [] }) allFills
      loadedTables = map (.next.table) x.carries ++ fillTables
      fillGuards = map (EmptyDestination . FillTarget) fillTables
      filledEntry : FilledTable -> List (QualCatalog, Command, List StoredObject)
      filledEntry ft = case ft.table of
        MkStoredObject (TypeRelKey q) KTable _ _ _ (TableParts _ _ _ _ (TableFilled f)) _ _ _ =>
          [(q, RunStored f, ft.indexes)]
        _ => []
      refillWave : Nat -> List FilledTable -> List Batch
      refillWave k fts =
        let entries : List (QualCatalog, Command, List StoredObject)
            entries = concatMap filledEntry fts
            drops : List Command
            drops = concatMap (\(_, _, ixs) => map (\o : StoredObject => RunStored o.drop) ixs) entries
            copies : List Command
            copies = map (\(_, f, _) => f) entries
            creates : List Command
            creates = concatMap (\(_, _, ixs) => concatMap (\o : StoredObject => map RunStored (neToList o.statements)) ixs) entries
            analyzes : List Command
            analyzes = map (\(q, _, _) => CollectStats q) entries in
        phase (StageRefillDrop k) drops
        ++ phase (StageRefillCopy k) copies
        ++ phase (StageRefillIndexes k) creates
        ++ phase (StageRefillAnalyze k) analyzes
      emitWaves : Nat -> List (List FilledTable) -> List Batch
      emitWaves _ [] = []
      emitWaves k (w :: ws) = refillWave k w ++ emitWaves (S k) ws
      headAnalyze : HeadSeed -> List Command
      headAnalyze h = case h.sources of { [] => []; _ => [CollectStats h.head] }
      foundAnalyze : FoundSeed -> List Command
      foundAnalyze fs = case fs.members of { [] => []; _ => [CollectStats fs.table] }
      seedAnalyzes : List Command
      seedAnalyzes = concatMap headAnalyze x.heads ++ concatMap foundAnalyze x.foundings
      prepareStmts =
        block DeclaresNothing
          (map EmptySource x.empty
           ++ map (\c => EmptyDestination (RelationTarget c.next)) x.carries
           ++ map (EmptyDestination . RelationTarget) x.emptyTargets
           ++ fillGuards
           ++ map (\h => EmptyDestination (SeedTarget h.head)) x.heads
           ++ map (\fs => EmptyDestination (SeedTarget fs.table)) x.foundings)
        -- fail fast before dropping any constraint or index
        ++ loginsEnded x
        ++ block DeclaresDiffers (concatMap sourceChecksOf x.carries)
        -- disable autovacuum during load and drop FKs, secondary indexes, UNIQUE constraints, and PKs (CHECKs stay intact)
        ++ map DisableVacuum loadedTables
        ++ map (RunStored . (.drop)) x.rebuilt.foreignKeys
        ++ map (RunStored . (.drop)) x.rebuilt.indexes
        ++ concatMap dropTableConstraints x.rebuilt.tableConstraints
      indexStmts =
        concatMap (\tc => createPlainKeyIndex tc.table PrimaryIndex tc.primaryKey) x.rebuilt.tableConstraints
        ++ concatMap (\tc => concatMap (\u => createPlainKeyIndex tc.table UniqueIndex u.part) (uniquesOf tc)) x.rebuilt.tableConstraints
        ++ concatMap (\o => map RunStored (neToList o.statements)) x.rebuilt.indexes
      attachKeyStmts =
        map (\tc => attachKey tc.table PrimaryIndex tc.primaryKey) x.rebuilt.tableConstraints
        ++ concatMap (\tc => map (\u => attachKey tc.table UniqueIndex u.part) (uniquesOf tc)) x.rebuilt.tableConstraints
      attachNotValidStmts =
        concatMap (\o => map AddUnvalidated (neToList o.statements)) x.rebuilt.foreignKeys
      validateStmts =
        concatMap validateFk x.rebuilt.foreignKeys
      crossing =
        phase StagePrepare prepareStmts
        ++ phase StageCopy (concatMap insertOf x.carries)
        ++ phase StageIndexes indexStmts
        ++ phase StageAttachKeys attachKeyStmts
        ++ phase StageAnalyze (map (\c => CollectStats c.next.table) x.carries)
        ++ phase StageAttachNotValid attachNotValidStmts
        ++ phase StageValidate validateStmts
        ++ phase StageSeeds (seeds x)
        ++ phase StageSeedAnalyze seedAnalyzes
        ++ emitWaves 0 x.rebuilt.fillWaves
      -- Name the law and relations, never the rows which broke the law.
      verifyStmts =
        concatMap verifyBlockOf x.carries
        ++ concatMap verifyBlockOf x.derivedChecks
        ++ concatMap (\l => block DeclaresNothing [CheckLaw l]) x.laws
        ++ concatMap (\h => case h.sources of { [] => []; _ => block DeclaresNothing [CheckHead h] }) x.heads
        ++ concatMap (\fs => case fs.members of { [] => []; _ => block DeclaresNothing [CheckFounding fs] }) x.foundings
      finalizeStmts =
        block DeclaresNothing
          (map (EmptyDestination . RelationTarget) x.emptyTargets
           ++ map EmptySource x.empty)
        ++ map RestoreVacuum loadedTables
        ++ loginsEnded x
      verify =
        phase StageVerify verifyStmts
        ++ phase StageFinalize finalizeStmts in
  [("01-cross.sql", unlines ([parallelHeader, header] ++ concatMap renderBatch crossing)), ("02-verify.sql", unlines ([parallelHeader, header] ++ concatMap renderBatch verify))]
