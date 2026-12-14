||| Migrate.Coordinated's checks: one database holding a publisher (qti) and a reader (analytics), each with its own
||| history, migrated as one coordinated transaction.
|||
||| - a fresh database (no committed generation, no old reader) drafts both, the publisher's folder first;
||| - the publisher narrowing the projection its reader requires, with the reader unchanged, is refused typed
|||   (Incompatible): the partial plan cannot be expressed;
||| - the same change with the reader's repair in the same request is drafted, both folders in one transaction;
||| - an inventory naming an installation no request carries is refused (TargetRootsDiffer);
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
import TestDesc
import Grizzle.Ddl.Key
import DraftBeside

%default total

0 Ev : DeclPath -> List LockKey -> Type
Ev _ _ = ()

item : QualName
item = MkQualName (MkSchemaName "qti") "Item"

wide : Heading
wide = MkHeading [MkAttribute (userNameLit "id") TyInt4, MkAttribute (userNameLit "label") TyText] Refl

narrow : Heading
narrow = MkHeading [MkAttribute (userNameLit "id") TyInt4] Refl

-- The publisher offers `h` to the reader's principal; the reader requires `h`.
offer : RootName -> UserName -> Heading -> PublishedRelation
offer reader who h = Publish reader who (sha256Utf8 "visible") (MkRelRef item h (neSingleton (neSingleton 0)))

-- The installation contract a test generation serves: one login's member, named.
serving : String -> InstallationContract
serving contract = singleContract (MkMember (testLogin "l__test__app") (sha256Utf8 contract))

-- Its id, as a generation states it.
idOf : String -> Digest
idOf = contractId . serving

-- An installation's objects: its own schema, `extra` beside it when its schema grows.
target : RootName -> String -> Target Ev
target r contract =
  let cat = MkCatalogue [] [] in
  MkTarget r testDesc AdviceOff (serving contract) [] [DbSchema (spell (UserSchema r))] cat (plannedOf cat) (committedOwn cat) emptyCodebook

grown : RootName -> String -> Target Ev
grown r contract =
  let t = target r contract in { objects $= (DbSchema (spell (InternalsSchema r)) ::) } t

request : History Snapshot -> Generation -> Target Ev -> Request Ev
request p g t = MkRequest p g t noAuthorization

ok : Either CoordinationError (Coordinated inv Ev) -> Bool
ok (Right _) = True
ok _ = False

firstFolder : Either CoordinationError (Coordinated inv Ev) -> List RootName
firstFolder (Right c) = map fst (folders c)
firstFolder _ = []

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

checks : (0 pg : Pg19Assumed) -> RootName -> RootName -> UserName -> List (String, Bool)
checks pg q a who =
  let pub0 = MkGeneration (Initial q) (idOf "qti-0") [offer a who wide] []
      read0 = MkGeneration (Initial a) (idOf "analytics-0") [] [Reads q (offer a who wide)]
      fresh = \w => coordinate pg (MkInventory [] [q, a]) w
                [request Fresh read0 (target a "analytics-0"), request Fresh pub0 (target q "qti-0")]
      pub1 = MkGeneration (Following (versionOf pub0)) (idOf "qti-1") [offer a who narrow] []
      read1 = MkGeneration (Following (versionOf read0)) (idOf "analytics-1") [] [Reads q (offer a who narrow)]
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
          _ => Fresh
        Fresh => Fresh in
      [ ("a fresh database drafts both installations, the publisher first", firstFolder (fresh emptyWorld) == [q, a])
      , ("the publisher narrowing what its unchanged reader requires is refused (Incompatible)",
          incompatible (coordinate pg (MkInventory [q, a] []) committed
            [request qPrev pub1 (grown q "qti-1"), request aPrev read0 (target a "analytics-0")]))
      , ("with the reader's repair in the same request both are drafted in one transaction",
          ok (coordinate pg (MkInventory [q, a] []) committed
            [request qPrev pub1 (grown q "qti-1"), request aPrev read1 (grown a "analytics-1")]))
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
      , ("a zero-DDL restamp to another contract publishes its generation in one folder of no file",
          fileCounts (coordinate pg (MkInventory [q] []) qOnly [request qPrev restamp (target q "qti-1")]) == [(q, 0)])
      , ("installations reading each other cannot be ordered",
          cycle (coordinate pg (MkInventory [] [q, a]) emptyWorld
            [ request Fresh (MkGeneration (Initial q) (idOf "q") [offer a who wide] [Reads a (offer q who wide)]) (target q "q")
            , request Fresh (MkGeneration (Initial a) (idOf "a") [offer q who wide] [Reads q (offer a who wide)]) (target a "a") ])) ]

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
        (MkRelRef revision (if withTitle then MkHeading [MkAttribute (userNameLit "revision") TyInt4, MkAttribute (userNameLit "title") TyText] Refl
                                         else MkHeading [MkAttribute (userNameLit "revision") TyInt4] Refl) (neSingleton (neSingleton 0)))

    service : RootName -> String -> InstallationContract
    service r label = singleContract (MkMember (catalogName (spell (LoginRole r who))) (sha256Utf8 label))

    serve : RootName -> InstallationContract -> List InstallationContract -> Target Ev
    serve r c held = let cat = MkCatalogue [] [] in MkTarget r testDesc AdviceOff c held [DbSchema (spell (UserSchema r))] cat (plannedOf cat) (committedOwn cat) emptyCodebook

    expectedOf : (Bool, Bool, Bool, Bool, Bool, Bool) -> Bool
    expectedOf (keeps, title, samePolicy, usesTitle, alsoOld, switch) =
      let current = (switch || title || not usesTitle) && (not alsoOld || (title && samePolicy))
          covers = alsoOld || (not switch && usesTitle && samePolicy) in
      current && (not keeps || covers)

    verdict : (Bool, Bool, Bool, Bool, Bool, Bool) -> Bool
    verdict (keeps, title, samePolicy, usesTitle, alsoOld, switch) =
      let wide = projection a True True
          q0 = MkGeneration (Initial q) (contractId (service q "q0")) [wide] []
          a0 = MkGeneration (Initial a) (contractId (service a "a0")) [] [Reads q wide]
          m0 = MkGeneration (Initial m) (contractId (service m "m0")) [wide] []
          q1 = MkGeneration (Following (versionOf q0)) (contractId (service q "q1")) [projection a title samePolicy] []
          need = if switch then Reads m (projection a usesTitle True) else Reads q (projection a usesTitle samePolicy)
          a1 = MkGeneration (Following (versionOf a0)) (contractId (service a "a1")) [] (need :: if alsoOld then [Reads q wide] else [])
          held = if keeps then [service a "a0"] else [] in
      case coordinate pg (MkInventory [q, a, m] []) [q0, a0, m0]
             [ request (committedOf pg (serve q (service q "q0") [])) q1 (serve q (service q "q1") [])
             , request (committedOf pg (serve a (service a "a0") [])) a1 (serve a (service a "a1") held)
             , request (committedOf pg (serve m (service m "m0") [])) m0 (serve m (service m "m0") []) ] of
        Right _ => True
        Left _ => False

export
checkCoordinated : IO ()
checkCoordinated = do
  pg <- assumePg19
  case (userName "qti", userName "analytics", userName "read", userName "metis", userName "analyst") of
    (IsUserName q, IsUserName a, IsUserName who, IsUserName m, IsUserName analyst) =>
      let all = checks pg q a who ++ overlapMatrix pg q a m analyst ++ besideChecks pg q ++ columnAddedChecks pg q in
      case filter (not . snd) all of
        [] => putStrLn ("grizzle-ddl: a coordinated migration is one transaction, partial plans refused (" ++ show (length all) ++ " checks)")
        fs => do traverse_ (\c => putStrLn ("FAILED: " ++ fst c)) fs; exitFailure
    _ => do putStrLn "FAILED: the test's names"; exitFailure
