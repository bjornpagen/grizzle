||| The stub of grizzle-compile's pipeline: it answers every request the protocol admits with what the engine can
||| already decide, until lane C-MAIN replaces this module with the whole pipeline (architecture v6 section 3).
|||
||| What it decides: every refusal of Check.Schema's checkSchema, at the innermost node of its path; a name declared
||| twice in one namespace of an installation, GZ0104, at the later declaration's node, naming the first's schema; and,
||| for an installation refused nothing, its admin module, documents and reports at the description itself, and each
||| export of its EmitMap at the node of the declaration it exports, refused GZ0090 (this engine generates no output
||| yet). So every generate request is answered refused: the stub never answers an output it did not compute.
||| migrateNew and plan are checked alike, and an installation the checks refuse nothing is refused GZ0090 at its
||| description. Each installation's input arrives decoded (Grizzle.Compile.Cli); the committed snapshot is not read.
module Grizzle.Compile.Pipeline

import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.PgAxiom
import Grizzle.Json
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Desc.Encode
import Grizzle.Check.Schema
import Grizzle.Compile.Cli
import Grizzle.Compile.Answer

%default total

-- The key a name is unique under: its namespace and the name.
record NameKey where
  constructor MkNameKey
  space : Namespace
  name  : String


Eq NameKey where
  a == b = a.space == b.space && a.name == b.name

Ord NameKey where
  compare a b = case compare a.space b.space of
    EQ => compare a.name b.name
    o  => o

-- The kind of declaration each array member of a Schema node holds, for the kinds whose every member has a name
-- unique across the Desc. Constraints (named only as tuple constraints, per relation) and
-- policies (no name) are not declarations of a namespace.
arrayKind : String -> Lookup DeclKind
arrayKind "refinements"    = Found DeclRefinement
arrayKind "enumerations"   = Found DeclEnumeration
arrayKind "sums"           = Found DeclSum
arrayKind "relations"      = Found DeclRelation
arrayKind "lockGroups"     = Found DeclLockGroup
arrayKind "functions"      = Found DeclFunction
arrayKind "claims"         = Found DeclClaims
arrayKind "queries"        = Found DeclQuery
arrayKind "updatePrograms" = Found DeclUpdateProgram
arrayKind "principals"     = Found DeclPrincipal
arrayKind "loginRoles"     = Found DeclLoginRole
arrayKind "endpoints"      = Found DeclEndpoint
arrayKind "flows"          = Found DeclFlow
arrayKind _                = Missing

-- One declaration of a Desc: its kind, schema and name, and its path under the description.
record Declared where
  constructor MkDeclared
  kind : DeclKind
  name : QualName
  path : JsonPath

keyOf : Declared -> NameKey
keyOf d = MkNameKey (declNamespace d.kind) d.name.name

nameOf : Json -> Lookup String
nameOf (JObject ms) = case member "name" ms of
  Found (JString n) => Found n
  _                 => Missing
nameOf _ = Missing

-- The named declarations of one array of one schema, onto `acc` in reverse order of the text.
declaredIn : SchemaName -> Nat -> String -> DeclKind -> Nat -> List Json -> List Declared -> List Declared
declaredIn _  _ _ _ _ []        acc = acc
declaredIn sc i m k j (d :: ds) acc = case nameOf d of
  Found n => declaredIn sc i m k (S j) ds
               (MkDeclared k (MkQualName sc n) [AtKey "schemas", AtIndex i, AtKey m, AtIndex j] :: acc)
  Missing => declaredIn sc i m k (S j) ds acc

declaredInSchema : SchemaName -> Nat -> List (String, Json) -> List Declared -> List Declared
declaredInSchema _  _ []             acc = acc
declaredInSchema sc i ((m, v) :: ms) acc = case (arrayKind m, v) of
  (Found k, JArray ds) => declaredInSchema sc i ms (declaredIn sc i m k 0 ds acc)
  _                    => declaredInSchema sc i ms acc

-- Each layer is itself a declaration (a schema export names it), at its own node; the layers' names are distinct by
-- Grizzle.Desc.Decode (a second layer of one name is no description), in a namespace of their own.
declaredInSchemas : Nat -> List Json -> List Declared -> List Declared
declaredInSchemas _ []        acc = acc
declaredInSchemas i (s :: ss) acc = case (s, nameOf s) of
  (JObject ms, Found n) =>
    let sc = MkSchemaName n in
    declaredInSchemas (S i) ss
      (declaredInSchema sc i ms (MkDeclared DeclSchema (MkQualName sc n) [AtKey "schemas", AtIndex i] :: acc))
  _                     => declaredInSchemas (S i) ss acc

-- Every named declaration of a description (its canonical value), in the order of its canonical text.
declarations : Json -> List Declared
declarations json = case json of
  JObject ms => case member "schemas" ms of
    Found (JArray ss) => reverse (declaredInSchemas 0 ss [])
    _                 => []
  _ => []

-- A name declared twice in one namespace: each declaration after the first is refused at its path, naming the
-- first's schema. One pass, each key looked up in an ordered map: O(n log n) in the declarations.
twice : TotalMap NameKey SchemaName -> List Declared -> List (JsonPath, Refusal) -> List (JsonPath, Refusal)
twice _    []        acc = reverse acc
twice seen (d :: ds) acc = case lookupMap (keyOf d) seen of
  Missing     => twice (insertMap (keyOf d) d.name.schema seen) ds acc
  Found first =>
    twice seen ds ((d.path, MkRefusal (InDescription d.path) (DeclaredTwice d.kind d.name first)) :: acc)

-- A construct this engine does not compute yet, refused at one path of the description: the one site such a refusal
-- is made, so its path and its `at` are one value.
notImplementedAt : JsonPath -> String -> (JsonPath, Refusal)
notImplementedAt path construct = (path, MkRefusal (InDescription path) (NotImplemented construct))

-- An export the stub cannot generate: refused at the node of the declaration it exports (by kind and name); an export
-- of no declaration of the description at the description itself (node 0).
unimplemented : List Declared -> Export -> (JsonPath, Refusal)
unimplemented declared e =
  notImplementedAt (exported declared) ("generating the schema module " ++ e.modulePath.text)
  where
    exported : List Declared -> JsonPath
    exported [] = []
    exported (d :: ds) = if d.kind == e.kind && d.name.name == e.name.text then d.path else exported ds

-- A refusal of the description, at its path. Check.Schema refuses only nodes of the description; a refusal anywhere
-- else is an internal error of this stub, which reads nothing else.
describedAt : Refusal -> Either Ice (JsonPath, Refusal)
describedAt r = case r.at of
  InDescription p => Right (p, r)
  _ => Left (MkIce "Compile.Pipeline: a refusal of checkSchema stands outside the description")

-- Check.Schema's refusals of a description, each at its path.
schemaRefusals : SemanticDesc -> Either Ice (List (JsonPath, Refusal))
schemaRefusals desc = case checkSchema desc of
  Done _ => Right []
  Refused (MkNonEmpty r rs) => traverse describedAt (r :: rs)
  Internal ice => Left ice

-- What a request computes for an installation the checks refused nothing, which this stub does not compute yet: a
-- generate's outputs, a migrateNew's draft, or a plan's verdict.
data Pending : Type where
  Outputs  : Pending
  Drafting : Pending
  Planning : Pending

-- What the stub refuses for a pending computation, never none: a generate's admin module, documents and reports at the
-- description (node 0) and every export of its EmitMap at its declaration's node, so the stub answers no generated
-- output at all; a migrateNew's draft or a plan's verdict at the description.
pendingRefusals : Pending -> Installation -> List Declared -> NonEmpty (JsonPath, Refusal)
pendingRefusals Outputs i declared =
  MkNonEmpty
    (notImplementedAt [] ("generating installation " ++ installationRoot i ++ "'s admin module, documents and reports"))
    (map (unimplemented declared) i.input.emit.exports)
pendingRefusals Drafting _ _ = MkNonEmpty (notImplementedAt [] "grizzle migrate new (drafting a migration)") []
pendingRefusals Planning _ _ =
  MkNonEmpty (notImplementedAt [] "grizzle plan (deciding the drafts against the running bindings)") []

-- An installation's refusals, each at its path, never none: Check.Schema's and the names declared twice, for every
-- request kind; else, the installation refused nothing, what the request would compute for it.
installationRefusals : Pending -> Json -> Installation -> Either Ice (NonEmpty (JsonPath, Refusal))
installationRefusals pending json i = do
  checked <- schemaRefusals i.input.description
  let declared = declarations json
  Right (case checked ++ twice emptyMap declared [] of
           (r :: rs) => MkNonEmpty r rs
           []        => pendingRefusals pending i declared)

-- Whether `path` names a value of `json`.
reaches : Json -> JsonPath -> Bool
reaches _            []               = True
reaches (JObject ms) (AtKey k :: p)   = case member k ms of
  Found v => reaches v p
  Missing => False
reaches (JArray xs)  (AtIndex n :: p) = case indexList n xs of
  Found v => reaches v p
  Missing => False
reaches _            _                = False

-- Each refusal at the innermost node of its path: the deepest prefix of the path that names an object of the
-- installation's description. A node is an object (the protocol's At, which the command line locates through the
-- input's SpanTable at the TypeScript line that built it), so a refusal of a member that is no object (a relation's
-- key, one name of it) is answered at the object holding it; the description itself, node 0, holds every path. A path
-- naming no value of the description is an internal error. Every prefix of every path is indexed in one pass over the
-- description (Desc.Encode.nodeIndexes).
prefixesLongest : JsonPath -> List JsonPath
prefixesLongest p = go (reverse p)
  where
    go : List JsonSegment -> List JsonPath
    go []          = [[]]
    go (s :: rest) = reverse (s :: rest) :: go rest

-- The innermost node among a path's `k` prefixes' indices (longest first), and the indices after them.
innermost : Lookup Nat -> Nat -> List (Lookup Nat) -> Either Ice (Lookup Nat, List (Lookup Nat))
innermost got       Z     ns        = Right (got, ns)
innermost _         (S _) []        = Left (MkIce "Compile.Pipeline: nodeIndexes answered fewer indices than paths")
innermost Missing   (S k) (n :: ns) = innermost n k ns
innermost (Found m) (S k) (_ :: ns) = innermost (Found m) k ns

locate : SemanticDesc -> Json -> String -> NonEmpty (JsonPath, Refusal) -> Either Ice (NonEmpty Located)
locate d json root (MkNonEmpty r rs) = do
  (l, after) <- one r (nodeIndexes d (concatMap (prefixesLongest . fst) (r :: rs)))
  (ls, rest) <- many rs after
  case rest of
    [] => Right (MkNonEmpty l ls)
    _  => Left (MkIce "Compile.Pipeline: nodeIndexes answered more indices than paths")
  where
    one : (JsonPath, Refusal) -> List (Lookup Nat) -> Either Ice (Located, List (Lookup Nat))
    one (p, x) ns =
      if not (reaches json p)
        then Left (MkIce ("Compile.Pipeline: a refusal's path names nothing of its description: " ++ printJsonPath p))
        else do
          (node, later) <- innermost Missing (length (prefixesLongest p)) ns
          case node of
            Found n => Right (MkLocated (AtNode root n) x, later)
            Missing => Left (MkIce ("Compile.Pipeline: no node holds the refusal at " ++ printJsonPath p))
    many : List (JsonPath, Refusal) -> List (Lookup Nat) -> Either Ice (List Located, List (Lookup Nat))
    many []        ns = Right ([], ns)
    many (y :: ys) ns = do
      (l, after) <- one y ns
      (ls, rest) <- many ys after
      Right (l :: ls, rest)

-- One installation's refusals, each at its node.
refusedOf : Pending -> Installation -> Either Ice (NonEmpty Located)
refusedOf pending i =
  let described = i.input.description
      json = encodeDescJson described in
  installationRefusals pending json i >>= locate described json (installationRoot i)

-- Every installation's refusals, in the request's order, as an answer.
checkAll : Pending -> NonEmpty Installation -> Answer
checkAll pending (MkNonEmpty i is) = case go of
  Left ice => AnswerIce ice
  Right rs => AnswerRefused rs
  where
    go : Either Ice (NonEmpty Located)
    go = do
      first <- refusedOf pending i
      others <- traverse (refusedOf pending) is
      Right (neConcat (MkNonEmpty first others))

||| The answer to one request: every request kind is checked alike (Check.Schema, the names declared twice), and an
||| installation the checks refuse nothing is refused what the request would compute, which the stub does not yet.
export
answer : (0 pg : Pg19Assumed) -> Request -> Answer
answer _ (Generate is)     = checkAll Outputs is
answer _ (MigrateNew ds _) = checkAll Drafting (neMap (.installation) ds)
answer _ (Plan ps _)       = checkAll Planning (neMap (.installation) ps)
