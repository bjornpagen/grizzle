||| Ddl.Published over a checked two-installation bundle: QTI publishing Qti.items (Item's id and title) to Wbr's
||| principal visitor, and the e2e fixture (rooted at Wbr, so its roles are no other test's on the shared cluster) importing it as Zone. The publisher
||| role reads only its own relation, and each recipient's import role only the source view offered to it. The
||| visitor's read role reads only its own barrier view, never the source or the relation. Two consumers sharing one
||| projection each hold only their own grants. Each installation's statements, publisher first, are written to golden/published.Qti-Wbr.sql,
||| which test/pg/admin/published.test.ts installs on PostgreSQL 19.
module PublishedTest

import Data.List
import Data.List1
import Data.String
import System
import System.File
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.PgAxiom
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Name
import Grizzle.Sql.Print
import Grizzle.Sql.PlPgSql
import Grizzle.Desc.Ast
import Grizzle.Desc.Decode
import Grizzle.Desc.History
import Grizzle.Json
import Grizzle.Check.Catalogue
import Grizzle.Check.Installation
import Grizzle.Check.Published
import Grizzle.Ddl.Role
import Grizzle.Ddl.Object
import Grizzle.Ddl.Print
import Grizzle.Ddl.Published
import Grizzle.Ddl.Graph
import Grizzle.Ddl.Key

%default total

-- No lock statement and no advice is provable here: the published objects hold no function body.
Ev : Evidence
Ev = MkEvidence (\_, _, _ => Void) (\_, _ => Void)

-- The text with its first occurrence of `old` replaced.
replaceFirst : String -> String -> String -> String
replaceFirst old new s = pack (go (unpack s))
  where
    pre : List Char
    pre = unpack old
    go : List Char -> List Char
    go [] = []
    go cs@(c :: rest) = if isPrefixOf pre cs then unpack new ++ drop (length pre) cs else c :: go rest

-- The text with every occurrence of `old` replaced.
replaceAll : String -> String -> String -> String
replaceAll old new s = pack (go (unpack s))
  where
    pre : List Char
    pre = unpack old
    go : List Char -> List Char
    go [] = []
    go cs@(c :: rest) = if isPrefixOf pre cs then unpack new ++ go (assert_smaller cs (drop (length pre) cs)) else c :: go rest

-- QTI's publisher: Item(id int4, title int4) keyed by id, its publication `items` of both to each recipient's visitor.
publisher : List String -> String
publisher recipients =
  "{\"description\":{\"root\":\"Qti\",\"schemas\":[{\"bases\":[],\"claims\":[],\"constraints\":[],\"endpoints\":[],"
  ++ "\"enumerations\":[],\"flows\":[],\"functions\":[],\"lockGroups\":[],\"loginRoles\":[],\"name\":\"Qti\",\"policies\":[],"
  ++ "\"principals\":[],\"psqlLogins\":[],\"publications\":[{\"attributes\":[\"id\",\"title\"],\"name\":\"items\","
  ++ "\"recipients\":[" ++ joinBy "," (map (\r => "{\"installation\":\"" ++ r ++ "\",\"principal\":\"visitor\"}") recipients)
  ++ "],\"relation\":\"Item\"}],"
  ++ "\"queries\":[],\"refinements\":[],\"relations\":[{\"definition\":{\"attributes\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"},"
  ++ "\"writing\":{\"kind\":\"caller\"}},{\"name\":\"title\",\"type\":{\"kind\":\"int4\"},\"writing\":{\"kind\":\"caller\"}}],"
  ++ "\"key\":[\"id\"],\"kind\":\"base\",\"writeMode\":{\"clock\":{\"kind\":\"own\"},\"kind\":\"insertOnly\"}},\"name\":\"Item\"}],"
  ++ "\"snapshots\":[],\"sums\":[],\"updatePrograms\":[],\"watches\":[]}]},\"emit\":{\"exports\":[]},\"format\":\"grizzle.desc\","
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa:.jjconflict-side-0/compiler/ddl/test/src/PublishedTest.idr
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 54e92009e35794fd20c088d53537146b011776c1:.jjconflict-side-0/compiler/ddl/test/src/PublishedTest.idr
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< 9081eaf5d997b2b82a59ded335e18c33a379f163:.jjconflict-side-0/compiler/ddl/test/src/PublishedTest.idr
  ++ "\"spans\":{\"files\":[],\"spans\":[]},\"version\":42}"
=======
  ++ "\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"
>>>>>>> c0223d261ac628ae8e1bbf6855b0aa3fdcf5f789:compiler/ddl/test/src/PublishedTest.idr
=======
  ++ "\"spans\":{\"files\":[],\"spans\":[]},\"version\":43}"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  ++ "\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"
>>>>>>> 11c448151cafbcaf08ee0862f5bf6e790b593101:compiler/ddl/test/src/PublishedTest.idr
=======
  ++ "\"spans\":{\"files\":[],\"spans\":[]},\"version\":43}"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
========
  ++ "\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"
>>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162:compiler/ddl/test/src/PublishedTest.idr
=======
  ++ "\"spans\":{\"files\":[],\"spans\":[]},\"version\":44}"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- The e2e fixture, rooted at `root`, importing Zone(id int4) keyed by id from Qti's Qti.items.
consumer : String -> String -> String
consumer root =
  replaceAll "\"Web\"" ("\"" ++ root ++ "\"")
  . replaceFirst "\"name\":\"Tag\"}],\"snapshots\":[],\"sums\":"
      ("\"name\":\"Tag\"},{\"definition\":{\"heading\":[{\"name\":\"id\",\"type\":{\"kind\":\"int4\"}}],\"key\":[\"id\"],\"kind\":\"imported\","
        ++ "\"source\":{\"definition\":{\"digest\":\"62bf8397d69e5277b89dc54e976d0819aca1ee7695197733088bc1b651e1c26b\",\"kind\":\"pinnedDigest\"},\"installation\":\"Qti\",\"publication\":\"items\",\"publicationSchema\":\"Qti\"}},"
        ++ "\"name\":\"Zone\"}],\"snapshots\":[],\"sums\":")

installation : (0 pg : Pg19Assumed) -> String -> Either String CheckedInstallation
installation pg text = case decodeInputBytes (bytesFromUtf8 text) of
  NotDecoded (MkUnreadable _ _ m) => Left ("does not decode: " ++ m)
  Decoded i => case (checkInstallation pg) Fresh authorsOnly i of
    Done c => Right c
    Refused (MkNonEmpty r _) => Left ("refused: " ++ refusalCode r)
    Internal ice => Left (renderDoc (iceDoc ice))

-- Each installation's objects of a checked bundle, by root.
objectsOf : (0 pg : Pg19Assumed) -> List String -> Either String (List (String, List (DbObject Ev)))
objectsOf pg texts = case traverse (installation pg) texts of
  Left e => Left e
  Right [] => Left "no installation"
  Right (c :: cs) => case checkBundle (MkNonEmpty c cs) of
    Bundled b => traverse (\(root, i) => case publishedObjects root (installationSchema i) [] (bundleContracts b) of
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
                            Done o => Right (identNameText root, o)
=======
                            Done o => Right (userNameText root, o)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
                            Done o => Right (userNameText root, o)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
                            Refused (MkNonEmpty r _) => Left ("refused: " ++ refusalCode r)
                            Internal ice => Left (renderDoc (iceDoc ice))) (bundleMembers b)
    BundleRefused rs => Left ("bundle refused: " ++ joinBy "; " (map (\r => refusalCode r.refusal) (neToList rs)))
    BundleIce ice => Left (renderDoc (iceDoc ice))

-- Every statement of a list of objects, as text.
statements : List (DbObject Ev) -> List String
statements os = concatMap (\o => map render (neToList (ddlSql o))) os

-- A grant's text: the grantee and what it reads, `role SELECT schema.relation.column` or `role USAGE schema`.
grantText : DbObject Ev -> List String
grantText (DbGrant _ (GrantSelect q c r)) =
  [identText (roleIdent r) ++ " SELECT " ++ identText q.schema ++ "." ++ identText q.name ++ "." ++ identText c]
grantText (DbGrant _ (GrantUsage s r)) = [identText (roleIdent r) ++ " USAGE " ++ identText s]
grantText _ = []

grantsOf : List (DbObject Ev) -> List String
grantsOf = concatMap grantText

-- The roles holding any SELECT on a relation of a schema.
selectorsOn : Obj -> List (String, List (DbObject Ev)) -> List SqlIdent
selectorsOn schema os = nub (concatMap (\(_, o) => concatMap selector o) os)
  where
    selector : DbObject Ev -> List SqlIdent
    selector (DbGrant _ (GrantSelect q _ r)) = if q.schema == spell schema then [roleIdent r] else []
    selector _ = []


-- Whether every view of the bundle is ordered after what its creation reads through (Ddl.Graph.objDeps): its owner's
-- USAGE on the schema it reads, and only grants the bundle holds (each a SELECT on a column it projects), so one
-- schedule over the dependency graph orders each view after them.
ordered : List (String, List (DbObject Ev)) -> Bool
ordered os =
  let objects = concatMap snd os
      keys = map objKey objects
      views = filter isView objects in
  not (isNil views) && all (\v => readsThrough objects v && all (\d => not (isGrantKey d) || elem d keys) (objDeps v)) views
  where
    isView : DbObject Ev -> Bool
    isView (DbView _) = True
    isView _ = False
    isGrantKey : ObjKey -> Bool
    isGrantKey (GrantObjKey _) = True
    isGrantKey _ = False
    ownerIs : ViewOwner s -> SqlIdent -> Bool
    ownerIs InstallerOwns _ = False
    ownerIs (PublisherOwns r _) n = roleIdent r == n
    ownerIs (ImporterOwns r _) n = roleIdent r == n
    ownerIs GateOwns _ = False
    -- the view depends on a USAGE grant to its owner
    readsThrough : List (DbObject Ev) -> DbObject Ev -> Bool
    readsThrough objects v@(DbView (MkViewObj _ _ o _)) =
      any (\g => case g of
                   DbGrant _ (GrantUsage _ r) => ownerIs o (roleIdent r) && elem (objKey g) (objDeps v)
                   _ => False) objects
    readsThrough _ _ = False


-- Whether each installation's objects depend only on its own and on the installations before it (its publishers): no
-- object reads one a later installation's part creates, so the parts install one after another, publishers first.
partsInOrder : List (String, List (DbObject Ev)) -> Bool
partsInOrder os =
  let all' = concatMap (map objKey . snd) os in
  go [] os all'
  where
    go : List ObjKey -> List (String, List (DbObject Ev)) -> List ObjKey -> Bool
    go _ [] _ = True
    go before ((_, o) :: rest) everyKey =
      let here = before ++ map objKey o in
      all (\d => not (elem d everyKey) || elem d here) (concatMap objDeps o) && go here rest everyKey

-- Each installation's statements, in its objects' order, under its root.
golden : List (String, List (DbObject Ev)) -> String
golden os = concatMap (\(root, o) => "-- " ++ root ++ "\n" ++ concatMap (++ ";\n") (statements o)) os

export covering
checkPublished : (0 pg : Pg19Assumed) -> IO ()
checkPublished pg = do
  Right e2e <- readFile "../../core/test/desc-corpus/e2e-v1-0.desc"
    | Left e => do putStrLn ("FAILED: the e2e fixture is unreadable: " ++ show e); exitFailure
  let one = objectsOf pg [publisher ["Wbr"], consumer "Wbr" e2e]
      two = objectsOf pg [publisher ["Web", "Wex"], consumer "Web" e2e, consumer "Wex" e2e]
  case (one, two) of
    (Right os, Right ts) => do
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
      let qti = identNameLit "Qti"
          wbr = identNameLit "Wbr"
          web = identNameLit "Web"
          wex = identNameLit "Wex"
          visitor = identNameLit "visitor"
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      let qti = userNameLit "Qti"
          wbr = userNameLit "Wbr"
          web = userNameLit "Web"
          wex = userNameLit "Wex"
          visitor = userNameLit "visitor"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
          checks =
            [ ("the publisher role alone reads the publisher's relation",
                selectorsOn (UserSchema qti) os == [spell (PublisherRole qti)])
            , ("the consumer's import role alone reads the source view offered to it",
                selectorsOn (PublishedSchema qti) os == [spell (ImportRole wbr)])
            , ("the visitor's read role alone reads its barrier view, never the source or the relation",
                selectorsOn (ImportsSchema wbr) os == [spell (ReadRole wbr visitor)])
            , ("two consumers sharing one projection each hold only their own import role's grants",
                selectorsOn (PublishedSchema qti) ts == [spell (ImportRole web), spell (ImportRole wex)]
                && selectorsOn (ImportsSchema web) ts == [spell (ReadRole web visitor)]
                && selectorsOn (ImportsSchema wex) ts == [spell (ReadRole wex visitor)])
            , ("a USAGE grant is given once per schema and role",
                all (\(_, o) => let us = filter (isInfixOf " USAGE ") (grantsOf o) in length (nub us) == length us) ts)
            , ("each view is ordered after its owner and the grants its creation reads through: a source view after the publisher's grants, a barrier view after the offers to its import role",
                ordered os)
            , ("each installation's objects read only its own and its publishers': the publisher's part, then each consumer's, install in order",
                partsInOrder os && partsInOrder ts) ]
      case filter (not . snd) checks of
        [] => do
          Right () <- writeFile "golden/published.Qti-Wbr.sql" (golden os)
            | Left e => do putStrLn ("FAILED: writing the golden: " ++ show e); exitFailure
          putStrLn ("grizzle-ddl: published objects (" ++ show (length checks) ++ " checks; golden written)")
        fs => do traverse_ (\c => putStrLn ("FAILED: " ++ fst c)) fs; exitFailure
    (Left e, _) => do putStrLn ("FAILED: the one-consumer bundle: " ++ e); exitFailure
    (_, Left e) => do putStrLn ("FAILED: the two-consumer bundle: " ++ e); exitFailure
