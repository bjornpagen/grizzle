||| Migrate.Coordinated's checks: one database holding a publisher (qti) and a reader (analytics), each with its own
||| history, migrated as one coordinated transaction.
|||
||| - a fresh database (no committed generation, no old reader) drafts both, the publisher's folder first;
||| - the publisher narrowing the projection its reader requires, with the reader unchanged, is refused typed
|||   (Incompatible): the partial plan cannot be expressed;
||| - the same change with the reader's repair in the same request is drafted, both folders in one transaction;
||| - an inventory naming an installation no request carries is refused (TargetRootsDiffer);
||| - two installations reading each other cannot be ordered: ReadCycle.
module CoordinatedTest

import Data.List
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
import Grizzle.Migrate.Live
import Grizzle.Check.Published
import Grizzle.Check.Schema.Verdict
import Grizzle.Desc.Interface
import System

%default total

0 Ev : DeclPath -> List LockKey -> Type
Ev _ _ = ()

item : QualName
item = MkQualName (MkSchemaName "qti") "Item"

wide : Heading
wide = MkHeading item [MkAttribute "id" TyInt4, MkAttribute "label" TyText] Refl

narrow : Heading
narrow = MkHeading item [MkAttribute "id" TyInt4] Refl

-- The publisher offers `h` to the reader's principal; the reader requires `h`.
offer : RootName -> UserName -> Heading -> PublishedRelation
offer reader who h = Publish reader who (sha256Utf8 "visible") (MkRelRef item h (neSingleton (neSingleton 0)))

-- An installation's objects: its own schema, `extra` beside it when its schema grows.
target : RootName -> String -> Target Ev
target r contract =
  let cat = MkCatalogue [] [] in
  MkTarget r (sha256Utf8 contract) AdviceOff [] [DbSchema (spell (UserSchema r))] cat (coarsePlan cat)

grown : RootName -> String -> Target Ev
grown r contract =
  let t = target r contract in { objects $= (DbSchema (spell (InternalsSchema r)) ::) } t

request : Previous -> Generation -> Target Ev -> Request Ev
request p g t = MkRequest p g t noAuthorization

ok : Either CoordinationError (Coordinated inv rs Ev) -> Bool
ok (Right _) = True
ok _ = False

firstFolder : Either CoordinationError (Coordinated inv rs Ev) -> List RootName
firstFolder (Right c) = map fst (folders c)
firstFolder _ = []

incompatible : Either CoordinationError (Coordinated inv rs Ev) -> Bool
incompatible (Left (Installations (Incompatible _ _ _ _))) = True
incompatible _ = False

rootsDiffer : Either CoordinationError (Coordinated inv rs Ev) -> Bool
rootsDiffer (Left (Installations (TargetRootsDiffer _ _))) = True
rootsDiffer _ = False

cycle : Either CoordinationError (Coordinated inv rs Ev) -> Bool
cycle (Left (ReadCycle _)) = True
cycle _ = False

-- A coordinated migration with no live reader beyond the committed generations.
coord : (0 pg : Pg19Assumed) -> (inv : Inventory) -> Candidate -> List (Request Ev) -> Either CoordinationError (Coordinated inv [] Ev)
coord pg inv w rs = coordinate pg inv w rs []

liveRefused : Either CoordinationError (Coordinated inv rs Ev) -> Bool
liveRefused (Left (LiveReaders _)) = True
liveRefused _ = False

-- The snapshot a fresh installation of `t` commits.
committedOf : (0 pg : Pg19Assumed) -> Target Ev -> Previous
committedOf pg t = case draft pg FreshInstallation t noAuthorization of
  Done (Drafted _ _ s) => Installed s
  Done (Restamped s) => Installed s
  _ => FreshInstallation

checks : (0 pg : Pg19Assumed) -> RootName -> RootName -> UserName -> List (String, Bool)
checks pg q a who =
  let pub0 = MkGeneration (Initial q) (sha256Utf8 "qti-0") [offer a who wide] []
      read0 = MkGeneration (Initial a) (sha256Utf8 "analytics-0") [] [Reads q (offer a who wide)]
      fresh = \w => coord pg (MkInventory [] [q, a]) w
                [request FreshInstallation read0 (target a "analytics-0"), request FreshInstallation pub0 (target q "qti-0")]
      pub1 = MkGeneration (Following (versionOf pub0)) (sha256Utf8 "qti-1") [offer a who narrow] []
      read1 = MkGeneration (Following (versionOf read0)) (sha256Utf8 "analytics-1") [] [Reads q (offer a who narrow)]
      qPrev = committedOf pg (target q "qti-0")
      aPrev = committedOf pg (target a "analytics-0") in
  case (admit [], admit [pub0, read0]) of
    (Right emptyWorld, Right committed) =>
      [ ("a fresh database drafts both installations, the publisher first", firstFolder (fresh emptyWorld) == [q, a])
      , ("the publisher narrowing what its unchanged reader requires is refused (Incompatible)",
          incompatible (coord pg (MkInventory [q, a] []) committed
            [request qPrev pub1 (grown q "qti-1"), request aPrev read0 (target a "analytics-0")]))
      , ("with the reader's repair in the same request both are drafted in one transaction",
          ok (coord pg (MkInventory [q, a] []) committed
            [request qPrev pub1 (grown q "qti-1"), request aPrev read1 (grown a "analytics-1")]))
      , ("an inventory naming an installation no request carries is refused",
          rootsDiffer (coord pg (MkInventory [] [q, a]) emptyWorld [request FreshInstallation pub0 (target q "qti-0")]))
      , ("installations reading each other cannot be ordered",
          cycle (coord pg (MkInventory [] [q, a]) emptyWorld
            [ request FreshInstallation (MkGeneration (Initial q) (sha256Utf8 "q") [offer a who wide] [Reads a (offer q who wide)]) (target q "q")
            , request FreshInstallation (MkGeneration (Initial a) (sha256Utf8 "a") [offer q who wide] [Reads q (offer a who wide)]) (target a "a") ])) ]
    _ => [("the empty and the committed database admit", False)]

-- Analytics v1's bound query reads qti.Item (id, label), binding id: resolved by the checker against QTI's catalog.
v1Read : RootName -> RootName -> UserName -> Verdict ResolvedRead
v1Read q a who =
  resolveRead [] (targetCatalog q [offer a who wide])
    (MkOccurrence (MkDeclPath DeclQuery (MkQualName (MkSchemaName "analytics") "itemLabels")) a who q item
      (MkNonEmpty (MkAttribute "id" TyInt4) [MkAttribute "label" TyText]) ["id"])

-- Bjorn's overnight case: Analytics v2 (applied) dropped its read of qti.Item; Analytics v1 is still rollback-eligible.
-- QTI retiring the publication is refused while v1 can still be rolled back to (v1 counts as a live reader, by the
-- one rule, Migrate.Live); once v1 is fenced and drained (no longer listed) the retirement is drafted.
rollbackChecks : (0 pg : Pg19Assumed) -> RootName -> RootName -> UserName -> List (String, Bool)
rollbackChecks pg q a who = case v1Read q a who of
  Accepted r =>
    let qti0 = MkGeneration (Initial q) (sha256Utf8 "qti-0") [offer a who wide] []
        v1 = MkGeneration (Initial a) (sha256Utf8 "analytics-1") [] [readDependency r]
        v2 = MkGeneration (Following (versionOf v1)) (sha256Utf8 "analytics-2") [] []
        qti1 = MkGeneration (Following (versionOf qti0)) (sha256Utf8 "qti-1") [] []
        qPrev = committedOf pg (target q "qti-0")
        aPrev = committedOf pg (target a "analytics-2")
        retire = [request qPrev qti1 (grown q "qti-1"), request aPrev v2 (target a "analytics-2")]
        rollbackEligible = [MkLiveReader a (sha256Utf8 "analytics-1") [r]] in
    case admit [qti0, v2] of
      Right committed =>
        [ ("v1's read derives from the checker's resolution, never hand-declared", (readDependency r).publisher == q)
        , ("QTI retiring the publication Analytics v1 reads is refused while v1 is rollback-eligible",
            liveRefused (coordinate pg (MkInventory [q, a] []) committed retire rollbackEligible))
        , ("once v1 is fenced and drained, the retirement is drafted",
            ok (coordinate pg (MkInventory [q, a] []) committed retire [])) ]
      Left _ => [("QTI v0 and Analytics v2 admit", False)]
  Declined _ => [("Analytics v1's read resolves", False)]

export
checkCoordinated : IO ()
checkCoordinated = do
  pg <- assumePg19
  case (userName "qti", userName "analytics", userName "read") of
    (IsUserName q, IsUserName a, IsUserName who) =>
      let all = checks pg q a who ++ rollbackChecks pg q a who in
      case filter (not . snd) all of
        [] => putStrLn ("grizzle-ddl: a coordinated migration is one transaction, partial plans refused (" ++ show (length all) ++ " checks)")
        fs => do traverse_ (\c => putStrLn ("FAILED: " ++ fst c)) fs; exitFailure
    _ => do putStrLn "FAILED: the test's names"; exitFailure
