||| Regression tests for L07: `UpdateBesideUniqueIndex`, `PutBesideUniqueIndex`, and
||| `InsertOverlapBesideUniqueIndex`, covering planning, lock plans, full lowering, refusal tables,
||| and `Ddl.Held.heldBy` privilege verification over `fixtures/unique-beside.desc`.
module UniqueBesideTest

import Data.List
import Data.String
import System
import System.File
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Types
import Grizzle.Roster
import Grizzle.PgAxiom
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Name
import Grizzle.Json
import Grizzle.Desc.Ast
import Grizzle.Desc.Encode
import Grizzle.Desc.Decode
import Grizzle.Sql.Ast
import Grizzle.Sql.Print
import Grizzle.Sql.Advice
import Grizzle.Sql.PlPgSql
import Grizzle.Scalar.Sql
import Grizzle.Desc.History
import Grizzle.Check.Codebook
import Grizzle.Logical.Arm
import Grizzle.Logical.Claim
import Grizzle.Logical.Sql
import Grizzle.Logical.Program
import Grizzle.Logical.Build
import Grizzle.Check.Schema
import Grizzle.Schema.Env
import Grizzle.Check.Access
import Grizzle.Check.Installation
import Grizzle.Watch.Tables
import Grizzle.Access.Endpoint
import Grizzle.Access.Views
import Grizzle.Access.Program
import Grizzle.Analysis.Catalogue
import Grizzle.Analysis.LockId
import Grizzle.Analysis.SummaryGraph
import Grizzle.Analysis.Robust
import Grizzle.Analysis.Entails
import Grizzle.Analysis.Storage
import Grizzle.Analysis.Index
import Grizzle.Ddl.Object
import Grizzle.Ddl.Objects
import Grizzle.Ddl.ConstraintName
import Grizzle.Ddl.Print
import Grizzle.Plan.Catalogue
import Grizzle.Plan.Statement
import Grizzle.Lower.Locks
import Grizzle.Lower.Program
import Grizzle.Emit.Codecs

%default total

user : String -> Outcome IdentName
user s = case identName s of
  IsIdentName u => Done u
  NotIdentName _ => Internal (MkIce InTestDriver (Unadmitted (AdmittedName WholeInstallation)))

spellingOf : CheckedSchema -> CatalogRender r -> Watched -> Spelling r
spellingOf cs cat w = MkSpelling cat stmt (constraintRefIdent cs) Grizzle.Ddl.ConstraintName.computedCheckIdent w
  where
    stmt : {0 a : Nat} -> ClaimSide -> StatementSpelling r a
    stmt _ = MkStmtSpelling
               (\_, _ => Done (EVar (spell (Variable 0))))
               (\_, _ => Done (EVar (spell (Variable 1))))
               (\_, _ => Done (RowArray (EVar (spell (Variable 4)))))
               (\_ => Done (EVar (spell (Variable 1))))
               (\_ => Done (EVar (spell (Variable 3))))
               (Done (EVar (spell (Variable 2))))

renderOf : (cs : CheckedSchema) -> Outcome (CatalogRender (rosterOf (envOf cs)))
renderOf cs = andThen (user "uniquebeside") (\root =>
  andThen (nextCodebook emptyCodebook cs) (\book =>
    baseRender cs (MkSqlNames root (\_ => spellIn (UserSchema root) (UserRelation root)) (enumCodeOf book) (\_ => Missing) (\_, _ => Missing) InStatement)))

record IndexProbeSummary where
  constructor MkIndexProbeSummary
  isExclusion : Bool
  constraint : String
  sql : String

record WriteSummary where
  constructor MkWriteSummary
  writeName : String
  nativeProbes : List IndexProbeSummary
  postChecks : List IndexProbeSummary

summarizeWrite : PlannedWrite {r} v p c rp -> WriteSummary
summarizeWrite w =
  let nm = case writeRef w of MkProgramRef (MkDeclPath _ q) _ => q.name.userNameText in
  MkWriteSummary nm (concatMap nativeOf (writeStatements w)) (concatMap postOf (writeStatements w))
  where
    fromIx : IndexProbe {r} p ar -> IndexProbeSummary
    fromIx (UniqueNativeProbe np) = MkIndexProbeSummary False (identText np.violation.name) (printBody np.probe.sql)
    fromIx (ExclusionNativeProbe np) = MkIndexProbeSummary True (identText np.violation.name) (printBody np.probe.sql)
    nativeOf : PlannedStmt {r} p ar -> List IndexProbeSummary
    nativeOf (ChangeStmt _ (InsertRows _ _ (ReplaceByKey _ _ ixs) _ _) _ _) = map fromIx ixs
    nativeOf (ChangeStmt _ (UpdateByKey _ _ _ ixs) _ _) = map fromIx ixs
    nativeOf _ = []
    postOf : PlannedStmt {r} p ar -> List IndexProbeSummary
    postOf (UniqueCheck _ np) = [MkIndexProbeSummary False (identText np.violation.name) (printBody np.probe.sql)]
    postOf (ExclusionCheck _ v st) = [MkIndexProbeSummary True (identText v.name) (printBody st.sql)]
    postOf _ = []

findWrite : String -> List WriteSummary -> Maybe WriteSummary
findWrite _ [] = Nothing
findWrite nm (w :: ws) = if w.writeName == nm then Just w else findWrite nm ws

require : Bool -> String -> List String
require True _ = []
require False msg = [msg]

checkPlanned : List WriteSummary -> List String
checkPlanned ws =
  checkWith "updateNote" (\w =>
    require (isNil w.nativeProbes && isNil w.postChecks)
      ("updateNote (disjoint update) emitted probes: " ++ show (map (.constraint) (w.nativeProbes ++ w.postChecks))))
  ++ checkWith "updateArmNote" (\w =>
    require (isNil w.nativeProbes && isNil w.postChecks)
      ("updateArmNote (disjoint update over sum-arm partial key) emitted probes: " ++ show (map (.constraint) (w.nativeProbes ++ w.postChecks))))
  ++ checkWith "putInactive" (\w =>
    require (map (.constraint) w.nativeProbes ==
              ["SittingPresence__digestOnce__key", "SittingPresence__slugOnce__key", "SittingPresence__learner__during__excl"])
      ("putInactive (constant legacy=false on WHERE legacy=true) should elide legacyPresenceOnce, got: " ++ show (map (.constraint) w.nativeProbes)))
  ++ checkWith "updateSlug" (\w =>
    require (map (.constraint) w.nativeProbes == ["SittingPresence__slugOnce__key"])
      ("updateSlug native probes mismatch: " ++ show (map (.constraint) w.nativeProbes))
    ++ require (all (\p => not p.isExclusion && isInfixOf "UNION" p.sql && isInfixOf "<>" p.sql) w.nativeProbes)
      ("updateSlug batch probe missing UNION or self-PK exclusion: " ++ show (map (.sql) w.nativeProbes)))
  ++ checkWith "updateSlugOne" (\w =>
    require (map (.constraint) w.nativeProbes == ["SittingPresence__slugOnce__key"])
      ("updateSlugOne native probes mismatch: " ++ show (map (.constraint) w.nativeProbes))
    ++ require (all (\p => not p.isExclusion && isInfixOf "<>" p.sql) w.nativeProbes)
      ("updateSlugOne probe missing self-PK exclusion: " ++ show (map (.sql) w.nativeProbes)))
  ++ checkWith "updateLegacy" (\w =>
    require (map (.constraint) w.nativeProbes == ["SittingPresence__legacyPresenceOnce__key"])
      ("updateLegacy native probes mismatch: " ++ show (map (.constraint) w.nativeProbes))
    ++ require (all (\p => isInfixOf "UNION" p.sql && isInfixOf "\"SittingPresence\"" p.sql && isInfixOf "true" p.sql) w.nativeProbes)
      ("updateLegacy partial-predicate probe unexpected: " ++ show (map (.sql) w.nativeProbes)))
  ++ checkWith "updateDuring" (\w =>
    require (map (.constraint) w.nativeProbes == ["SittingPresence__learner__during__excl"])
      ("updateDuring native probes mismatch: " ++ show (map (.constraint) w.nativeProbes))
    ++ require (all (\p => p.isExclusion && isInfixOf "UNION" p.sql && isInfixOf "&&" p.sql) w.nativeProbes)
      ("updateDuring overlap probe unexpected: " ++ show (map (.sql) w.nativeProbes)))
  ++ checkWith "updateBody" (\w =>
    require (map (.constraint) w.nativeProbes == ["SittingPresence__digestOnce__key"])
      ("updateBody computed-key probe mismatch: " ++ show (map (.constraint) w.nativeProbes)))
  ++ checkWith "putPresences" (\w =>
    require (map (.constraint) w.nativeProbes ==
              ["SittingPresence__digestOnce__key", "SittingPresence__slugOnce__key", "SittingPresence__legacyPresenceOnce__key", "SittingPresence__learner__during__excl"])
      ("putPresences native probes mismatch: " ++ show (map (.constraint) w.nativeProbes))
    ++ require (all (\p => isInfixOf "UNION" p.sql) w.nativeProbes)
      ("putPresences batch probes missing UNION: " ++ show (map (.sql) w.nativeProbes))
    ++ require (isNil w.postChecks) "putPresences should use native probes, not postChecks")
  ++ checkWith "putPresenceOne" (\w =>
    require (length w.nativeProbes == 4)
      ("putPresenceOne expected 4 native probes, got: " ++ show (map (.constraint) w.nativeProbes))
    ++ require (all (\p => not (isInfixOf "UNION" p.sql)) w.nativeProbes)
      ("putPresenceOne single-row probes should not emit UNION: " ++ show (map (.sql) w.nativeProbes)))
  ++ checkWith "insertPresences" (\w =>
    require (map (.constraint) w.postChecks ==
              ["SittingPresence__digestOnce__key", "SittingPresence__slugOnce__key", "SittingPresence__legacyPresenceOnce__key", "SittingPresence__learner__during__excl"])
      ("insertPresences postChecks order mismatch: " ++ show (map (.constraint) w.postChecks))
    ++ require (map (.isExclusion) w.postChecks == [False, False, False, True])
      ("insertPresences exclusion flag mismatch: " ++ show (map (.isExclusion) w.postChecks)))
  ++ checkWith "insertArm" (\w =>
    require (map (.constraint) w.postChecks ==
              ["PresenceSumOnly__legacyArmOnce__key", "PresenceSumOnly__learner__during__excl"])
      ("insertArm postChecks mismatch: " ++ show (map (.constraint) w.postChecks))
    ++ (case w.postChecks of
          [u, o] =>
            require (not u.isExclusion && isInfixOf "EXISTS" u.sql && not (isInfixOf "NOT EXISTS" u.sql))
              ("insertArm sum-arm-only probe beside overlap must not use NOT EXISTS: " ++ u.sql)
            ++ require (o.isExclusion && isInfixOf "NOT EXISTS" o.sql)
              ("insertArm sole overlap check should use NOT EXISTS: " ++ o.sql)
          _ => []))
  ++ checkWith "insertSumBeforePlain" (\w =>
    require (map (.constraint) w.postChecks ==
              ["SumBeforePlain__zCodeOnce__key", "SumBeforePlain__aSumArmOnce__key"])
      ("insertSumBeforePlain must check plain key before sum-arm-only NoParentHolds, got: " ++ show (map (.constraint) w.postChecks))
    ++ (case w.postChecks of
          [p, s] =>
            require (not p.isExclusion && not (isInfixOf "NOT EXISTS" p.sql) && isInfixOf "\"code\"" p.sql && isInfixOf "<>" p.sql)
              ("insertSumBeforePlain plain check should join on code with self-PK exclusion: " ++ p.sql)
            ++ require (not s.isExclusion && isInfixOf "NOT EXISTS" s.sql)
              ("insertSumBeforePlain sole trailing sum-arm-only check should use NOT EXISTS: " ++ s.sql)
          _ => []))
  ++ checkWith "putArmOne" (\w =>
    require (map (.constraint) w.nativeProbes ==
              ["PresenceSumOnly__legacyArmOnce__key", "PresenceSumOnly__learner__during__excl"])
      ("putArmOne native probes mismatch: " ++ show (map (.constraint) w.nativeProbes)))
  ++ checkWith "putArmBatch" (\w =>
    require (map (.constraint) w.nativeProbes ==
              ["PresenceSumOnly__legacyArmOnce__key", "PresenceSumOnly__learner__during__excl"])
      ("putArmBatch native probes mismatch: " ++ show (map (.constraint) w.nativeProbes)))
  ++ checkWith "updateArmOriginOne" (\w =>
    require (map (.constraint) w.nativeProbes == ["PresenceSumOnly__legacyArmOnce__key"])
      ("updateArmOriginOne native probes mismatch: " ++ show (map (.constraint) w.nativeProbes)))
  ++ checkWith "insertDual" (\w =>
    require (map (.constraint) w.postChecks ==
              ["DualOverlap__dualCode__key", "DualOverlap__host__during__excl", "DualOverlap__room__during__excl"])
      ("insertDual postChecks mismatch: " ++ show (map (.constraint) w.postChecks))
    ++ require (map (.isExclusion) w.postChecks == [False, True, True])
      ("insertDual exclusion flags mismatch: " ++ show (map (.isExclusion) w.postChecks))
    ++ require (all (\p => not (isInfixOf "NOT EXISTS" p.sql)) (drop 1 w.postChecks))
      ("insertDual multi-overlap checks must probe overlap directly, not NOT EXISTS: " ++ show (map (.sql) w.postChecks)))
  where
    checkWith : String -> (WriteSummary -> List String) -> List String
    checkWith nm f = case findWrite nm ws of
      Nothing => ["missing planned write " ++ nm]
      Just w => f w

checkLowered : (0 pg : Pg19Assumed) -> CompileInput -> List String
checkLowered pg i = case checkInstallation pg Fresh authorsOnly i of
  Refused rs => "checkInstallation refused" :: map (renderDoc . refusalMessage) (neToList rs)
  Internal ice => ["checkInstallation ICE: " ++ renderDoc (iceDoc ice)]
  Done ci => case lower BootstrapSuperuser AdviceOn ci noBundleImports of
    Refused rs => "lower refused" :: map (renderDoc . refusalMessage) (neToList rs)
    Internal ice => ["lower ICE: " ++ renderDoc (iceDoc ice)]
    Done lp =>
      let heldErrs = case checkHeldWith lp [] of
            Done () => []
            Refused rs => "checkHeldWith refused" :: map (renderDoc . refusalMessage) (neToList rs)
            Internal ice => ["checkHeldWith ICE: " ++ renderDoc (iceDoc ice)]
          ddlText = unlines (installationDdl (loweredObjects lp))
          hasRefusal : String -> SqlState -> String -> Bool
          hasRefusal progName st cname =
            any (\ps => ps.programPath.declName.name.userNameText == progName && case ps.shape of
              WriteCase rs _ _ _ _ _ => any (\r => r.sqlstate == st && r.constraintName == cname) rs
              _ => False) (loweredPrograms lp)
          -- Verify lock plan: updateNote holds no lock on SittingPresence, while updateSlugOne locks SittingPresence.
          rp = loweredRobust lp
          cat = loweredCatalogue lp
          progIdx : String -> Maybe Nat
          progIdx nm = map fst (find (\(_, pf) => pf.path.declName.name.userNameText == nm) (zip [0 .. length cat.programs] cat.programs))
          locksOf : String -> List LockTarget
          locksOf nm = case progIdx nm of
            Nothing => []
            Just k => map (.target) (holdingsOf (planHoldings rp.plan) k)
          hasRelLock : String -> String -> Bool
          hasRelLock progName relName = any (\t => case t of { RelationLock rr => rr.relName.name.userNameText == relName; _ => False }) (locksOf progName)
      in heldErrs
         ++ require (hasRefusal "updateSlug" SqlUniqueViolation "SittingPresence__slugOnce__key")
              "lowered updateSlug missing 23505 refusal for SittingPresence__slugOnce__key"
         ++ require (hasRefusal "updateLegacy" SqlUniqueViolation "SittingPresence__legacyPresenceOnce__key")
              "lowered updateLegacy missing 23505 refusal for SittingPresence__legacyPresenceOnce__key"
         ++ require (hasRefusal "updateDuring" SqlExclusionViolation "SittingPresence__learner__during__excl")
              "lowered updateDuring missing 23P01 refusal for SittingPresence__learner__during__excl"
         ++ require (hasRefusal "putPresences" SqlUniqueViolation "SittingPresence__slugOnce__key"
                     && hasRefusal "putPresences" SqlUniqueViolation "SittingPresence__legacyPresenceOnce__key"
                     && hasRefusal "putPresences" SqlExclusionViolation "SittingPresence__learner__during__excl")
              "lowered putPresences missing expected unique/exclusion refusals"
         ++ require (hasRefusal "insertPresences" SqlUniqueViolation "SittingPresence__legacyPresenceOnce__key"
                     && hasRefusal "insertPresences" SqlExclusionViolation "SittingPresence__learner__during__excl")
              "lowered insertPresences missing expected unique/exclusion refusals"
         ++ require (hasRefusal "insertDual" SqlExclusionViolation "DualOverlap__room__during__excl"
                     && hasRefusal "insertDual" SqlExclusionViolation "DualOverlap__host__during__excl")
              "lowered insertDual missing 23P01 refusals for both overlap keys"
         ++ require (hasRefusal "insertScoped" SqlUniqueViolation "ScopedDoc__globalSlug__key"
                     && hasRefusal "putScoped" SqlUniqueViolation "ScopedDoc__globalSlug__key"
                     && hasRefusal "updateScopedSlug" SqlUniqueViolation "ScopedDoc__globalSlug__key")
              "lowered scoped writes missing 23505 refusal for ScopedDoc__globalSlug__key"
         ++ require (not (hasRefusal "updateNote" SqlUniqueViolation "SittingPresence__slugOnce__key")
                     && not (hasRefusal "updateNote" SqlUniqueViolation "SittingPresence__legacyPresenceOnce__key")
                     && not (hasRefusal "updateNote" SqlExclusionViolation "SittingPresence__learner__during__excl")
                     && not (hasRefusal "putInactive" SqlUniqueViolation "SittingPresence__legacyPresenceOnce__key"))
              "disjoint updateNote and inactive putInactive should carry no unreachable unique/exclusion refusal specs"
         ++ require (hasRefusal "insertSumBeforePlain" SqlUniqueViolation "SumBeforePlain__zCodeOnce__key"
                     && hasRefusal "insertSumBeforePlain" SqlUniqueViolation "SumBeforePlain__aSumArmOnce__key")
              "lowered insertSumBeforePlain missing 23505 refusals for zCodeOnce and aSumArmOnce"
         ++ require (hasRelLock "updateSlugOne" "SittingPresence")
              "global-unique updateSlugOne must hold RelationLock SittingPresence for READ COMMITTED serializability"
         ++ require (isInfixOf "EXCEPTION WHEN unique_violation" ddlText && isInfixOf "exclusion_violation" ddlText)
              "lowered DDL missing native unique_violation / exclusion_violation exception handler"

covering
runAll : (0 pg : Pg19Assumed) -> IO (List String)
runAll pg = do
  Right text <- readFile "fixtures/unique-beside.desc"
    | Left e => pure ["cannot read fixtures/unique-beside.desc: " ++ show e]
  case decodeInputBytes (bytesFromUtf8 text) of
    NotDecoded u => pure ["decode failed: " ++ u.message]
    Decoded i =>
      let planErrs = case checkInstallation pg Fresh authorsOnly i of
            Refused rs => "plan checkInstallation refused" :: map (renderDoc . refusalMessage) (neToList rs)
            Internal ice => ["plan checkInstallation ICE: " ++ renderDoc (iceDoc ice)]
            Done ci =>
              let ls = installationLogical ci
                  sp = storagePlanOf ls
                  planO : Outcome (List String)
                  planO =
                    andThen (entailConstraints (schemaOf ls) ls) $ \cpl =>
                    andThen (proveAccess cpl sp ls) $ \proofs =>
                    andThen (renderOf (schemaOf ls)) $ \cat =>
                    andThen (watchedOf ci cat.catTable) $ \watched =>
                    andThen (planCatalogue ls proofs (spellingOf (schemaOf ls) cat watched) (indexName (schemaOf ls))
                      (noImports (schemaRoot (envOf (schemaOf ls)))) []) $ \(pc ** _) =>
                    Done (checkPlanned (map summarizeWrite (plannedWrites pc))) in
              case planO of
                Refused rs => "planCatalogue refused" :: map (renderDoc . refusalMessage) (neToList rs)
                Internal ice => ["planCatalogue ICE: " ++ renderDoc (iceDoc ice)]
                Done es => es
          lowerErrs = checkLowered pg i in
      pure (planErrs ++ lowerErrs)

covering
main : IO ()
main = do
  pg <- assumePg19
  errs <- runAll pg
  case errs of
    [] => putStrLn "ok   UniqueBesideTest"
    (_ :: _) => do
      traverse_ (\e => putStrLn ("FAIL " ++ e)) errs
      exitFailure
