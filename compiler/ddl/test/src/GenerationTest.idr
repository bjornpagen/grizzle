module GenerationTest

-- Migrate.Generation's and Migrate.Retire's rules as an executable (`build/exec/grizzle-generations-test`, run first by
-- pg19-generations.sh): each case names its expected outcome, so a checker that admits what it must refuse (or refuses
-- what it must admit) exits 1. Each refusal has its passing copy. (Digest equality is not public, so these are runtime
-- checks, not reductions.)

import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import System
import Grizzle.Json
import Grizzle.Encoding.Sha256
import Grizzle.Migrate.Generation
import Grizzle.Migrate.Retire

%default total

parameters (kq, km, ka, kt : InstallationKey)
  isAppends : AppendCheck l a -> Bool
  isAppends (Appends _) = True
  isAppends (AppendRefused _) = False

  refusal : AppendCheck l a -> String
  refusal (Appends _) = "appends"
  refusal (AppendRefused (ForeignHistory _ _)) = "foreign"
  refusal (AppendRefused (OtherHistory _ _)) = "other-history"
  refusal (AppendRefused (HeadMoved _ _)) = "head-moved"
  refusal (AppendRefused (FreshOverHistory _ _)) = "fresh-over-history"
  refusal (AppendRefused (NoHistoryToFollow _ _)) = "no-history"
  refusal (AppendRefused (AlreadyApplied _)) = "replay"


  d0, d1, d2 : Digest
  d0 = sha256 (bytesFromUtf8 "0")
  d1 = sha256 (bytesFromUtf8 "1")
  d2 = sha256 (bytesFromUtf8 "2")

  f0, f1, f2 : Applied
  f0 = MkApplied "0000_first" d0
  f1 = MkApplied "0001_split" d1
  f2 = MkApplied "0002_more" d2

  history : HistoryRead
  history = HistoryAt kq f0 f1 [f0.folder, f1.folder]

  -- The key grammar.

  keyRefused : KeyCheck -> String
  keyRefused (IsKey _) = "key"
  keyRefused (NotKey _ KeyEmpty) = "empty"
  keyRefused (NotKey _ (KeyNotLowerFirst _)) = "first"
  keyRefused (NotKey _ (KeyNotLowerOrDigit _)) = "char"
  keyRefused (NotKey _ (KeyTooLong _)) = "long"
  keyRefused (NotKey _ (KeyReserved _)) = "reserved"


  -- The history: identity is the declared key plus its history, never a layer.
  -- An added layer or a reordered root leaves key and history equal: the append follows the same history.
  -- Control: identity taken from a layer name ("timeback", the new top layer) is a foreign history, refused.
  -- A history whose first folder is another's is refused.
  -- A predecessor other than the recorded head (a migration generated from a stale snapshot) is refused.
  -- Replay of the applied head is refused, never applied twice.
  -- A fresh install over an existing history is refused (no fresh history on rename).

  -- Generations.
  analytics : ConsumerRole
  analytics = MkConsumerRole ka "rollup"

  export1, export1b : ExportEntry
  export1 = MkExportEntry "issueditem" [analytics] d1 (JObject [("name", JString "issueditem"), ("definition", JString "1")])
  export1b = MkExportEntry "issueditem" [analytics] d2 (JObject [("name", JString "issueditem"), ("definition", JString "2")])

  g1 : InterfaceGen
  g1 = MkInterfaceGen km 1 [export1]

  g2 : InterfaceGen
  g2 = MkInterfaceGen km 2 [export1b]

  settled : Window
  settled = Settled g1

  opened : Window
  opened = Transition g1 g2 Refl Refl

  admission : Admission w i -> String
  admission (Admits _) = "admits"
  admission (WrongOwner _ _) = "wrong-owner"
  admission (NotLive _) = "not-live"
  admission (NoSuchExport _) = "no-export"
  admission (NotReleased _ _) = "not-released"

  imp : InstallationKey -> Nat -> ConsumerRole -> ImportRef
  imp owner n r = MkImportRef owner "issueditem" n r

  -- An equally shaped export bound to another owner is refused, typed.
  -- A role the export is not released to, and the same login role of another installation, are refused.

  proposal : Proposed w -> String
  proposal Unchanged = "unchanged"
  proposal (Opens _ _) = "opens"
  proposal (TransitionOpen _ _ _) = "refused"

  -- No new incompatible change while a transition is opened; restating the opened next generation moves nothing.

  -- Retirement: each recorded blocker holds generation 1; a missing or unreadable record holds it too.
  ref1, ref2 : GenRef
  ref1 = MkGenRef km 1
  ref2 = MkGenRef km 2

  clean : SwitchFacts
  clean = MkSwitchFacts [(ka, Rows (MkNonEmpty ref2 []), NoRows)] NoRows NoRows

  discharged : Discharge x n -> String
  discharged (IsDischarged _) = "discharged"
  discharged (Blocked _) = "blocked"


  checks : List (String, Bool)
  checks =
    [ ("keyQti", (isAppends (checkAppend NoHistory (First kq f0))) == True)
    , ("keyUnderscore", (keyRefused (installationKey "qti_pie")) == "char")
    , ("keyUpper", (keyRefused (installationKey "Qti")) == "first")
    , ("keyReserved", (keyRefused (installationKey "grizzle")) == "reserved")
    , ("sameKeyFollows", (refusal (checkAppend history (After kq f0 f1 f2))) == "appends")
    , ("layerNameForks", (refusal (checkAppend history (After kt f0 f1 f2))) == "foreign")
    , ("otherHistory", (refusal (checkAppend history (After kq f1 f1 f2))) == "other-history")
    , ("staleHead", (refusal (checkAppend history (After kq f0 f0 f2))) == "head-moved")
    , ("replay", (refusal (checkAppend history (After kq f0 f0 f1))) == "replay")
    , ("replayEarlier", (refusal (checkAppend history (After kq f0 f1 f0))) == "replay")
    , ("adoptFresh", (refusal (checkAppend NoHistory (Adopt kq f0 d0 f1))) == "appends")
    , ("adoptOver", (refusal (checkAppend history (Adopt kq f0 d0 f1))) == "fresh-over-history")
    , ("followBaseline", (refusal (checkAppend (HistoryAt kq f0 f1 [f0.folder, f1.folder]) (After kq f0 f1 f2))) == "appends")
    , ("skipBaseline", (refusal (checkAppend (HistoryAt kq f0 f1 [f0.folder, f1.folder]) (After kq f0 f0 f2))) == "head-moved")
    , ("freshOver", (refusal (checkAppend history (First kq f0))) == "fresh-over-history")
    , ("admitsLive", (admission (admit opened (imp km 1 analytics))) == "admits")
    , ("admitsNext", (admission (admit opened (imp km 2 analytics))) == "admits")
    , ("wrongOwner", (admission (admit opened (imp kq 1 analytics))) == "wrong-owner")
    , ("notLive", (admission (admit settled (imp km 2 analytics))) == "not-live")
    , ("deniedRole", (admission (admit settled (imp km 1 (MkConsumerRole ka "staff")))) == "not-released")
    , ("deniedInstallation", (admission (admit settled (imp km 1 (MkConsumerRole kq "rollup")))) == "not-released")
    , ("sameStays", (proposal (propose settled [export1])) == "unchanged")
    , ("changeOpens", (proposal (propose settled [export1b])) == "opens")
    , ("noThird", (proposal (propose opened [export1])) == "refused")
    , ("openStays", (proposal (propose opened [export1b])) == "unchanged")
    , ("dischargesClean", (discharged (discharge km 1 clean)) == "discharged")
    , ("readerBlocks", (discharged (discharge km 1
                     ({ consumers := [(ka, Rows (MkNonEmpty ref1 []), NoRows)] } clean))) == "blocked")
    , ("unrecordedSnapshot", (discharged (discharge km 1
                     ({ consumers := [(ka, Unrecorded "no migration_history", NoRows)] } clean))) == "blocked")
    , ("rollbackBlocks", (discharged (discharge km 1
                     ({ consumers := [(ka, Rows (MkNonEmpty ref2 []), Rows (MkNonEmpty ("c1", [ref1]) []))] } clean))) == "blocked")
    , ("denBlocks", (discharged (discharge km 1
                     ({ den := Rows (MkNonEmpty (MkDenBinding "root 7" Unended [ref1]) []) } clean))) == "blocked")
    , ("endedDenDischarges", (discharged (discharge km 1
                     ({ den := Rows (MkNonEmpty (MkDenBinding "root 7" Ended [ref1]) []) } clean))) == "discharged")
    , ("denUnreadable", (discharged (discharge km 1 ({ den := Unreadable "permission denied" } clean))) == "blocked")
    , ("leaseBlocks", (discharged (discharge km 1
                     ({ images := Rows (MkNonEmpty (MkImageLease "img" Leased [ref1]) []) } clean))) == "blocked")
    , ("lapsedDischarges", (discharged (discharge km 1
                     ({ images := Rows (MkNonEmpty (MkImageLease "img" Lapsed [ref1]) []) } clean))) == "discharged")
    , ("leaseUnrecorded", (discharged (discharge km 1 ({ images := Unrecorded "no binding_lease" } clean))) == "blocked")
    ]

report : List (String, Bool) -> IO ()
report checks = do
  let failed = map fst (filter (not . snd) checks)
  case failed of
    [] => putStrLn ("grizzle-generations-test: " ++ show (length checks) ++ " checks passed")
    _ => do
      putStrLn ("grizzle-generations-test: failed " ++ show failed)
      exitWith (ExitFailure 1)

main : IO ()
main = case (installationKey "qti", installationKey "metis", installationKey "analytics", installationKey "timeback") of
  (IsKey q, IsKey m, IsKey a, IsKey t) => report (checks q m a t)
  _ => do
    putStrLn "grizzle-generations-test: a test key did not parse"
    exitWith (ExitFailure 1)
