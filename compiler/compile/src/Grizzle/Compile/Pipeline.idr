||| The stub of grizzle-compile's pipeline: it answers every request the protocol admits with what the engine can
||| already decide, until lane C-MAIN replaces this module with the whole pipeline (architecture v6 section 3).
|||
||| What it decides: a name declared twice in one namespace of an installation (docs/desc.md section 2.1) is refused,
||| GZ0104, at the later declaration's node, naming the first's schema; otherwise every schema module an
||| installation's EmitMap names is answered with one fixed module pair, `Grizzle.Compile.Fixture`'s, and no
||| document. Each installation's input arrives decoded (Grizzle.Compile.Cli); the committed snapshot is not read.
module Grizzle.Compile.Pipeline

import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.PgAxiom
import Grizzle.Json
import Grizzle.Refusal
import Grizzle.Desc.Ast
import Grizzle.Desc.Encode
import Grizzle.Compile.Cli
import Grizzle.Compile.Answer
import Grizzle.Compile.Fixture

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
-- unique across the Desc (docs/desc.md section 2.1). Constraints (named only as tuple constraints, per relation) and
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

-- The layers' own names are distinct by Grizzle.Desc.Decode (a second layer of one name is no description).
declaredInSchemas : Nat -> List Json -> List Declared -> List Declared
declaredInSchemas _ []        acc = acc
declaredInSchemas i (s :: ss) acc = case (s, nameOf s) of
  (JObject ms, Found n) => declaredInSchemas (S i) ss (declaredInSchema (MkSchemaName n) i ms acc)
  _                     => declaredInSchemas (S i) ss acc

-- Every named declaration of a description, in the order of its canonical text.
declarations : SemanticDesc -> List Declared
declarations desc = case encodeDescJson desc of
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

-- The checks' outcome over every installation.
data Checked : Type where
  Accepted : Checked
  Rejected : NonEmpty Located -> Checked
  Broken   : Ice -> Checked

finish : List Located -> Checked
finish acc = case reverse acc of
  []        => Accepted
  (l :: ls) => Rejected (MkNonEmpty l ls)

-- Each refusal at the node its path names in the installation's description; the node indices come from one pass
-- over it (Desc.Encode.nodeIndexes), in the refusals' order.
locate : String -> List (JsonPath, Refusal) -> List (Lookup Nat) -> List Located -> Checked
locate _    []             _               acc = finish acc
locate root ((_, r) :: rs) (Found n :: ns) acc = locate root rs ns (MkLocated (AtNode root n) r :: acc)
locate _    ((p, _) :: _)  (Missing :: _)  _   =
  Broken (MkIce ("a refusal's path names no node of its description: " ++ printJsonPath p))
locate _    ((p, _) :: _)  []              _   =
  Broken (MkIce ("no node index answered for the refusal at " ++ printJsonPath p))

-- The installations' refusals in the request's order, onto `acc` reversed; an internal error ends the run.
checkAll : List Installation -> List Located -> Checked
checkAll []        acc = finish acc
checkAll (i :: is) acc =
  let desc = i.input.description
      refusals = twice emptyMap (declarations desc) [] in
  case refusals of
    [] => checkAll is acc
    _  => case locate (installationRoot i) refusals (nodeIndexes desc (map fst refusals)) [] of
      Accepted                   => checkAll is acc
      Rejected (MkNonEmpty l ls) => checkAll is (reverse (l :: ls) ++ acc)
      Broken ice                 => Broken ice

addExports : List Export -> TotalMap String ModulePair -> TotalMap String ModulePair
addExports []        m = m
addExports (e :: es) m = addExports es (insertMap e.modulePath.text (MkModulePair fixtureJs fixtureDts) m)

addInstallations : List Installation -> TotalMap String ModulePair -> TotalMap String ModulePair
addInstallations []        m = m
addInstallations (i :: is) m = addInstallations is (addExports i.input.emit.exports m)

-- A request kind the pipeline does not compute yet: refused, request-wide, at the request's authorization (the one
-- node that belongs to the whole request), never answered with a fixed output.
notYet : String -> Answer
notYet construct =
  AnswerRefused (MkNonEmpty (MkLocated (AtAuthorization []) (MkRefusal (InAuthorization []) (NotImplemented construct))) [])

||| The answer to one request.
export
answer : (0 pg : Pg19Assumed) -> Request -> Answer
answer _ (Generate (MkNonEmpty i is)) = case checkAll (i :: is) [] of
  Broken ice  => AnswerIce ice
  Rejected rs => AnswerRefused rs
  Accepted    => AnswerGenerated (MkOutputs (addInstallations (i :: is) emptyMap) emptyMap emptyMap emptyMap)
answer _ (MigrateNew _ _) = notYet "grizzle migrate new (drafting a migration)"
answer _ (Plan _ _)       = notYet "grizzle plan (judging the drafts against running bindings)"
