module DdlTest

-- DDL checks: the committed snapshot is read back as itself, and its reader refuses every text that is
-- not one snapshot's canonical form.

import Grizzle.PgAxiom
import Grizzle.Sql.Print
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
import ConditionalKeysTest
import Grizzle.Refusal
import Grizzle.Desc.Ast as Desc
import Grizzle.Ddl.Role
import Grizzle.Types
import Grizzle.Sql.Ast
import Grizzle.Sql.PlPgSql
import Grizzle.Ddl.Object
import Grizzle.Ddl.Print
import Grizzle.Ddl.Graph
import Grizzle.Ddl.Alter
import Grizzle.Migrate.Gate
import Grizzle.Migrate.Auth
import Grizzle.Migrate.Locks
import Grizzle.Migrate.Kinds
import TestDesc
import PsqlGateTest

%default total
-- An object's statements as text.
printDdl : DbObject ev -> NonEmpty String
printDdl o = neMap render (ddlSql o)


schemaObject : IdentName -> StoredObject
schemaObject u =
  let i = spell (UserSchema u) in
  MkStoredObject (schemaKey i) KSchema [] (MkNonEmpty ("CREATE SCHEMA " ++ identText i) []) ("DROP SCHEMA " ++ identText i) (NoParts PartlessSchema) (OwnObject StandaloneSchema) AuthorNamed Refl

contract : String -> Digest
contract s = sha256 (bytesFromUtf8 ("contract " ++ s))

-- An installation contract of one login's member.
installed : String -> InstallationContract
installed s = singleContract (MkMember (testLogin "l__q__app") (contract s))

-- A codebook of one ordered enumeration with a retired code, so the snapshot's codebook is read back slot by slot.
book : Codebook
book = MkCodebook [MkEnumCodes (MkQualName (MkSchemaName "s") (userNameLit "Mode")) Ordered [Live "draft", Retired, Live "live"]]

built : RecordedGeneration -> IdentName -> List StoredObject -> SnapshotBuild
built rec r os = mkSnapshot r testDesc AdviceOff 3 (installed "b") (KeepsPrevious (installed "a")) os rec book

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

snapshotChecks : IdentName -> StoredObject -> StoredObject -> List (String, Bool)
snapshotChecks q z a = case emptyRecorded of
  Done rec => case built rec q [z, a] of
    DuplicateObject _ => [("two distinct objects build", False)]
    DuplicateContract _ => [("two distinct contract ids build", False)]
    WindowUnheld _ _ => [("an adjacent window at generation 3 builds", False)]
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
      , ("a version 4 snapshot (no window) is refused at its version, naming its regeneration",
          refusedAtVersion (case j of { JObject ms => withMember "version" (JInt 4) (JObject (filter (\(k, _) => k /= "window") ms)); _ => j }))
      , ("a version 2 snapshot is refused at its version, naming its regeneration", refusedAtVersion (asVersion2 j))
      , ("a version 1 snapshot is refused at its version, naming its regeneration", refusedAtVersion (withMember "version" (JInt 1) (asVersion2 j)))
      , ("a description that is no description is refused", refused (withMember "description" (JString "abcd") j))
      , ("a window alone over two accepted contracts is refused",
          refused (withMember "window" (JObject [("kind", JString "alone"), ("why", JString "same")]) j))
      , ("an initial window past generation 0 is refused",
          refused (withMember "window" (JObject [("kind", JString "alone"), ("why", JString "initial")]) j))
      , ("an adjacent window naming a contract the snapshot does not accept is refused",
          refused (withMember "window" (JObject [("kind", JString "adjacent"), ("previous", JString (digestHex (contract "z")))]) j))
      , ("a breaking window not right after the generation it retires is refused",
          refused (withMember "window" (JObject [("kind", JString "alone"), ("retires", JInt 0), ("why", JString "breaking")]) j))
      , ("a window of another shape is refused",
          refused (withMember "window" (JObject [("kind", JString "alone"), ("why", JString "breaking")]) j))
      , ("a window its ordinal cannot hold is refused when built", case mkSnapshot q testDesc AdviceOff 3 (installed "a") (KeepsAlone AloneInitial) [z] rec emptyCodebook of
          WindowUnheld _ _ => True
          _ => False)
      , ("a repeated contract id is refused when built", case mkSnapshot q testDesc AdviceOff 1 (installed "a") (KeepsPrevious (installed "a")) [z] rec emptyCodebook of
          DuplicateContract _ => True
          _ => False)
      , ("a retained window with two predecessors round-trips", case mkSnapshot q testDesc AdviceOff 2 (installed "c") (KeepsRetained [installed "a", installed "b"]) [z] rec book of
          Built sRet => readsBack sRet && length (snapshotAccepted sRet) == 3
          _ => False)
      , ("a retained window with fewer than two predecessors is refused when built", case mkSnapshot q testDesc AdviceOff 2 (installed "c") (KeepsRetained [installed "a"]) [z] rec book of
          WindowUnheld _ _ => True
          _ => False)
      , ("a retained window with unsorted digests is refused when read",
          let ds = sortBy compareDigest [contractId (installed "a"), contractId (installed "b")] in
          refused (withMember "window" (JObject [("kind", JString "retained"), ("previous", JArray (map (JString . digestHex) (reverse ds)))]) j))
      , ("another format is refused", refused (withMember "format" (JString "grizzle.snapshot.v0") j))
      , ("a codebook whose live handle repeats is refused",
          refused (withMember "codebook" (JArray [JObject [("codes", JArray [JObject [("handle", JString "a"), ("kind", JString "live")], JObject [("handle", JString "a"), ("kind", JString "live")]]), ("layer", JString "s"), ("name", JString "Mode"), ("order", JString "ordered")]]) j))
      , ("another version is refused", refused (withMember "version" (JInt (snapshotVersion + 1)) j))
      , ("a stored catalogue or lock plan is refused: the snapshot holds neither", case j of { JObject ms => refused (JObject (("catalogue", JObject []) :: ms)) && refused (JObject (ms ++ [("locks", JArray [])])); _ => False })
      , ("an unknown advice mode is refused", refused (withMember "adviceMode" (JString "auto") j))
      , ("a member past its own is refused", case j of
          JObject ms => refused (JObject (("extra", JBool True) :: ms))
          _ => False)
      , ("a repeated object is refused when built", case built rec q [a, a] of
          DuplicateObject _ => True
          _ => False) ]
  _ => [("empty catalogue plans for snapshotChecks", False)]

checks : List (String, Bool)
checks = case (identName "qti", identName "zeta", identName "alpha") of
  (IsIdentName q, IsIdentName z, IsIdentName a) => snapshotChecks q (schemaObject z) (schemaObject a)
  _ => [("the test's names are author names", False)]

-- A login role's statements, for a probe login of the given name.
loginDdl : IdentName -> List String
loginDdl u = neToList (printDdl {ev = NoBodies} (DbRole (MkRoleObj (spell (UserRelation u)) LoginRole (MkConnLimit 12 Refl Refl))))

-- A login states its own session settings, exactly these and nothing else, and no other role states any.
loginChecks : List (String, Bool)
loginChecks = case identName "probe" of
  IsIdentName u =>
    [ ("a login role is created with its CONNECTION LIMIT, then sets exactly its eight session settings", loginDdl u ==
        [ "CREATE ROLE \"probe\" LOGIN NOINHERIT NOBYPASSRLS CONNECTION LIMIT 12"
        , "ALTER ROLE \"probe\" SET plan_cache_mode = force_generic_plan"
        , "ALTER ROLE \"probe\" SET default_transaction_isolation = 'read committed'"
        , "ALTER ROLE \"probe\" SET TimeZone = 'UTC'"
        , "ALTER ROLE \"probe\" SET DateStyle = 'ISO, YMD'"
        , "ALTER ROLE \"probe\" SET IntervalStyle = 'postgres'"
        , "ALTER ROLE \"probe\" SET extra_float_digits = 1"
        , "ALTER ROLE \"probe\" SET idle_session_timeout = 30000"
        , "ALTER ROLE \"probe\" SET idle_in_transaction_session_timeout = 30000" ])
    , ("no other role kind sets a session setting", all (\r =>
        neToList (printDdl {ev = NoBodies} (DbRole r)) == ["CREATE ROLE \"probe\" NOLOGIN NOINHERIT NOBYPASSRLS"])
        (let n = spell (UserRelation u) in
           [ MkRoleObj n ReadRole (), MkRoleObj n WriterRole (), MkRoleObj n MaintainerRole (), MkRoleObj n PolicyReaderRole ()
           , MkRoleObj n InternalsRole () ]))
    , ("a psql login is created with its CONNECTION LIMIT, its transactions read-only, READ COMMITTED, idle timeouts, and statement_timeout",
        neToList (printDdl {ev = NoBodies} (DbRole (MkRoleObj (spell (UserRelation u)) PsqlLoginRole (MkPsqlSession (MkConnLimit 3 Refl Refl) (Desc.MkPositiveInt 15000 Refl)))))
          == [ "CREATE ROLE \"probe\" LOGIN NOINHERIT NOBYPASSRLS CONNECTION LIMIT 3"
             , "ALTER ROLE \"probe\" SET default_transaction_read_only = on"
             , "ALTER ROLE \"probe\" SET default_transaction_isolation = 'read committed'"
             , "ALTER ROLE \"probe\" SET idle_session_timeout = 30000"
             , "ALTER ROLE \"probe\" SET idle_in_transaction_session_timeout = 30000"
             , "ALTER ROLE \"probe\" SET statement_timeout = 15000" ]) ]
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
        let o = storedOf {ev = NoBodies} (DbPublicRevoke a LargeObjectWrites) in
        case readStored [] (storedJson o) of
          StoredIs back => back == o
          StoredUnreadable _ _ => False
      CatalogOutOfReach => False)
  , ("keys are equal exactly when their stored class tag and parts are", all (\a => all (\b => (a == b) == (stored a == stored b)) keys) keys) ]

-- A stored foreign key's JSON with the given column lists and dependencies.
storedFkJsonOn : List (List String) -> List String -> List String -> Json
storedFkJsonOn deps cs ts =
  let strs = \xs => JArray (map JString xs)
      key = \c, ps => JObject [("class", JString c), ("parts", strs ps)] in
  JObject [ ("deps", JArray (map (key "typeRel") deps)), ("drop", JString "ALTER TABLE s.t DROP CONSTRAINT f")
          , ("key", key "constraint" ["s", "t", "f"]), ("kind", JString "foreignKey"), ("naming", JString "author")
          , ("owner", JObject [("key", key "typeRel" ["s", "t"]), ("kind", JString "ownedBy")])
          , ("parts", JObject [("columns", strs cs), ("kind", JString "foreignKey"), ("targetColumns", strs ts)])
          , ("statements", strs ["ALTER TABLE s.t ADD CONSTRAINT f FOREIGN KEY (a) REFERENCES s.u (b)"]) ]

storedFkJson : List String -> List String -> Json
storedFkJson = storedFkJsonOn [["s", "t"], ["s", "u"]]

-- A stored foreign key's columns pair exactly: at least one, as many referenced as own.
partsChecks : List (String, Bool)
partsChecks =
  let reads = \j => case readStored [] j of { StoredIs _ => True; StoredUnreadable _ _ => False } in
  [ ("a foreign key of one column pair reads back", reads (storedFkJson ["a"] ["b"]))
  , ("a foreign key of no columns is unreadable", not (reads (storedFkJson [] [])))
  , ("a foreign key of fewer referenced columns is unreadable", not (reads (storedFkJson ["a", "c"] ["b"])))
  , ("a foreign key of more referenced columns is unreadable", not (reads (storedFkJson ["a"] ["b", "d"])))
  , ("a foreign key to its own table reads back", reads (storedFkJsonOn [["s", "t"]] ["a"] ["b"]))
  , ("a foreign key not depending on its own table is unreadable", not (reads (storedFkJsonOn [["s", "u"]] ["a"] ["b"])))
  , ("a foreign key stored as its own (not attached to its table) is unreadable",
     not (reads (case storedFkJson ["a"] ["b"] of
                   JObject ms => JObject (map (\m => if fst m == "owner" then ("owner", JObject [("kind", JString "own")]) else m) ms)
                   j => j)))
  , ("a foreign key depending on two other tables is unreadable",
     not (reads (storedFkJsonOn [["s", "t"], ["s", "u"], ["s", "v"]] ["a"] ["b"]))) ]

0 Ev : Evidence
Ev = NoBodies

-- Changes partitioned into their execution units.
oneOf : List (DdlChange Ev) -> List (Transaction Ev)
oneOf = planTransactions

-- The gate follows what a plan has done: a foreign key renamed with its table is still live, a domain the plan creates
-- constrains a column added after it, and a domain's CHECK added NOT VALID must be validated.
gateChecks : List (String, Bool)
gateChecks = case (identName "app", identName "orders", identName "items", identName "shipped", identName "flag") of
  (IsIdentName app, IsIdentName o, IsIdentName i, IsIdentName s, IsIdentName f) =>
    let schema = UserSchema app
        orders = spellIn schema (UserRelation o)
        items = spellIn schema (UserRelation i)
        renamed = spell (UserRelation s)
        col = spell (UserColumn f)
        name = spell (TableConstraint o (DeclaredConstraint f))
        fk = storedOf {ev = Ev} (DbForeignKey (MkForeignKeyObj name orders items (PlainRef (MkNonEmpty (col, col) []) Refl NoAction)))
        moved = MkQualIdent orders.schema renamed
        domain = MkDomainObj (spellIn schema (UserRelation f)) (TyBuiltin TBool) []
        check = MkNamedCheck name (PredCheck (ELit (LitBool True)))
        failures = \txs => planFailures {ev = Ev} [fk] [] txs ++ validationFailures txs in
    [ ("a foreign key renamed with its table and dropped as a constraint is refused",
       any (\u => case u of { DropsForeignKeyAsConstraint _ => True; _ => False })
           (failures (oneOf [RenameTable orders renamed, DropConstraint moved name []])))
    , ("a column added of a domain the plan creates has no constant missing value",
       any (\u => case u of { PreconditionNotHeld _ ConstantDefaultOfUnconstrainedType => True; _ => False })
           (failures (oneOf [ Create (DbDomain domain) Refl
                            , AddColumn items col (TyNamed domain.name) name (LitBool False) (grantsOnColumn items col []) ])))
    , ("a domain CHECK added NOT VALID and never validated is refused",
       any (\u => case u of { LeftNotValid (AddDomainCheck NotValid) => True; _ => False })
           (failures (oneOf [AlterDomainAddNotValid domain.name check])))
    , ("a domain CHECK validated never added is refused",
       any (\u => case u of { ValidatesUnadded ValidateDomainCheck => True; _ => False })
           (failures (oneOf [AlterDomainValidate domain.name name])))
    , ("DropIndexOnline on an existing table passes the gate outside a transaction and prints DROP INDEX CONCURRENTLY IF EXISTS",
       let idx = storedOf {ev = Ev} (DbIndex (MkIndexObj name orders (BtreeIndex NonUniqueIndex (MkNonEmpty (KeyColumn col DefaultOpClass SortAsc) []) [] Refl) AllRows)) in
       case sameKind idx.kind KIndex of
         Found isIdx =>
           null (failures (oneOf [DropIndexOnline idx isIdx]))
             && isPrefixOf "DROP INDEX CONCURRENTLY IF EXISTS " (neHead (printChange {ev = Ev} (DropIndexOnline idx isIdx)))
         Missing => False) ]
  _ => [("the gate test's names are author names", False)]

-- An authorization dropping a relation while another is renamed to its name and a column of that one is renamed: the
-- dropped relation is the previous one, the renamed column's table the next, so nothing conflicts.
authChecks : List (String, Bool)
authChecks =
  let rename = \f, t => JObject [("from", JString f), ("to", JString t)]
      auth = JObject [ ("drops", JArray [JString "Shop.Orders"]), ("fills", JArray [])
                     , ("renames", JArray [rename "Shop.Old" "Shop.Orders", rename "Shop.Orders.note" "Shop.Orders.memo"]) ]
      withContract = \c => JObject [("contract", c), ("drops", JArray []), ("fills", JArray []), ("renames", JArray [])] in
  [ ("dropping a relation another is renamed to, a column of that one renamed, is no conflict",
     case decodeAuthorization auth of { Done a => not a.contract; _ => False })
  , ("decodeAuthorization accepts contract: true",
     case decodeAuthorization (withContract (JBool True)) of { Done a => a.contract; _ => False })
  , ("decodeAuthorization accepts contract: false",
     case decodeAuthorization (withContract (JBool False)) of { Done a => not a.contract; _ => False })
  , ("decodeAuthorization refuses non-boolean contract",
     case decodeAuthorization (withContract (JString "yes")) of { Refused _ => True; _ => False }) ]

-- InstallExtensions creates the shared extensions schema, grants USAGE (never CREATE) to PUBLIC so non-superuser roles
-- resolve extension types/operators under `search_path = pg_catalog`, and installs btree_gist + typed extensions.
extensionsChecks : List (String, Bool)
extensionsChecks =
  let stmts = neToList (printChange {ev = Ev} (InstallExtensions [PgVector])) in
  [ ("InstallExtensions emits CREATE SCHEMA, GRANT USAGE TO PUBLIC (no CREATE), btree_gist, and pgvector",
     stmts ==
       [ "CREATE SCHEMA IF NOT EXISTS __grizzle__shared__extensions"
       , "GRANT USAGE ON SCHEMA __grizzle__shared__extensions TO PUBLIC"
       , "CREATE EXTENSION IF NOT EXISTS btree_gist SCHEMA __grizzle__shared__extensions"
       , "CREATE EXTENSION IF NOT EXISTS vector SCHEMA __grizzle__shared__extensions" ])
  , ("InstallExtensions never grants CREATE or ALL to PUBLIC",
     not (any (\s => isInfixOf "GRANT CREATE" s || isInfixOf "GRANT ALL" s) stmts)) ]

runChecks : (0 pg : Pg19Assumed) -> IO ()
runChecks pg = do
  let all = checks ++ (inclusionChecks pg) ++ loginChecks ++ keyOrderChecks ++ partsChecks ++ gateChecks ++ authChecks ++ extensionsChecks ++ psqlGateChecks
  case filter (\c => not (snd c)) all of
    [] => putStrLn ("grizzle-ddl: every check holds (" ++ show (length all) ++ ")")
    fs => do
      traverse_ (\c => putStrLn ("FAILED: " ++ fst c)) fs
      traverse_ (\e => putStrLn ("  case: " ++ e)) (explainCases pg)
      exitFailure

||| The probes as test/pg/migrate/probes.test.ts reads them: golden/migrate.probes.json, exactly what `probes` prints.
covering
checkProbesGolden : IO ()
checkProbesGolden = do
  Right golden <- readFile "golden/migrate.probes.json"
    | Left _ => do putStrLn "FAILED: golden/migrate.probes.json is unreadable (run from compiler/test/ddl)"; exitFailure
  if golden == probesJson ++ "\n"
    then putStrLn "grizzle-ddl: golden/migrate.probes.json is what `probes` prints"
    else do
      putStrLn "FAILED: golden/migrate.probes.json is not what `probes` prints (regenerate: ../build/tools/grizzle-ddl-test probes > golden/migrate.probes.json)"
      exitFailure

||| `grizzle-ddl-test` runs the checks; `probes` prints Migrate's PostgreSQL 19 probes (MigrateProbes); `sql` prints the
||| metis inclusion case's install and its refused native key, for compiler/test/ddl/pg19-inclusion.sh.
covering
main : IO ()
main = do
  pg <- assumePg19
  args <- getArgs
  case drop 1 args of
    ["probes"] => putStrLn probesJson
    ["login", n] => case identName n of
      IsIdentName u => traverse_ putStrLn (loginDdl u)
      _ => exitFailure
    ["enum-sql"] => case (enumSql pg) of
      Done ss => traverse_ putStrLn ss
      _ => do
        putStrLn ("FAILED: the enumeration install does not build: " ++ explain (enumSomeObjects pg))
        exitFailure
    ["utf8-sql"] => case (utf8Sql pg) of
      Done ss => traverse_ putStrLn ss
      _ => do
        putStrLn ("FAILED: the UTF-8 install does not build: " ++ explain (utf8Objects pg))
        exitFailure
    ["digest-sql"] => case (digestSql pg) of
      Done ss => traverse_ putStrLn ss
      _ => do
        putStrLn "FAILED: the digest install does not build"
        exitFailure
    ["sql"] => case (installSql pg) of
      Done ss => traverse_ putStrLn ss
      _ => do
        putStrLn "FAILED: the keyed install does not build"
        exitFailure
    _ => do
      (checkConditionalKeys pg)
      checkProbesGolden
      (runChecks pg)
      checkInstallations
      (checkPublished pg)
      checkPublicationNames
      checkVerified
      checkCoordinated
      checkViewIdentity
