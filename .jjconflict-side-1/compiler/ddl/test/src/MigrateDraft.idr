||| Migrate.Draft's checks and its driver.
|||
||| `grizzle-ddl-migrate` (no argument) runs the checks: the QTI modulePathsOf slice (migrate/qti-modulepaths.desc,
||| ModulePath and MediaFile) drafted on a fresh installation is one folder whose plan the gate passed; redrafted
||| against the snapshot it wrote, it is Unchanged; a slice losing a table refuses the drop no `--drop` names (GZ1001),
||| drafts it when one does, and refuses a `--drop` the plan never uses.
|||
||| `grizzle-ddl-migrate draft <file.desc> <out> [<snapshot.json>] [--drop <schema.relation>]...` writes the folder's
||| files and `snapshot.json` under `<out>` (fresh when no snapshot is given), or prints the refusals, one per line, and
||| exits 2; `unchanged` when nothing is to be written. `grizzle-ddl-migrate index-drop <file.desc> <first>
||| <second>` writes a fresh folder holding an extra index of ModulePath on its path, then the folder drafted against its snapshot dropping it.
||| `grizzle-ddl-migrate install <file.desc>` prints every object's statements in install order after the extensions
||| every migration installs first, none CONCURRENTLY (the reference a migrated catalog is compared with). migrate/pg19.sh
||| runs both on PostgreSQL 19.
module MigrateDraft

import Grizzle.Sql.Print
import Data.List
import Data.String
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.Schema.Env
import Grizzle.Desc.Located
import Grizzle.PgAxiom
import Grizzle.Json
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Desc.Ast
import Grizzle.Desc.Decode
import Grizzle.Desc.Encode
import Grizzle.Name
import Grizzle.Check.Schema
import Grizzle.Check.Program
import Grizzle.Logical.Arm
import Grizzle.Check.Access
import Grizzle.Logical.Build
import Grizzle.Logical.Sql
import Grizzle.Scalar.Sql
import Grizzle.Desc.History
import Grizzle.Check.Installation
import Grizzle.Check.Codebook
import Grizzle.Encoding.Sha256
import Grizzle.Analysis.Index
import Grizzle.Analysis.Entails
import Grizzle.Analysis.Storage
import Grizzle.Analysis.Catalogue
import Grizzle.Analysis.Robust
import Grizzle.Sql.Ast
import Grizzle.UserName
import Grizzle.Sql.PlPgSql
import Grizzle.Ddl.Object
import Grizzle.Ddl.Key
import Grizzle.Ddl.Graph
import Grizzle.Ddl.Objects
import Grizzle.Ddl.Print
import Grizzle.Ddl.Codec
import Grizzle.Ddl.Snapshot
import Grizzle.Migrate.Auth
import Grizzle.Migrate.Draft
import Grizzle.Ddl.Alter
import System
import System.File
import TestDesc

%default total
-- An object's statements as text.
printDdl : DbObject ev -> NonEmpty String
printDdl o = neMap render (ddlSql o)


-- The objects ---------------------------------------------------------------------------------------------------------

0 NoLocks : Evidence
NoLocks = NoBodies

-- The installation's names under root `r`.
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

-- The schema's objects, as the tuple driver builds them (TupleDdl), with no program's index demand.
schemaOf : (0 pg : Pg19Assumed) -> Codebook -> CompileInput -> Outcome (RootName, Codebook, SchemaObjects)
schemaOf pg prior i =
  andThen (checkInstallation pg Fresh authorsOnly i) (\c =>
  let ls = installationLogical c
      cs = Grizzle.Logical.Build.schemaOf ls
      r = schemaRoot (envOf cs) in
      andThen (nextCodebook prior cs) (\book =>
      andThen (baseRender cs (names r book)) (\render =>
      andThen (entailConstraints cs ls) (\plans =>
      andThen (Done (storagePlanOf ls)) (\sp =>
      mapOutcome (\os => (r, book, os)) (schemaObjects cs book render (MkIndexPlan []) sp []))))))

-- The draft's target over the prior codes: the schema's objects, no program (an empty catalogue, its coarse lock plan), no
-- contract.
targetOf : (0 pg : Pg19Assumed) -> Codebook -> CompileInput -> Outcome (Target NoLocks)
targetOf pg prior i = mapOutcome (\(r, book, os) =>
  let cat = MkCatalogue [] [] in
  MkTarget r i.description AdviceOff (singleContract (MkMember (testLogin "l__test__app") (descDigest i.description))) [] (schemaDbObjects os) cat (plannedOf cat) (committedOwn cat) book) ((schemaOf pg) prior i)

-- Whether a JSON value holds a string of `ns`.
mutual
  mentions : List String -> Json -> Bool
  mentions ns (JString s) = any (== s) ns
  mentions ns (JObject xs) = mentionsIn ns xs
  mentions ns (JArray xs) = mentionsAny ns xs
  mentions _ _ = False

  mentionsIn : List String -> List (String, Json) -> Bool
  mentionsIn _ [] = False
  mentionsIn ns ((_, v) :: xs) = mentions ns v || mentionsIn ns xs

  mentionsAny : List String -> List Json -> Bool
  mentionsAny _ [] = False
  mentionsAny ns (v :: xs) = mentions ns v || mentionsAny ns xs

declName : Json -> List String
declName (JObject xs) = case member "name" xs of
  Found (JString n) => [n]
  _ => []
declName _ = []

-- A layer's declarations, each array member mentioning a name of `ns` left out, and the names they declared.
cut : List String -> List (String, Json) -> (List (String, Json), List String)
cut ns [] = ([], [])
cut ns ((k, JArray ds) :: xs) =
  let (rest, gone) = cut ns xs
      out = filter (mentions ns) ds in
  ((k, JArray (filter (not . mentions ns) ds)) :: rest, concatMap declName out ++ gone)
cut ns (x :: xs) = let (rest, gone) = cut ns xs in (x :: rest, gone)

-- Left out until no declaration left mentions a left-out name (one round per declaration at most).
closeOver : Nat -> List String -> List (String, Json) -> (List (String, Json), List String)
closeOver Z ns l = (l, ns)
closeOver (S f) ns l =
  let (l', gone) = cut ns l
      ns' = ns ++ filter (\g => not (any (== g) ns)) gone in
  if length ns' == length ns then (l', ns) else closeOver f ns' l'

layerSize : List (String, Json) -> Nat
layerSize = foldr (\(_, v), n => case v of { JArray ds => length ds + n; _ => n }) 1

-- A compile input with the named declarations, and every declaration mentioning one, left out of its first layer;
-- its exports of them left out and its spans dropped (they index the full description's nodes).
without : List String -> Json -> Json
without rels (JObject ms) =
  case member "description" ms of
    Found (JObject dms) => case member "schemas" dms of
      Found (JArray (JObject l :: ls)) =>
        let (l', gone) = closeOver (layerSize l) rels l
            desc = JObject (map (\(k, v) => if k == "schemas" then (k, JArray (JObject l' :: ls)) else (k, v)) dms) in
        JObject (map (\(k, v) => case k of
          "description" => (k, desc)
          "spans" => (k, JObject [("files", JArray []), ("spans", JArray [])])
          "emit" => (k, emitWithout gone v)
          _ => (k, v)) ms)
      _ => JObject ms
    _ => JObject ms
  where
    emitWithout : List String -> Json -> Json
    emitWithout gone (JObject es) =
      JObject (map (\(k, v) => case v of
        JArray xs => (k, JArray (filter (\x => not (any (\n => any (== n) gone) (declName x))) xs))
        _ => (k, v)) es)
    emitWithout _ j = j
without _ j = j

-- What Ddl.Objects builds today instead of what it does not yet (N-EMIT): a SHA-256 digest as a bytea of at most 32
-- bytes, a text refinement without its pattern. Every other node stands as written.
mutual
  standIn : Json -> Json
  standIn (JObject [("kind", JString "sha256")]) =
    JObject [ ("bytes", JObject [("bytes", JInt 32), ("kind", JString "atMost")]), ("content", JObject [("kind", JString "opaque")])
            , ("kind", JString "bytea") ]
  standIn (JObject xs) = JObject (standInMembers xs)
  standIn (JArray xs) = JArray (standInAll xs)
  standIn j = j

  standInMembers : List (String, Json) -> List (String, Json)
  standInMembers [] = []
  standInMembers (("patterns", JArray _) :: xs) = ("patterns", JArray []) :: standInMembers xs
  standInMembers ((k, v) :: xs) = (k, standIn v) :: standInMembers xs

  standInAll : List Json -> List Json
  standInAll [] = []
  standInAll (v :: xs) = standIn v :: standInAll xs

-- A compile input with every string `a` (its root, its layer, their names) spelled `b`.
mutual
  renamed : String -> String -> Json -> Json
  renamed a b (JString x) = JString (if x == a then b else x)
  renamed a b (JObject xs) = JObject (renamedMembers a b xs)
  renamed a b (JArray xs) = JArray (renamedAll a b xs)
  renamed _ _ j = j

  renamedMembers : String -> String -> List (String, Json) -> List (String, Json)
  renamedMembers _ _ [] = []
  renamedMembers a b ((k, v) :: xs) = (k, renamed a b v) :: renamedMembers a b xs

  renamedAll : String -> String -> List Json -> List Json
  renamedAll _ _ [] = []
  renamedAll a b (v :: xs) = renamed a b v :: renamedAll a b xs

decodeJson : Json -> Outcome CompileInput
decodeJson j = case decodeInputBytes (bytesFromUtf8 (printJson j)) of
  Decoded i => Done i
  NotDecoded u => Internal (MkIce InTestDriver (Unproduced ShapePassOrder (SubjectNode u.path)))

-- Drafting ------------------------------------------------------------------------------------------------------------

dropOf : Nat -> String -> Lookup DropEntry
dropOf i t = mapLookup (MkDropEntry [AtKey "drops", AtIndex i]) (parseTarget t)

authOf : List String -> Lookup MigrationAuth
authOf ds = mapLookup (\es => MkMigrationAuth [] es [] NoRetirement []) (go 0 ds)
  where
    go : Nat -> List String -> Lookup (List DropEntry)
    go _ [] = Found []
    go i (d :: rest) = case dropOf i d of
      Found e => mapLookup (e ::) (go (S i) rest)
      Missing => Missing

-- What a draft writes, read off it.
data Written = WritesNothing | WritesSnapshot Snapshot | WritesFolder (List FolderFile) Snapshot

written : Draft prior goal -> Written
written Unchanged = WritesNothing
written (Restamped s) = WritesSnapshot s
written d@(Drafted _ _ _ s) = WritesFolder (draftFiles d) s

-- The codes the prior installation holds: none for a fresh one, its snapshot's once installed.
priorCodes : History Snapshot -> Codebook
priorCodes Fresh = emptyCodebook
priorCodes (Installed s) = snapshotCodebook s

draftOf : (0 pg : Pg19Assumed) -> History Snapshot -> CompileInput -> MigrationAuth -> Outcome Written
draftOf pg prev i auth = andThen ((targetOf pg) (priorCodes prev) i) (\t => mapOutcome written (draft pg prev t auth))

refusalLine : Refusal -> String
refusalLine r = codeText (refusalCodeNumber r.kind) ++ " " ++ at r.at ++ " " ++ renderDoc (refusalMessage r)
  where
    at : RefusalAt -> String
    at (InPlace p) = printJsonPath (placedPath p)
    at (InDescription p) = printJsonPath p
    at (InAuthorization p) = "authorization " ++ printJsonPath p
    at (InSnapshot p) = "snapshot " ++ printJsonPath p
    at _ = "?"

-- The checks ----------------------------------------------------------------------------------------------------------

isDrafted : Outcome Written -> Bool
isDrafted (Done (WritesFolder _ _)) = True
isDrafted _ = False

isUnchanged : Outcome Written -> Bool
isUnchanged (Done WritesNothing) = True
isUnchanged _ = False

refusedWith : String -> Outcome Written -> Bool
refusedWith code (Refused rs) = any (\r => codeText (refusalCodeNumber r.kind) == code) (neToList rs)
refusedWith _ _ = False

files : Outcome Written -> List FolderFile
files (Done (WritesFolder fs _)) = fs
files _ = []

fileNames : Outcome Written -> List String
fileNames (Done (WritesFolder fs _)) = map folderFileName fs
fileNames _ = []

after : Outcome Written -> History Snapshot
after (Done (WritesFolder _ s)) = Installed s
after (Done (WritesSnapshot s)) = Installed s
after _ = Fresh

-- Every statement of a drafted plan.
allText : Outcome Written -> String
allText (Done (WritesFolder fs _)) = concatMap folderFileText fs
allText _ = ""

-- What the engine accepts of the fixture today: its relations, refinements and loader, the query modulePathsOf
-- (a relation parameter, not checked yet) and its reader left out.
accepted : List String
accepted = ["modulePathsOf", "reader"]

checksOf : (0 pg : Pg19Assumed) -> Json -> List (String, Bool)
checksOf pg raw = case (decodeJson (standIn (without accepted raw)), decodeJson (standIn (without ("MediaFile" :: accepted) raw)),
                        decodeJson (standIn (without ("ModulePath" :: "MediaFile" :: accepted) raw))) of
  (Done full, Done noMedia, Done neither) =>
    let onlyMedia = decodeJson (standIn (without ("ModulePath" :: accepted) raw))
        fresh = draftOf pg Fresh full noAuthorization
        again = draftOf pg (after fresh) full noAuthorization
        small = draftOf pg Fresh noMedia noAuthorization
        grown = draftOf pg (after small) full noAuthorization
        lose = draftOf pg (after fresh) noMedia noAuthorization
        lost = case authOf ["TimebackStored.MediaFile"] of
                 Found a => draftOf pg (after fresh) noMedia a
                 Missing => Internal (MkIce InTestDriver (Missed (LookupKind DeclRelation)))
        unused = case authOf ["TimebackStored.Nowhere"] of
                   Found a => draftOf pg (after fresh) full a
                   Missing => Internal (MkIce InTestDriver (Missed (LookupKind DeclRelation))) in
    [ ("the modulePathsOf slice drafts a fresh installation's folder", isDrafted fresh)
    , ("its files are its changes in order, one transaction: the extensions, the schema, domains and tables, then the foreign key, added valid",
        fileNames fresh == ["001.sql", "002.sql", "003.sql", "004.sql", "005.sql", "006.sql", "007.sql", "008.sql"]
          && (case (files fresh, reverse (files fresh)) of
                (e :: _, l :: _) => isInfixOf "CREATE EXTENSION IF NOT EXISTS btree_gist SCHEMA" (folderFileText e) && isPrefixOf "CREATE SCHEMA IF NOT EXISTS" (folderFileText e)
                                    && isInfixOf "FOREIGN KEY" (folderFileText l) && not (isInfixOf "NOT VALID" (allText fresh))
                _ => False))
    , ("redrafted against its own snapshot it is unchanged", isUnchanged again)
    , ("a slice without MediaFile drafts too", isDrafted small)
    , ("growing it by MediaFile is refused: the inclusion over ModulePath's live rows needs a statement outside one transaction",
        refusedWith "GZ0090" grown)
    , ("growing the bare layer by both relations drafts a folder creating both and no schema",
        case draftOf pg (after (draftOf pg Fresh neither noAuthorization)) full noAuthorization of
          d@(Done (WritesFolder _ _)) => isInfixOf "CREATE TABLE \"TimebackStored\".\"MediaFile\"" (allText d)
                                          && not (isInfixOf "CREATE SCHEMA \"TimebackStored\"" (allText d))
          _ => False)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
    , ("losing MediaFile with no --drop is refused (DropNotAuthorized)", refusedWith (codeText (refusalCodeNumber (DropNotAuthorized (MkTarget (RelTarget (MkQualName (MkSchemaName "S") (userNameLit "x"))))))) lose)
    , ("losing MediaFile with its --drop drops it", isDrafted lost && isInfixOf "DROP TABLE \"TimebackStored\".\"MediaFile\"" (allText lost))
    , ("a --drop the plan never uses is refused", refusedWith (codeText (refusalCodeNumber (DropUnused (MkTarget (RelTarget (MkQualName (MkSchemaName "S") (userNameLit "x"))))))) unused)
=======
    , ("losing MediaFile with no --drop is refused (DropNotAuthorized)", refusedWith (codeText (refusalCodeNumber (DropNotAuthorized (MkTarget (RelTarget (MkQualName (MkSchemaName "") "")))))) lose)
    , ("losing MediaFile with its --drop drops it", isDrafted lost && isInfixOf "DROP TABLE \"TimebackStored\".\"MediaFile\"" (allText lost))
    , ("a --drop the plan never uses is refused", refusedWith (codeText (refusalCodeNumber (DropUnused (MkTarget (RelTarget (MkQualName (MkSchemaName "") "")))))) unused)
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    , ("losing MediaFile with no --drop is refused (DropNotAuthorized)", refusedWith (codeText (refusalCodeNumber (DropNotAuthorized (MkTarget (RelTarget (MkQualName (MkSchemaName "") "")))))) lose)
    , ("losing MediaFile with its --drop drops it", isDrafted lost && isInfixOf "DROP TABLE \"TimebackStored\".\"MediaFile\"" (allText lost))
    , ("a --drop the plan never uses is refused", refusedWith (codeText (refusalCodeNumber (DropUnused (MkTarget (RelTarget (MkQualName (MkSchemaName "") "")))))) unused)
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    , ("a slice without either relation still drafts", isDrafted (draftOf pg Fresh neither noAuthorization))
    , ("growing MediaFile while dropping ModulePath creates first and drops last",
        case (onlyMedia, authOf ["TimebackStored.ModulePath"]) of
          (Done om, Found a) => case draftOf pg (after small) om a of
            Done (WritesFolder fs _) => case (fs, reverse fs) of
              (_ :: f :: _, l :: _) => isInfixOf "CREATE TABLE \"TimebackStored\".\"MediaFile\"" (folderFileText f)
                                    && isInfixOf "DROP TABLE \"TimebackStored\".\"ModulePath\"" (folderFileText l)
                                    && not (isInfixOf "DROP" (folderFileText f))
              _ => False
            _ => False
          _ => False)
    , ("a snapshot of another installation is an internal error", case decodeJson (renamed "TimebackStored" "TimebackZone" (standIn (without accepted raw))) of
        Done other => case draftOf pg (after fresh) other noAuthorization of
          Internal _ => True
          _ => False
        _ => False) ]
  (a, b, c) => [("the fixture and its slices decode: " ++ why a ++ why b ++ why c, False)]
  where
    why : Outcome CompileInput -> String
    why (Internal m) = (renderDoc (iceDoc m)) ++ "; "
    why _ = ""

covering
readJson : String -> IO Json
readJson path = do
  Right text <- readFile path
    | Left e => do putStrLn ("unreadable: " ++ path ++ ": " ++ show e); exitFailure
  case readCanonical (bytesFromUtf8 (trim text)) of
    Canonical j => pure j
    NotCanonical p _ => do putStrLn ("not canonical: " ++ path ++ " " ++ printJsonPath p); exitFailure

covering
runChecks : Pg19Assumed -> IO ()
runChecks pg = do
  raw <- readJson "migrate/qti-modulepaths.desc"
  let all = checksOf pg raw
  case filter (not . snd) all of
    [] => putStrLn ("grizzle-ddl-migrate: every check holds (" ++ show (length all) ++ ")")
    fs => do traverse_ (\c => putStrLn ("FAILED: " ++ fst c)) fs; exitFailure

-- The driver ----------------------------------------------------------------------------------------------------------

covering
writeOut : String -> String -> String -> IO ()
writeOut dir name text = do
  Right () <- writeFile (dir ++ "/" ++ name) text
    | Left e => do putStrLn ("unwritable: " ++ name ++ ": " ++ show e); exitFailure
  pure ()

covering
emit : String -> Outcome Written -> IO ()
emit _ (Done WritesNothing) = putStrLn "unchanged"
emit out (Done (WritesSnapshot s)) = do writeOut out "snapshot.json" (printJson (snapshotJson s) ++ "\n"); putStrLn "restamped"
emit out (Done (WritesFolder fs s)) = do
  traverse_ (\f => do writeOut out (folderFileName f) (folderFileText f); putStrLn (folderFileName f)) fs
  writeOut out "snapshot.json" (printJson (snapshotJson s) ++ "\n")
emit _ (Refused rs) = do traverse_ (putStrLn . refusalLine) (neToList rs); exitWith (ExitFailure 2)
emit _ (Internal m) = do putStrLn ("ICE " ++ (renderDoc (iceDoc m))); exitFailure

covering
previousOf : List String -> IO (History Snapshot, List String)
previousOf (p :: rest) = if isSuffixOf ".json" p
  then do
    j <- readJson p
    case readSnapshot j of
      SnapshotIs s => pure (Installed s, rest)
      SnapshotUnreadable at m => do putStrLn ("not a snapshot: " ++ printJsonPath at ++ " " ++ m); exitFailure
  else pure (Fresh, p :: rest)
previousOf [] = pure (Fresh, [])

dropsOf : List String -> Lookup (List String)
dropsOf [] = Found []
dropsOf ("--drop" :: d :: rest) = mapLookup (d ::) (dropsOf rest)
dropsOf _ = Missing

covering
inputOf : String -> IO CompileInput
inputOf path = do
  j <- readJson path
  case decodeJson j of
    Done i => pure i
    Internal m => do putStrLn ("not a compile input: " ++ path ++ ": " ++ (renderDoc (iceDoc m))); exitFailure
    _ => do putStrLn ("not a compile input: " ++ path); exitFailure

-- Every object's statements in install order, an index built plainly (the reference install).
installText : Target NoLocks -> Outcome (List String)
installText t =
  let byKey = mapFromList (map (\o => (objKey o, o)) t.objects)
      edges = concatMap (\o => map (\d => (d, objKey o)) (filter (\d => d /= objKey o && memberMap d byKey) (objDeps o))) t.objects in
  case topoSort (graphFromEdges (map objKey t.objects) edges) of
    Ordered ks => Done (map (++ ";") (neToList (printChange {ev = NoLocks} (InstallExtensions (objExtensions t.objects)))) ++ concatMap (\k => case lookupMap k byKey of
                                           Found o => map (++ ";") (neToList (printDdl o))
                                           Missing => []) ks)
    Cyclic _ => Internal (MkIce InTestDriver (FuelRanOut (FuelCycle (MkNonEmpty WholeInstallation []))))

-- An index of ModulePath on its path, which the fixture's own plan never builds: a folder installing it with the
-- slice, then one dropping it while ModulePath stays (index-drop, migrate/pg19.sh).
pathIndex : DbObject NoLocks
pathIndex =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< a76059a9bd4809c00233b3a36df8e8d6878aec07:.jjconflict-side-1/compiler/ddl/test/src/MigrateDraft.idr
  let layer = userNameLit "TimebackStored"
      rel = userNameLit "ModulePath" in
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
  DbIndex (MkIndexObj (spell (ChangeTableIndex layer rel)) (spellIn (UserSchema layer) (UserRelation rel))
=======
  DbIndex (MkIndexObj (spell (ChangeTableKey layer rel)) (spellIn (UserSchema layer) (UserRelation rel))
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
    (BtreeIndex NonUniqueIndex (MkNonEmpty (KeyColumn (spell (UserColumn (userNameLit "path"))) DefaultOpClass SortAsc) []) [] Refl) AllRows)
=======
  let layer = identLit (userNameLit "TimebackStored")
      rel = identLit (userNameLit "ModulePath") in
  DbIndex (MkIndexObj (spell (ChangeTableKey layer rel)) (spellIn (UserSchema layer) (UserRelation rel))
    (BtreeIndex NonUniqueIndex (MkNonEmpty (KeyColumn (spell (UserColumn (identLit (userNameLit "path")))) DefaultOpClass SortAsc) []) [] Refl) AllRows)
>>>>>>> 80974e9f6c25ef7bfde492b5e5e32d3c6f16d2ed:compiler/ddl/test/src/MigrateDraft.idr
=======
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
  let layer = userNameLit "TimebackStored"
      rel = userNameLit "ModulePath" in
  DbIndex (MkIndexObj (spell (ChangeTableKey layer rel)) (spellIn (UserSchema layer) (UserRelation rel))
    (BtreeIndex NonUniqueIndex (MkNonEmpty (KeyColumn (spell (UserColumn (userNameLit "path"))) DefaultOpClass SortAsc) []) [] Refl) AllRows)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

covering
main : IO ()
main = do
  pg <- assumePg19
  args <- getArgs
  case drop 1 args of
    [] => runChecks pg
    ("draft" :: desc :: out :: rest) => do
      i <- inputOf desc
      (prev, more) <- previousOf rest
      case (case dropsOf more of { Found ds => authOf ds; Missing => Missing }) of
        Found auth => emit out (draftOf pg prev i auth)
        Missing => do putStrLn "usage: draft <file.desc> <out> [<snapshot.json>] [--drop <schema.relation>]..."; exitFailure
    ("slice" :: desc :: rels) => do
      raw <- readJson desc
      putStrLn (printJson (standIn (without (rels ++ accepted) raw)))
    ["index-drop", desc, first, second] => do
      i <- inputOf desc
      let withIndex = andThen ((targetOf pg) emptyCodebook i) (\t => mapOutcome written (draft pg Fresh ({ objects $= (++ [pathIndex]) } t) noAuthorization))
      emit first withIndex
      emit second (draftOf pg (after withIndex) i noAuthorization)
    ["install", desc] => do
      i <- inputOf desc
      case andThen ((targetOf pg) emptyCodebook i) installText of
        Done ss => traverse_ putStrLn ss
        Refused rs => do traverse_ (putStrLn . refusalLine) (neToList rs); exitWith (ExitFailure 2)
        Internal m => do putStrLn ("ICE " ++ (renderDoc (iceDoc m))); exitFailure
    _ => do putStrLn "usage: grizzle-ddl-migrate [draft <file.desc> <out> [<snapshot.json>] [--drop <r>]... | index-drop <file.desc> <out> <out> | install <file.desc>]"; exitFailure
