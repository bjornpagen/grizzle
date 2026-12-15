module DdlTest

-- grizzle-ddl's checks: the committed snapshot is read back as itself, and its reader refuses every text that is
-- not one snapshot's canonical form.

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import Data.List
import Data.String
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import Grizzle.PgAxiom
import Grizzle.Sql.Print
import Data.List
import Data.String
import Grizzle.Check.Codebook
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
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Json
import Grizzle.Encoding.Sha256
import Grizzle.Name
import Grizzle.Ddl.Key
import Grizzle.Ddl.Codec
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import Grizzle.Ddl.Snapshot
import Grizzle.Analysis.Catalogue
import Grizzle.Analysis.Robust
import Grizzle.Analysis.LockPlanJson
import System
import MigrateProbes
import InclusionTest
import Grizzle.Refusal
import Grizzle.Ddl.Role
import Grizzle.Types
import Grizzle.Sql.PlPgSql
import Grizzle.Ddl.Object
import Grizzle.Ddl.Print

%default total
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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

schemaObject : UserName -> StoredObject
schemaObject u =
  let i = spell (UserSchema u) in
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  MkStoredObject (schemaKey i) KSchema [] (MkNonEmpty ("CREATE SCHEMA " ++ identText i) []) ("DROP SCHEMA " ++ identText i) NoParts
=======
  MkStoredObject (schemaKey i) KSchema [] (MkNonEmpty ("CREATE SCHEMA " ++ identText i) []) ("DROP SCHEMA " ++ identText i) (NoParts PartlessSchema) (OwnObject StandaloneSchema) AuthorNamed Refl
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  MkStoredObject (schemaKey i) KSchema [] (MkNonEmpty ("CREATE SCHEMA " ++ identText i) []) ("DROP SCHEMA " ++ identText i) (NoParts PartlessSchema) (OwnObject StandaloneSchema) AuthorNamed Refl
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  MkStoredObject (schemaKey i) KSchema [] (MkNonEmpty ("CREATE SCHEMA " ++ identText i) []) ("DROP SCHEMA " ++ identText i) (NoParts PartlessSchema) (OwnObject StandaloneSchema) AuthorNamed Refl
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  MkStoredObject (schemaKey i) KSchema [] (MkNonEmpty ("CREATE SCHEMA " ++ identText i) []) ("DROP SCHEMA " ++ identText i) (NoParts PartlessSchema) (OwnObject StandaloneSchema) AuthorNamed Refl
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

contract : String -> Digest
contract s = sha256 (bytesFromUtf8 ("contract " ++ s))

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
digest : Digest
digest = sha256 (bytesFromUtf8 "desc")

built : UserName -> LockPlan -> List StoredObject -> SnapshotBuild
built r lp os = mkSnapshot r digest AdviceOff [contract "b", contract "a"] os (MkCatalogue [] []) lp
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- An installation contract of one login's member.
installed : String -> InstallationContract
installed s = singleContract (MkMember (testLogin "l__q__app") (contract s))

-- A codebook of one ordered enumeration with a retired code, so the snapshot's codebook is read back slot by slot.
book : Codebook
book = MkCodebook [MkEnumCodes (MkQualName (MkSchemaName "s") "Mode") Ordered [Live "draft", Retired, Live "live"]]

built : UserName -> List StoredObject -> SnapshotBuild
built r os = mkSnapshot r testDesc AdviceOff 3 (installed "b") (KeepsPrevious (installed "a")) os book

-- The accepted contracts' JSON with the first one's members replaced.
withMembers : Json -> Json -> Json
withMembers ms (JArray (JObject c :: rest)) = JArray (JObject (map (\(k, x) => if k == "members" then (k, ms) else (k, x)) c) :: rest)
withMembers _ j = j

memberJson : String -> Digest -> Json
memberJson l m = JObject [("login", JString l), ("member", JString (digestHex m))]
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

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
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
    , ("contract ids are put in order", map digestHex (snapshotContracts s) == sort (map digestHex [contract "a", contract "b"]))
    , ("objects are put in key order", map (\o => o.key) (snapshotObjects s) == sort (map (\o => o.key) (snapshotObjects s)))
    , ("objects out of key order are refused",
        refused (withMember "objects" (JArray (reverse (map storedJson (snapshotObjects s)))) j))
    , ("contract ids out of order are refused",
        refused (withMember "contracts" (JArray (reverse (map (JString . digestHex) (snapshotContracts s)))) j))
    , ("an uppercase digest is refused", refused (withMember "description" (JString (toUpper (digestHex digest))) j))
    , ("a repeated contract id is refused when built", case mkSnapshot q digest AdviceOff [contract "a", contract "a"] [z] (MkCatalogue [] []) lp of
        DuplicateContract _ => True
        _ => False)
    , ("another format is refused", refused (withMember "format" (JString "grizzle.snapshot.v0") j))
    , ("another version is refused", refused (withMember "version" (JInt 2) j))
    , ("a digest that is not 32 bytes is refused", refused (withMember "description" (JString "abcd") j))
    , ("a catalogue that is none is refused", refused (withMember "catalogue" (JString "none") j))
    , ("a lock plan that is none is refused", refused (withMember "locks" (JArray []) j))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- Whether the snapshot is refused at its version, naming its regeneration.
refusedAtVersion : Json -> Bool
refusedAtVersion j = case readSnapshot j of
  SnapshotUnreadable [AtKey "version"] why => isInfixOf "regenerate" why
  _ => False

-- A version 2 snapshot as one was written: no codebook member.
asVersion2 : Json -> Json
asVersion2 (JObject ms) = withMember "version" (JInt 2) (JObject (filter (\(k, _) => k /= "codebook") ms))
asVersion2 j = j

snapshotChecks : UserName -> StoredObject -> StoredObject -> List (String, Bool)
snapshotChecks q z a = case built q [z, a] of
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
    , ("a window its ordinal cannot hold is refused when built", case mkSnapshot q testDesc AdviceOff 3 (installed "a") (KeepsAlone AloneInitial) [z] emptyCodebook of
        WindowUnheld _ _ => True
        _ => False)
    , ("a repeated contract id is refused when built", case mkSnapshot q testDesc AdviceOff 1 (installed "a") (KeepsPrevious (installed "a")) [z] emptyCodebook of
        DuplicateContract _ => True
        _ => False)
    , ("another format is refused", refused (withMember "format" (JString "grizzle.snapshot.v0") j))
    , ("a codebook whose live handle repeats is refused",
        refused (withMember "codebook" (JArray [JObject [("codes", JArray [JObject [("handle", JString "a"), ("kind", JString "live")], JObject [("handle", JString "a"), ("kind", JString "live")]]), ("layer", JString "s"), ("name", JString "Mode"), ("order", JString "ordered")]]) j))
    , ("another version is refused", refused (withMember "version" (JInt (snapshotVersion + 1)) j))
    , ("a stored catalogue or lock plan is refused: the snapshot holds neither", case j of { JObject ms => refused (JObject (("catalogue", JObject []) :: ms)) && refused (JObject (ms ++ [("locks", JArray [])])); _ => False })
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
    , ("an unknown advice mode is refused", refused (withMember "adviceMode" (JString "auto") j))
    , ("a member past its own is refused", case j of
        JObject ms => refused (JObject (("extra", JBool True) :: ms))
        _ => False)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    , ("a repeated object is refused when built", case built q lp [a, a] of
=======
    , ("a repeated object is refused when built", case built q [a, a] of
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
    , ("a repeated object is refused when built", case built q [a, a] of
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    , ("a repeated object is refused when built", case built q [a, a] of
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    , ("a repeated object is refused when built", case built q [a, a] of
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
        DuplicateObject _ => True
        _ => False) ]

checks : List (String, Bool)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
checks = case (userName "qti", userName "zeta", userName "alpha", noLocks) of
  (IsUserName q, IsUserName z, IsUserName a, Found lp) => snapshotChecks q lp (schemaObject z) (schemaObject a)
  _ => [("the test's names are author names and the empty lock plan reads", False)]

-- A login role's statements, for a probe login of the given name.
loginDdl : UserName -> List String
loginDdl u = neToList (printDdl {lockEv = \_, _ => ()} (DbRole (MkRoleObj (spell (UserRelation u)) LoginRole)))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
checks = case (userName "qti", userName "zeta", userName "alpha") of
  (IsUserName q, IsUserName z, IsUserName a) => snapshotChecks q (schemaObject z) (schemaObject a)
  _ => [("the test's names are author names", False)]

-- A login role's statements, for a probe login of the given name.
loginDdl : UserName -> List String
loginDdl u = neToList (printDdl {ev = NoBodies} (DbRole (MkRoleObj (spell (UserRelation u)) LoginRole (MkConnLimit 12 Refl Refl))))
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

-- A login states its own session settings, exactly these and nothing else, and no other role states any.
loginChecks : List (String, Bool)
loginChecks = case userName "probe" of
  IsUserName u =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    [ ("a login role is created, then sets exactly its five session settings", loginDdl u ==
        [ "CREATE ROLE \"probe\" LOGIN NOINHERIT NOBYPASSRLS"
=======
    [ ("a login role is created with its CONNECTION LIMIT, then sets exactly its five session settings", loginDdl u ==
        [ "CREATE ROLE \"probe\" LOGIN NOINHERIT NOBYPASSRLS CONNECTION LIMIT 12"
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
    [ ("a login role is created with its CONNECTION LIMIT, then sets exactly its five session settings", loginDdl u ==
        [ "CREATE ROLE \"probe\" LOGIN NOINHERIT NOBYPASSRLS CONNECTION LIMIT 12"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
    [ ("a login role is created with its CONNECTION LIMIT, then sets exactly its five session settings", loginDdl u ==
        [ "CREATE ROLE \"probe\" LOGIN NOINHERIT NOBYPASSRLS CONNECTION LIMIT 12"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
    [ ("a login role is created with its CONNECTION LIMIT, then sets exactly its five session settings", loginDdl u ==
        [ "CREATE ROLE \"probe\" LOGIN NOINHERIT NOBYPASSRLS CONNECTION LIMIT 12"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
        , "ALTER ROLE \"probe\" SET plan_cache_mode = force_generic_plan"
        , "ALTER ROLE \"probe\" SET TimeZone = 'UTC'"
        , "ALTER ROLE \"probe\" SET DateStyle = 'ISO, YMD'"
        , "ALTER ROLE \"probe\" SET IntervalStyle = 'postgres'"
        , "ALTER ROLE \"probe\" SET extra_float_digits = 1" ])
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    , ("no other role kind sets a session setting", all (\k =>
        length (neToList (printDdl {lockEv = \_, _ => ()} (DbRole (MkRoleObj (spell (UserRelation u)) k)))) == 1)
        [ReadRole, WriterRole, MaintainerRole, PolicyReaderRole, InternalsRole]) ]
  _ => [("the probe login's name is an author name", False)]

runChecks : IO ()
runChecks = do
  let all = checks ++ inclusionChecks ++ loginChecks
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
    , ("no other role kind sets a session setting", all (\r =>
        neToList (printDdl {ev = NoBodies} (DbRole r)) == ["CREATE ROLE \"probe\" NOLOGIN NOINHERIT NOBYPASSRLS"])
        (let n = spell (UserRelation u) in
           [ MkRoleObj n ReadRole (), MkRoleObj n WriterRole (), MkRoleObj n MaintainerRole (), MkRoleObj n PolicyReaderRole ()
           , MkRoleObj n InternalsRole () ]))
    , ("a psql login is created with its CONNECTION LIMIT, its transactions read-only",
        neToList (printDdl {ev = NoBodies} (DbRole (MkRoleObj (spell (UserRelation u)) PsqlLoginRole (MkConnLimit 3 Refl Refl))))
          == [ "CREATE ROLE \"probe\" LOGIN NOINHERIT NOBYPASSRLS CONNECTION LIMIT 3"
             , "ALTER ROLE \"probe\" SET default_transaction_read_only = on" ]) ]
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

-- Changes as one transaction.
oneOf : List (DdlChange Ev) -> List (Transaction Ev)
oneOf cs = oneTransaction cs (allInTransaction cs)

-- The gate follows what a plan has done: a foreign key renamed with its table is still live, a domain the plan creates
-- constrains a column added after it, and a domain's CHECK added NOT VALID must be validated.
gateChecks : List (String, Bool)
gateChecks = case (userName "app", userName "orders", userName "items", userName "shipped", userName "flag") of
  (IsUserName app, IsUserName o, IsUserName i, IsUserName s, IsUserName f) =>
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
           (failures (oneOf [RenameTable orders renamed, DropConstraint moved name])))
    , ("a column added of a domain the plan creates has no constant missing value",
       any (\u => case u of { PreconditionNotHeld _ ConstantDefaultOfUnconstrainedType => True; _ => False })
           (failures (oneOf [ Create (DbDomain domain) Refl
                            , AddColumn items col (TyNamed domain.name) name (LitBool False) (grantsOnColumn items col []) ])))
    , ("a domain CHECK added NOT VALID and never validated is refused",
       any (\u => case u of { LeftNotValid (AddDomainCheck NotValid) => True; _ => False })
           (failures (oneOf [AlterDomainAddNotValid domain.name check])))
    , ("a domain CHECK validated never added is refused",
       any (\u => case u of { ValidatesUnadded ValidateDomainCheck => True; _ => False })
           (failures (oneOf [AlterDomainValidate domain.name name]))) ]
  _ => [("the gate test's names are author names", False)]

-- An authorization dropping a relation while another is renamed to its name and a column of that one is renamed: the
-- dropped relation is the previous one, the renamed column's table the next, so nothing conflicts.
authChecks : List (String, Bool)
authChecks =
  let rename = \f, t => JObject [("from", JString f), ("to", JString t)]
      auth = JObject [ ("drops", JArray [JString "Shop.Orders"]), ("fills", JArray [])
                     , ("renames", JArray [rename "Shop.Old" "Shop.Orders", rename "Shop.Orders.note" "Shop.Orders.memo"]) ] in
  [ ("dropping a relation another is renamed to, a column of that one renamed, is no conflict",
     case decodeAuthorization auth of { Done _ => True; _ => False }) ]

runChecks : (0 pg : Pg19Assumed) -> IO ()
runChecks pg = do
  let all = checks ++ (inclusionChecks pg) ++ loginChecks ++ keyOrderChecks ++ partsChecks ++ gateChecks ++ authChecks ++ psqlGateChecks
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
  case filter (\c => not (snd c)) all of
    [] => putStrLn ("grizzle-ddl: every check holds (" ++ show (length all) ++ ")")
    fs => do
      traverse_ (\c => putStrLn ("FAILED: " ++ fst c)) fs
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
      traverse_ (\e => putStrLn ("  case: " ++ e)) explainCases
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      traverse_ (\e => putStrLn ("  case: " ++ e)) (explainCases pg)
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
      exitFailure

||| `grizzle-ddl-test` runs the checks; `probes` prints Migrate's PostgreSQL 19 probes (MigrateProbes); `sql` prints the
||| metis inclusion case's install and its refused native key, for compiler/ddl/test/pg19-inclusion.sh.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
main : IO ()
main = do
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
covering
main : IO ()
main = do
  pg <- assumePg19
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
  args <- getArgs
  case drop 1 args of
    ["probes"] => putStrLn probesJson
    ["login", n] => case userName n of
      IsUserName u => traverse_ putStrLn (loginDdl u)
      _ => exitFailure
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    ["sql"] => case installSql of
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
      Done ss => traverse_ putStrLn ss
      _ => do
        putStrLn "FAILED: the keyed install does not build"
        exitFailure
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
    _ => runChecks
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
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
