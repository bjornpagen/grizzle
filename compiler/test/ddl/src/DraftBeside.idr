||| Migrate.Draft's RunsBeside: a draft that writes (a restamp or a folder) over an installed generation exists only with
||| Analysis.Robust.checkAcross's RunsTogether for the committed generation's plan against the target's, so no
||| migration activates write functions that cannot serve beside the committed ones.
module DraftBeside

import Data.String
import Data.Vect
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
import Grizzle.Ddl.Snapshot
import Grizzle.Sql.PlPgSql
import Grizzle.Analysis.Catalogue
import Grizzle.Analysis.Robust
import Grizzle.Check.Codebook
import Grizzle.Migrate.Draft
import Grizzle.Ddl.Law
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
       -> (0 noMoves : schemaMoveConflicts s t.expanded (snapshotObjects s) = [])
       -> (0 settled : OrdLaws ObjKey Prelude.compare -> Ordered {ev} (storedCatalog (previousObjects (Installed s))) [] (storedCatalog (nextObjects (Installed s) t)))
       -> Snapshot -> Draft (Installed s) t
checked s t ok noMoves settled next = Restamped {admitted = ServesBeside ok noMoves} {settled} next

-- bug B19 (control checked): a migration activated its new write functions beside the committed generation's with no cross-generation lock check (checkAcross had no production caller; R6d, 2026-12-14)
failing "admitted"
  unchecked : {0 ev : Evidence} -> (s : Snapshot) -> (t : Target ev)
           -> (0 settled : OrdLaws ObjKey Prelude.compare -> Ordered {ev} (storedCatalog (previousObjects (Installed s))) [] (storedCatalog (nextObjects (Installed s) t)))
           -> Snapshot -> Draft (Installed s) t
  unchecked s t settled next = Restamped {settled} next

sch : SchemaName
sch = MkSchemaName "t"

-- The one attribute of this name (an author's name; a text that is none names every attribute).
named : String -> Attrs
named s = case identName s of
  IsIdentName u => attrs [Authored u]
  NotIdentName _ => allAttrs

-- An update of relation `r` setting attribute `a`, binding lock group g at its key parameter.
upd : (r : String) -> {auto 0 ok : followsNameRule (nameRule r) = True} -> String -> Access
upd r a = MkAccess (MkRelRef (MkQualName sch (userNameLit r))) (KeyUpd OneRow NonKeyColumns (named a) (named a))
            [MkGroupBinding (Declared (MkQualName sch (userNameLit "g"))) (MkGroupKey (MkNonEmpty SpellInt8 []) (KeyParam "k" :& KNil))] ProgramAccess

writer : (n : String) -> {auto 0 okN : followsNameRule (nameRule n) = True}
      -> (a : String) -> {auto 0 okA : followsNameRule (nameRule a) = True} -> String
      -> (b : String) -> {auto 0 okB : followsNameRule (nameRule b) = True} -> String -> ProgramFacts
writer n a x b y = MkProgramFacts (MkDeclPath DeclUpdateProgram (MkQualName sch (userNameLit n)))
  (WriteBody (MkNonEmpty (MkStratumBody [] (MkNonEmpty (MkStatement (MkNonEmpty (upd a x) [])) [MkStatement (MkNonEmpty (upd b y) [])])) []) [])

||| The installed generation updates r1 then r2 in f and r2 then r1 in g, so its plan serializes them by group g.
oldGeneration : Catalogue
oldGeneration = MkCatalogue [writer "f" "r1" "x" "r2" "x", writer "g" "r2" "x" "r1" "x"] []

||| The new one keeps only g, which alone needs no lock: beside the installed f it deadlocks.
newGeneration : Catalogue
newGeneration = MkCatalogue [writer "g" "r2" "x" "r1" "x"] []

-- Headings for the column-added ordinal-shift proof: `oldHeading` holds (id @ 0, x @ 1); `widenedHeading` inserts
-- column `m` before `x` (id @ 0, m @ 1, x @ 2), genuinely shifting `x` from ordinal 1 to ordinal 2.
oldHeading : Heading EmptyRoster
oldHeading = MkHeading
  [ MkAttribute (Authored (identLit (userNameLit "id"))) TyInt8
  , MkAttribute (Authored (identLit (userNameLit "x"))) TyInt8 ] Refl

widenedHeading : Heading EmptyRoster
widenedHeading = MkHeading
  [ MkAttribute (Authored (identLit (userNameLit "id"))) TyInt8
  , MkAttribute (Authored (identLit (userNameLit "m"))) TyInt8
  , MkAttribute (Authored (identLit (userNameLit "x"))) TyInt8 ] Refl

-- A key read of relation `r` reading attribute at ordinal `ord` in heading `h`, binding lock group g.
rdAt : Heading EmptyRoster -> (r : String) -> {auto 0 ok : followsNameRule (nameRule r) = True} -> Nat -> Access
rdAt h r ord = MkAccess (MkRelRef (MkQualName sch (userNameLit r))) (KeySel (attrsAt h [ord]))
                 [MkGroupBinding (Declared (MkQualName sch (userNameLit "g"))) (MkGroupKey (MkNonEmpty SpellInt8 []) (KeyParam "k" :& KNil))] ProgramAccess

-- An update of relation `r` setting attribute at ordinal `ord` in heading `h`, binding lock group g.
updAt : Heading EmptyRoster -> (r : String) -> {auto 0 ok : followsNameRule (nameRule r) = True} -> Nat -> Access
updAt h r ord = MkAccess (MkRelRef (MkQualName sch (userNameLit r))) (KeyUpd OneRow NonKeyColumns (attrsAt h [ord]) (attrsAt h [ord]))
                  [MkGroupBinding (Declared (MkQualName sch (userNameLit "g"))) (MkGroupKey (MkNonEmpty SpellInt8 []) (KeyParam "k" :& KNil))] ProgramAccess

-- Write-skew program: reads `(a, ra)` then updates `(b, wb)` under heading `h`. Because `KeySel` takes no row lock,
-- cross-generation conflicts depend strictly on attribute identity (`attrsMeet`), not row-lock cycles.
skewWriter : Heading EmptyRoster
          -> (n : String) -> {auto 0 okN : followsNameRule (nameRule n) = True}
          -> (a : String) -> {auto 0 okA : followsNameRule (nameRule a) = True} -> Nat
          -> (b : String) -> {auto 0 okB : followsNameRule (nameRule b) = True} -> Nat -> ProgramFacts
skewWriter h n a ra b wb = MkProgramFacts (MkDeclPath DeclUpdateProgram (MkQualName sch (userNameLit n)))
  (WriteBody (MkNonEmpty (MkStratumBody [] (MkNonEmpty (MkStatement (MkNonEmpty (rdAt h a ra) [])) [MkStatement (MkNonEmpty (updAt h b wb) [])])) []) [])

||| Committed generation on `oldHeading`: f reads r1.x (ord 1) and writes r2.x (ord 1); g reads r2.x and writes r1.x.
skewOld : Catalogue
skewOld = MkCatalogue [skewWriter oldHeading "f" "r1" 1 "r2" 1, skewWriter oldHeading "g" "r2" 1 "r1" 1] []

||| The installed generation's programs over `widenedHeading`, where adding column `m` shifted `x` from ordinal 1 to
||| ordinal 2: `attrsAt widenedHeading [2]` resolves to `x` by name, so both generations serialize and run together.
widened : Catalogue
widened = MkCatalogue [skewWriter widenedHeading "f" "r1" 2 "r2" 2, skewWriter widenedHeading "g" "r2" 2 "r1" 2] []

||| Negative control (catches broken ordinal comparison): keeps only g at shifted ordinal 2 (`x`). Alone it takes no
||| lock; beside committed `f` (ordinal 1 = `x`), `checkAcross` MUST catch the conflict by column name and refuse GZ1016.
||| A broken ordinal-only `attrsAt` (returning ordinal 2 /= ordinal 1) would falsely admit this catalogue.
widenedConflict : Catalogue
widenedConflict = MkCatalogue [skewWriter widenedHeading "g" "r2" 2 "r1" 2] []

||| Negative control (disjoint new column at old ordinal): keeps only g at ordinal 1 of `widenedHeading` (now `m`, NOT
||| `x`). Because `m` is disjoint from committed `f`'s `x`, `checkAcross` MUST admit it; an ordinal-only comparison
||| (1 == 1) would falsely refuse it.
widenedNewColumnOnly : Catalogue
widenedNewColumnOnly = MkCatalogue [skewWriter widenedHeading "g" "r2" 1 "r1" 1] []

0 Ev : Evidence
Ev = NoBodies

-- A contract of the one login, its member the digest of `m`.
contractOf : String -> InstallationContract
contractOf m = singleContract (MkMember (testLogin "l__test__app") (sha256Utf8 m))

-- The target serving contract `k`, its predecessor `kept` (Compile.Pipeline.predecessorOf: the committed contract when
-- it serves another one).
targetUnder : RootName -> InstallationContract -> List InstallationContract -> Catalogue -> Committed -> Outcome (Target Ev)
targetUnder r k kept cat c =
  mapOutcome (\rp => MkTarget r testDesc testDesc AdviceOff k kept [DbSchema (spell (UserSchema r))] cat rp c emptyCodebook [] [] []) (plannedOf cat)

targetOf : RootName -> Catalogue -> Committed -> Outcome (Target Ev)
targetOf r = targetUnder r (contractOf "beside") []

withTarget : Outcome (Target Ev) -> a -> (Target Ev -> a) -> a
withTarget (Done t) _ f = f t
withTarget _ fallback _ = fallback

refusedBeside : Outcome (Draft p t) -> Bool
refusedBeside (Refused (MkNonEmpty r _)) = isInfixOf "cannot serve beside the committed ones" (renderDoc (refusalMessage r))
refusedBeside _ = False

isRestamped : Outcome (Draft p t) -> Bool
isRestamped (Done (Restamped _)) = True
isRestamped _ = False

||| A draft over an installed generation is refused when the target's write functions cannot serve beside the
||| committed ones, and drafts when they can.
export
besideChecks : (0 pg : Pg19Assumed) -> RootName -> List (String, Bool)
besideChecks pg r = case (committedOwn oldGeneration, targetOf r oldGeneration NothingCommitted) of
  (Done committed, Done initial) =>
    case draft pg Fresh initial noAuthorization of
      Done (Drafted _ _ s) =>
        [ ("a generation whose write functions deadlock beside the committed ones is refused before it is drafted",
            withTarget (targetOf r newGeneration committed) False (\t => refusedBeside (draft pg (Installed s) t noAuthorization)))
        , ("the committed generation again runs beside itself: nothing to write",
            withTarget (targetOf r oldGeneration committed) False (\t => case draft pg (Installed s) t noAuthorization of { Done Unchanged => True; _ => False })) ]
      _ => [("the installed generation drafts from a fresh installation", False)]
  _ => [("the test catalogue plans", False)]

||| Cross-generation concurrency checks when a heading gains column `m` before `x` (shifting `x` from ordinal 1 to
||| ordinal 2): `attrsAt` resolves columns by name, not ordinal, so `checkAcross` (1) admits the widened generation
||| advancing to a new contract (`Restamped`, never `Unchanged`), (2) catches an unlocked write-skew conflict at shifted
||| ordinal 2 (`x`), and (3) admits an unlocked writer touching only newly added column `m` at old ordinal 1.
|||
||| Mutation kill (`compiler/src/Grizzle/Analysis/Catalogue.idr:79`): replacing `attributeName a` with `Positional 0 n`
||| in `attrsAt` turns checks 1, 3, and 4 red. (Note: in-place `DbTable` column additions remain refused GZ0090
||| `ChangingInstalled` by `Migrate.Draft`, verified in `test/pg/cli/upgrade-lifecycle.test.ts`.)
export
columnAddedChecks : (0 pg : Pg19Assumed) -> RootName -> List (String, Bool)
columnAddedChecks pg r = case (committedOwn skewOld, targetOf r skewOld NothingCommitted) of
  (Done committed, Done initial) =>
    let baseContract = contractOf "beside" in
    case draft pg Fresh initial noAuthorization of
      Done (Drafted _ _ s) =>
        [ ("adding column m before x shifts x from ordinal 1 to ordinal 2 while preserving its name",
            attrsAt oldHeading [1] == attrsAt widenedHeading [2]
              && attrsAt oldHeading [1] /= attrsAt widenedHeading [1])
        , ("the committed programs over relations that gained a column advance (Restamped) beside the committed ones",
            withTarget (targetUnder r (contractOf "widened") [baseContract] widened committed) False (\t => isRestamped (draft pg (Installed s) t noAuthorization)))
        , ("dropping f on the widened heading still catches the cross-generation write-skew conflict at shifted ordinal 2 (x)",
            withTarget (targetUnder r (contractOf "widened-conflict") [baseContract] widenedConflict committed) False (\t => refusedBeside (draft pg (Installed s) t noAuthorization)))
        , ("an unlocked writer touching only newly added column m at old ordinal 1 runs beside committed f on x",
            withTarget (targetUnder r (contractOf "widened-newcol") [baseContract] widenedNewColumnOnly committed) False (\t => isRestamped (draft pg (Installed s) t noAuthorization))) ]
      _ => [("the installed generation drafts from a fresh installation", False)]
  _ => [("the test catalogue plans", False)]


-- The snapshot a draft writes, when it writes one.
written : Outcome (Draft p t) -> Lookup Snapshot
written (Done (Restamped s)) = Found s
written (Done (Drafted _ _ s)) = Found s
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

-- Each conflict's sentence, as GZ1016 says it.
conflictsText : NonEmpty BesideConflict -> String
conflictsText cs = joinBy "; " (map (\c => renderDoc (besideDoc c)) (neToList cs))

-- The verdict a draft was placed under (Migrate.Draft.verdictOf of its Admitted), or its one refusal's code.
verdictText : (p : History Snapshot) -> Outcome (Placed p t) -> String
verdictText p (Done placed) = case verdictOf p placed.admitted of
  VerdictFirst => "first"
  VerdictBeside n => "beside " ++ show n
  VerdictRetiring n cs => "retiring " ++ show n ++ ": " ++ conflictsText cs
verdictText _ (Refused (MkNonEmpty r [])) = "refused " ++ refusalCode r
verdictText _ _ = "neither one verdict nor one refusal"

-- The conflicts an undeclared retirement's refusal names.
undeclaredConflicts : Outcome (Draft p t) -> String
undeclaredConflicts (Refused (MkNonEmpty (MkRefusal _ (RetireUndeclared _ cs)) [])) = conflictsText cs
undeclaredConflicts _ = "no undeclared retirement"

-- A stale declaration's refusal: carries declared and committed ordinals alone (no checkAcross conflicts computed).
staleMessage : Outcome (Draft p t) -> String
staleMessage (Refused (MkNonEmpty r@(MkRefusal _ (RetireStale _ _)) [])) = renderDoc (refusalMessage r)
staleMessage _ = "no stale declaration"

-- A draft is written, or has nothing to write, exactly when its placement answers a verdict; refused, both refuse
-- with one code.
draftAgrees : (0 pg : Pg19Assumed) -> (p : History Snapshot) -> (t : Target Ev) -> MigrationAuth -> Bool
draftAgrees pg p t auth = case (draft pg p t auth, draftWithNext pg p t auth) of
  (Done _, Done _) => True
  (Refused (MkNonEmpty a []), Refused (MkNonEmpty b [])) => refusalCode a == refusalCode b
  _ => False

-- An installation declaring the retirement of generation `n`.
retiring : Nat -> MigrationAuth
retiring n = { retires := RetiresPredecessor n } noAuthorization

-- Explicit contraction authorization (`--contract`).
contracting : MigrationAuth
contracting = { contract := True } noAuthorization

||| An installation's declared retirement (retirePredecessor) and the window each draft keeps: a fresh installation alone
||| (initial); a generation serving beside the committed one adjacent to it; one that cannot, alone (breaking), only
||| under a declaration naming the committed generation, refused GZ1016 without one; a declaration naming another
||| generation refused GZ1017 before anything else, and one the draft has no use for GZ1018; an unchanged installation
||| keeps its exact window.
export
retireChecks : (0 pg : Pg19Assumed) -> RootName -> List (String, Bool)
retireChecks pg r =
  let a = contractOf "a"
      b = contractOf "b" in
  case (committedOwn oldGeneration, targetUnder r a [] oldGeneration NothingCommitted) of
    (Done committed, Done initial) =>
      let first = draft pg Fresh initial noAuthorization in
      case written first of
        Found s =>
          case ( targetUnder r b [a] newGeneration committed
               , targetUnder r b [a] oldGeneration committed
               , targetUnder r a [] newGeneration committed
               , targetUnder r b [] oldGeneration committed ) of
            (Done conflicting, Done together, Done again, Done unchangedTarget) =>
              let adjacent = draft pg (Installed s) together noAuthorization
                  aHex = digestHex (contractId a) in
              [ ("a fresh installation's first generation is alone, why initial",
                  windowOf first == "{\"kind\":\"alone\",\"why\":\"initial\"} accepting 1")
              , ("a fresh installation declaring a retirement is refused GZ1018",
                  refusedWith "GZ1018" (draft pg Fresh initial (retiring 0)))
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
              , ("a stale declaration refuses GZ1017 directly with declared and committed ordinals, without checkAcross",
                  staleMessage (draft pg (Installed s) conflicting (retiring 3))
                    == "this installation's retirements entry names generation 3, but the committed generation is 0; name 0 or remove the entry")
              , ("a fresh installation's first generation is answered first",
                  verdictText Fresh (draftWithNext pg Fresh initial noAuthorization) == "first")
              , ("a generation serving beside the committed one is answered beside it, by the committed ordinal",
                  verdictText (Installed s) (draftWithNext pg (Installed s) together noAuthorization) == "beside 0")
              , ("a declared retirement of a generation that cannot serve beside the committed one is answered retiring it, by the conflicts its undeclared refusal names",
                  verdictText (Installed s) (draftWithNext pg (Installed s) conflicting (retiring 0))
                    == "retiring 0: " ++ undeclaredConflicts (draft pg (Installed s) conflicting noAuthorization))
              , ("an unchanged installation is answered beside its committed generation, by its own ordinal",
                  case written adjacent of
                    Found s2 => verdictText (Installed s2) (draftWithNext pg (Installed s2) unchangedTarget noAuthorization) == "beside 1"
                    Missing => False)
              , ("explicit --contract on an open adjacent window with same contract is answered beside its committed generation",
                  case written adjacent of
                    Found s2 => verdictText (Installed s2) (draftWithNext pg (Installed s2) unchangedTarget contracting) == "beside 1"
                    Missing => False)
              , ("every draft agrees with its placement: a verdict exactly when it is not refused, and the same refusal",
                  all (\auth => draftAgrees pg Fresh initial auth
                               && all (\t => draftAgrees pg (Installed s) t auth)
                                      (the (List (Target Ev)) [conflicting, together, again, unchangedTarget]))
                      (the (List MigrationAuth) [noAuthorization, retiring 0, retiring 3, contracting]))
              , ("an unchanged installation keeps its exact adjacent window: nothing to write",
                  case written adjacent of
                    Found s2 => case draft pg (Installed s2) unchangedTarget noAuthorization of
                      Done Unchanged => True
                      _ => False
                    Missing => False)
              , ("explicit --contract on an open adjacent window with same contract closes it to alone, same",
                  case written adjacent of
                    Found s2 => windowOf (draft pg (Installed s2) unchangedTarget contracting)
                                  == "{\"kind\":\"alone\",\"why\":\"same\"} accepting 1"
                    Missing => False) ]
            _ => [("the retirement test catalogues plan", False)]
        Missing => [("the installed generation drafts from a fresh installation", False)]
    _ => [("the test catalogue plans", False)]
