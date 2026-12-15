<<<<<<< c56c38fd0918068aa16c7c9ffa241681a99f29b6
||| Migrate.Draft's RunsBeside: a draft that writes (a restamp or a folder) over an installed generation exists only with
||| Analysis.Robust.checkAcross's RunsTogether for the committed generation's plan against the target's, so no
||| migration activates write functions that cannot serve beside the committed ones.
module DraftBeside

import Data.String
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.TypeSpelling
import Grizzle.Name
import Grizzle.PgAxiom
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Json
import Grizzle.Encoding.Sha256
import Grizzle.Ddl.Object
=======
||| A test target's proved lock plan, and the negative of Migrate.Draft's RunsBeside: a draft that writes (a restamp or a
||| folder) over an installed generation exists only with Analysis.Robust.checkAcross's RunsTogether for the committed
||| catalogue and lock plan against the target's, so no migration activates write functions that cannot serve beside
||| the committed ones.
module DraftBeside

import Grizzle.Base.Prelude
import Grizzle.Refusal
>>>>>>> 3196ccaeff006b7a4a6244e0e5e61b8f45c34511
import Grizzle.Ddl.Snapshot
import Grizzle.Sql.PlPgSql
import Grizzle.Analysis.Catalogue
import Grizzle.Analysis.Robust
<<<<<<< c56c38fd0918068aa16c7c9ffa241681a99f29b6
import Grizzle.Check.Codebook
import Grizzle.Migrate.Draft
import Grizzle.Migrate.Sequence
import Grizzle.Base.Collections
import Grizzle.Ddl.Key
import Grizzle.Ddl.Codec
import Grizzle.Ddl.Alter
import Grizzle.Migrate.Auth
import TestDesc

%default total

||| The same program with the check: a restamp over an installed generation, admitted by its RunsBeside proof.
checked : {0 ev : Evidence} -> (s : Snapshot) -> (t : Target ev) -> (0 ok : RunsBeside (Installed s) t)
       -> (0 settled : OrdLaws ObjKey Prelude.compare -> Ordered {ev} (storedCatalog (snapshotObjects s)) [] (storedCatalog (nextObjects (Installed s) t)))
       -> Snapshot -> Draft (Installed s) t
checked s t ok settled next = Restamped {admitted = ServesBeside ok} {settled} next

-- bug B19 (control checked): a migration activated its new write functions beside the committed generation's with no cross-generation lock check (checkAcross had no production caller; R6d, 2026-12-14)
failing "admitted"
  unchecked : {0 ev : Evidence} -> (s : Snapshot) -> (t : Target ev)
           -> (0 settled : OrdLaws ObjKey Prelude.compare -> Ordered {ev} (storedCatalog (snapshotObjects s)) [] (storedCatalog (nextObjects (Installed s) t)))
           -> Snapshot -> Draft (Installed s) t
  unchecked s t settled next = Restamped {settled} next

sch : SchemaName
sch = MkSchemaName "t"

-- The one attribute of this name (an author's name; a text that is none names every attribute).
named : String -> Attrs
named s = case userName s of
  IsUserName u => attrs [Authored u]
  NotUserName _ _ => allAttrs

-- An update of relation `r` setting attribute `a`, binding lock group g at its key parameter.
upd : String -> String -> Access
upd r a = MkAccess (MkRelRef (MkQualName sch r)) (KeyUpd OneRow NonKeyColumns (named a) (named a))
            [MkGroupBinding (Declared (MkQualName sch "g")) (MkGroupKey (MkNonEmpty SpellInt8 []) (KeyParam "k" :& KNil))] ProgramAccess

writer : String -> (String, String) -> (String, String) -> ProgramFacts
writer n (a, x) (b, y) = MkProgramFacts (MkDeclPath DeclUpdateProgram (MkQualName sch n))
  (WriteBody (MkNonEmpty (MkStratumBody [] (MkNonEmpty (MkStatement (MkNonEmpty (upd a x) [])) [MkStatement (MkNonEmpty (upd b y) [])])) []) [])

||| The installed generation updates r1 then r2 in f and r2 then r1 in g, so its plan serializes them by group g.
oldGeneration : Catalogue
oldGeneration = MkCatalogue [writer "f" ("r1", "x") ("r2", "x"), writer "g" ("r2", "x") ("r1", "x")] []

||| The new one keeps only g, which alone needs no lock: beside the installed f it deadlocks.
newGeneration : Catalogue
newGeneration = MkCatalogue [writer "g" ("r2", "x") ("r1", "x")] []

||| The installed generation's programs again over relations that gained a column before the one they set, so each
||| sets the same column, now at the next ordinal: by name, the same column.
widened : Catalogue
widened = MkCatalogue [writer "f" ("r1", "x") ("r2", "x"), writer "g" ("r2", "x") ("r1", "x")] []

0 Ev : Evidence
Ev = NoBodies

<<<<<<< 3a9087705ea7456f2b442f3f7404585d1f9a66d4
-- A contract of the one login, its member the digest of `m`.
contractOf : String -> InstallationContract
contractOf m = singleContract (MkMember (testLogin "l__test__app") (sha256Utf8 m))

-- The target serving contract `k`, its predecessor `kept` (Compile.Pipeline.predecessorOf: the committed contract when
-- it serves another one).
targetUnder : RootName -> InstallationContract -> List InstallationContract -> Catalogue -> Committed -> Target Ev
targetUnder r k kept cat c =
  MkTarget r testDesc AdviceOff k kept [DbSchema (spell (UserSchema r))] cat (plannedOf cat) c emptyCodebook

targetOf : RootName -> Catalogue -> Committed -> Target Ev
targetOf r = targetUnder r (contractOf "beside") []
=======
targetOf : RootName -> Catalogue -> Target Ev
targetOf r cat =
  MkTarget r testDesc AdviceOff (singleContract (MkMember (testLogin "l__test__app") (sha256Utf8 "beside"))) []
    [DbSchema (spell (UserSchema r))] cat (plannedOf cat) emptyCodebook

-- A target serving the contract `tag`, holding its schema and `extra` more schemas, its window the one the pipeline
-- gives it after `prior` (Migrate.Draft.windowOf).
served : RootName -> History Snapshot -> String -> List String -> Target Ev
served r prior tag extra =
  let own = singleContract (MkMember (testLogin "l__test__app") (sha256Utf8 tag))
      cat = MkCatalogue [] []
      schemas = DbSchema (spell (UserSchema r)) :: map (\e => DbSchema (spell (UserSchema (author e)))) extra in
  MkTarget r testDesc AdviceOff own (windowOf prior own) schemas cat (plannedOf cat) emptyCodebook
  where
    author : String -> RootName
    author e = case userName e of { IsUserName u => u; NotUserName _ _ => r }

-- The contracts a draft's written snapshot accepts, by the tag their one member was made from.
acceptsTags : Outcome (Draft p t) -> List String -> Bool
acceptsTags (Done (Drafted _ _ _ s)) tags = sort (map contractId (snapshotAccepted s)) == sort (map (\t => contractId (singleContract (MkMember (testLogin "l__test__app") (sha256Utf8 t)))) tags)
acceptsTags (Done (Restamped s)) tags = sort (map contractId (snapshotAccepted s)) == sort (map (\t => contractId (singleContract (MkMember (testLogin "l__test__app") (sha256Utf8 t)))) tags)
acceptsTags _ _ = False

-- The snapshot a draft writes, as the next one's history.
writtenOf : Outcome (Draft p t) -> History Snapshot
writtenOf (Done (Drafted _ _ _ s)) = Installed s
writtenOf (Done (Restamped s)) = Installed s
writtenOf _ = Fresh

||| The two-generation window (MG2): a generation serving another contract keeps exactly its predecessor's accepted
||| beside its own; a data-only generation (the same contract, other objects) retires the predecessor's predecessor
||| (A -> B -> B accepts B alone); an installation that changes nothing keeps its window exactly.
export
adjacentChecks : (0 pg : Pg19Assumed) -> RootName -> List (String, Bool)
adjacentChecks pg r =
  let a = writtenOf (draft pg Fresh (served r Fresh "A" []) noAuthorization)
      toB = draft pg a (served r a "B" []) noAuthorization
      b = writtenOf toB
      dataOnly = draft pg b (served r b "B" ["Extra"]) noAuthorization
      same = draft pg b (served r b "B" []) noAuthorization in
  [ ("a generation serving another contract accepts its own and its predecessor's, no more", acceptsTags toB ["A", "B"])
  , ("a data-only generation after it accepts its own alone: A -> B -> B retires A", acceptsTags dataOnly ["B"])
  , ("an installation that changes nothing keeps its window exactly: nothing to write",
      case same of { Done Unchanged => True; _ => False }) ]
>>>>>>> e13a35a980ac267a7691b0bb3c82bd29d448601f

refusedBeside : Outcome (Draft p t) -> Bool
refusedBeside (Refused (MkNonEmpty r _)) = isInfixOf "cannot serve beside the committed ones" (renderDoc (refusalMessage r))
refusedBeside _ = False

admitted : Outcome (Draft p t) -> Bool
admitted (Done _) = True
admitted _ = False

||| A draft over an installed generation is refused when the target's write functions cannot serve beside the
||| committed ones, and drafts when they can.
export
besideChecks : (0 pg : Pg19Assumed) -> RootName -> List (String, Bool)
besideChecks pg r =
  case draft pg Fresh (targetOf r oldGeneration) noAuthorization of
    Done (Drafted _ _ _ s) =>
      [ ("a generation whose write functions deadlock beside the committed ones is refused before it is drafted",
          refusedBeside (draft pg (Installed s) (targetOf r newGeneration) noAuthorization))
      , ("the committed generation again runs beside itself: nothing to write",
          case draft pg (Installed s) (targetOf r oldGeneration) noAuthorization of { Done Unchanged => True; _ => False }) ]
    _ => [("the installed generation drafts from a fresh installation", False)]

||| A migration whose relations gained a column before the ones its programs set: the same programs, setting the same
||| columns (by name, whatever their new ordinals), run beside the committed ones and are admitted.
export
columnAddedChecks : (0 pg : Pg19Assumed) -> RootName -> List (String, Bool)
columnAddedChecks pg r = case draft pg Fresh (targetOf r oldGeneration) noAuthorization of
  Done (Drafted _ _ _ s) =>
    [ ("the committed programs over relations that gained a column are admitted beside the committed ones",
        admitted (draft pg (Installed s) (targetOf r widened) noAuthorization)) ]
  _ => [("the installed generation drafts from a fresh installation", False)]


-- The snapshot a draft writes, when it writes one.
written : Outcome (Draft p t) -> Lookup Snapshot
written (Done (Restamped s)) = Found s
written (Done (Drafted _ _ _ s)) = Found s
written _ = Missing

-- Whether a draft is refused once, with this code.
refusedWith : String -> Outcome (Draft p t) -> Bool
refusedWith c (Refused (MkNonEmpty r [])) = refusalCode r == c
refusedWith _ _ = False

-- The window a written snapshot states, as its bytes, and how many contracts it accepts.
windowOf : Outcome (Draft p t) -> String
windowOf o = case written o of
  Found s => printJson (windowJson (snapshotWindow s)) ++ " accepting " ++ show (length (snapshotAccepted s))
               ++ (case readSnapshot (snapshotJson s) of { SnapshotIs _ => ""; SnapshotUnreadable _ why => " unreadable: " ++ why })
  Missing => "no snapshot"

-- An installation declaring the retirement of generation `n`.
retiring : Nat -> MigrationAuth
retiring n = { retires := RetiresPredecessor n } noAuthorization

||| An installation's declared retirement (retirePredecessor) and the window each draft keeps: a fresh installation alone
||| (initial); a generation serving beside the committed one adjacent to it; one that cannot, alone (breaking), only
||| under a declaration naming the committed generation, refused GZ1016 without one; a declaration naming another
||| generation refused GZ1017 before anything else, and one the draft has no use for GZ1018; an unchanged installation
||| keeps its exact window.
export
retireChecks : (0 pg : Pg19Assumed) -> RootName -> List (String, Bool)
retireChecks pg r =
  let a = contractOf "a"
      b = contractOf "b"
      committed = committedOwn oldGeneration
      first = draft pg Fresh (targetUnder r a [] oldGeneration NothingCommitted) noAuthorization in
  case written first of
    Found s =>
      let conflicting = targetUnder r b [a] newGeneration committed
          together = targetUnder r b [a] oldGeneration committed
          again = targetUnder r a [] newGeneration committed
          adjacent = draft pg (Installed s) together noAuthorization
          aHex = digestHex (contractId a) in
      [ ("a fresh installation's first generation is alone, why initial",
          windowOf first == "{\"kind\":\"alone\",\"why\":\"initial\"} accepting 1")
      , ("a fresh installation declaring a retirement is refused GZ1018",
          refusedWith "GZ1018" (draft pg Fresh (targetUnder r a [] oldGeneration NothingCommitted) (retiring 0)))
      , ("a generation that cannot serve beside the committed one, undeclared, is refused GZ1016",
          refusedWith "GZ1016" (draft pg (Installed s) conflicting noAuthorization))
      , ("declaring the committed generation's retirement writes the window alone, breaking, retiring it",
          windowOf (draft pg (Installed s) conflicting (retiring 0)) == "{\"kind\":\"alone\",\"retires\":0,\"why\":\"breaking\"} accepting 1")
      , ("a declaration naming another generation is refused GZ1017",
          refusedWith "GZ1017" (draft pg (Installed s) conflicting (retiring 3)))
      , ("a stale declaration is refused GZ1017 before an unused one",
          refusedWith "GZ1017" (draft pg (Installed s) together (retiring 3)))
      , ("a generation serving beside the committed one keeps it adjacent",
          windowOf adjacent == "{\"kind\":\"adjacent\",\"previous\":\"" ++ aHex ++ "\"} accepting 2")
      , ("declaring a retirement the generations running together do not need is refused GZ1018",
          refusedWith "GZ1018" (draft pg (Installed s) together (retiring 0)))
      , ("declaring a retirement while serving the committed contract again is refused GZ1018",
          refusedWith "GZ1018" (draft pg (Installed s) again (retiring 0)))
      , ("an unchanged installation keeps its exact adjacent window: nothing to write",
          case written adjacent of
            Found s2 => case draft pg (Installed s2) (targetUnder r b [] oldGeneration committed) noAuthorization of
              Done Unchanged => True
              _ => False
            Missing => False) ]
    Missing => [("the installed generation drafts from a fresh installation", False)]
=======
import Grizzle.Migrate.Draft
import Grizzle.Migrate.Auth
import Grizzle.Types
import Grizzle.Name
import Grizzle.PgAxiom
import Grizzle.Encoding.Sha256
import Grizzle.Refusal.Format
import Grizzle.Ddl.Object
import Data.String

%default total

||| The proved lock plan of a test's catalogue: one the planner refuses is the test's own fault.
export
plannedOf : (cat : Catalogue) -> RobustPlan cat
plannedOf cat = case planLocks cat of
  Done rp => rp
  _ => assert_total (idris_crash "DraftBeside: a test catalogue the lock planner refuses")

-- bug B19: a migration activated its new write functions beside the committed generation's with no cross-generation lock check (checkAcross had no production caller; R6d, 2026-12-14)
failing "Can't find an implementation for RunsBeside (Installed s) t"
  unchecked : {0 lockEv : DeclPath -> List LockKey -> Type} -> (s : Snapshot) -> (t : Target lockEv) -> Snapshot
           -> Draft (Installed s) t
  unchecked s t next = Restamped next

-- Catalogue builders (Analysis.Robust's own test's two generations): each update of relation `r` binds lock group g.
sch : SchemaName
sch = MkSchemaName "t"

upd : String -> Access
upd r = MkAccess (MkRelRef (MkQualName sch r)) (KeyUpd OneRow NonKeyColumns (attrs [1]) (attrs [1]))
          [MkGroupBinding (Declared (MkQualName sch "g")) (MkNonEmpty (KeyParam "k") [])] ProgramAccess

writer : String -> String -> String -> ProgramFacts
writer n a b = MkProgramFacts (MkDeclPath DeclUpdateProgram (MkQualName sch n))
  (WriteBody [] (MkNonEmpty (MkStatement (MkNonEmpty (upd a) [])) [MkStatement (MkNonEmpty (upd b) [])]))

||| The installed generation updates r1 then r2 in f and r2 then r1 in g, so its plan serializes them by group g.
oldGeneration : Catalogue
oldGeneration = MkCatalogue [writer "f" "r1" "r2", writer "g" "r2" "r1"] []

||| The new one keeps only g, which alone needs no lock: beside the installed f it deadlocks.
newGeneration : Catalogue
newGeneration = MkCatalogue [writer "g" "r2" "r1"] []

0 Ev : DeclPath -> List LockKey -> Type
Ev _ _ = ()

targetOf : RootName -> Catalogue -> Target Ev
targetOf r cat =
  MkTarget r (sha256Utf8 "beside") AdviceOff (singleContract (MkMember "l__test__app" (sha256Utf8 "beside"))) []
    [DbSchema (spell (UserSchema r))] cat (plannedOf cat)

refusedBeside : Outcome (Draft p t) -> Bool
refusedBeside (Refused (MkNonEmpty r _)) = isInfixOf "cannot serve beside the committed ones" (formatRefusal r)
refusedBeside _ = False

||| A draft over an installed generation is refused when the target's write functions cannot serve beside the
||| committed ones, and drafts when they can (the same generation again, unchanged).
export
besideChecks : (0 pg : Pg19Assumed) -> RootName -> List (String, Bool)
besideChecks pg r = case draft pg FreshInstallation (targetOf r oldGeneration) noAuthorization of
  Done (Drafted _ _ s) =>
    [ ("a generation whose write functions deadlock beside the committed ones is refused before it is drafted",
        refusedBeside (draft pg (Installed s) (targetOf r newGeneration) noAuthorization))
    , ("the committed generation again runs beside itself: nothing to write",
        case draft pg (Installed s) (targetOf r oldGeneration) noAuthorization of { Done Unchanged => True; _ => False }) ]
  _ => [("the installed generation drafts from a fresh installation", False)]
>>>>>>> 3196ccaeff006b7a4a6244e0e5e61b8f45c34511
