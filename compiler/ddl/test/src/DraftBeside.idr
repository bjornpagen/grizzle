||| A test target's proved lock plan, and the negative of Migrate.Draft's RunsBeside: a draft that writes (a restamp or a
||| folder) over an installed generation exists only with Analysis.Robust.checkAcross's RunsTogether for the committed
||| catalogue and lock plan against the target's, so no migration activates write functions that cannot serve beside
||| the committed ones.
module DraftBeside

import Grizzle.Base.Prelude
import Grizzle.Refusal
import Grizzle.Ddl.Snapshot
import Grizzle.Sql.PlPgSql
import Grizzle.Analysis.Catalogue
import Grizzle.Analysis.Robust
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
