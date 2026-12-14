module InclusionTest

-- metis's inclusion onto a non-key target (ItemMode(package, path, root) into Document(package, path, root), whose key
-- is (package, path)): Ddl.Objects builds no object for it, never a native foreign key that PostgreSQL refuses at
-- install (42830); the writes that can break it probe it at commit (Plan.Catalogue's commit-time probes). The same
-- inclusion onto the key is one native foreign key.
-- `grizzle-ddl-test sql` prints the keyed case's install and then that refused native key, which
-- compiler/ddl/test/pg19-inclusion.sh runs on PostgreSQL 19.

import Data.List
import Data.String
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Json
import Grizzle.Name
import Grizzle.Desc.Ast
import Grizzle.Desc.Decode
import Grizzle.Check.Schema
import Grizzle.Analysis.Index
import Grizzle.Analysis.Storage
import Grizzle.Analysis.Storage.Decide
import Grizzle.Sql.PlPgSql
import Grizzle.Ddl.Object
import Grizzle.Base.Collections
import Grizzle.Ddl.TupleCheck
import Grizzle.Ddl.Computed
import Grizzle.Ddl.Objects
import Grizzle.Ddl.ConstraintName
import Grizzle.Ddl.Print

%default total

text : String
text = "{\"bytes\":{\"bytes\":200,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]}"

attribute : String -> String
attribute n = "{\"name\":\"" ++ n ++ "\",\"type\":" ++ text ++ ",\"writing\":{\"kind\":\"caller\"}}"

relation : String -> List String -> List String -> String
relation n as ks =
  "{\"definition\":{\"attributes\":[" ++ joinBy "," (map attribute as) ++ "],\"kind\":\"base\",\"writeMode\":{\"kind\":\"insertOnly\"}},\"key\":["
    ++ joinBy "," (map (\k => "\"" ++ k ++ "\"") ks) ++ "],\"name\":\"" ++ n ++ "\"}"

side : String -> List String -> String
side r cs = "{\"relation\":\"" ++ r ++ "\",\"terms\":[" ++ joinBy "," (map (\c => "{\"attribute\":\"" ++ c ++ "\",\"kind\":\"attribute\"}") cs) ++ "],\"where\":[]}"

inclusion : (String, List String) -> String
inclusion (n, cs) = "{\"disclosure\":\"hidden\",\"name\":\"" ++ n ++ "\",\"rule\":{\"from\":" ++ side "ItemMode" cs
  ++ ",\"kind\":\"inclusion\",\"to\":" ++ side "Document" cs ++ "}}"

-- The canonical compile input of the two relations and the inclusions (each set in its members' text order).
desc : List (String, List String) -> String
desc ks =
  "{\"description\":{\"root\":\"Metis\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[" ++ joinBy "," (map inclusion ks)
    ++ "],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Metis\",\"policies\":[],\"principals\":[],\"queries\":[],\"refinements\":[],\"relations\":["
    ++ relation "ItemMode" ["mode", "package", "path", "root"] ["package", "path", "mode"] ++ ","
    ++ relation "Document" ["package", "path", "root"] ["package", "path"]
    ++ "],\"sums\":[],\"updatePrograms\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":3}"

checkedOf : List (String, List String) -> Outcome CheckedSchema
checkedOf ks = case decodeInputBytes (bytesFromUtf8 (desc ks)) of
  NotDecoded u => Internal (MkIce ("the test's compile input does not decode: " ++ printJsonPath u.path ++ " " ++ u.message))
  Decoded i => checkSchema i.description

objectsOf : List (String, List String) -> Outcome SchemaObjects
objectsOf ks = andThen (checkedOf ks) (\s => schemaObjects s emptyMap emptyMap (MkIndexPlan []) (MkStoragePlan [] []))

-- The name constraintIdent gives a declaration and the name its built object carries, side by side.
identOf : List (String, List String) -> DeclKind -> String -> Outcome SqlIdent
identOf ks k n = andThen (checkedOf ks) (\s => constraintIdent s (MkDeclPath k (MkQualName (MkSchemaName "Metis") n)))

sameIdent : Outcome SqlIdent -> Outcome SqlIdent -> Bool
sameIdent (Done a) (Done b) = a == b
sameIdent _ _ = False

builtFk : Outcome SchemaObjects -> Outcome SqlIdent
builtFk (Done os) = case os.foreignKeys of
  [fk] => Done fk.name
  _ => Internal (MkIce "not one foreign key")
builtFk _ = Internal (MkIce "not built")

-- Whether a built table's primary key carries the name.
builtPk : Outcome SqlIdent -> Outcome SchemaObjects -> Bool
builtPk (Done n) (Done os) = any (\t => fst t.primaryKey == n) os.tables
builtPk _ _ = False

keyed : Outcome SchemaObjects
keyed = objectsOf [("itemModeDocument", ["package", "path"])]

nonKey : Outcome SchemaObjects
nonKey = objectsOf [("itemModeDocument", ["package", "path", "root"])]

-- Two inclusions onto non-key targets (a superset and a subset of Document's key): neither is an object.
twoNonKey : Outcome SchemaObjects
twoNonKey = objectsOf [("itemModeDocument", ["package", "path", "root"]), ("itemModePackage", ["package"])]

-- Built, with no native foreign key and no refusal.
noForeignKey : Outcome SchemaObjects -> Bool
noForeignKey (Done os) = null os.foreignKeys
noForeignKey _ = False

export
inclusionChecks : List (String, Bool)
inclusionChecks =
  [ ("an inclusion onto a non-key target is no native foreign key (its writes' commit probes enforce it)", noForeignKey nonKey)
  , ("two inclusions onto non-key targets are neither a native foreign key", noForeignKey twoNonKey)
  , ("an inclusion onto a key is one native foreign key", case keyed of
      Done os => length os.foreignKeys == 1
      _ => False)
  , ("constraintIdent names an inclusion onto a key as its built foreign key is named",
      sameIdent (identOf [("itemModeDocument", ["package", "path"])] DeclConstraint "itemModeDocument") (builtFk keyed))
  , ("constraintIdent refuses an inclusion onto a non-key target (no PostgreSQL constraint raises it)",
      case identOf [("itemModeDocument", ["package", "path", "root"])] DeclConstraint "itemModeDocument" of
        Refused _ => True
        _ => False)
  , ("constraintIdent names a relation's primary key as its built table's is named",
      builtPk (identOf [("itemModeDocument", ["package", "path"])] DeclRelation "Document") keyed) ]

-- The keyed install, then the native key the non-key inclusion would be (PostgreSQL refuses it: 42830).
export
installSql : Outcome (List String)
installSql = andThen keyed (\os => case (os.foreignKeys, userName "root") of
  ([MkForeignKeyObj n t tgt (PlainRef (MkNonEmpty a [b]) _ act)], IsUserName r) =>
    let rc = spell (UserColumn r)
        native = MkForeignKeyObj n t tgt (PlainRef (MkNonEmpty a [b, (rc, rc)]) Refl act) in
    Done (concatMap (neToList . printDdl {lockEv = \_, _ => ()})
            (map DbSchema os.schemas ++ map DbTable os.tables ++ map DbForeignKey os.foreignKeys)
          ++ ["-- refused", printForeignKey native])
  _ => Internal (MkIce "the keyed case is not one two-column foreign key"))

-- Why an outcome is not the objects, for a failing run.
export
explain : Outcome SchemaObjects -> String
explain (Done _) = "built"
explain (Internal (MkIce m)) = "internal: " ++ m
explain (Refused rs) = joinBy "; " (map (\r => case r of
  MkRefusal (InDescription p) k => printJsonPath p ++ " " ++ formatRefusalKind k
  MkRefusal _ k => formatRefusalKind k) (neToList rs))

export
explainCases : List String
explainCases = [explain keyed, explain nonKey, explain twoNonKey]
