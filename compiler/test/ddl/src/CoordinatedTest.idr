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
import Data.List1
import Grizzle.Check.Codebook
import Grizzle.Base.Prelude
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.TypeSpelling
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
import DraftBeside
import Grizzle.Migrate.Auth
import Grizzle.Migrate.Installation
import Grizzle.Migrate.Draft
import Grizzle.Ddl.Law
import Grizzle.Migrate.Coordinated
import System
import TestDesc
import Grizzle.Ddl.Key

%default total

0 Ev : Evidence
Ev = NoBodies

item : QualName
item = MkQualName (MkSchemaName "qti") (userNameLit "Item")

-- A published column: its name, its spelling and its type definition's pin.
col : (n : String) -> {auto 0 named : IsIdent (identName n)} -> TypeSpelling -> PublishedColumn
col n t with (identName n)
  col n t | IsIdentName i = MkPublishedColumn (Authored i) t (sha256Utf8 n)
  col n t | NotIdentName _ = void named

wide : List PublishedColumn
wide = [col "id" SpellInt4, col "label" SpellText]

narrow : List PublishedColumn
narrow = [col "id" SpellInt4]

-- The publisher offers `h` to the reader's principal; the reader requires `h`.
offer : RootName -> IdentName -> List PublishedColumn -> PublishedRelation
offer reader who h = Publish reader who (sha256Utf8 "visible") (MkPublishedRef item h (neSingleton (neSingleton 0)))

-- The installation contract a test generation serves: one login's member, named.
serving : String -> InstallationContract
serving contract = singleContract (MkMember (testLogin "l__test__app") (sha256Utf8 contract))

-- Its id, as a generation states it.
idOf : String -> Digest
idOf = contractId . serving

-- An installation's objects: its own schema, `extra` beside it when its schema grows.
target : RobustPlan (MkCatalogue [] []) -> Committed -> RootName -> String -> Target Ev
target rp cm r contract =
  MkTarget r testDesc testDesc AdviceOff (serving contract) [] [DbSchema (spell (UserSchema r))] (MkCatalogue [] []) rp cm emptyCodebook [] [] []

grown : RobustPlan (MkCatalogue [] []) -> Committed -> RootName -> String -> Target Ev
grown rp cm r contract =
  let t = target rp cm r contract in { objects $= (DbSchema (spell (InternalsSchema r)) ::) } t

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
  Done (Drafted _ _ s) => Installed s
  Done (Restamped s) => Installed s
  _ => Fresh

checks : (0 pg : Pg19Assumed) -> RobustPlan (MkCatalogue [] []) -> Committed -> RootName -> RootName -> IdentName -> List (String, Bool)
checks pg rp cm q a who =
  let tOf = target rp cm
      gOf = grown rp cm
      pub0 = MkGeneration (Initial q) (idOf "qti-0") [offer a who wide] []
      read0 = MkGeneration (Initial a) (idOf "analytics-0") [] [Reads q (wholeRead (offer a who wide))]
      fresh = \w => coordinate pg (MkInventory [] [q, a]) w
                [request Fresh read0 (tOf a "analytics-0"), request Fresh pub0 (tOf q "qti-0")]
      pub1 = MkGeneration (Following (versionOf pub0)) (idOf "qti-1") [offer a who narrow] []
      read1 = MkGeneration (Following (versionOf read0)) (idOf "analytics-1") [] [Reads q (wholeRead (offer a who narrow))]
      qPrev = committedOf pg (tOf q "qti-0")
      aPrev = committedOf pg (tOf a "analytics-0")
      alone = MkGeneration (Initial q) (idOf "qti-0") [] []
      restamp = MkGeneration (Following (versionOf alone)) (idOf "qti-1") [] []
      emptyWorld = the (List Generation) []
      committed = [pub0, read0]
      qOnly = [alone]
      advanced = case qPrev of
        Installed s => case draft pg (Installed s) (tOf q "qti-1") noAuthorization of
          Done (Restamped s1) => Installed s1
          _ => Fresh
        Fresh => Fresh in
      [ ("a fresh database drafts both installations, the publisher first", firstFolder (fresh emptyWorld) == [q, a])
      , ("the publisher narrowing what its unchanged reader requires is refused (Incompatible)",
          incompatible (coordinate pg (MkInventory [q, a] []) committed
            [request qPrev pub1 (gOf q "qti-1"), request aPrev read0 (tOf a "analytics-0")]))
      , ("with the reader's repair in the same request both are drafted in one transaction",
          ok (coordinate pg (MkInventory [q, a] []) committed
            [request qPrev pub1 (gOf q "qti-1"), request aPrev read1 (gOf a "analytics-1")]))
      , ("an inventory naming an installation no request carries is refused",
          rootsDiffer (coordinate pg (MkInventory [] [q, a]) emptyWorld [request Fresh pub0 (tOf q "qti-0")]))
      , ("a generation stating another contract than its target serves is refused",
          mismatched (coordinate pg (MkInventory [] [q]) emptyWorld
            [request Fresh (MkGeneration (Initial q) (idOf "qti-1") [] []) (tOf q "qti-0")]))
      , ("a committed snapshot that is not the generation's predecessor is refused",
          wrongPredecessor (coordinate pg (MkInventory [q] []) qOnly
            [request (committedOf pg (tOf q "other-0")) restamp (tOf q "qti-1")]))
      , ("a committed snapshot already at the advancing generation is refused: it is not the committed candidate's",
          wrongPredecessor (coordinate pg (MkInventory [q] []) qOnly [request advanced restamp (tOf q "qti-1")]))
      , ("a fresh installation's request for a root the database holds is refused",
          wrongPredecessor (coordinate pg (MkInventory [q] []) qOnly [request Fresh alone (tOf q "qti-0")]))
      , ("a zero-DDL restamp to another contract publishes its generation in one folder of no file",
          fileCounts (coordinate pg (MkInventory [q] []) qOnly [request qPrev restamp (tOf q "qti-1")]) == [(q, 0)])
      , ("installations reading each other cannot be ordered",
          cycle (coordinate pg (MkInventory [] [q, a]) emptyWorld
            [ request Fresh (MkGeneration (Initial q) (idOf "q") [offer a who wide] [Reads a (wholeRead (offer q who wide))]) (tOf q "q")
            , request Fresh (MkGeneration (Initial a) (idOf "a") [offer q who wide] [Reads q (wholeRead (offer a who wide))]) (tOf a "a") ])) ]

-- 64-case overlap matrix (v4 read identity + skew window): qti publishes ItemRevision to analytics' analyst,
-- analytics v0 reads it whole (revision, title), metis publishes the same; every combination of analytics keeping its
-- immediate predecessor in its skew window (t.retained = [a0], whose committed barrier and source views stay installed
-- via Pipeline.keptOf as proved in test/pg/cli/bundle-skew.test.ts), qti still offering title, qti's definition digest
-- unchanged (samePolicy: omitted from v4 PublishedRead), analytics' new read using title, its old read also declared,
-- and its new read switched to metis. The oracle: the next world must check (current); when it does not, the refusal
-- is Incompatible. 44 accepted, 20 refused.
overlapMatrix : (0 pg : Pg19Assumed) -> RobustPlan (MkCatalogue [] []) -> Committed -> RootName -> RootName -> RootName -> IdentName -> List (String, Bool)
overlapMatrix pg rp cm q a m who =
  let verdicts = [ (keeps, title, samePolicy, usesTitle, alsoOld, switch)
                 | keeps <- bools, title <- bools, samePolicy <- bools, usesTitle <- bools, alsoOld <- bools, switch <- bools ]
      results = map (\c => (c, verdict c, expectedOf c)) verdicts in
  map (\(c, got, want) => ("overlap " ++ bitsOf c, agrees want got)) results
    ++ [("the overlap matrix accepts 44 of 64", length (filter (\(_, got, _) => ok got) results) == 44)]
  where
    bools : List Bool
    bools = [False, True]

    bit : Bool -> String
    bit b = if b then "1" else "0"

    bitsOf : (Bool, Bool, Bool, Bool, Bool, Bool) -> String
    bitsOf (k, t, s, u, o, w) = concatMap bit [k, t, s, u, o, w]

    revision : QualName
    revision = MkQualName (MkSchemaName "questions") (userNameLit "ItemRevision")

    projection : RootName -> Bool -> Bool -> PublishedRelation
    projection r withTitle policy =
      Publish r who (sha256Utf8 (show policy))
        (MkPublishedRef revision (if withTitle then [col "revision" SpellInt4, col "title" SpellText] else [col "revision" SpellInt4])
          (neSingleton (neSingleton 0)))

    service : RootName -> String -> InstallationContract
    service r label = singleContract (MkMember (catalogName (spell (LoginRole r who))) (sha256Utf8 label))

    serve : RootName -> InstallationContract -> List InstallationContract -> Target Ev
    serve r c held = MkTarget r testDesc testDesc AdviceOff c held [DbSchema (spell (UserSchema r))] (MkCatalogue [] []) rp cm emptyCodebook [] [] []

    expectedOf : (Bool, Bool, Bool, Bool, Bool, Bool) -> Bool
    expectedOf (_, title, _, usesTitle, alsoOld, switch) =
      (switch || title || not usesTitle) && (not alsoOld || title)

    agrees : Bool -> Either CoordinationError (Coordinated inv Ev) -> Bool
    agrees True (Right _) = True
    agrees False (Left (Installations (Incompatible _ _ _ _))) = True
    agrees _ _ = False

    verdict : (Bool, Bool, Bool, Bool, Bool, Bool) -> Either CoordinationError (Coordinated (MkInventory [q, a, m] []) Ev)
    verdict (keeps, title, samePolicy, usesTitle, alsoOld, switch) =
      let wide = projection a True True
          q0 = MkGeneration (Initial q) (contractId (service q "q0")) [wide] []
          a0 = MkGeneration (Initial a) (contractId (service a "a0")) [] [Reads q (wholeRead wide)]
          m0 = MkGeneration (Initial m) (contractId (service m "m0")) [wide] []
          q1 = MkGeneration (Following (versionOf q0)) (contractId (service q "q1")) [projection a title samePolicy] []
          need = if switch then Reads m (wholeRead (projection a usesTitle True)) else Reads q (wholeRead (projection a usesTitle samePolicy))
          a1 = MkGeneration (Following (versionOf a0)) (contractId (service a "a1")) [] (need :: if alsoOld then [Reads q (wholeRead wide)] else [])
          held = if keeps then [service a "a0"] else [] in
      coordinate pg (MkInventory [q, a, m] []) [q0, a0, m0]
        [ request (committedOf pg (serve q (service q "q0") [])) q1 (serve q (service q "q1") [])
        , request (committedOf pg (serve a (service a "a0") [])) a1 (serve a (service a "a1") held)
        , request (committedOf pg (serve m (service m "m0") [])) m0 (serve m (service m "m0") []) ]

-- Unretained surviving login member (32 cases): analytics has two logins (analyst and auditor), advances without
-- retaining its predecessor contract (t.retained = [], so Pipeline.keptOf keeps no committed crossing view/grant),
-- changes auditor's contract ("u0" -> "u1") while analyst keeps its committed binding ("a0"). Migrate.Coordinated's
-- `readers` must require every committed read to stand in the next generation's reads under v4 read identity (omitting
-- the publisher's definition digest): 10 accepted, 12 refused RetainedReads, 10 refused Incompatible.
survivingMemberMatrix : (0 pg : Pg19Assumed) -> RobustPlan (MkCatalogue [] []) -> Committed -> RootName -> RootName -> RootName -> IdentName -> IdentName -> List (String, Bool)
survivingMemberMatrix pg rp cm q a m who other =
  case (pairContract "a0" "u0", pairContract "a0" "u1") of
    (ContractIs c0, ContractIs c1) =>
      let verdicts = [ (title, samePolicy, usesTitle, alsoOld, switch)
                     | title <- bools, samePolicy <- bools, usesTitle <- bools, alsoOld <- bools, switch <- bools ]
          results = map (\c => (c, verdict c0 c1 c, expectedOf c)) verdicts in
      map (\(c, got, want) => ("surviving " ++ bitsOf c, agrees want got)) results
        ++ [ ("the surviving-member matrix accepts 10 of 32", length (filter (\(_, got, _) => ok got) results) == 10)
           , ("the surviving-member matrix refuses 12 of 32 as RetainedReads", length (filter (\(_, got, _) => isRetained got) results) == 12) ]
    _ => [("two distinct login names build a pair contract", False)]
  where
    bools : List Bool
    bools = [False, True]

    bit : Bool -> String
    bit b = if b then "1" else "0"

    bitsOf : (Bool, Bool, Bool, Bool, Bool) -> String
    bitsOf (t, s, u, o, w) = concatMap bit [t, s, u, o, w]

    revision : QualName
    revision = MkQualName (MkSchemaName "questions") (userNameLit "ItemRevision")

    projection : RootName -> Bool -> Bool -> PublishedRelation
    projection r withTitle policy =
      Publish r who (sha256Utf8 (show policy))
        (MkPublishedRef revision (if withTitle then [col "revision" SpellInt4, col "title" SpellText] else [col "revision" SpellInt4])
          (neSingleton (neSingleton 0)))

    service : RootName -> String -> InstallationContract
    service r label = singleContract (MkMember (catalogName (spell (LoginRole r who))) (sha256Utf8 label))

    pairContract : String -> String -> ContractBuild
    pairContract l1 l2 =
      mkContract (MkMember (catalogName (spell (LoginRole a who))) (sha256Utf8 l1)
                  ::: [MkMember (catalogName (spell (LoginRole a other))) (sha256Utf8 l2)])

    serve : RootName -> InstallationContract -> Target Ev
    serve r c = MkTarget r testDesc testDesc AdviceOff c [] [DbSchema (spell (UserSchema r))] (MkCatalogue [] []) rp cm emptyCodebook [] [] []

    expectedOf : (Bool, Bool, Bool, Bool, Bool) -> (Bool, Bool)
    expectedOf (title, _, usesTitle, alsoOld, switch) =
      let current = (switch || title || not usesTitle) && (not alsoOld || title)
          covers = alsoOld || (not switch && usesTitle) in
      (current, covers)

    isRetained : Either CoordinationError (Coordinated inv Ev) -> Bool
    isRetained (Left (RetainedReads r)) = r == a
    isRetained _ = False

    agrees : (Bool, Bool) -> Either CoordinationError (Coordinated inv Ev) -> Bool
    agrees (False, _) (Left (Installations (Incompatible _ _ _ _))) = True
    agrees (True, False) (Left (RetainedReads r)) = r == a
    agrees (True, True) (Right _) = True
    agrees _ _ = False

    verdict : InstallationContract -> InstallationContract -> (Bool, Bool, Bool, Bool, Bool)
           -> Either CoordinationError (Coordinated (MkInventory [q, a, m] []) Ev)
    verdict c0 c1 (title, samePolicy, usesTitle, alsoOld, switch) =
      let wide = projection a True True
          q0 = MkGeneration (Initial q) (contractId (service q "q0")) [wide] []
          a0 = MkGeneration (Initial a) (contractId c0) [] [Reads q (wholeRead wide)]
          m0 = MkGeneration (Initial m) (contractId (service m "m0")) [wide] []
          q1 = MkGeneration (Following (versionOf q0)) (contractId (service q "q1")) [projection a title samePolicy] []
          need = if switch then Reads m (wholeRead (projection a usesTitle True)) else Reads q (wholeRead (projection a usesTitle samePolicy))
          a1 = MkGeneration (Following (versionOf a0)) (contractId c1) [] (need :: if alsoOld then [Reads q (wholeRead wide)] else []) in
      coordinate pg (MkInventory [q, a, m] []) [q0, a0, m0]
        [ request (committedOf pg (serve q (service q "q0"))) q1 (serve q (service q "q1"))
        , request (committedOf pg (serve a c0)) a1 (serve a c1)
        , request (committedOf pg (serve m (service m "m0"))) m0 (serve m (service m "m0")) ]

-- One window per installation. Hold analytics at its second generation or advance it while any
-- subset of qti and metis advances. Its reader still needs qti's projection in every case.
windowChecks : (0 pg : Pg19Assumed) -> RobustPlan (MkCatalogue [] []) -> Committed -> RootName -> RootName -> RootName -> IdentName -> List (String, Bool)
windowChecks pg rp cm q a m who =
  let offered = offer a who wide
      q0 = MkGeneration (Initial q) (idOf "q0") [offered] []
      m0 = MkGeneration (Initial m) (idOf "m0") [] []
      a0 = MkGeneration (Initial a) (idOf "a0") [] [Reads q (wholeRead offered)]
      a1 = MkGeneration (Following (versionOf a0)) (idOf "a1") [] a0.reads
      a2 = MkGeneration (Following (versionOf a1)) (idOf "a2") [] a1.reads
      window = keep "a1" ["a0"]
      retained = subsets ["a0", "a1"]
      start = committedOf pg (target rp cm a "a0")
      saved = \h, g, label, kept, valid =>
        let t = keep label kept
            stationary = \s => agrees valid [m] (coordinate pg (MkInventory [q, a, m] []) [q0, g, m0]
              [request (Installed s) g t, advanceRequest [] q q0 "q0" "q1", advanceRequest [m] m m0 "m0" "m1"]) in
        case draft pg h t noAuthorization of
          Done (Drafted _ _ s) => stationary s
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
      first ++ archived ++ concat [ ("unchanged window beside " ++ show (map identNameText changed),
                          agrees True changed (moves changed a1 window))
                        :: [ ("advance beside " ++ show (map identNameText changed) ++ " retaining " ++ show held,
                              agrees (null held || elem "a1" held) (a :: changed) (moves changed a2 (keep "a2" held)))
                           | held <- retained ]
                      | changed <- subsets [q, m] ]
    _ => [("the reader's second generation restamps its first", False)]
  where
    subsets : List t -> List (List t)
    subsets [] = [[]]
    subsets (x :: xs) = let rest = subsets xs in rest ++ map (x ::) rest

    keep : String -> List String -> Target Ev
    keep own kept = { retained := map serving kept } (target rp cm a own)

    advanceRequest : List RootName -> RootName -> Generation -> String -> String -> Request Ev
    advanceRequest changed r g prev next =
      let h = committedOf pg (target rp cm r prev) in
      if elem r changed
        then request h (MkGeneration (Following (versionOf g)) (idOf next) g.published g.reads) (target rp cm r next)
        else request h g (target rp cm r prev)

    agrees : Bool -> List RootName -> Either CoordinationError (Coordinated inv Ev) -> Bool
    agrees False _ (Left (RetainedReads r)) = r == a
    agrees True [] (Left (NothingToApply vs)) =
      sort (map fst vs) == sort [q, a, m] && all (\(_, v) => case v of { VerdictBeside _ => True; _ => False }) vs
    agrees True changed (Right c) =
      sort (map fst (folders c)) == sort changed
        && all (\(_, v) => case v of { VerdictRetiring _ _ => False; _ => True }) (partVerdicts (coordinatedParts c))
    agrees _ _ _ = False

export
checkCoordinated : IO ()
checkCoordinated = do
  pg <- assumePg19
  case (plannedOf (MkCatalogue [] []), committedOwn (MkCatalogue [] [])) of
    (Done rp, Done cm) =>
      case (identName "qti", identName "analytics", identName "read", identName "metis", identName "analyst") of
        (IsIdentName q, IsIdentName a, IsIdentName who, IsIdentName m, IsIdentName analyst) =>
          case identName "auditor" of
            IsIdentName auditor =>
              let all = checks pg rp cm q a who ++ overlapMatrix pg rp cm q a m analyst ++ survivingMemberMatrix pg rp cm q a m analyst auditor ++ windowChecks pg rp cm q a m analyst ++ besideChecks pg q ++ columnAddedChecks pg q ++ retireChecks pg q in
              case filter (not . snd) all of
                [] => putStrLn ("grizzle-ddl: a coordinated migration is one transaction, partial plans refused (" ++ show (length all) ++ " checks)")
                fs => do traverse_ (\c => putStrLn ("FAILED: " ++ fst c)) fs; exitFailure
            NotIdentName _ => do putStrLn "FAILED: the test's names"; exitFailure
        _ => do putStrLn "FAILED: the test's names"; exitFailure
    _ => do putStrLn "FAILED: empty catalogue lock plan"; exitFailure
