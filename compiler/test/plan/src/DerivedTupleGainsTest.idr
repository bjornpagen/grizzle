||| Regression test for keyed group-scoped commit-time probes of derived tuple constraints gaining rows otherwise than
||| by a plain positive insert (`DerivedTupleProbe _ RowsGainedOtherwise _`, Plan.Catalogue.tupleGainsAtKeys).
|||
||| Positive fixture (`fixtures/derived-tuple-gains-keyed.desc`):
||| - `OrderTotal_at_least_two`: direct Shape 1 `GroupBy` (`sum(qty)` over `LineItem`) written by `addLines`.
||| - `ThreeOptionsAtLeast` (Metis `PooledOptions` shape): 2-arm `FacetUnion` joining `Task` with `optionCounts`
|||   (`Prompt ⋈ Option` grouped by `(pkg, path, slot)`) written by `admitTask` and `addOptions`.
||| - `PartRange_size_le_last` & `PartRange_at_most_five` (Metis `PartRange` shape): two `Let`-bound `GroupBy`s
|||   (`throughCounts` over `testParts` = `TestPart ▷ adaptiveOnward(TestPart ⋈ AdaptiveSection)` and `memberPlaces`,
|||   joined with `partSizes` over `memberPlaces`) written by `publishTest` and `addMembers`, verifying key propagation
|||   across joined aggregations, antijoin right-side key extraction (`AdaptiveSection`), and subsumption pruning.
|||
||| Negative fixture (`fixtures/derived-tuple-gains-unkeyed.desc`):
||| - `GrandTotal_at_most_ten`: 0-group-key scalar `COUNT(*)` over `Badge` -> still refused `ProbeDerivedGainsOtherwise`.
||| - `BucketTotal_non_negative`: `UpdateOp` on mutable `Ledger` -> still refused `ProbeDerivedGainsOtherwise`.
module DerivedTupleGainsTest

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
import Grizzle.Scalar.Sql
import Grizzle.Desc.History
import Grizzle.Check.Codebook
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
import Grizzle.Analysis.Robust
import Grizzle.Analysis.Entails
import Grizzle.Analysis.Storage
import Grizzle.Analysis.Index
import Grizzle.Ddl.Objects
import Grizzle.Ddl.ConstraintName
import Grizzle.Plan.Catalogue
import Grizzle.Plan.Statement

%default total

user : String -> Outcome IdentName
user s = case identName s of
  IsIdentName u => Done u
  NotIdentName _ => Internal (MkIce InTestDriver (Unadmitted (AdmittedName WholeInstallation)))

placeholderParam : {0 a : Nat} -> (k : ParamKind r) -> Outcome (ParamSql a k)
placeholderParam (ParamScalar _) = Done (EVar (spell (Variable 1)))
placeholderParam (ParamRows _) = Done (RowArray (EVar (spell (Variable 4))))
placeholderParam (ParamPage _) = Done (EVar (spell (Variable 1)))

spellingOf : CheckedSchema -> CatalogRender r -> Watched -> Spelling r
spellingOf cs cat w = MkSpelling cat stmt (constraintRefIdent cs) Grizzle.Ddl.ConstraintName.computedCheckIdent w
  where
    stmt : {0 a : Nat} -> ClaimSide -> StatementSpelling r a
    stmt _ = MkStatementSpelling (\_, _ => Done (EVar (spell (Variable 0)))) (\_, k => placeholderParam k)
               (\_ => Done (EVar (spell (Variable 3)))) (Done (EVar (spell (Variable 2))))

renderOf : (cs : CheckedSchema) -> Outcome (CatalogRender (rosterOf (envOf cs)))
renderOf cs = andThen (user "tuplegroups") (\root =>
  andThen (nextCodebook emptyCodebook cs) (\book =>
    baseRender cs (MkSqlNames root (\_ => spellIn (UserSchema root) (UserRelation root)) (enumCodeOf book) InStatement)))

record ProbeSummary where
  constructor MkProbeSummary
  constraint : String
  sql : String
  advice : String

record WriteSummary where
  constructor MkWriteSummary
  writeName : String
  probes : List ProbeSummary

planWrites : (0 pg : Pg19Assumed) -> SemanticDesc -> Outcome (List WriteSummary)
planWrites pg d =
  andThen (checkInstallation pg Fresh authorsOnly (unspanned d (MkEmitMap []))) $ \ci =>
  let ls = installationLogical ci
      cs = schemaOf ls
      sp = storagePlanOf ls in
  andThen (entailConstraints cs ls) $ \cpl =>
  andThen (proveAccess cpl sp ls) $ \proofs =>
  andThen (renderOf (schemaOf ls)) $ \cat =>
  andThen (watchedOf ci cat.catTable) $ \watched =>
  mapOutcome (\pc => map writeSummary (plannedWrites pc))
    (mapOutcome (.fst) (planCatalogue ls proofs (spellingOf (schemaOf ls) cat watched) (indexName (schemaOf ls))
      (noImports (identNameText (schemaRoot (envOf (schemaOf ls))))) []))
  where
    probeSummary : PlannedProbe {r} p ar -> ProbeSummary
    probeSummary pr = MkProbeSummary (identText pr.violation.name) (printBody pr.probe.sql) (printAdvice pr.probe.advice)

    writeSummary : PlannedWrite {r} v p c rp -> WriteSummary
    writeSummary w =
      let nm = case writeRef w of MkProgramRef (MkDeclPath _ q) _ => q.name.userNameText in
      MkWriteSummary nm (map probeSummary (writeProbes w))

checkKeyed : List WriteSummary -> List String
checkKeyed ws =
  checkWrite "addLines" "OrderTotal_at_least_two" 1
    ["GROUP BY", "sum(", "LineItem__pkey"]
  ++ checkWrite "addOptions" "ThreeOptionsAtLeast" 1
    ["GROUP BY", "count(", "Prompt__pkey", "Option__pkey", "Task__pkey"]
  ++ checkWrite "admitTask" "ThreeOptionsAtLeast" 5
    ["GROUP BY", "count(", "Prompt__pkey", "Option__pkey", "Task__pkey"]
  ++ checkWrite "publishTest" "PartRange_size_le_last" 3
    ["GROUP BY", "count(", "NOT EXISTS", "TestPart__pkey", "AdaptiveSection__pkey", "TestMember__pkey"]
  ++ checkWrite "publishTest" "PartRange_at_most_five" 3
    ["GROUP BY", "count(", "NOT EXISTS", "TestPart__pkey", "AdaptiveSection__pkey", "TestMember__pkey"]
  ++ checkWrite "addMembers" "PartRange_size_le_last" 1
    ["GROUP BY", "count(", "NOT EXISTS", "TestPart__pkey", "AdaptiveSection__pkey", "TestMember__pkey"]
  ++ checkWrite "addMembers" "PartRange_at_most_five" 1
    ["GROUP BY", "count(", "NOT EXISTS", "TestPart__pkey", "AdaptiveSection__pkey", "TestMember__pkey"]
  where
    checkWrite : String -> String -> Nat -> List String -> List String
    checkWrite wn cn wantCount required = case filter (\w => w.writeName == wn) ws of
      [w] =>
        let ps = filter (\p => p.constraint == cn) w.probes
            combined = concatMap (\p => p.sql ++ " " ++ p.advice ++ "\n") ps in
        (if length ps == wantCount then []
         else [wn ++ " has " ++ show (length ps) ++ " probes for " ++ cn ++ ", expected " ++ show wantCount])
        ++ concatMap (\p => if isInfixOf "SEQ_SCAN(" p.advice then [wn ++ "/" ++ cn ++ " advises SEQ_SCAN: " ++ p.advice] else []) ps
        ++ concatMap (\tok => if isInfixOf tok combined then [] else [wn ++ "/" ++ cn ++ " missing " ++ tok ++ " in: " ++ combined]) required
      other => [wn ++ " planned " ++ show (length other) ++ " times, expected 1"]

covering
runPositive : (0 pg : Pg19Assumed) -> IO (List String)
runPositive pg = do
  Right text <- readFile "fixtures/derived-tuple-gains-keyed.desc"
    | Left e => pure ["keyed fixture unreadable: " ++ show e]
  pure $ case decodeInputBytes (bytesFromUtf8 (trim text)) of
    NotDecoded u => ["keyed fixture decode failed at " ++ printJsonPath u.path ++ ": " ++ u.message]
    Decoded i => case planWrites pg i.description of
      Done ws => checkKeyed ws
      Refused (MkNonEmpty r rs) => map (\x => "keyed fixture refused: " ++ renderDoc (refusalMessage x)) (r :: rs)
      Internal ice => ["keyed fixture internal: " ++ renderDoc (iceDoc ice)]

covering
runNegative : (0 pg : Pg19Assumed) -> IO (List String)
runNegative pg = do
  Right text <- readFile "fixtures/derived-tuple-gains-unkeyed.desc"
    | Left e => pure ["unkeyed fixture unreadable: " ++ show e]
  pure $ case decodeInputBytes (bytesFromUtf8 (trim text)) of
    NotDecoded u => ["unkeyed fixture decode failed at " ++ printJsonPath u.path ++ ": " ++ u.message]
    Decoded i => case planWrites pg i.description of
      Done _ => ["unkeyed fixture planned, expected 2x ProbeDerivedGainsOtherwise"]
      Refused (MkNonEmpty r rs) =>
        let msgs = map (renderDoc . refusalMessage) (r :: rs)
            gains = filter (isInfixOf "planning a probe of the rows a derived relation gains otherwise than by an insert") msgs in
        if length gains == 2 && length msgs == 2 then []
        else ["unkeyed fixture expected 2x ProbeDerivedGainsOtherwise, got: " ++ show msgs]
      Internal ice => ["unkeyed fixture internal: " ++ renderDoc (iceDoc ice)]

covering
main : IO ()
main = do
  pg <- assumePg19
  pos <- runPositive pg
  neg <- runNegative pg
  case pos ++ neg of
    [] => putStrLn "DerivedTupleGainsTest: PASS (keyed direct/joined/antijoin GroupBy + 2x fail-closed unkeyed/update)"
    fs => do
      putStrLn ("FAIL DerivedTupleGainsTest: " ++ show (length fs) ++ " failures")
      traverse_ (\f => putStrLn ("  " ++ f)) fs
      exitFailure
