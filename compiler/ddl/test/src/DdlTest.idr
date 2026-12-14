module DdlTest

-- grizzle-ddl's checks: the committed snapshot is read back as itself, and its reader refuses every text that is
-- not one snapshot's canonical form.

import Data.List
import Data.String
import Grizzle.Check.Codebook
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Json
import Grizzle.Encoding.Sha256
import Grizzle.Name
import Grizzle.Ddl.Key
import Grizzle.Ddl.Codec
import Grizzle.Ddl.CodecRead
import Grizzle.Ddl.Snapshot
import Grizzle.Analysis.Catalogue
import Grizzle.Analysis.Robust
import Grizzle.Analysis.LockPlanJson
import System
import System.File
import MigrateProbes
import InclusionTest
import InstallationTest
import PublishedTest
import PublicationNameTest
import ViewIdentityTest
import VerifiedTest
import CoordinatedTest
import CallerIsolationTest
import ConditionalKeysTest
import Grizzle.Refusal
import Grizzle.Ddl.Role
import Grizzle.Types
import Grizzle.Sql.PlPgSql
import Grizzle.Ddl.Object
import Grizzle.Ddl.Print

%default total

schemaObject : UserName -> StoredObject
schemaObject u =
  let i = spell (UserSchema u) in
  MkStoredObject (schemaKey i) KSchema [] (MkNonEmpty ("CREATE SCHEMA " ++ identText i) []) ("DROP SCHEMA " ++ identText i) (NoParts PartlessSchema) OwnObject AuthorNamed Refl

contract : String -> Digest
contract s = sha256 (bytesFromUtf8 ("contract " ++ s))

digest : Digest
digest = sha256 (bytesFromUtf8 "desc")

-- An installation contract of one login's member.
installed : String -> InstallationContract
installed s = singleContract (MkMember "l__q__app" (contract s))

-- A codebook of one ordered enumeration with a retired code, so the snapshot's codebook is read back slot by slot.
book : Codebook
book = MkCodebook [MkEnumCodes (MkQualName (MkSchemaName "s") "Mode") Ordered [Live "draft", Retired, Live "live"]]

built : UserName -> LockPlan -> List StoredObject -> SnapshotBuild
built r lp os = mkSnapshot r digest AdviceOff 3 (installed "b") [installed "a"] os (MkCatalogue [] []) lp book

-- The accepted contracts' JSON with the first one's members replaced.
withMembers : Json -> Json -> Json
withMembers ms (JArray (JObject c :: rest)) = JArray (JObject (map (\(k, x) => if k == "members" then (k, ms) else (k, x)) c) :: rest)
withMembers _ j = j

memberJson : String -> Digest -> Json
memberJson l m = JObject [("login", JString l), ("member", JString (digestHex m))]

readsBack : Snapshot -> Bool
readsBack s = case readSnapshot (snapshotJson s) of
  SnapshotIs s' => printJson (snapshotJson s') == printJson (snapshotJson s)
  SnapshotUnreadable _ _ => False

refused : Json -> Bool
refused j = case readSnapshot j of
  SnapshotIs _ => False
  SnapshotUnreadable _ _ => True

-- The snapshot's JSON with one member's value replaced.
withMember : String -> Json -> Json -> Json
withMember n v (JObject ms) = JObject (map (\(k, x) => if k == n then (k, v) else (k, x)) ms)
withMember _ _ j = j

-- Whether the snapshot is refused at its version, naming its regeneration.
refusedAtVersion : Json -> Bool
refusedAtVersion j = case readSnapshot j of
  SnapshotUnreadable [AtKey "version"] why => isInfixOf "regenerate" why
  _ => False

-- A version 2 snapshot as one was written: no codebook member.
asVersion2 : Json -> Json
asVersion2 (JObject ms) = withMember "version" (JInt 2) (JObject (filter (\(k, _) => k /= "codebook") ms))
asVersion2 j = j

-- The lock plan of an installation with no programs, read through its own codec.
noLocks : Lookup LockPlan
noLocks = lockPlanFromJson (JObject [("holdings", JArray []), ("points", JArray [])])

snapshotChecks : UserName -> LockPlan -> StoredObject -> StoredObject -> List (String, Bool)
snapshotChecks q lp z a = case built q lp [z, a] of
  DuplicateObject _ => [("two distinct objects build", False)]
  DuplicateContract _ => [("two distinct contract ids build", False)]
  Built s =>
    let j = snapshotJson s in
    [ ("a snapshot reads back as itself", readsBack s)
    , ("accepted contracts are put in id order", map (digestHex . contractId) (snapshotAccepted s) == sort (map (digestHex . contractId) [installed "a", installed "b"]))
    , ("the generation holds its ordinal and its own contract", (snapshotGeneration s).ordinal == 3
        && digestHex (snapshotGeneration s).contract == digestHex (contractId (installed "b")))
    , ("objects are put in key order", map (\o => o.key) (snapshotObjects s) == sort (map (\o => o.key) (snapshotObjects s)))
    , ("objects out of key order are refused",
        refused (withMember "objects" (JArray (reverse (map storedJson (snapshotObjects s)))) j))
    , ("contracts out of id order are refused",
        refused (withMember "accepted" (JArray (reverse (map contractJson (snapshotAccepted s)))) j))
    , ("a generation whose contract the snapshot does not accept is refused",
        refused (withMember "generation" (JObject [("contract", JString (digestHex (contract "z"))), ("ordinal", JInt 3)]) j))
    , ("a negative ordinal is refused",
        refused (withMember "generation" (JObject [("contract", JString (digestHex (contractId (installed "b")))), ("ordinal", JInt (-1))]) j))
    , ("a contract whose id is not its members' framed digest is refused",
        refused (withMember "accepted" (withMembers (JArray [memberJson "l__q__app" (contract "z")]) (JArray (map contractJson (snapshotAccepted s)))) j))
    , ("a contract of no member is refused",
        refused (withMember "accepted" (withMembers (JArray []) (JArray (map contractJson (snapshotAccepted s)))) j))
    , ("a version 2 snapshot is refused at its version, naming its regeneration", refusedAtVersion (asVersion2 j))
    , ("a version 1 snapshot is refused at its version, naming its regeneration", refusedAtVersion (withMember "version" (JInt 1) (asVersion2 j)))
    , ("an uppercase digest is refused", refused (withMember "description" (JString (toUpper (digestHex digest))) j))
    , ("a repeated contract id is refused when built", case mkSnapshot q digest AdviceOff 0 (installed "a") [installed "a"] [z] (MkCatalogue [] []) lp emptyCodebook of
        DuplicateContract _ => True
        _ => False)
    , ("another format is refused", refused (withMember "format" (JString "grizzle.snapshot.v0") j))
    , ("a codebook whose live handle repeats is refused",
        refused (withMember "codebook" (JArray [JObject [("codes", JArray [JObject [("handle", JString "a"), ("kind", JString "live")], JObject [("handle", JString "a"), ("kind", JString "live")]]), ("layer", JString "s"), ("name", JString "Mode"), ("order", JString "ordered")]]) j))
    , ("another version is refused", refused (withMember "version" (JInt 4) j))
    , ("a digest that is not 32 bytes is refused", refused (withMember "description" (JString "abcd") j))
    , ("a catalogue that is none is refused", refused (withMember "catalogue" (JString "none") j))
    , ("a lock plan that is none is refused", refused (withMember "locks" (JArray []) j))
    , ("an unknown advice mode is refused", refused (withMember "adviceMode" (JString "auto") j))
    , ("a member past its own is refused", case j of
        JObject ms => refused (JObject (("extra", JBool True) :: ms))
        _ => False)
    , ("a repeated object is refused when built", case built q lp [a, a] of
        DuplicateObject _ => True
        _ => False) ]

checks : List (String, Bool)
checks = case (userName "qti", userName "zeta", userName "alpha", noLocks) of
  (IsUserName q, IsUserName z, IsUserName a, Found lp) => snapshotChecks q lp (schemaObject z) (schemaObject a)
  _ => [("the test's names are author names and the empty lock plan reads", False)]

-- A login role's statements, for a probe login of the given name.
loginDdl : UserName -> List String
loginDdl u = neToList (printDdl {lockEv = \_, _ => ()} (DbRole (MkRoleObj (spell (UserRelation u)) LoginRole)))

-- A login states its own session settings, exactly these and nothing else, and no other role states any.
loginChecks : List (String, Bool)
loginChecks = case userName "probe" of
  IsUserName u =>
    [ ("a login role is created, then sets exactly its five session settings", loginDdl u ==
        [ "CREATE ROLE \"probe\" LOGIN NOINHERIT NOBYPASSRLS"
        , "ALTER ROLE \"probe\" SET plan_cache_mode = force_generic_plan"
        , "ALTER ROLE \"probe\" SET TimeZone = 'UTC'"
        , "ALTER ROLE \"probe\" SET DateStyle = 'ISO, YMD'"
        , "ALTER ROLE \"probe\" SET IntervalStyle = 'postgres'"
        , "ALTER ROLE \"probe\" SET extra_float_digits = 1" ])
    , ("no other role kind sets a session setting", all (\k =>
        length (neToList (printDdl {lockEv = \_, _ => ()} (DbRole (MkRoleObj (spell (UserRelation u)) k)))) == 1)
        [ReadRole, WriterRole, MaintainerRole, PolicyReaderRole, InternalsRole]) ]
  _ => [("the probe login's name is an author name", False)]

-- Every key over a few names chosen to tie on prefixes and on PUBLIC, in every shape: the typed order (Ord ObjKey) is
-- the order the snapshot has always sorted keys by, the class tag and then the stored parts as texts.
keyOrderChecks : List (String, Bool)
keyOrderChecks =
  let ns = foldr (\t, acc => lookupElim acc (:: acc) (readCatalogName t)) [] ["a", "ab", "PUBLIC", "PUBLICA"]
      qs = [MkQualCatalog s n | s <- ns, n <- ns]
      grants = map ConnectKey ns ++ [UsageKey r s | r <- ns, s <- ns] ++ [DeleteKey r t | r <- ns, t <- qs]
               ++ [ColumnKey r p t c | r <- ns, p <- [PrivSelect, PrivInsert, PrivUpdate], t <- qs, c <- ns]
               ++ [PublicRevokeKey LargeObjectWrites]
      keys = map SchemaKey ns ++ map RoleKey ns ++ [MembershipKey r l | r <- ns, l <- ns] ++ map TypeRelKey qs
             ++ map IndexKey qs ++ [ConstraintKey t n | t <- qs, n <- ns] ++ map FunctionKey qs ++ map GrantObjKey grants
             ++ map RlsEnableKey qs ++ [PolicyKey t n | t <- qs, n <- ns]
      stored = \k => (objClassTag (objClass k), keyParts k) in
  [ ("the test's names read as catalog names", length ns == 4)
  , ("keys order as their stored class tag and parts", all (\a => all (\b => compare a b == compare (stored a) (stored b)) keys) keys)
  , ("a revoke from PUBLIC reads back as itself", case catalogReach BootstrapSuperuser of
      CatalogRevocable a =>
        let o = storedOf {lockEv = \_, _ => ()} (DbPublicRevoke a LargeObjectWrites) in
        case readStored [] (storedJson o) of
          StoredIs back => back == o
          StoredUnreadable _ _ => False
      CatalogOutOfReach => False)
  , ("keys are equal exactly when their stored class tag and parts are", all (\a => all (\b => (a == b) == (stored a == stored b)) keys) keys) ]

-- A stored foreign key's JSON with the given column lists.
storedFkJson : List String -> List String -> Json
storedFkJson cs ts =
  let strs = \xs => JArray (map JString xs)
      key = \c, ps => JObject [("class", JString c), ("parts", strs ps)] in
  JObject [ ("deps", JArray [key "typeRel" ["s", "t"], key "typeRel" ["s", "u"]]), ("drop", JString "ALTER TABLE s.t DROP CONSTRAINT f")
          , ("key", key "constraint" ["s", "t", "f"]), ("kind", JString "foreignKey"), ("naming", JString "author")
          , ("owner", JObject [("key", key "typeRel" ["s", "t"]), ("kind", JString "ownedBy")])
          , ("parts", JObject [("columns", strs cs), ("kind", JString "foreignKey"), ("targetColumns", strs ts)])
          , ("statements", strs ["ALTER TABLE s.t ADD CONSTRAINT f FOREIGN KEY (a) REFERENCES s.u (b)"]) ]

-- A stored foreign key's columns pair exactly: at least one, as many referenced as own.
partsChecks : List (String, Bool)
partsChecks =
  let reads = \j => case readStored [] j of { StoredIs _ => True; StoredUnreadable _ _ => False } in
  [ ("a foreign key of one column pair reads back", reads (storedFkJson ["a"] ["b"]))
  , ("a foreign key of no columns is unreadable", not (reads (storedFkJson [] [])))
  , ("a foreign key of fewer referenced columns is unreadable", not (reads (storedFkJson ["a", "c"] ["b"])))
  , ("a foreign key of more referenced columns is unreadable", not (reads (storedFkJson ["a"] ["b", "d"]))) ]

runChecks : IO ()
runChecks = do
  let all = checks ++ inclusionChecks ++ loginChecks ++ keyOrderChecks ++ partsChecks
  case filter (\c => not (snd c)) all of
    [] => putStrLn ("grizzle-ddl: every check holds (" ++ show (length all) ++ ")")
    fs => do
      traverse_ (\c => putStrLn ("FAILED: " ++ fst c)) fs
      traverse_ (\e => putStrLn ("  case: " ++ e)) explainCases
      exitFailure

||| The probes as test/pg/migrate/probes.test.ts reads them: golden/migrate.probes.json, exactly what `probes` prints.
covering
checkProbesGolden : IO ()
checkProbesGolden = do
  Right golden <- readFile "golden/migrate.probes.json"
    | Left _ => do putStrLn "FAILED: golden/migrate.probes.json is unreadable (run from compiler/ddl/test)"; exitFailure
  if golden == probesJson ++ "\n"
    then putStrLn "grizzle-ddl: golden/migrate.probes.json is what `probes` prints"
    else do
      putStrLn "FAILED: golden/migrate.probes.json is not what `probes` prints (regenerate: build/exec/grizzle-ddl-test probes > golden/migrate.probes.json)"
      exitFailure

||| `grizzle-ddl-test` runs the checks; `probes` prints Migrate's PostgreSQL 19 probes (MigrateProbes); `sql` prints the
||| metis inclusion case's install and its refused native key, for compiler/ddl/test/pg19-inclusion.sh.
covering
main : IO ()
main = do
  args <- getArgs
  case drop 1 args of
    ["probes"] => putStrLn probesJson
    ["login", n] => case userName n of
      IsUserName u => traverse_ putStrLn (loginDdl u)
      _ => exitFailure
    ["enum-sql"] => case enumSql of
      Done ss => traverse_ putStrLn ss
      _ => do
        putStrLn ("FAILED: the enumeration install does not build: " ++ explain enumSomeObjects)
        exitFailure
    ["utf8-sql"] => case utf8Sql of
      Done ss => traverse_ putStrLn ss
      _ => do
        putStrLn ("FAILED: the UTF-8 install does not build: " ++ explain utf8Objects)
        exitFailure
    ["digest-sql"] => case digestSql of
      Done ss => traverse_ putStrLn ss
      _ => do
        putStrLn "FAILED: the digest install does not build"
        exitFailure
    ["sql"] => case installSql of
      Done ss => traverse_ putStrLn ss
      _ => do
        putStrLn "FAILED: the keyed install does not build"
        exitFailure
    _ => do
      checkConditionalKeys
      checkProbesGolden
      runChecks
      checkInstallations
      checkPublished
      checkPublicationNames
      checkVerified
      checkCoordinated
      checkCallerIsolation
      checkViewIdentity
