||| Migrate.Draft's RunsBeside: a draft that writes (a restamp or a folder) over an installed generation exists only with
||| Analysis.Robust.checkAcross's RunsTogether for the committed generation's plan against the target's, so no
||| migration activates write functions that cannot serve beside the committed ones.
module DraftBeside

import Data.String
import Grizzle.Base.Prelude
import Grizzle.Types
import Grizzle.Name
import Grizzle.PgAxiom
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Encoding.Sha256
import Grizzle.Ddl.Object
import Grizzle.Ddl.Snapshot
import Grizzle.Sql.PlPgSql
import Grizzle.Analysis.Catalogue
import Grizzle.Analysis.Robust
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

||| The same program with the check: a restamp over an installed generation, built with its RunsBeside proof.
checked : {0 ev : Evidence} -> (s : Snapshot) -> (t : Target ev) -> (0 ok : RunsBeside (Installed s) t)
       -> (0 settled : OrdLaws ObjKey Prelude.compare -> Ordered {ev} (storedCatalog (snapshotObjects s)) [] (storedCatalog (nextObjects (Installed s) t)))
       -> Snapshot -> Draft (Installed s) t
checked s t ok settled next = Restamped {beside = ok} {settled} next

-- bug B19 (control checked): a migration activated its new write functions beside the committed generation's with no cross-generation lock check (checkAcross had no production caller; R6d, 2026-12-14)
failing "Can't find an implementation for RunsBeside (Installed s) t"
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
            [MkGroupBinding (Declared (MkQualName sch "g")) (MkGroupKey (MkNonEmpty TyInt8 []) (KeyParam "k" :& KNil))] ProgramAccess

writer : String -> (String, String) -> (String, String) -> ProgramFacts
writer n (a, x) (b, y) = MkProgramFacts (MkDeclPath DeclUpdateProgram (MkQualName sch n))
  (WriteBody [] (MkNonEmpty (MkStatement (MkNonEmpty (upd a x) [])) [MkStatement (MkNonEmpty (upd b y) [])]))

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

