||| Migrate.Coordinated's checks: one database holding a publisher (qti) and a reader (analytics), each with its own
||| history, migrated as one coordinated transaction.
|||
||| - a fresh database (no committed generation, no old reader) drafts both, the publisher's folder first;
||| - the publisher narrowing the projection its reader requires, with the reader unchanged, is refused typed
|||   (Incompatible): the partial plan cannot be expressed;
||| - the same change with the reader's repair in the same request is drafted, both folders in one transaction;
||| - an inventory naming an installation no request carries is refused (TargetRootsDiffer);
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
||| - two installations reading each other cannot be ordered: ReadCycle.
module CoordinatedTest

import Data.List
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
||| - two installations reading each other cannot be ordered: ReadCycle;
||| - a generation stating another contract than its target serves is refused (GenerationMismatch), and so is a committed
|||   snapshot that is not the generation's predecessor (PredecessorMismatch);
||| - a zero-DDL restamp to another contract publishes its generation as one folder of no file.
module CoordinatedTest

import Data.List
import Grizzle.Check.Codebook
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.TypeSpelling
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
import Grizzle.PgAxiom
import Grizzle.Refusal
import Grizzle.Encoding.Sha256
import Grizzle.Name
import Grizzle.Logical.Rel
import Grizzle.Sql.PlPgSql
import Grizzle.Ddl.Object
import Grizzle.Ddl.Snapshot
import Grizzle.Analysis.Catalogue
import Grizzle.Analysis.Robust
import Grizzle.Migrate.Auth
import Grizzle.Migrate.Installation
import Grizzle.Migrate.Draft
import Grizzle.Migrate.Coordinated
import System
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c

%default total

0 Ev : DeclPath -> List LockKey -> Type
Ev _ _ = ()
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import TestDesc
import Grizzle.Ddl.Key
import DraftBeside

%default total

0 Ev : Evidence
Ev = NoBodies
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

item : QualName
item = MkQualName (MkSchemaName "qti") "Item"

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
wide : Heading
wide = MkHeading item [MkAttribute "id" TyInt4, MkAttribute "label" TyText] Refl

narrow : Heading
narrow = MkHeading item [MkAttribute "id" TyInt4] Refl

-- The publisher offers `h` to the reader's principal; the reader requires `h`.
offer : RootName -> UserName -> Heading -> PublishedRelation
offer reader who h = Publish reader who (sha256Utf8 "visible") (MkRelRef item h (neSingleton (neSingleton 0)))

-- The installation contract a test generation serves: one login's member, named.
serving : String -> InstallationContract
serving contract = singleContract (MkMember "l__test__app" (sha256Utf8 contract))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- A published column: its name, its spelling and its type definition's pin.
col : (n : String) -> {auto 0 named : isUserName n = True} -> TypeSpelling -> PublishedColumn
col n t = MkPublishedColumn (Authored (userNameLit n)) t (sha256Utf8 n)

wide : List PublishedColumn
wide = [col "id" SpellInt4, col "label" SpellText]

narrow : List PublishedColumn
narrow = [col "id" SpellInt4]

-- The publisher offers `h` to the reader's principal; the reader requires `h`.
offer : RootName -> UserName -> List PublishedColumn -> PublishedRelation
offer reader who h = Publish reader who (sha256Utf8 "visible") (MkPublishedRef item h (neSingleton (neSingleton 0)))

-- The installation contract a test generation serves: one login's member, named.
serving : String -> InstallationContract
serving contract = singleContract (MkMember (testLogin "l__test__app") (sha256Utf8 contract))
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

-- Its id, as a generation states it.
idOf : String -> Digest
idOf = contractId . serving

-- An installation's objects: its own schema, `extra` beside it when its schema grows.
target : RootName -> String -> Target Ev
target r contract =
  let cat = MkCatalogue [] [] in
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
  MkTarget r (sha256Utf8 contract) AdviceOff (serving contract) [] [DbSchema (spell (UserSchema r))] cat (coarsePlan cat)
=======
  MkTarget r testDesc AdviceOff (serving contract) [] [DbSchema (spell (UserSchema r))] cat (plannedOf cat) (committedOwn cat) emptyCodebook
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
  MkTarget r testDesc AdviceOff (serving contract) [] [DbSchema (spell (UserSchema r))] cat (plannedOf cat) (committedOwn cat) emptyCodebook
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
  MkTarget r testDesc AdviceOff (serving contract) [] [DbSchema (spell (UserSchema r))] cat (plannedOf cat) (committedOwn cat) emptyCodebook
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
  MkTarget r testDesc AdviceOff (serving contract) [] [DbSchema (spell (UserSchema r))] cat (plannedOf cat) (committedOwn cat) emptyCodebook
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

grown : RootName -> String -> Target Ev
grown r contract =
  let t = target r contract in { objects $= (DbSchema (spell (InternalsSchema r)) ::) } t

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
request : Previous -> Generation -> Target Ev -> Request Ev
=======
request : History Snapshot -> Generation -> Target Ev -> Request Ev
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
request : History Snapshot -> Generation -> Target Ev -> Request Ev
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
request : History Snapshot -> Generation -> Target Ev -> Request Ev
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
request : History Snapshot -> Generation -> Target Ev -> Request Ev
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
request p g t = MkRequest p g t noAuthorization

ok : Either CoordinationError (Coordinated inv Ev) -> Bool
ok (Right _) = True
ok _ = False

firstFolder : Either CoordinationError (Coordinated inv Ev) -> List RootName
firstFolder (Right c) = map fst (folders c)
firstFolder _ = []

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
-- Unchanged roots publish nothing. A restamp publishes a snapshot and no SQL files.
fileCounts : Either CoordinationError (Coordinated inv Ev) -> List (RootName, Nat)
fileCounts (Right c) = map (\(r, fs) => (r, length fs)) (folders c)
fileCounts _ = []

nothing : Either CoordinationError (Coordinated inv Ev) -> Bool
nothing (Left NothingToApply) = True
nothing _ = False

=======
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
incompatible : Either CoordinationError (Coordinated inv Ev) -> Bool
incompatible (Left (Installations (Incompatible _ _ _ _))) = True
incompatible _ = False

rootsDiffer : Either CoordinationError (Coordinated inv Ev) -> Bool
rootsDiffer (Left (Installations (TargetRootsDiffer _ _))) = True
rootsDiffer _ = False

cycle : Either CoordinationError (Coordinated inv Ev) -> Bool
cycle (Left (ReadCycle _)) = True
cycle _ = False

mismatched : Either CoordinationError (Coordinated inv Ev) -> Bool
mismatched (Left (GenerationMismatch _)) = True
mismatched _ = False

wrongPredecessor : Either CoordinationError (Coordinated inv Ev) -> Bool
wrongPredecessor (Left (PredecessorMismatch _)) = True
wrongPredecessor _ = False

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
writesNoFolder : Either CoordinationError (Coordinated inv Ev) -> Bool
writesNoFolder (Left (FolderMismatch _ _)) = True
writesNoFolder _ = False

-- The snapshot a fresh installation of `t` commits.
committedOf : (0 pg : Pg19Assumed) -> Target Ev -> Previous
committedOf pg t = case draft pg FreshInstallation t noAuthorization of
  Done (Drafted _ _ s) => Installed s
  Done (Restamped s) => Installed s
  _ => FreshInstallation

-- The snapshot an installation commits at (root, 1, current): installed at "earlier", then restamped to "current".
restampedOf : (0 pg : Pg19Assumed) -> RootName -> Previous
restampedOf pg r = case committedOf pg (target r "earlier") of
  Installed s => case draft pg (Installed s) (target r "current") noAuthorization of
    Done (Restamped s1) => Installed s1
    _ => FreshInstallation
  FreshInstallation => FreshInstallation

-- Independently vary the roots installed, the snapshots supplied, the declared advances
-- and each installation's actual edit. Equal counts do not establish equal membership.
data Edit = Keep | Restamp | Grow

histories : (0 pg : Pg19Assumed) -> RootName -> RootName -> Bool
histories pg q a =
  let sets = subsets [q, a]
      edits = [Keep, Restamp, Grow]
      oldQ = restampedOf pg q
      oldA = restampedOf pg a in
  all id [agrees [(q, oldQ, x), (a, oldA, y)] live supplied advance
         | live <- sets, supplied <- sets, advance <- subsets live, x <- edits, y <- edits]
  where
    subsets : List RootName -> List (List RootName)
    subsets = foldr (\r, ss => ss ++ map (r ::) ss) [[]]

    held : RootName -> Generation
    held r = MkGeneration (Following (MkVersion r 0 (idOf "earlier"))) (idOf "current") [] []

    agrees : List (RootName, Previous, Edit) -> List RootName -> List RootName -> List RootName -> Bool
    agrees snapshots live supplied advance =
      let fresh = filter (\r => not (elem r live)) [q, a]
          inv = MkInventory live fresh
          expected = sort (fresh ++ advance)
          changed = sort [r | (r, _, edit) <- snapshots, case edit of Keep => elem r fresh; _ => True]
          submit = \(r, history, edit) =>
            -- A restamp restores an earlier binding. Physical growth retains the current one.
            let goal = case edit of
                  Keep => target r "current"
                  Restamp => target r "earlier"
                  Grow => grown r "current"
                gen = if elem r fresh then MkGeneration (Initial r) (contractId goal.contract) [] []
                      else if elem r advance then MkGeneration (Following (versionOf (held r))) (contractId goal.contract) [] []
                      else held r in
            request (if elem r supplied then history else FreshInstallation) gen goal in
      case coordinate pg inv (map held live) (map submit snapshots) of
        Left (Installations (InstalledRootsDiffer want got)) =>
          live /= supplied && sort want == sort live && sort got == sort supplied
        Left (FolderMismatch want got) =>
          live == supplied && expected /= changed && sort want == expected && sort got == changed
        Left NothingToApply => live == supplied && null expected && null changed
        Right c => live == supplied && expected == changed && not (null changed) && sort (map fst (folders c)) == changed
        _ => False
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
-- Each folder's root and its file count.
fileCounts : Either CoordinationError (Coordinated inv Ev) -> List (RootName, Nat)
fileCounts (Right c) = map (\(r, fs) => (r, length fs)) (folders c)
fileCounts _ = []

-- The snapshot a fresh installation of `t` commits.
committedOf : (0 pg : Pg19Assumed) -> Target Ev -> History Snapshot
committedOf pg t = case draft pg Fresh t noAuthorization of
  Done (Drafted _ _ _ s) => Installed s
  Done (Restamped s) => Installed s
  _ => Fresh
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

checks : (0 pg : Pg19Assumed) -> RootName -> RootName -> UserName -> List (String, Bool)
checks pg q a who =
  let pub0 = MkGeneration (Initial q) (idOf "qti-0") [offer a who wide] []
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
      read0 = MkGeneration (Initial a) (idOf "analytics-0") [] [readAll q (offer a who wide)]
      fresh = \w => coordinate pg (MkInventory [] [q, a]) w
                [request FreshInstallation read0 (target a "analytics-0"), request FreshInstallation pub0 (target q "qti-0")]
      pub1 = MkGeneration (Following (versionOf pub0)) (idOf "qti-1") [offer a who narrow] []
      read1 = MkGeneration (Following (versionOf read0)) (idOf "analytics-1") [] [readAll q (offer a who narrow)]
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      read0 = MkGeneration (Initial a) (idOf "analytics-0") [] [Reads q (offer a who wide)]
      fresh = \w => coordinate pg (MkInventory [] [q, a]) w
                [request Fresh read0 (target a "analytics-0"), request Fresh pub0 (target q "qti-0")]
      pub1 = MkGeneration (Following (versionOf pub0)) (idOf "qti-1") [offer a who narrow] []
      read1 = MkGeneration (Following (versionOf read0)) (idOf "analytics-1") [] [Reads q (offer a who narrow)]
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
      qPrev = committedOf pg (target q "qti-0")
      aPrev = committedOf pg (target a "analytics-0")
      alone = MkGeneration (Initial q) (idOf "qti-0") [] []
      restamp = MkGeneration (Following (versionOf alone)) (idOf "qti-1") [] []
      emptyWorld = the (List Generation) []
      committed = [pub0, read0]
      qOnly = [alone]
      advanced = case qPrev of
        Installed s => case draft pg (Installed s) (target q "qti-1") noAuthorization of
          Done (Restamped s1) => Installed s1
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
          _ => FreshInstallation
        FreshInstallation => FreshInstallation in
      [ ("a fresh database drafts both installations, the publisher first", firstFolder (fresh emptyWorld) == [q, a])
      , ("previous snapshots cover installed roots, folders cover exactly advancing roots", histories pg q a)
=======
          _ => Fresh
        Fresh => Fresh in
      [ ("a fresh database drafts both installations, the publisher first", firstFolder (fresh emptyWorld) == [q, a])
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
          _ => Fresh
        Fresh => Fresh in
      [ ("a fresh database drafts both installations, the publisher first", firstFolder (fresh emptyWorld) == [q, a])
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
          _ => Fresh
        Fresh => Fresh in
      [ ("a fresh database drafts both installations, the publisher first", firstFolder (fresh emptyWorld) == [q, a])
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
          _ => Fresh
        Fresh => Fresh in
      [ ("a fresh database drafts both installations, the publisher first", firstFolder (fresh emptyWorld) == [q, a])
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      , ("the publisher narrowing what its unchanged reader requires is refused (Incompatible)",
          incompatible (coordinate pg (MkInventory [q, a] []) committed
            [request qPrev pub1 (grown q "qti-1"), request aPrev read0 (target a "analytics-0")]))
      , ("with the reader's repair in the same request both are drafted in one transaction",
          ok (coordinate pg (MkInventory [q, a] []) committed
            [request qPrev pub1 (grown q "qti-1"), request aPrev read1 (grown a "analytics-1")]))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
      , ("an identical inventory and the same snapshots are a genuine no-op",
          nothing (coordinate pg (MkInventory [q, a] []) committed
            [request qPrev pub0 (target q "qti-0"), request aPrev read0 (target a "analytics-0")]))
      , ("a reader restamp publishes only its snapshot, with no SQL files",
          fileCounts (coordinate pg (MkInventory [q, a] []) committed
            [request qPrev pub0 (target q "qti-0"), request aPrev read1 (target a "analytics-1")]) == [(a, 0)])
      , ("the projection and its repair may both restamp, publisher first",
          fileCounts (coordinate pg (MkInventory [q, a] []) committed
            [request aPrev read1 (target a "analytics-1"), request qPrev pub1 (target q "qti-1")]) == [(q, 0), (a, 0)])
      , ("a physical change and a reader restamp publish together",
          fileCounts (coordinate pg (MkInventory [q, a] []) committed
            [request aPrev read1 (target a "analytics-1"), request qPrev pub1 (grown q "qti-1")]) == [(q, 1), (a, 0)])
      , ("a restamp cannot narrow an unchanged reader's required projection",
          incompatible (coordinate pg (MkInventory [q, a] []) committed
            [request qPrev pub1 (target q "qti-1"), request aPrev read0 (target a "analytics-0")]))
      , ("an inventory naming an installation no request carries is refused",
          rootsDiffer (coordinate pg (MkInventory [] [q, a]) emptyWorld [request FreshInstallation pub0 (target q "qti-0")]))
      , ("a generation stating another contract than its target serves is refused",
          mismatched (coordinate pg (MkInventory [] [q]) emptyWorld
            [request FreshInstallation (MkGeneration (Initial q) (idOf "qti-1") [] []) (target q "qti-0")]))
      , ("a committed snapshot that is not the generation's predecessor is refused",
          wrongPredecessor (coordinate pg (MkInventory [q] []) qOnly
            [request (committedOf pg (target q "other-0")) restamp (target q "qti-1")]))
      , ("a committed snapshot already at the advancing generation is refused: it writes no folder for an advancing root",
          writesNoFolder (coordinate pg (MkInventory [q] []) qOnly [request advanced restamp (target q "qti-1")]))
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      , ("an inventory naming an installation no request carries is refused",
          rootsDiffer (coordinate pg (MkInventory [] [q, a]) emptyWorld [request Fresh pub0 (target q "qti-0")]))
      , ("a generation stating another contract than its target serves is refused",
          mismatched (coordinate pg (MkInventory [] [q]) emptyWorld
            [request Fresh (MkGeneration (Initial q) (idOf "qti-1") [] []) (target q "qti-0")]))
      , ("a committed snapshot that is not the generation's predecessor is refused",
          wrongPredecessor (coordinate pg (MkInventory [q] []) qOnly
            [request (committedOf pg (target q "other-0")) restamp (target q "qti-1")]))
      , ("a committed snapshot already at the advancing generation is refused: it is not the committed candidate's",
          wrongPredecessor (coordinate pg (MkInventory [q] []) qOnly [request advanced restamp (target q "qti-1")]))
      , ("a fresh installation's request for a root the database holds is refused",
          wrongPredecessor (coordinate pg (MkInventory [q] []) qOnly [request Fresh alone (target q "qti-0")]))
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
      , ("a zero-DDL restamp to another contract publishes its generation in one folder of no file",
          fileCounts (coordinate pg (MkInventory [q] []) qOnly [request qPrev restamp (target q "qti-1")]) == [(q, 0)])
      , ("installations reading each other cannot be ordered",
          cycle (coordinate pg (MkInventory [] [q, a]) emptyWorld
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
            [ request FreshInstallation (MkGeneration (Initial q) (idOf "q") [offer a who wide] [readAll a (offer q who wide)]) (target q "q")
            , request FreshInstallation (MkGeneration (Initial a) (idOf "a") [offer q who wide] [readAll q (offer a who wide)]) (target a "a") ])) ]
=======
            [ request Fresh (MkGeneration (Initial q) (idOf "q") [offer a who wide] [Reads a (offer q who wide)]) (target q "q")
            , request Fresh (MkGeneration (Initial a) (idOf "a") [offer q who wide] [Reads q (offer a who wide)]) (target a "a") ])) ]
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
            [ request Fresh (MkGeneration (Initial q) (idOf "q") [offer a who wide] [Reads a (offer q who wide)]) (target q "q")
            , request Fresh (MkGeneration (Initial a) (idOf "a") [offer q who wide] [Reads q (offer a who wide)]) (target a "a") ])) ]
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
            [ request Fresh (MkGeneration (Initial q) (idOf "q") [offer a who wide] [Reads a (offer q who wide)]) (target q "q")
            , request Fresh (MkGeneration (Initial a) (idOf "a") [offer q who wide] [Reads q (offer a who wide)]) (target a "a") ])) ]
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
            [ request Fresh (MkGeneration (Initial q) (idOf "q") [offer a who wide] [Reads a (offer q who wide)]) (target q "q")
            , request Fresh (MkGeneration (Initial a) (idOf "a") [offer q who wide] [Reads q (offer a who wide)]) (target a "a") ])) ]
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

-- Codex's 64-case overlap matrix (results953): qti publishes ItemRevision to analytics' analyst, analytics v0 reads it
-- whole (revision, title), metis publishes the same; every combination of analytics keeping its old contract, qti
-- still offering title, qti's policy unchanged, analytics' new read using title, its old read also declared, and its
-- new read switched to metis. The oracle: the next world must check (current), and a kept old contract must have its
-- old read among the next reads (covers). 23 accepted, 41 refused.
overlapMatrix : (0 pg : Pg19Assumed) -> RootName -> RootName -> RootName -> UserName -> List (String, Bool)
overlapMatrix pg q a m who =
  let verdicts = [ (keeps, title, samePolicy, usesTitle, alsoOld, switch)
                 | keeps <- bools, title <- bools, samePolicy <- bools, usesTitle <- bools, alsoOld <- bools, switch <- bools ]
      results = map (\c => (c, verdict c, expectedOf c)) verdicts in
  map (\(c, got, want) => ("overlap " ++ bitsOf c, got == want)) results
    ++ [("the overlap matrix accepts 23 of 64", length (filter (\(_, got, _) => got) results) == 23)]
  where
    bools : List Bool
    bools = [False, True]

    bit : Bool -> String
    bit b = if b then "1" else "0"

    bitsOf : (Bool, Bool, Bool, Bool, Bool, Bool) -> String
    bitsOf (k, t, s, u, o, w) = concatMap bit [k, t, s, u, o, w]

    revision : QualName
    revision = MkQualName (MkSchemaName "questions") "ItemRevision"

    projection : RootName -> Bool -> Bool -> PublishedRelation
    projection r withTitle policy =
      Publish r who (sha256Utf8 (show policy))
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
        (MkRelRef revision (if withTitle then MkHeading revision [MkAttribute "revision" TyInt4, MkAttribute "title" TyText] Refl
                                         else MkHeading revision [MkAttribute "revision" TyInt4] Refl) (neSingleton (neSingleton 0)))

    service : RootName -> String -> InstallationContract
    service r label = singleContract (MkMember (identText (spell (LoginRole r who))) (sha256Utf8 label))

    serve : RootName -> InstallationContract -> List InstallationContract -> Target Ev
    serve r c held = let cat = MkCatalogue [] [] in MkTarget r (contractId c) AdviceOff c held [DbSchema (spell (UserSchema r))] cat (coarsePlan cat)
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
        (MkPublishedRef revision (if withTitle then [col "revision" SpellInt4, col "title" SpellText] else [col "revision" SpellInt4])
          (neSingleton (neSingleton 0)))

    service : RootName -> String -> InstallationContract
    service r label = singleContract (MkMember (catalogName (spell (LoginRole r who))) (sha256Utf8 label))

    serve : RootName -> InstallationContract -> List InstallationContract -> Target Ev
    serve r c held = let cat = MkCatalogue [] [] in MkTarget r testDesc AdviceOff c held [DbSchema (spell (UserSchema r))] cat (plannedOf cat) (committedOwn cat) emptyCodebook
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

    expectedOf : (Bool, Bool, Bool, Bool, Bool, Bool) -> Bool
    expectedOf (keeps, title, samePolicy, usesTitle, alsoOld, switch) =
      let current = (switch || title || not usesTitle) && (not alsoOld || (title && samePolicy))
          covers = alsoOld || (not switch && usesTitle && samePolicy) in
      current && (not keeps || covers)

    verdict : (Bool, Bool, Bool, Bool, Bool, Bool) -> Bool
    verdict (keeps, title, samePolicy, usesTitle, alsoOld, switch) =
      let wide = projection a True True
          q0 = MkGeneration (Initial q) (contractId (service q "q0")) [wide] []
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
          a0 = MkGeneration (Initial a) (contractId (service a "a0")) [] [readAll q wide]
          m0 = MkGeneration (Initial m) (contractId (service m "m0")) [wide] []
          q1 = MkGeneration (Following (versionOf q0)) (contractId (service q "q1")) [projection a title samePolicy] []
          need = if switch then readAll m (projection a usesTitle True) else readAll q (projection a usesTitle samePolicy)
          a1 = MkGeneration (Following (versionOf a0)) (contractId (service a "a1")) [] (need :: if alsoOld then [readAll q wide] else [])
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
          a0 = MkGeneration (Initial a) (contractId (service a "a0")) [] [Reads q wide]
          m0 = MkGeneration (Initial m) (contractId (service m "m0")) [wide] []
          q1 = MkGeneration (Following (versionOf q0)) (contractId (service q "q1")) [projection a title samePolicy] []
          need = if switch then Reads m (projection a usesTitle True) else Reads q (projection a usesTitle samePolicy)
          a1 = MkGeneration (Following (versionOf a0)) (contractId (service a "a1")) [] (need :: if alsoOld then [Reads q wide] else [])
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
          held = if keeps then [service a "a0"] else [] in
      case coordinate pg (MkInventory [q, a, m] []) [q0, a0, m0]
             [ request (committedOf pg (serve q (service q "q0") [])) q1 (serve q (service q "q1") [])
             , request (committedOf pg (serve a (service a "a0") [])) a1 (serve a (service a "a1") held)
             , request (committedOf pg (serve m (service m "m0") [])) m0 (serve m (service m "m0") []) ] of
        Right _ => True
        Left _ => False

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
-- One window per installation. Hold analytics at its second generation or advance it while any
-- subset of qti and metis advances. Its reader still needs qti's projection in every case.
windowChecks : (0 pg : Pg19Assumed) -> RootName -> RootName -> RootName -> UserName -> List (String, Bool)
windowChecks pg q a m who =
  let offered = offer a who wide
      q0 = MkGeneration (Initial q) (idOf "q0") [offered] []
      m0 = MkGeneration (Initial m) (idOf "m0") [] []
      a0 = MkGeneration (Initial a) (idOf "a0") [] [Reads q offered]
      a1 = MkGeneration (Following (versionOf a0)) (idOf "a1") [] a0.reads
      a2 = MkGeneration (Following (versionOf a1)) (idOf "a2") [] a1.reads
      window = keep "a1" ["a0"]
      retained = subsets ["a0", "a1"]
      start = committedOf pg (target a "a0")
      saved = \h, g, label, kept, valid =>
        let t = keep label kept
            stationary = \s => agrees valid [m] (coordinate pg (MkInventory [q, a, m] []) [q0, g, m0]
              [request (Installed s) g t, advanceRequest [] q q0 "q0" "q1", advanceRequest [m] m m0 "m0" "m1"]) in
        case draft pg h t noAuthorization of
          Done (Drafted _ _ _ s) => stationary s
          Done (Restamped s) => stationary s
          _ => False
      archived = [ ("replay initial with " ++ show held, saved Fresh a0 "a0" held (null held))
                 | held <- subsets ["stale"] ]
              ++ [ ("replay successor with " ++ show held, saved start a1 "a1" held (not (elem "stale" held)))
                 | held <- subsets ["a0", "stale"] ]
      first = [ ("fresh window " ++ show held,
                 agrees (null held) [a] (coordinate pg (MkInventory [] [a]) []
                   [request Fresh (MkGeneration (Initial a) (idOf "a2") [] []) (keep "a2" held)]))
              | held <- retained ] in
  case draft pg start window noAuthorization of
    Done (Restamped s) =>
      let moves = \changed, g, t => coordinate pg (MkInventory [q, a, m] []) [q0, a1, m0]
            [request (Installed s) g t, advanceRequest changed q q0 "q0" "q1", advanceRequest changed m m0 "m0" "m1"] in
      let crossed = nextOrdinal s in
      [ ("a crossing advances a1 without carrying a0 past the immediate predecessor",
          (snapshotGeneration crossed).ordinal == 2 &&
          (snapshotGeneration crossed).contract == idOf "a1" &&
          map contractId (snapshotAccepted crossed) == [idOf "a1"]) ] ++
      first ++ archived ++ concat [ ("unchanged window beside " ++ show (map userNameText changed),
                          agrees True changed (moves changed a1 window))
                        :: [ ("advance beside " ++ show (map userNameText changed) ++ " retaining " ++ show held,
                              agrees (not (elem "a0" held)) (a :: changed) (moves changed a2 (keep "a2" held)))
                           | held <- retained ]
                      | changed <- subsets [q, m] ]
    _ => [("the reader's second generation restamps its first", False)]
  where
    subsets : List t -> List (List t)
    subsets [] = [[]]
    subsets (x :: xs) = let rest = subsets xs in rest ++ map (x ::) rest

    keep : String -> List String -> Target Ev
    keep own kept = { retained := map serving kept } (target a own)

    advanceRequest : List RootName -> RootName -> Generation -> String -> String -> Request Ev
    advanceRequest changed r g prev next =
      let h = committedOf pg (target r prev) in
      if elem r changed
        then request h (MkGeneration (Following (versionOf g)) (idOf next) g.published g.reads) (target r next)
        else request h g (target r prev)

    agrees : Bool -> List RootName -> Either CoordinationError (Coordinated inv Ev) -> Bool
    agrees False _ (Left (RetainedReads r)) = r == a
    agrees True [] (Left NothingToApply) = True
    agrees True changed (Right c) = sort (map fst (folders c)) == sort changed
    agrees _ _ _ = False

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
export
checkCoordinated : IO ()
checkCoordinated = do
  pg <- assumePg19
  case (userName "qti", userName "analytics", userName "read", userName "metis", userName "analyst") of
    (IsUserName q, IsUserName a, IsUserName who, IsUserName m, IsUserName analyst) =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
      let all = checks pg q a who ++ overlapMatrix pg q a m analyst in
=======
      let all = checks pg q a who ++ overlapMatrix pg q a m analyst ++ windowChecks pg q a m analyst ++ besideChecks pg q ++ columnAddedChecks pg q ++ retireChecks pg q in
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
      let all = checks pg q a who ++ overlapMatrix pg q a m analyst ++ windowChecks pg q a m analyst ++ besideChecks pg q ++ columnAddedChecks pg q ++ retireChecks pg q in
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
      let all = checks pg q a who ++ overlapMatrix pg q a m analyst ++ windowChecks pg q a m analyst ++ besideChecks pg q ++ columnAddedChecks pg q ++ retireChecks pg q in
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
      let all = checks pg q a who ++ overlapMatrix pg q a m analyst ++ windowChecks pg q a m analyst ++ besideChecks pg q ++ columnAddedChecks pg q ++ retireChecks pg q in
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
      case filter (not . snd) all of
        [] => putStrLn ("grizzle-ddl: a coordinated migration is one transaction, partial plans refused (" ++ show (length all) ++ " checks)")
        fs => do traverse_ (\c => putStrLn ("FAILED: " ++ fst c)) fs; exitFailure
    _ => do putStrLn "FAILED: the test's names"; exitFailure
