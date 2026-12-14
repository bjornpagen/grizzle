||| The catalogue planner over real QTI programs (fixtures/modulePathsOf.desc.json: TimebackStored's ModulePath and
||| MediaFile with the inclusion between them, the timeback reader's modulePathsOf and the loader's mediaVerdictsWrite as
||| the QTI request states them, and modulesOf, the reader's key set projected to its modules): the description runs
||| through every stage (schema, policies, programs, bindings, logical IR, constraints, storage, access proofs), and
||| every read is planned against the installation's one index plan. The laws held: each read is planned once, with
||| its one principal's proof; it seeks ModulePath by its key's index, nested under the parameter's rows; a read whose
||| head drops ModulePath's key removes duplicates in its own SELECT (modulesOf); every statement states its ORDER BY.
module CatalogueTest

import Data.List
import Data.List1
import Data.String
import System.File
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Name
import Grizzle.Json
import Grizzle.Desc.Ast
import Grizzle.Desc.Decode
import Grizzle.Sql.Ast
import Grizzle.Sql.Print
import Grizzle.Sql.Advice
import Grizzle.Scalar.Sql
import Grizzle.Logical.Sql
import Grizzle.Logical.Build
import Grizzle.Check.Schema
import Grizzle.Check.Program
import Grizzle.Check.Access
import Grizzle.Analysis.Entails
import Grizzle.Analysis.Storage
import Grizzle.Access.Endpoint
import Grizzle.Access.Program
import Grizzle.Access.Views
import Grizzle.Ddl.Objects
import Grizzle.Plan.Catalogue

%default total

user : String -> Outcome UserName
user s = case userName s of
  IsUserName u => Done u
  NotUserName _ _ => Internal (MkIce ("not a user name: " ++ s))

-- A read spelled as a prepared statement: a relation parameter's arrays are its parameters in heading order; no
-- scalar parameter, claim or stamp is read by these programs.
spellingOf : CheckedSchema -> CatalogRender -> Spelling
spellingOf cs cat = MkSpelling cat stmt rows (indexName cs)
  where
    stmt : DeclPath -> StatementSpelling
    stmt _ = MkStatementSpelling (\_, _ => EVar (spell (Variable 0))) (\_, _ => EVar (spell (Variable 1)))
               (\_, _, _ => Internal (MkIce "a claim in the test spelling")) (EVar (spell (Variable 2)))
    rows : DeclPath -> String -> Heading -> List1 (SqlExpr NotNull)
    rows _ _ h = case attributes h of
      [] => EParam 0 ::: []
      (_ :: as) => EParam 0 ::: zipWith (\k, _ => EParam k) [1 .. length as] as

renderOf : CheckedSchema -> Outcome CatalogRender
renderOf cs = andThen (catalogOf (checkedDesc cs)) (\cat => andThen (user "timeback") (\root =>
  case sumFree cat of
    SumFree p => baseRender cat (MkSqlNames root (\_ => spellIn (UserSchema root) (UserRelation root))) (NoSums p)
    HoldsSums => Internal (MkIce "the fixture declares no sum")))

record Read where
  constructor MkRead
  name : String
  principals : Nat
  sql : String
  advice : String

readsOf : List (PlannedRead v) -> List Read
readsOf = map (\r => MkRead (case readRef r of MkProgramRef (MkDeclPath _ q) _ => q.name) (length (neToList (readProofs r)))
                            (printSelect (readStatement r)) (printAdvice (readAdvice r)))

-- Every stage in order, the first refusal ending it.
planned : SemanticDesc -> Outcome (List Read)
planned d =
  andThen (checkSchema d) $ \cs =>
  andThen (checkPolicies cs) $ \cp =>
  andThen (admitPrograms cs) $ \ap =>
  andThen (checkBindings cp ap) $ \cb =>
  andThen (buildLogical cs cp ap cb) $ \ls =>
  andThen (entailConstraints cs ls) $ \cpl =>
  andThen (decideStorage cs cpl ls) $ \sp =>
  andThen (proveAccess cs cp cpl sp ls) $ \proofs =>
  andThen (renderOf cs) $ \cat =>
  mapOutcome (\pc => readsOf (plannedReads pc)) (planCatalogue cs ls proofs (spellingOf cs cat))

seeksKey : Read -> Bool
seeksKey r = isInfixOf "INDEX_SCAN(g_1 \"TimebackLists\".\"ModulePath_pkey\")" r.advice
             && isInfixOf "NESTED_LOOP_PLAIN(g_1)" r.advice && isInfixOf "JOIN_ORDER(g_0 g_1)" r.advice

checks : List Read -> List String
checks rs =
  (if map (.name) rs == ["timeback_reader_app_reader_modulePathsOf", "timeback_reader_app_reader_modulesOf"] then []
     else ["the reads planned are " ++ show (map (.name) rs)])
  ++ concatMap (\r => (if r.principals == 1 then [] else [r.name ++ ": proofs of " ++ show r.principals ++ " principals"])
                      ++ (if seeksKey r then [] else [r.name ++ ": does not seek ModulePath's key: " ++ r.advice])
                      ++ (if isInfixOf " ORDER BY " r.sql then [] else [r.name ++ ": states no ORDER BY: " ++ r.sql])) rs
  ++ concatMap (\r => if r.name == "timeback_reader_app_reader_modulesOf" && not (isPrefixOf "SELECT DISTINCT " r.sql)
                        then [r.name ++ ": a head dropping the key keeps duplicates: " ++ r.sql] else []) rs

||| The fixture's failures, none when every law holds.
export covering
catalogueFailures : IO (List String)
catalogueFailures = do
  Right text <- readFile "fixtures/modulePathsOf.desc.json"
    | Left e => pure ["fixtures/modulePathsOf.desc.json is unreadable: " ++ show e]
  pure (case decodeInputBytes (bytesFromUtf8 text) of
    NotDecoded u => ["the fixture does not decode at " ++ printJsonPath u.path ++ ": " ++ u.message]
    Decoded i => case planned i.description of
      Done rs => checks rs
      Refused (MkNonEmpty r rs) => map formatRefusal (r :: rs)
      Internal ice => ["internal: " ++ ice.iceMessage])
