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
||| Ddl.Published over a checked two-installation bundle: QTI publishing Qti.items (Item's id and title) to Wbr's
||| principal visitor, and the e2e fixture (rooted at Wbr, so its roles are no other test's on the shared cluster) importing it as Zone. The publisher
||| role reads only its own relation, and each recipient's import role only the source view offered to it. The
||| visitor's read role reads only its own barrier view, never the source or the relation. Two consumers sharing one
||| projection each hold only their own grants. Each installation's statements, publisher first, are written to golden/published.Qti-Wbr.sql,
||| which test/pg/admin/published.test.ts installs on PostgreSQL 19.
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
module PublishedTest

import Data.List
import Data.List1
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import System
import Grizzle.Base.Prelude
import Grizzle.Encoding.Sha256
import Grizzle.Types
import Grizzle.Name
import Grizzle.Logical.Rel
import Grizzle.Desc.Interface
import Grizzle.Desc.Ast
import Grizzle.Check.Published
import Grizzle.Check.Schema.Verdict
import Grizzle.Sql.Ast
import Grizzle.Sql.PlPgSql
import Grizzle.Ddl.Object
import Grizzle.Ddl.Role
import Grizzle.Ddl.Key
import Grizzle.Ddl.Codec
import Grizzle.Migrate.Installation
import Grizzle.Migrate.Published

%default total

-- A lookup can bind a key the result omits. A scan needs no key at all.
projections : List (NonEmpty Attribute, List String)
projections = [(MkNonEmpty (MkAttribute "id" TyInt4) (a ++ b), ["id"])
              | a <- [[], [MkAttribute "extra" TyDate]], b <- [[], [MkAttribute "label" TyText]]] ++
              [(neSingleton (MkAttribute "label" TyText), names) | names <- [[], ["label"]]] ++
              [(neSingleton (MkAttribute "extra" TyDate), ["label"])]

-- Every demand occurs twice, as in a self-join. Distinct projections must survive coalescing.
world : RootName -> RootName -> UserName -> Digest -> Predecessor -> Predecessor -> Either String (List Binding)
world publisher consumer who policy source reader =
  let q = MkQualName (MkSchemaName "qti") "Item"
      offered = MkHeading q [MkAttribute "extra" TyDate, MkAttribute "id" TyInt4, MkAttribute "label" TyText] Refl
      pub = Publish consumer who policy (MkRelRef q offered (MkNonEmpty (neSingleton 1) [neSingleton 2]))
      query = MkDeclPath DeclQuery (MkQualName (MkSchemaName "analytics") "items")
      demand = \(cols, key) =>
        let o = MkOccurrence query consumer who publisher q cols key in
        case resolveRead [] (targetCatalog publisher [pub]) o of
          Declined _ => Left "offered read refused"
          Accepted r => Right (readDependency r) in do
  reqs <- traverse demand projections
  let contract = case reader of
        Initial _ => sha256Utf8 "reader"
        Following _ => sha256Utf8 "new reader"
      p = MkGeneration source (sha256Utf8 "export") [pub] []
      c = MkGeneration reader contract [] (reqs ++ reverse reqs)
  case admit [p, c] of
    Left _ => Left "projection refused"
    Right candidate => case bindings candidate of
      Left _ => Left "binding refused"
      Right bs => Right bs

-- The query must name the selected columns. A star would silently widen the import.
named : SqlIdent -> SqlIdent -> SelectItem -> Bool
named a col (SelectExpr (ECol b x) label) =
  a == b && x == col && case label of
    DerivedLabel => True
    Labelled n => n == col
named _ _ _ = False

projects : QualIdent -> List SqlIdent -> SelectStmt -> Bool
projects source cols (MkSelectStmt _ [] (BodySingle
    (MkSelectCore SelectAll items [FromTable t a] NoWhere [] NoHaving)) [] NoLimit _ NoRowLock) =
  t == source && length cols == length (forget items) && all id (zipWith (named a) cols (forget items))
projects _ _ _ = False

selects : SqlIdent -> QualIdent -> List SqlIdent -> NonEmpty (GrantObj ReadRole) -> Bool
selects reader target cols grants = map selection (neToList grants) == map (\c => [(reader, target, c)]) cols
  where
    selection : GrantObj ReadRole -> List (SqlIdent, QualIdent, SqlIdent)
    selection (GrantSelect t c r) = [(roleIdent r, t, c)]
    selection _ = []

correct : RootName -> RootName -> UserName -> Binding -> Bool
correct publisher consumer who b =
  let src = sourceName b
      dest = importName b
      reader = spell (Grizzle.Name.ReadRole consumer who)
      cols = neToList (readColumns b)
      view = importView b
      stored = storedOf {lockEv = \_, _ => ()} (DbView view) in
  src.schema == spell (InternalsSchema publisher) && dest.schema == spell (InternalsSchema consumer) &&
  src.name == dest.name && roleIdent (readerRole b) == reader &&
  selects reader src cols (sourceGrants b) && selects reader dest cols (importGrants b) &&
  view.name == dest && projects src cols view.query &&
  stored.key == typeRelKey dest && sort stored.deps == sort [schemaKey dest.schema, typeRelKey src]

-- The same read survives a consumer redeploy. A new recipient, principal, policy or projection must produce another
-- physical name, leaving the old one intact.
names : RootName -> RootName -> UserName -> Digest -> Predecessor -> Either String (List SqlIdent)
names publisher consumer who policy source = do
  let install = world publisher consumer who policy source
  old <- install (Initial consumer)
  new <- install (Following (MkVersion consumer 0 (sha256Utf8 "reader")))
  let expected = sort [sort (nub (map attributeName (neToList cols) ++ key)) | (cols, key) <- projections]
      actual = \b => map identText (neToList (readColumns b))
      pairs = \bs => sort (map (\b => (actual b, (importName b).name)) bs)
  if sort (map actual old) /= expected then Left "missing, widened or repeated projection" else
    if not (all (correct publisher consumer who) (old ++ new)) then Left "incorrect projection, dependency or grant" else
      if pairs old /= pairs new then Left "consumer redeploy changed a view name" else Right (map snd (pairs old))

-- A publisher redeploy that changes no projection keeps every name (ruling 1: the name is the projection alone).
stable : RootName -> RootName -> UserName -> Digest -> Either String (List SqlIdent)
stable publisher consumer who policy = do
  first <- names publisher consumer who policy (Initial publisher)
  later <- names publisher consumer who policy (Following (MkVersion publisher 0 (sha256Utf8 "export")))
  if first == later then Right first else Left "a publisher redeploy renamed a publication"

search : Either String (List SqlIdent)
search = case (userName "qti", userName "analytics", userName "metis", userName "read", userName "audit") of
  (IsUserName p, IsUserName c, IsUserName other, IsUserName r, IsUserName audit) =>
    map concat (sequence [stable p consumer who (sha256Utf8 policy)
       | consumer <- [c, other], who <- [r, audit], policy <- ["first", "second"]])
  _ => Left "invalid test names"

export
checkPublished : IO ()
checkPublished = case search of
  Left err => die ("FAILED: " ++ err)
  Right ns => if length (nub ns) == length ns
    then putStrLn ("grizzle-ddl: " ++ show (length ns) ++ " distinct projected reads survive consumer redeploy")
    else die "FAILED: different publications shared a name"
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  ++ "\"spans\":{\"files\":[],\"spans\":[]},\"version\":42}"
=======
  ++ "\"spans\":{\"files\":[],\"spans\":[]},\"version\":43}"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  ++ "\"spans\":{\"files\":[],\"spans\":[]},\"version\":43}"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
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
                            Done o => Right (userNameText root, o)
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
      let qti = userNameLit "Qti"
          wbr = userNameLit "Wbr"
          web = userNameLit "Web"
          wex = userNameLit "Wex"
          visitor = userNameLit "visitor"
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
