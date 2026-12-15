module InclusionTest

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
-- metis's inclusion onto a non-key target (ItemMode(package, path, root) into Document(package, path, root), whose key
-- is (package, path)): Ddl.Objects refuses it by name at the constraint's node, never as a native foreign key that
-- PostgreSQL refuses at install (42830), and builds the same inclusion onto the key as one native foreign key.
-- `grizzle-ddl-test sql` prints the keyed case's install and then that refused native key, which
-- compiler/ddl/test/pg19-inclusion.sh runs on PostgreSQL 19.

=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- Inclusion targets and declared keys, on metis's ItemMode(mode, package, path, root) referencing Document(package,
-- path, root, slug), whose primary key is (package, path). A target exactly a key's columns is one native foreign key
-- onto that key's constraint; a superkey target (package, path, root) is one native foreign key onto a UNIQUE on
-- exactly its columns (PostgreSQL references only a unique constraint's set: 42830 otherwise), named by the inclusion;
-- a target holding no key's columns (package) is no native foreign key (PostgreSQL would refuse it at install, 42830): the
-- writes that can break it probe it at commit (Plan.Catalogue's commit-time probes). A declared key (slug) is a UNIQUE of
-- its own; a declared key holding the primary key's columns is implied by it and emits none, unless a foreign key
-- references it. constraintIdent names each as the built object is named. `grizzle-ddl-test sql` prints the superkey
-- case's install, which compiler/ddl/test/pg19-inclusion.sh runs on PostgreSQL 19.

import Grizzle.PgAxiom
import Grizzle.Sql.Print
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Check.Catalogue
import Grizzle.Schema.Env
import Grizzle.Logical.Build
import Grizzle.Logical.Sql
import Grizzle.Scalar.Sql
import Grizzle.Name
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Analysis.Index
import Grizzle.Analysis.Storage
import Grizzle.Analysis.Storage.Decide
import Grizzle.Sql.PlPgSql
import Grizzle.Ddl.Object
import Grizzle.Base.Collections
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import Grizzle.Ddl.TupleCheck
import Grizzle.Ddl.Objects
import Grizzle.Ddl.ConstraintName
import Grizzle.Ddl.Print

%default total
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.Ddl.Objects
import Grizzle.Ddl.ConstraintName
import Grizzle.Ddl.Print
import Grizzle.Desc.History
import Grizzle.Check.Codebook

%default total
-- An object's statements as text.
printDdl : DbObject ev -> NonEmpty String
printDdl o = neMap render (ddlSql o)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

text : String
text = "{\"bytes\":{\"bytes\":200,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[]}"

attribute : String -> String
attribute n = "{\"name\":\"" ++ n ++ "\",\"type\":" ++ text ++ ",\"writing\":{\"kind\":\"caller\"}}"

relation : String -> List String -> List String -> String
relation n as ks =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  "{\"definition\":{\"attributes\":[" ++ joinBy "," (map attribute as) ++ "],\"kind\":\"base\",\"writeMode\":{\"kind\":\"insertOnly\"}},\"key\":["
    ++ joinBy "," (map (\k => "\"" ++ k ++ "\"") ks) ++ "],\"name\":\"" ++ n ++ "\"}"
=======
  "{\"definition\":{\"attributes\":[" ++ joinBy "," (map attribute as) ++ "],\"key\":["
    ++ joinBy "," (map (\k => "\"" ++ k ++ "\"") ks)
    ++ "],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"" ++ n ++ "\"}"
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  "{\"definition\":{\"attributes\":[" ++ joinBy "," (map attribute as) ++ "],\"key\":["
    ++ joinBy "," (map (\k => "\"" ++ k ++ "\"") ks)
    ++ "],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"" ++ n ++ "\"}"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  "{\"definition\":{\"attributes\":[" ++ joinBy "," (map attribute as) ++ "],\"key\":["
    ++ joinBy "," (map (\k => "\"" ++ k ++ "\"") ks)
    ++ "],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"" ++ n ++ "\"}"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  "{\"definition\":{\"attributes\":[" ++ joinBy "," (map attribute as) ++ "],\"key\":["
    ++ joinBy "," (map (\k => "\"" ++ k ++ "\"") ks)
    ++ "],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"" ++ n ++ "\"}"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

side : String -> List String -> String
side r cs = "{\"relation\":\"" ++ r ++ "\",\"terms\":[" ++ joinBy "," (map (\c => "{\"attribute\":\"" ++ c ++ "\",\"kind\":\"attribute\"}") cs) ++ "],\"where\":[]}"

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
objectsOf ks = andThen (checkedOf ks) (\s => schemaObjects s emptyMap (MkIndexPlan []) (MkStoragePlan [] []))

-- The name constraintIdent gives a declaration and the name its built object carries, side by side.
identOf : List (String, List String) -> DeclKind -> String -> Outcome SqlIdent
identOf ks k n = andThen (checkedOf ks) (\s => constraintIdent s (MkDeclPath k (MkQualName (MkSchemaName "Metis") n)))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- A constraint of the case: an inclusion from ItemMode's columns into Document's same-named columns, or a key
-- declared on Document.
data Decl = Incl String (List String) | Key String (List String)

constraint : Decl -> String
constraint (Incl n cs) = "{\"disclosure\":\"hidden\",\"name\":\"" ++ n ++ "\",\"rule\":{\"from\":" ++ side "ItemMode" cs
  ++ ",\"kind\":\"inclusion\",\"to\":" ++ side "Document" cs ++ "}}"
constraint (Key n cs) = "{\"disclosure\":\"hidden\",\"name\":\"" ++ n ++ "\",\"rule\":{\"kind\":\"key\",\"side\":" ++ side "Document" cs ++ "}}"

-- The canonical compile input of the two relations and the constraints (each set in its members' text order).
desc : List Decl -> String
desc ks =
  "{\"description\":{\"root\":\"Metis\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[" ++ joinBy "," (map constraint ks)
    ++ "],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Metis\",\"policies\":[],\"principals\":[],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":["
    ++ relation "ItemMode" ["mode", "package", "path", "root"] ["package", "path", "mode"] ++ ","
    ++ relation "Document" ["package", "path", "root", "slug"] ["package", "path"]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< 9081eaf5d997b2b82a59ded335e18c33a379f163:.jjconflict-side-0/compiler/ddl/test/src/InclusionTest.idr
    ++ "],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":42}"
=======
    ++ "],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"
>>>>>>> c0223d261ac628ae8e1bbf6855b0aa3fdcf5f789:compiler/ddl/test/src/InclusionTest.idr
=======
    ++ "],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":43}"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    ++ "],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":43}"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    ++ "],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

checkedOf : (0 pg : Pg19Assumed) -> List Decl -> Outcome CheckedSchema
checkedOf pg ks = case decodeInputBytes (bytesFromUtf8 (desc ks)) of
  NotDecoded u => Internal (MkIce InTestDriver (Unproduced ShapePassOrder (SubjectNode u.path)))
  Decoded i => mapOutcome fst ((checkSchema pg) i)

-- The installation's names under its root.
names : RootName -> Codebook -> SqlNames
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
names r book = MkSqlNames r (\q => spellIn (UserSchema r) (UserRelation r)) (enumCodeOf book)
=======
names r book = MkSqlNames r (\q => spellIn (UserSchema r) (UserRelation r)) (enumCodeOf book) InStatement
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
names r book = MkSqlNames r (\q => spellIn (UserSchema r) (UserRelation r)) (enumCodeOf book)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- A described schema's objects, built over its checked catalogue as Pipeline builds them.
inputObjects : (0 pg : Pg19Assumed) -> String -> String -> Outcome SchemaObjects
inputObjects pg what input = case decodeInputBytes (bytesFromUtf8 input) of
  NotDecoded u => Internal (MkIce InTestDriver (Unproduced ShapePassOrder (SubjectNode u.path)))
  Decoded i => andThen (mapOutcome fst ((checkSchema pg) i)) (\s =>
    andThen (nextCodebook emptyCodebook s) (\book => andThen (baseRender s (names (schemaRoot (envOf s)) book)) (\render =>
      schemaObjects s book render (MkIndexPlan []) (MkStoragePlan [] []) [])))

objectsOf : (0 pg : Pg19Assumed) -> List Decl -> Outcome SchemaObjects
objectsOf pg ks = (inputObjects pg) "inclusion" (desc ks)

-- The name constraintIdent gives a declaration and the name its built object carries, side by side.
identOf : (0 pg : Pg19Assumed) -> List Decl -> DeclKind -> String -> Outcome SqlIdent
identOf pg ks k n = andThen ((checkedOf pg) ks) (\s => case k of
  DeclRelation => case findFirst (\d => (declName (envOf s) d).name == n) (declarations (envOf s) KRelation) of
    Found r => primaryKeyOf s r
    Missing => Internal (MkIce InTestDriver (Missed (LookupKind DeclRelation)))
  _ => case findFirst (\d => (declName (envOf s) d).name == n) (declarations (envOf s) KConstraint) of
    Found d => constraintIdent s d
    Missing => Internal (MkIce InTestDriver (Missed (LookupKind DeclConstraint))))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

sameIdent : Outcome SqlIdent -> Outcome SqlIdent -> Bool
sameIdent (Done a) (Done b) = a == b
sameIdent _ _ = False

builtFk : Outcome SchemaObjects -> Outcome SqlIdent
builtFk (Done os) = case os.foreignKeys of
  [fk] => Done fk.name
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  _ => Internal (MkIce "not one foreign key")
builtFk _ = Internal (MkIce "not built")
=======
  _ => Internal (MkIce InTestDriver (TwoWhereOne TwiceObject WholeInstallation))
builtFk (Refused rs) = Refused rs
builtFk (Internal i) = Internal i
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  _ => Internal (MkIce InTestDriver (TwoWhereOne TwiceObject WholeInstallation))
builtFk (Refused rs) = Refused rs
builtFk (Internal i) = Internal i
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  _ => Internal (MkIce InTestDriver (TwoWhereOne TwiceObject WholeInstallation))
builtFk (Refused rs) = Refused rs
builtFk (Internal i) = Internal i
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  _ => Internal (MkIce InTestDriver (TwoWhereOne TwiceObject WholeInstallation))
builtFk (Refused rs) = Refused rs
builtFk (Internal i) = Internal i
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- Whether a built table's primary key carries the name.
builtPk : Outcome SqlIdent -> Outcome SchemaObjects -> Bool
builtPk (Done n) (Done os) = any (\t => fst t.primaryKey == n) os.tables
builtPk _ _ = False

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
keyed : Outcome SchemaObjects
keyed = objectsOf [("itemModeDocument", ["package", "path"])]

nonKey : Outcome SchemaObjects
nonKey = objectsOf [("itemModeDocument", ["package", "path", "root"])]

-- Two inclusions onto non-key targets (a superset and a subset of Document's key): each refused at its own node.
twoNonKey : Outcome SchemaObjects
twoNonKey = objectsOf [("itemModeDocument", ["package", "path", "root"]), ("itemModePackage", ["package"])]

-- The refusals' nodes and whether each names its constraint, in order.
refusedAt : Outcome SchemaObjects -> List (Nat, String)
refusedAt (Refused rs) = concatMap at (neToList rs)
  where
    node : Nat -> JsonPath
    node j = [AtKey "schemas", AtIndex 0, AtKey "constraints", AtIndex j]
    at : Refusal -> List (Nat, String)
    at (MkRefusal (InDescription p) (NotImplemented w)) =
      if p == node 0 then [(0, w)] else if p == node 1 then [(1, w)] else [(99, w)]
    at _ = [(99, "")]
refusedAt _ = []

named : List (Nat, String) -> List (Nat, String) -> Bool
named want got = map fst want == map fst got && all (\((_, n), (_, w)) => isInfixOf n w) (zip want got)

export
inclusionChecks : List (String, Bool)
inclusionChecks =
  [ ("an inclusion onto a non-key target is refused by name at its node", named [(0, "itemModeDocument")] (refusedAt nonKey))
  , ("two inclusions onto non-key targets are each refused", named [(0, "itemModeDocument"), (1, "itemModePackage")] (refusedAt twoNonKey))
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
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
keyed : (0 pg : Pg19Assumed) -> Outcome SchemaObjects
keyed pg = (objectsOf pg) [Incl "itemModeDocument" ["package", "path"]]

superkey : List Decl
superkey = [Key "documentSlug" ["slug"], Incl "itemModeDocument" ["package", "path", "root"]]

superkeyed : (0 pg : Pg19Assumed) -> Outcome SchemaObjects
superkeyed pg = (objectsOf pg) superkey

-- Two inclusions onto non-key targets (subsets of Document's key): neither is an object.
twoNonKey : (0 pg : Pg19Assumed) -> Outcome SchemaObjects
twoNonKey pg = (objectsOf pg) [Incl "itemModeDocument" ["package"], Incl "itemModePackage" ["path"]]

-- Whether Document's UNIQUE constraints are exactly the ones named for the declarations, in order (uniqueIdent's
-- spelling, `<T>__<decl>__key`).
hasUniques : Outcome SchemaObjects -> List String -> Bool
hasUniques (Done os) ds = case (findFirst (\t => identText t.name.name == "Document") os.tables, traverseU ds) of
  (Found t, Found want) => concatMap (\c => case c of { UniqueKey n _ => [identText n]; _ => [] }) t.constraints == want
  _ => False
  where
    traverseU : List String -> Lookup (List String)
    traverseU [] = Found []
    traverseU (d :: rest) = case (userName "Document", userName d, traverseU rest) of
      (IsUserName t, IsUserName u, Found us) => Found (identText (uniqueIdent t u) :: us)
      _ => Missing
hasUniques _ _ = False

-- Whether the outcome names Document's UNIQUE of the declaration.
namedAs : Outcome SqlIdent -> String -> Bool
namedAs (Done n) d = case (userName "Document", userName d) of
  (IsUserName t, IsUserName u) => n == uniqueIdent t u
  _ => False
namedAs _ _ = False

-- Built, with no native foreign key and no refusal.
noForeignKey : Outcome SchemaObjects -> Bool
noForeignKey (Done os) = null os.foreignKeys
noForeignKey _ = False

-- A relation keyed by a SHA-256 digest: Blob(digest sha256, note text).
digestInput : String
digestInput =
  "{\"description\":{\"root\":\"Metis\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Metis\",\"policies\":[],\"principals\":[],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":["
    ++ "{\"definition\":{\"attributes\":[{\"name\":\"digest\",\"type\":{\"kind\":\"sha256\"},\"writing\":{\"kind\":\"caller\"}},"
    ++ "{\"name\":\"note\",\"type\":" ++ text ++ ",\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"digest\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Blob\"}"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< 9081eaf5d997b2b82a59ded335e18c33a379f163:.jjconflict-side-0/compiler/ddl/test/src/InclusionTest.idr
    ++ "],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":42}"
=======
    ++ "],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"
>>>>>>> c0223d261ac628ae8e1bbf6855b0aa3fdcf5f789:compiler/ddl/test/src/InclusionTest.idr
=======
    ++ "],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":43}"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    ++ "],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":43}"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    ++ "],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

digestObjects : (0 pg : Pg19Assumed) -> Outcome SchemaObjects
digestObjects pg = (inputObjects pg) "digest" digestInput

-- QTI's byte strings (Codex's control, d0705): a UTF-8 domain of four bytes, three UTF-8 columns at their real bounds
-- (the widest a source's or a raw XML's bytes may be) and one opaque column.
utf8Input : String
utf8Input =
  "{\"description\":{\"root\":\"Qti\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Qti\",\"policies\":[],\"principals\":[],\"psqlLogins\":[],\"publications\":[],\"queries\":[],"
    ++ "\"refinements\":[{\"base\":" ++ utf8 4 ++ ",\"check\":{\"kind\":\"none\"},\"name\":\"EncodedBytes\"}],\"relations\":["
    ++ joinBy "," [table "SourceBytes" (utf8 103026754), table "TinyBytes" (utf8 4), table "RawXmlBytes" (utf8 52428800),
                   table "Binary" "{\"bytes\":{\"kind\":\"unbounded\"},\"content\":{\"kind\":\"opaque\"},\"kind\":\"bytea\"}"]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< 9081eaf5d997b2b82a59ded335e18c33a379f163:.jjconflict-side-0/compiler/ddl/test/src/InclusionTest.idr
    ++ "],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":42}"
=======
    ++ "],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"
>>>>>>> c0223d261ac628ae8e1bbf6855b0aa3fdcf5f789:compiler/ddl/test/src/InclusionTest.idr
=======
    ++ "],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":43}"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    ++ "],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":43}"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    ++ "],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  where
    utf8 : Integer -> String
    utf8 n = "{\"bytes\":{\"bytes\":" ++ show n ++ ",\"kind\":\"atMost\"},\"content\":{\"kind\":\"utf8\"},\"kind\":\"bytea\"}"
    table : String -> String -> String
    table n ty = "{\"definition\":{\"attributes\":[{\"name\":\"bytes\",\"type\":" ++ ty ++ ",\"writing\":{\"kind\":\"caller\"}},"
      ++ "{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"" ++ n ++ "\"}"

export
utf8Objects : (0 pg : Pg19Assumed) -> Outcome SchemaObjects
utf8Objects pg = (inputObjects pg) "UTF-8 bytea" utf8Input

-- A UTF-8 column carries exactly one CHECK, its validity, and the opaque one none; the domain one.
utf8IsOneCheck : Outcome SchemaObjects -> Bool
utf8IsOneCheck (Done os) =
  map (\d => length d.checks) os.domains == [1]
  && map (\t => concatMap (\c => case c of { ColumnCheck _ col _ (PredCheck _) => [identText col]; ColumnCheck _ col _ _ => ["other " ++ identText col]; _ => [] }) t.constraints) os.tables
     == [["bytes"], ["bytes"], ["bytes"], []]
utf8IsOneCheck _ = False

-- A UTF-8 bytea of no byte bound is refused, never left unchecked.
utf8Unbounded : (0 pg : Pg19Assumed) -> Outcome SchemaObjects
utf8Unbounded pg = (inputObjects pg) "unbounded UTF-8" (pack (replaceUtf8 (unpack utf8Input)))
  where
    -- The first bound of four bytes (the domain's), made unbounded.
    replaceUtf8 : List Char -> List Char
    replaceUtf8 cs = let needle = unpack "{\"bytes\":4,\"kind\":\"atMost\"}" in go needle cs
      where
        go : List Char -> List Char -> List Char
        go nd [] = []
        go nd xs@(x :: rest) = if isPrefixOf nd xs then unpack "{\"kind\":\"unbounded\"}" ++ drop (length nd) xs else x :: go nd rest

-- QTI's MediaFile (timeback's extension pattern and digest) with a natural: a pattern some text fails is its column's
-- CHECK over the pattern's ARE, a natural an int8 with its floor.
mediaFileInput : String
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< 9081eaf5d997b2b82a59ded335e18c33a379f163:.jjconflict-side-0/compiler/ddl/test/src/InclusionTest.idr
mediaFileInput = "{\"description\":{\"root\":\"TimebackStored\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"TimebackStored\",\"policies\":[],\"principals\":[],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"extension\",\"type\":{\"bytes\":{\"bytes\":16,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[{\"flags\":[\"u\"],\"source\":\"^[a-z0-9]+$\"}]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"mediaDigest\",\"type\":{\"kind\":\"sha256\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"n\",\"type\":{\"kind\":\"natural\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"mediaDigest\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"MediaFile\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":42}"
=======
mediaFileInput = "{\"description\":{\"root\":\"TimebackStored\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"TimebackStored\",\"policies\":[],\"principals\":[],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"extension\",\"type\":{\"bytes\":{\"bytes\":16,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[{\"flags\":[\"u\"],\"source\":\"^[a-z0-9]+$\"}]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"mediaDigest\",\"type\":{\"kind\":\"sha256\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"n\",\"type\":{\"kind\":\"natural\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"mediaDigest\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"MediaFile\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"
>>>>>>> c0223d261ac628ae8e1bbf6855b0aa3fdcf5f789:compiler/ddl/test/src/InclusionTest.idr
=======
mediaFileInput = "{\"description\":{\"root\":\"TimebackStored\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"TimebackStored\",\"policies\":[],\"principals\":[],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"extension\",\"type\":{\"bytes\":{\"bytes\":16,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[{\"flags\":[\"u\"],\"source\":\"^[a-z0-9]+$\"}]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"mediaDigest\",\"type\":{\"kind\":\"sha256\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"n\",\"type\":{\"kind\":\"natural\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"mediaDigest\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"MediaFile\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":43}"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
mediaFileInput = "{\"description\":{\"root\":\"TimebackStored\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"TimebackStored\",\"policies\":[],\"principals\":[],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"extension\",\"type\":{\"bytes\":{\"bytes\":16,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[{\"flags\":[\"u\"],\"source\":\"^[a-z0-9]+$\"}]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"mediaDigest\",\"type\":{\"kind\":\"sha256\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"n\",\"type\":{\"kind\":\"natural\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"mediaDigest\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"MediaFile\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":43}"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
mediaFileInput = "{\"description\":{\"root\":\"TimebackStored\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"TimebackStored\",\"policies\":[],\"principals\":[],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"extension\",\"type\":{\"bytes\":{\"bytes\":16,\"kind\":\"atMost\"},\"kind\":\"text\",\"patterns\":[{\"flags\":[\"u\"],\"source\":\"^[a-z0-9]+$\"}]},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"mediaDigest\",\"type\":{\"kind\":\"sha256\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"n\",\"type\":{\"kind\":\"natural\"},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"mediaDigest\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"MediaFile\"}],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- The check tags of each column, in order: extension (bytes, pattern: its ASCII pattern proves it NFC, so it states no
-- NFC CHECK), mediaDigest (sha256), n (natural).
mediaFileChecks : Outcome SchemaObjects -> Bool
mediaFileChecks (Done os) = case os.tables of
  [t] => concatMap (\c => case c of
                      ColumnCheck _ col _ (PredCheck (EBinOp OpRegexMatch EDomainValue _)) => [identText col ++ ":pattern"]
                      ColumnCheck _ col _ (PredCheck (EBinOp OpGte EDomainValue _)) => [identText col ++ ":natural"]
                      ColumnCheck _ col _ (ByteLengthCheck 32) => [identText col ++ ":sha256"]
                      ColumnCheck _ col _ _ => [identText col]
                      _ => []) t.constraints
         == ["extension", "extension:pattern", "mediaDigest:sha256", "n:natural"]
  _ => False
mediaFileChecks _ = False

-- An enumeration and a relation over it: the enumeration is its codebook's smallint domain, admitting its live codes,
-- and the column is of that domain; a column admitting only some handles (`only`) also carries their codes' CHECK.
enumInput : String -> String
enumInput only =
  "{\"description\":{\"root\":\"Qti\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],"
    ++ "\"enumerations\":[{\"name\":\"Mode\",\"values\":{\"kind\":\"ordered\",\"values\":[\"draft\",\"live\",\"gone\"]}}],"
    ++ "\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Qti\",\"policies\":[],\"principals\":[],\"psqlLogins\":[],\"publications\":[],\"queries\":[],\"refinements\":[],\"relations\":["
    ++ "{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}},"
    ++ "{\"name\":\"mode\",\"type\":{\"kind\":\"enum\",\"name\":\"Mode\",\"only\":" ++ only ++ "},\"writing\":{\"kind\":\"caller\"}}],\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Item\"}"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< 9081eaf5d997b2b82a59ded335e18c33a379f163:.jjconflict-side-0/compiler/ddl/test/src/InclusionTest.idr
    ++ "],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":42}"
=======
    ++ "],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"
>>>>>>> c0223d261ac628ae8e1bbf6855b0aa3fdcf5f789:compiler/ddl/test/src/InclusionTest.idr
=======
    ++ "],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":43}"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    ++ "],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":43}"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    ++ "],\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\",\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

export
enumObjects : (0 pg : Pg19Assumed) -> Outcome SchemaObjects
enumObjects pg = (inputObjects pg) "enumeration" (enumInput "{\"kind\":\"every\"}")

-- Item.mode admits only draft and gone: codes 0 and 2 of Mode (ordered: draft 0, live 1, gone 2).
export
enumSomeObjects : (0 pg : Pg19Assumed) -> Outcome SchemaObjects
enumSomeObjects pg = (inputObjects pg) "enumeration subset" (enumInput "{\"kind\":\"some\",\"values\":[\"draft\",\"gone\"]}")

-- Item.mode's one CHECK, `only`, over exactly codes 0 and 2.
enumSomeIsOnly : Outcome SchemaObjects -> Bool
enumSomeIsOnly (Done os) = case os.tables of
  [t] => map (\c => case c of
                      ColumnCheck _ col _ (PredCheck (EEqAny EDomainValue (EArray _ cs))) =>
                        (identText col, map (\e => case e of { ELit (LitInt n) => n; _ => -1 }) cs)
                      _ => ("other", [])) (filter isColumnCheck t.constraints)
         == [("mode", [0, 2])]
  _ => False
  where
    isColumnCheck : TableConstraint -> Bool
    isColumnCheck (ColumnCheck _ _ _ _) = True
    isColumnCheck _ = False
enumSomeIsOnly _ = False

-- One domain, Mode, of one CHECK; Item's mode column is of it.
enumIsDomain : Outcome SchemaObjects -> Bool
enumIsDomain (Done os) =
  map (\d => (identText d.name.name, length d.checks)) os.domains == [("Mode", 1)]
  && (case os.tables of
        [t] => any (\c => case c of { StoredColumn n (TyNamed q) _ _ => identText n == "mode" && identText q.name == "Mode"; _ => False }) (neToList t.columns)
        _ => False)
enumIsDomain _ = False

export
enumSql : (0 pg : Pg19Assumed) -> Outcome (List String)
enumSql pg = mapOutcome (\os => concatMap (neToList . printDdl {ev = NoBodies})
                                (map DbSchema os.schemas ++ map DbDomain os.domains ++ map DbTable os.tables)) (enumSomeObjects pg)

-- MediaFile.extension's checked text, and its parameter domain: built twice it is one domain (its name the content of
-- its checks' body), over text, with exactly the column's checks (textChecks), each check named apart.
parameterDomainHolds : (0 pg : Pg19Assumed) -> Bool
parameterDomainHolds pg = case decodeInputBytes (bytesFromUtf8 mediaFileInput) of
  NotDecoded _ => False
  Decoded i => case (checkSchema pg) i of
    Done (s ** _) => case findFirst (\d => (declName (envOf s) d).name == "MediaFile") (declarations (envOf s) KRelation) of
      Found r => case filter (\c => userNameText (columnName s c) == "extension") (neToList (columns s r)) of
        [c] => case columnFacts s c of
          TextFacts t =>
            let d1 = parameterDomain (schemaRoot (envOf s)) t
                d2 = parameterDomain (schemaRoot (envOf s)) t
                names = map (identText . (.name)) d1.checks in
            identText d1.name.name == identText d2.name.name
              && length d1.checks == length (textChecks t)
              && length (nub names) == length names && length names == 2
          _ => False
        _ => False
      Missing => False
    _ => False

export
utf8Sql : (0 pg : Pg19Assumed) -> Outcome (List String)
utf8Sql pg = mapOutcome (\os => concatMap (neToList . printDdl {ev = NoBodies})
                                (map DbSchema os.schemas ++ map DbDomain os.domains ++ map DbTable os.tables)) (utf8Objects pg)

-- Blob's digest column is a bytea, and exactly it carries a CHECK of the digest's exact 32-byte width.
digestIsExactBytea : Outcome SchemaObjects -> Bool
digestIsExactBytea (Done os) = case os.tables of
  [t] => any (\c => case c of
                      StoredColumn n (TyBuiltin TBytea) _ _ => identText n == "digest"
                      _ => False) (neToList t.columns)
         && (case concatMap (\c => case c of { ColumnCheck _ n _ (ByteLengthCheck 32) => [identText n]; _ => [] }) t.constraints of
               ["digest"] => True
               _ => False)
  _ => False
digestIsExactBytea _ = False

export
inclusionChecks : (0 pg : Pg19Assumed) -> List (String, Bool)
inclusionChecks pg =
  [ ("a SHA-256 column is a bytea of exactly 32 bytes (CHECK octet_length = 32), never refused", digestIsExactBytea (digestObjects pg))
  , ("a UTF-8 bytea is one validity CHECK, on its domain and on each column; an opaque bytea has none", utf8IsOneCheck (utf8Objects pg))
  , ("a UTF-8 bytea of no byte bound is refused", case (utf8Unbounded pg) of { Refused _ => True; _ => False })
  , ("an enumeration is its codebook's domain, and a column of it is of that domain", enumIsDomain (enumObjects pg))
  , ("a column admitting only some of an enumeration's handles carries a CHECK of exactly their codes, never widened",
      enumSomeIsOnly (enumSomeObjects pg))
  , ("a typed parameter's domain is one per text type, over text, with exactly its column's checks, each named apart",
      (parameterDomainHolds pg))
  , ("a text pattern some text fails is its column's CHECK, and a natural is an int8 with its floor",
      mediaFileChecks ((inputObjects pg) "media file" mediaFileInput))
  , ("an inclusion onto a target holding no key is no native foreign key (its writes' commit probes enforce it)", noForeignKey ((objectsOf pg) [Incl "itemModeDocument" ["package"]]))
  , ("two inclusions onto non-key targets are neither a native foreign key", noForeignKey (twoNonKey pg))
  , ("an inclusion onto a key is one native foreign key, and needs no UNIQUE", case (keyed pg) of
      Done os => andB (length os.foreignKeys == 1) (hasUniques (keyed pg) [])
      _ => False)
  , ("constraintIdent names an inclusion onto a key as its built foreign key is named",
      sameIdent ((identOf pg) [Incl "itemModeDocument" ["package", "path"]] DeclConstraint "itemModeDocument") (builtFk (keyed pg)))
  , ("an inclusion onto a superkey is one native foreign key onto a UNIQUE on exactly its columns, beside the declared key's",
      case (superkeyed pg) of
        Done os => andB (length os.foreignKeys == 1) (hasUniques (superkeyed pg) ["documentSlug", "itemModeDocument"])
        _ => False)
  , ("constraintIdent names an inclusion onto a superkey as its built foreign key is named",
      sameIdent ((identOf pg) superkey DeclConstraint "itemModeDocument") (builtFk (superkeyed pg)))
  , ("constraintIdent names a declared key as its built UNIQUE is named",
      namedAs ((identOf pg) superkey DeclConstraint "documentSlug") "documentSlug")
  , ("a declared key holding the primary key's columns emits no UNIQUE, and constraintIdent names it the primary key",
      let ks = [Key "documentRoot" ["root", "path", "package"]] in
      andB (hasUniques ((objectsOf pg) ks) []) (sameIdent ((identOf pg) ks DeclConstraint "documentRoot") ((identOf pg) ks DeclRelation "Document")))
  , ("a referenced implied key is one UNIQUE, named by its reference; constraintIdent still names the primary key",
      let ks = [Key "documentRoot" ["package", "path", "root"], Incl "itemModeDocument" ["root", "path", "package"]] in
      andB (hasUniques ((objectsOf pg) ks) ["itemModeDocument"])
           (sameIdent ((identOf pg) ks DeclConstraint "documentRoot") ((identOf pg) ks DeclRelation "Document")))
  , ("constraintIdent names a relation's primary key as its built table's is named",
      builtPk ((identOf pg) [Incl "itemModeDocument" ["package", "path"]] DeclRelation "Document") (keyed pg)) ]

-- The superkey case's install: schemas, tables (their UNIQUE constraints inline), then the foreign key; after a
-- `-- names` line, the declared key's constraint name (constraintIdent's) and the superkey UNIQUE's.
export
installSql : (0 pg : Pg19Assumed) -> Outcome (List String)
installSql pg = andThen (superkeyed pg) (\os =>
  andThen ((identOf pg) superkey DeclConstraint "documentSlug") (\slug =>
  case (userName "Document", userName "itemModeDocument") of
    (IsUserName t, IsUserName i) =>
      Done (concatMap (neToList . printDdl {ev = NoBodies})
              (map DbSchema os.schemas ++ map DbTable os.tables ++ map DbForeignKey os.foreignKeys)
            ++ ["-- names", identText slug, identText (uniqueIdent t i)])
    _ => Internal (MkIce InTestDriver (Unadmitted (AdmittedName WholeInstallation)))))

-- The digest case's install: its schema and its table, as Ddl.Print prints them.
export
digestSql : (0 pg : Pg19Assumed) -> Outcome (List String)
digestSql pg = mapOutcome (\os => concatMap (neToList . printDdl {ev = NoBodies})
                                  (map DbSchema os.schemas ++ map DbTable os.tables)) (digestObjects pg)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- Why an outcome is not the objects, for a failing run.
export
explain : Outcome SchemaObjects -> String
explain (Done _) = "built"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
explain (Internal (MkIce m)) = "internal: " ++ m
explain (Refused rs) = joinBy "; " (map (\r => case r of
  MkRefusal (InDescription p) k => printJsonPath p ++ " " ++ formatRefusalKind k
  MkRefusal _ k => formatRefusalKind k) (neToList rs))

export
explainCases : List String
explainCases = [explain keyed, explain nonKey, explain twoNonKey]
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
explain (Internal m) = "internal: " ++ (renderDoc (iceDoc m))
explain (Refused rs) = joinBy "; " (map (\r => case r of
  MkRefusal (InDescription p) k => printJsonPath p ++ " " ++ renderDoc (refusalDoc k)
  MkRefusal _ k => renderDoc (refusalDoc k)) (neToList rs))

export
explainCases : (0 pg : Pg19Assumed) -> List String
explainCases pg = [explain (keyed pg), explain (superkeyed pg), explain (twoNonKey pg), explain (digestObjects pg)]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
