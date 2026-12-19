||| Unit and property tests for selective breaking retirement (`WindowBreakingRetained` / `KeepsBreakingRetained`,
||| `Migrate.Draft.survivingForBreaking`, `Compile.Cli.withinWindow` + `chainRecorded` + `ancestors`, and
||| `Migrate.Coordinated` window/reader alignment):
|||
||| 1. `WindowBreakingRetained` round-trips through `snapshotJson` / `readSnapshot`, checks `windowFits`, rejects empty
|||    or unsorted `previous`, rejects mismatched `retires` ordinal, and rejects missing/extra accepted contracts;
||| 2. `Compile.Cli.withinWindow` accepts `WindowBreakingRetained` only when retiring the immediate predecessor's ordinal
|||    and contract while keeping a non-empty subset of its earlier accepted contracts; `readRequest` accepts
|||    `{"ancestors":[...],"kind":"following",...}` and refuses empty or non-array `ancestors`; `historyOf` +
|||    `chainRecorded` maps every ancestor and immediate predecessor to its `RecordedGeneration` and refuses an ancestor
|||    at or past the previous ordinal;
||| 3. `Migrate.Draft.place` / `draft` / `survivingForBreaking`:
|||    - 3-gen selective survival (`v0` safe -> `v1` conflicting -> `v2` retiring 1) keeps `c0` via
|||      `WindowBreakingRetained 1 [c0]` and drops `c1`;
|||    - 4-gen mixed ancestor window (`v0` safe -> `v1` conflicting -> `v2` conflicting -> `v3` retiring 2) keeps `c0`
|||      and drops BOTH `c1` and `c2`;
|||    - 4-gen multi-surviving window (`v0` safe -> `v1` safe -> `v2` conflicting -> `v3` retiring 2) keeps BOTH `c0`
|||      and `c1` via `WindowBreakingRetained 2 (sort [c0, c1])`;
|||    - conflicting earlier contract (`v0` conflicting -> `v1` conflicting -> `v2` retiring 1) drops BOTH `c0` and `c1`
|||      via `WindowAlone (AloneBreaking 1)`;
|||    - missing recorded proof (`earlierRecorded = emptyMap`) fails closed to `WindowAlone (AloneBreaking 1)`;
|||    - explicit `--contract` (`contract = True`) closes the window to `WindowAlone (AloneBreaking 1)` even when `c0`
|||      is lock-compatible;
|||    - 2-gen breaking retirement (`surviving = []`) stays `WindowAlone (AloneBreaking 0)` unchanged;
|||    - reverting to an earlier accepted contract `c0` during breaking retirement of `c1` never duplicates `c0`;
|||    - unchanged after `WindowBreakingRetained` stays `Unchanged`, and `--contract` closes it to `WindowAlone AloneSame`;
||| 4. `Migrate.Coordinated.coordinate` admits `WindowBreakingRetained` when `t.retained` matches `ds` and refuses a
|||    mismatched `t.retained` with `RetainedReads`.
module SelectiveRetireTest

import Data.List
import Data.List1
import Data.String
import Data.Vect
import System
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Base.Collections
import Grizzle.Types
import Grizzle.TypeSpelling
import Grizzle.Name
import Grizzle.PgAxiom
import Grizzle.Json
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Encoding.Sha256
import Grizzle.Desc.Ast
import Grizzle.Desc.Encode
import Grizzle.Desc.History
import Grizzle.Check.Codebook
import Grizzle.Sql.PlPgSql
import Grizzle.Ddl.Key
import Grizzle.Ddl.Object
import Grizzle.Ddl.Codec
import Grizzle.Ddl.Law
import Grizzle.Ddl.Snapshot
import Grizzle.Analysis.Catalogue
import Grizzle.Analysis.Robust
import Grizzle.Migrate.Auth
import Grizzle.Migrate.Installation
import Grizzle.Migrate.Draft
import Grizzle.Migrate.Coordinated
import Grizzle.Compile.Cli

%default total

0 Ev : Evidence
Ev = NoBodies

ident : (s : String) -> {auto 0 ok : IsIdent (identName s)} -> IdentName
ident s with (identName s)
  ident s | IsIdentName u = u
  ident s | NotIdentName _ = void ok

nm : (s : String) -> {auto 0 ok : isNameText s = True} -> Name
nm s {ok} = MkName s ok

rootName : RootName
rootName = ident "Sel"

testDesc : SemanticDesc
testDesc =
  oneLayer (MkSchema (nm "Sel") noNames [] [] [] [] [] [] [] [] [] [] [] [] [] [] [] [] [] [] [])

sch : SchemaName
sch = MkSchemaName "t"

named : String -> Attrs
named s = case identName s of
  IsIdentName u => attrs [Authored u]
  NotIdentName _ => allAttrs

-- An update of relation `r` setting attribute `a`, binding lock group `g` at its key parameter.
updGrouped : (r : String) -> {auto 0 ok : followsNameRule (nameRule r) = True} -> String -> Access
updGrouped r a =
  MkAccess (MkRelRef (MkQualName sch (userNameLit r))) (KeyUpd OneRow NonKeyColumns (named a) (named a))
    [MkGroupBinding (Declared (MkQualName sch (userNameLit "g"))) (MkGroupKey (MkNonEmpty SpellInt8 []) (KeyParam "k" :& KNil))]
    ProgramAccess

-- A single-relation update disjoint from `r1`/`r2` (updating `main` alone).
updDisjoint : Access
updDisjoint =
  MkAccess (MkRelRef (MkQualName sch (userNameLit "main"))) (KeyUpd OneRow NonKeyColumns (named "x") (named "x"))
    [] ProgramAccess

safeWriter : ProgramFacts
safeWriter = MkProgramFacts (MkDeclPath DeclUpdateProgram (MkQualName sch (userNameLit "writeMain")))
  (WriteBody (MkNonEmpty (MkStratumBody [] (MkNonEmpty (MkStatement (MkNonEmpty updDisjoint [])) [])) []) [])

pairWriter : (n : String) -> {auto 0 okN : followsNameRule (nameRule n) = True}
          -> (a : String) -> {auto 0 okA : followsNameRule (nameRule a) = True} -> String
          -> (b : String) -> {auto 0 okB : followsNameRule (nameRule b) = True} -> String -> ProgramFacts
pairWriter n a x b y = MkProgramFacts (MkDeclPath DeclUpdateProgram (MkQualName sch (userNameLit n)))
  (WriteBody (MkNonEmpty (MkStratumBody [] (MkNonEmpty (MkStatement (MkNonEmpty (updGrouped a x) []))
                                                      [MkStatement (MkNonEmpty (updGrouped b y) [])])) []) [])

-- Safe live catalogue: touches only `main`, runs together with both `bothCat` and `backwardCat`.
safeCat : Catalogue
safeCat = MkCatalogue [safeWriter] []

-- Conflicting dark catalogue: `forward` (r1 -> r2) + `backward` (r2 -> r1), serialized via lock group `g`.
bothCat : Catalogue
bothCat = MkCatalogue [safeWriter, pairWriter "forward" "r1" "x" "r2" "x", pairWriter "backward" "r2" "x" "r1" "x"] []

-- Fixed catalogue: drops `forward`, keeping `writeMain` + `backward` alone (conflicts with `bothCat`, safe beside `safeCat`).
backwardCat : Catalogue
backwardCat = MkCatalogue [safeWriter, pairWriter "backward" "r2" "x" "r1" "x"] []

contractOf : String -> InstallationContract
contractOf label =
  let login = catalogName (spell (Grizzle.Name.LoginRole rootName (ident "app"))) in
  singleContract (MkMember login (sha256Utf8 label))

written : Outcome (Draft p t) -> Lookup Snapshot
written (Done (Restamped s)) = Found s
written (Done (Drafted _ _ s)) = Found s
written _ = Missing

refusedWith : String -> Outcome (Draft p t) -> Bool
refusedWith c (Refused (MkNonEmpty r [])) = refusalCode r == c
refusedWith _ _ = False

retiring : Nat -> MigrationAuth
retiring n = { retires := RetiresPredecessor n } noAuthorization

retiringContract : Nat -> MigrationAuth
retiringContract n = { retires := RetiresPredecessor n, contract := True } noAuthorization

contracting : MigrationAuth
contracting = { contract := True } noAuthorization

readsBack : Snapshot -> Bool
readsBack s = case readSnapshot (snapshotJson s) of
  SnapshotIs s' => printJson (snapshotJson s') == printJson (snapshotJson s)
  SnapshotUnreadable _ _ => False

refusedSnap : Json -> Bool
refusedSnap j = case readSnapshot j of
  SnapshotIs _ => False
  SnapshotUnreadable _ _ => True

withMember : String -> Json -> Json -> Json
withMember n v (JObject ms) = JObject (map (\(k, x) => if k == n then (k, v) else (k, x)) ms)
withMember _ _ j = j

envelopeHistory : Json -> Bytes
envelopeHistory hist =
  bytesFromUtf8 (printJson (JObject
    [ ("format", JString "grizzle.engine.request")
    , ("request", JObject
        [ ("installations", JArray
            [ JObject
                [ ("history", hist)
                , ("input", encodeInputJson (unspanned testDesc (MkEmitMap [])))
                , ("installer", JString "bootstrapSuperuser")
                , ("planAdvice", JString "off") ] ])
        , ("kind", JString "generate") ])
    , ("version", JInt 2) ]))

readHistoryOk : Bytes -> Bool
readHistoryOk raw = case readRequest raw of
  ReadRequest (Generate _) => True
  _ => False

chainFrom : Bytes -> Lookup Chain
chainFrom raw = case readRequest raw of
  ReadRequest (Generate (MkNonEmpty inst _)) => case historyOf inst of
    Done (Installed ch) => Found ch
    _ => Missing
  _ => Missing

snapshotAndCliChecks : RecordedGeneration -> RecordedGeneration -> RecordedGeneration -> List (String, Bool)
snapshotAndCliChecks rgSafe rgBoth rgBack =
  let c0 = contractOf "c0"
      c1 = contractOf "c1"
      c2 = contractOf "c2"
      c3 = contractOf "c3"
      d0 = contractId c0
      d1 = contractId c1
      d2 = contractId c2
      obj = storedOf {ev = Ev} (DbSchema (spell (UserSchema rootName)))
      sorted01 = sortBy compareDigest [d0, d1] in
  case ( mkSnapshot rootName testDesc AdviceOff 0 c0 (KeepsAlone AloneInitial) [obj] rgSafe emptyCodebook
       , mkSnapshot rootName testDesc AdviceOff 1 c1 (KeepsPrevious c0) [obj] rgBoth emptyCodebook ) of
    (Built s0, Built s1) =>
      case ( mkSnapshot rootName testDesc AdviceOff 2 c2 (KeepsBreakingRetained 1 (c0 ::: [])) [obj] rgBack emptyCodebook
           , mkSnapshot rootName testDesc AdviceOff 2 c2 (KeepsRetained [c0, c1]) [obj] rgBoth emptyCodebook ) of
        (Built s2Brk, Built s2Ret) =>
          case mkSnapshot rootName testDesc AdviceOff 3 c3 (KeepsBreakingRetained 2 (c0 ::: [c1])) [obj] rgBack emptyCodebook of
            Built s3Brk =>
              let j2 = snapshotJson s2Brk
                  j0 = snapshotJson s0
                  j1 = snapshotJson s1
                  j2Ret = snapshotJson s2Ret
                  histPlain = JObject [("kind", JString "following"), ("previous", j0), ("snapshot", j1)]
                  histWithAnc = JObject [("ancestors", JArray [j0]), ("kind", JString "following"), ("previous", j1), ("snapshot", j2Ret)]
                  histEmptyAnc = JObject [("ancestors", JArray []), ("kind", JString "following"), ("previous", j1), ("snapshot", j2Ret)]
                  histBadAnc = JObject [("ancestors", JObject []), ("kind", JString "following"), ("previous", j1), ("snapshot", j2Ret)]
                  histFutureAnc = JObject [("ancestors", JArray [j1]), ("kind", JString "following"), ("previous", j1), ("snapshot", j2Ret)]
                  s2WrongOrd = mkSnapshot rootName testDesc AdviceOff 2 c2 (KeepsBreakingRetained 0 (c0 ::: [])) [obj] rgBack emptyCodebook
                  s2BadRetireSelf = mkSnapshot rootName testDesc AdviceOff 2 c2 (KeepsBreakingRetained 1 (c1 ::: [])) [obj] rgBack emptyCodebook
                  s2BadForeign = mkSnapshot rootName testDesc AdviceOff 2 c2 (KeepsBreakingRetained 1 (c3 ::: [])) [obj] rgBack emptyCodebook
                  s2SameAsPrev = mkSnapshot rootName testDesc AdviceOff 2 c1 (KeepsBreakingRetained 1 (c0 ::: [])) [obj] rgBack emptyCodebook in
              [ ("WindowBreakingRetained round-trips through snapshotJson / readSnapshot",
                  readsBack s2Brk
                    && printJson (windowJson (snapshotWindow s2Brk)) == "{\"kind\":\"breaking\",\"previous\":[\"" ++ digestHex d0 ++ "\"],\"retires\":1}"
                    && map contractId (snapshotAccepted s2Brk) == sortBy compareDigest [d0, d2])
              , ("WindowBreakingRetained with two surviving contracts sorts previous and round-trips",
                  readsBack s3Brk
                    && printJson (windowJson (snapshotWindow s3Brk))
                         == "{\"kind\":\"breaking\",\"previous\":[" ++ concat (intersperse "," (map (\d => "\"" ++ digestHex d ++ "\"") sorted01)) ++ "],\"retires\":2}")
              , ("windowFits enforces ordinal == S retires, non-empty ds, strictly increasing ds",
                  windowFits 2 (WindowBreakingRetained 1 [d0])
                    && not (windowFits 0 (WindowBreakingRetained 0 [d0]))
                    && not (windowFits 1 (WindowBreakingRetained 1 [d0]))
                    && not (windowFits 3 (WindowBreakingRetained 1 [d0]))
                    && not (windowFits 2 (WindowBreakingRetained 1 []))
                    && not (windowFits 2 (WindowBreakingRetained 1 (reverse sorted01)))
                    && not (windowFits 2 (WindowBreakingRetained 1 [d0, d0])))
              , ("mkSnapshot refuses WindowBreakingRetained with mismatched retires ordinal",
                  case s2WrongOrd of { WindowUnheld _ _ => True; _ => False })
              , ("readSnapshot refuses WindowBreakingRetained with empty previous array",
                  refusedSnap (withMember "window" (JObject [("kind", JString "breaking"), ("previous", JArray []), ("retires", JInt 1)]) j2))
              , ("readSnapshot refuses WindowBreakingRetained with unsorted previous array",
                  refusedSnap (withMember "window" (JObject [("kind", JString "breaking"), ("previous", JArray (map (JString . digestHex) (reverse sorted01))), ("retires", JInt 2)]) (snapshotJson s3Brk)))
              , ("readSnapshot refuses WindowBreakingRetained when previous contains generation.contract",
                  refusedSnap (withMember "window" (JObject [("kind", JString "breaking"), ("previous", JArray [JString (digestHex d2)]), ("retires", JInt 1)]) j2))
              , ("readSnapshot refuses WindowBreakingRetained when accepted drops a surviving contract",
                  refusedSnap (withMember "accepted" (JArray [contractJson c2]) j2))
              , ("withinWindow admits valid WindowBreakingRetained keeping c0 while retiring c1",
                  withinWindow (Installed s1) s2Brk && withinWindow (Installed s2Ret) s3Brk)
              , ("withinWindow refuses WindowBreakingRetained on Fresh history",
                  not (withinWindow Fresh s2Brk))
              , ("withinWindow refuses WindowBreakingRetained keeping the retired predecessor contract c1",
                  case s2BadRetireSelf of { Built bad => not (withinWindow (Installed s1) bad); _ => False })
              , ("withinWindow refuses WindowBreakingRetained naming a contract absent from predecessor accepted",
                  case s2BadForeign of { Built bad => not (withinWindow (Installed s1) bad); _ => False })
              , ("withinWindow refuses WindowBreakingRetained serving the retired predecessor contract",
                  case s2SameAsPrev of { Built bad => not (withinWindow (Installed s1) bad); _ => False })
              , ("readRequest accepts following without ancestors and following with non-empty ancestors",
                  readHistoryOk (envelopeHistory histPlain) && readHistoryOk (envelopeHistory histWithAnc))
              , ("readRequest refuses following with empty ancestors array or non-array ancestors",
                  not (readHistoryOk (envelopeHistory histEmptyAnc)) && not (readHistoryOk (envelopeHistory histBadAnc)))
              , ("historyOf + chainRecorded populates both previous and ancestors recorded plans",
                  case chainFrom (envelopeHistory histWithAnc) of
                    Found ch =>
                      let rec = chainRecorded ch in
                      isFound (lookupMap d0 rec) && isFound (lookupMap d1 rec) && not (isFound (lookupMap d2 rec))
                    Missing => False)
              , ("historyOf refuses an ancestor whose ordinal is not strictly before previous",
                  case chainFrom (envelopeHistory histFutureAnc) of
                    Missing => True
                    Found _ => False) ]
            _ => [("baseline snapshot s3Brk builds", False)]
        _ => [("baseline snapshots s2Brk/s2Ret build", False)]
    _ => [("baseline snapshots s0/s1 build", False)]

draftAndCoordinatedChecks : (0 pg : Pg19Assumed)
                         -> (cSafe : Catalogue) -> RobustPlan cSafe
                         -> (cBoth : Catalogue) -> RobustPlan cBoth
                         -> (cBack : Catalogue) -> RobustPlan cBack
                         -> List (String, Bool)
draftAndCoordinatedChecks pg cSafe rpSafe cBoth rpBoth cBack rpBack =
  let rgSafe = recordGeneration rpSafe
      rgBoth = recordGeneration rpBoth
      c0 = contractOf "c0"
      c1 = contractOf "c1"
      c2 = contractOf "c2"
      c3 = contractOf "c3"
      d0 = contractId c0
      d1 = contractId c1
      d2 = contractId c2
      d3 = contractId c3
      cmEmpty = CommittedPlan cBoth rpBoth [] [] emptyMap
      cmWithC0Safe = CommittedPlan cBoth rpBoth [] [] (mapFromList [(d0, rgSafe)])
      cmWithC0Both = CommittedPlan cBoth rpBoth [] [] (mapFromList [(d0, rgBoth)])
      cmMixed = CommittedPlan cBoth rpBoth [] [] (mapFromList [(d0, rgSafe), (d1, rgBoth)])
      cmBothSafe = CommittedPlan cBoth rpBoth [] [] (mapFromList [(d0, rgSafe), (d1, rgSafe)])
      mk : InstallationContract -> List InstallationContract -> (cat : Catalogue) -> RobustPlan cat -> Committed -> Target Ev
      mk k kept cat rp cm = MkTarget rootName testDesc AdviceOff k kept [DbSchema (spell (UserSchema rootName))] cat rp cm emptyCodebook [] []
      t0 = mk c0 [] cSafe rpSafe NothingCommitted
      t0Both = mk c0 [] cBoth rpBoth NothingCommitted
      t1 = mk c1 [c0] cBoth rpBoth (CommittedPlan cSafe rpSafe [] [] emptyMap)
      t1Both = mk c1 [c0] cBoth rpBoth (CommittedPlan cBoth rpBoth [] [] emptyMap)
      t2KeepC0 = mk c2 [c0] cBack rpBack cmWithC0Safe
      t2DropC0 = mk c2 [] cBack rpBack cmWithC0Both
      t2MissingProof = mk c2 [] cBack rpBack cmEmpty
      t2Contract = mk c2 [] cBack rpBack cmWithC0Safe
      t2RevertC0 = mk c0 [] cBack rpBack cmWithC0Safe in
  case (written (draft pg Fresh t0 noAuthorization), written (draft pg Fresh t0Both noAuthorization)) of
    (Found s0, Found s0Both) =>
      case (written (draft pg (Installed s0) t1 noAuthorization), written (draft pg (Installed s0Both) t1Both noAuthorization)) of
        (Found s1, Found s1Both) =>
          let d2Refused = draft pg (Installed s1) t2KeepC0 noAuthorization
              d2Selective = draft pg (Installed s1) t2KeepC0 (retiring 1)
              d2Conflict = draft pg (Installed s1Both) t2DropC0 (retiring 1)
              d2NoProof = draft pg (Installed s1) t2MissingProof (retiring 1)
              d2Closed = draft pg (Installed s1) t2Contract (retiringContract 1)
              d2Revert = draft pg (Installed s1) t2RevertC0 (retiring 1)
              d1TwoGen = draft pg (Installed s0Both) (mk c1 [] cBack rpBack cmEmpty) (retiring 0)
              t2Open = mk c2 [c0, c1] cBoth rpBoth cmWithC0Safe
              t3Mixed = mk c3 [c0] cBack rpBack cmMixed
              t3BothSafe = mk c3 [c0, c1] cBack rpBack cmBothSafe
              fourGenChecks = case written (draft pg (Installed s1) t2Open noAuthorization) of
                Found s2Open =>
                  let d3Mixed = draft pg (Installed s2Open) t3Mixed (retiring 2)
                      d3Multi = draft pg (Installed s2Open) t3BothSafe (retiring 2) in
                  [ ("4-gen mixed window retiring ordinal 2 keeps compatible c0 and drops conflicting c1 and c2",
                      case written d3Mixed of
                        Found s3 =>
                          printJson (windowJson (snapshotWindow s3)) == printJson (windowJson (WindowBreakingRetained 2 [d0]))
                            && map contractId (snapshotAccepted s3) == sortBy compareDigest [d0, d3]
                        Missing => False)
                  , ("4-gen multi-surviving window retiring ordinal 2 keeps both compatible c0 and c1",
                      case written d3Multi of
                        Found s3 =>
                          printJson (windowJson (snapshotWindow s3)) == printJson (windowJson (WindowBreakingRetained 2 (sortBy compareDigest [d0, d1])))
                            && map contractId (snapshotAccepted s3) == sortBy compareDigest [d0, d1, d3]
                        Missing => False) ]
                Missing => [("open 3-contract snapshot builds for 4-gen test", False)]
              followUpChecks = case written d2Selective of
                Found s2Sel =>
                  let t2Same = mk c2 [c0] cBack rpBack (CommittedPlan cBack rpBack [] [] (mapFromList [(d0, rgSafe)]))
                      t2Close = mk c2 [] cBack rpBack (CommittedPlan cBack rpBack [] [] (mapFromList [(d0, rgSafe)]))
                      g0 = MkGeneration (Initial rootName) d0 [] []
                      g1 = MkGeneration (Following (versionOf g0)) d1 [] []
                      g2 = MkGeneration (Following (versionOf g1)) d2 [] []
                      coordOk = coordinate pg (MkInventory [rootName] []) [g1]
                                  [MkRequest (Installed s1) g2 t2KeepC0 (retiring 1)]
                      t2MismatchedRetained = mk c2 [c1] cBack rpBack cmWithC0Safe
                      coordBad = coordinate pg (MkInventory [rootName] []) [g1]
                                   [MkRequest (Installed s1) g2 t2MismatchedRetained (retiring 1)] in
                  [ ("unchanged after WindowBreakingRetained stays Unchanged",
                      case draft pg (Installed s2Sel) t2Same noAuthorization of
                        Done Unchanged => True
                        _ => False)
                  , ("--contract after WindowBreakingRetained closes the window to AloneSame",
                      case written (draft pg (Installed s2Sel) t2Close contracting) of
                        Found s3 =>
                          printJson (windowJson (snapshotWindow s3)) == printJson (windowJson (WindowAlone AloneSame))
                            && map contractId (snapshotAccepted s3) == [d2]
                        Missing => False)
                  , ("Migrate.Coordinated.coordinate admits WindowBreakingRetained when retained matches surviving ds",
                      case coordOk of
                        Right _ => True
                        Left _ => False)
                  , ("Migrate.Coordinated.coordinate refuses WindowBreakingRetained when target.retained includes retired predecessor",
                      case coordBad of
                        Left (RetainedReads r) => r == rootName
                        _ => False) ]
                Missing => [("selective breaking retirement drafts for follow-up checks", False)] in
          [ ("undeclared breaking change during open window is refused GZ1016",
              refusedWith "GZ1016" d2Refused)
          , ("selective breaking retirement keeps compatible c0 via WindowBreakingRetained and drops c1",
              case written d2Selective of
                Found s2 =>
                  printJson (windowJson (snapshotWindow s2)) == printJson (windowJson (WindowBreakingRetained 1 [d0]))
                    && map contractId (snapshotAccepted s2) == sortBy compareDigest [d0, d2]
                    && readsBack s2
                Missing => False)
          , ("conflicting earlier contract c0 is also dropped -> WindowAlone (AloneBreaking 1)",
              case written d2Conflict of
                Found s2 =>
                  printJson (windowJson (snapshotWindow s2)) == printJson (windowJson (WindowAlone (AloneBreaking 1)))
                    && map contractId (snapshotAccepted s2) == [d2]
                Missing => False)
          , ("missing recorded proof for earlier contract fails closed -> WindowAlone (AloneBreaking 1)",
              case written d2NoProof of
                Found s2 =>
                  printJson (windowJson (snapshotWindow s2)) == printJson (windowJson (WindowAlone (AloneBreaking 1)))
                    && map contractId (snapshotAccepted s2) == [d2]
                Missing => False)
          , ("--contract with RetiresPredecessor closes window even when earlier c0 is compatible",
              case written d2Closed of
                Found s2 =>
                  printJson (windowJson (snapshotWindow s2)) == printJson (windowJson (WindowAlone (AloneBreaking 1)))
                    && map contractId (snapshotAccepted s2) == [d2]
                Missing => False)
          , ("2-gen breaking retirement stays WindowAlone (AloneBreaking 0) unchanged",
              case written d1TwoGen of
                Found s1b =>
                  printJson (windowJson (snapshotWindow s1b)) == printJson (windowJson (WindowAlone (AloneBreaking 0)))
                    && map contractId (snapshotAccepted s1b) == [d1]
                Missing => False)
          , ("reverting to earlier compatible contract c0 while retiring c1 produces no duplicate c0",
              case written d2Revert of
                Found s2 =>
                  printJson (windowJson (snapshotWindow s2)) == printJson (windowJson (WindowAlone (AloneBreaking 1)))
                    && map contractId (snapshotAccepted s2) == [d0]
                Missing => False) ] ++ fourGenChecks ++ followUpChecks
        _ => [("generation 1 snapshots draft for selective retirement tests", False)]
    _ => [("generation 0 snapshots draft for selective retirement tests", False)]

export
main : IO ()
main = do
  pg <- assumePg19
  let results = case (planLocks safeCat, planLocks bothCat) of
        (Done rpSafe, Done rpBoth) => case planLocks backwardCat of
          Done rpBack =>
            snapshotAndCliChecks (recordGeneration rpSafe) (recordGeneration rpBoth) (recordGeneration rpBack)
              ++ draftAndCoordinatedChecks pg safeCat rpSafe bothCat rpBoth backwardCat rpBack
          _ => [("backwardCat plans locks", False)]
        _ => [("safeCat/bothCat plan locks", False)]
  let failed = filter (not . snd) results
  traverse_ (\(name, ok) => putStrLn ((if ok then "PASS: " else "FAIL: ") ++ name)) results
  if null failed
    then putStrLn ("SelectiveRetireTest: " ++ show (length results) ++ "/" ++ show (length results) ++ " PASS")
    else exitFailure
