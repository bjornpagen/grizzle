||| Analysis.Catalogue's catalogueOf against hand-checked catalogues. Each case is a description of the corpus, run
||| through the schema checker, the program and policy checks and the logical builder, and its catalogue: printed in the
||| snapshot's canonical JSON, it must equal the case's expected catalogue as catalogueFromJson reads it (so the
||| expected text is itself a catalogue the snapshot can hold), and Analysis.Robust must plan its locks. The expected
||| catalogues are written by hand from the descriptions, never from catalogueOf's output.
module CatalogueOfTest

import Data.List
import Data.String
import System
import System.File
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Types
import Grizzle.Json
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Desc.Ast
import Grizzle.Desc.Decode
import Grizzle.Check.Schema
import Grizzle.Check.Program
import Grizzle.Check.Access
import Grizzle.Logical.Build
import Grizzle.Analysis.Catalogue
import Grizzle.Analysis.Robust

%default total

-- The catalogue of a description, or why there is none.
catalogueOfText : String -> Either String Catalogue
catalogueOfText text = case decodeInputBytes (bytesFromUtf8 text) of
  NotDecoded _ => Left "the description does not decode"
  Decoded i =>
    phase "the schema check" (checkSchema i.description) (\cs =>
    phase "the policy check" (checkPolicies cs) (\cp =>
    phase "the program check" (admitPrograms cs) (\ap =>
    phase "the bindings" (checkBindings cp ap) (\cb =>
    phase "the logical builder" (buildLogical cs cp ap cb) (\ls =>
    phase "catalogueOf" (catalogueOf cs ls) Right)))))
  where
    phase : String -> Outcome a -> (a -> Either String b) -> Either String b
    phase _ (Done x) k = k x
    phase what (Refused rs) _ = Left (what ++ " refused: " ++ joinBy "; " (map formatRefusal (neToList rs)))
    phase what (Internal (MkIce m)) _ = Left (what ++ " failed: " ++ m)

-- The expected catalogue, as the snapshot's reader reads it, printed canonically.
expectedText : String -> Either String String
expectedText text = case readCanonical (bytesFromUtf8 text) of
  Canonical j => case catalogueFromJson j of
    Found c => Right (printJson (catalogueJson c))
    Missing => Left "the expected text is no catalogue"
  NotCanonical _ => Left "the expected text is not canonical JSON"

record Case where
  constructor MkCase
  label : String
  description : String
  expected : String

cases : List Case
cases =
  [ MkCase "e2e: a read joining two insert-only relations, a batch insert under a native foreign key"
      "../../core/test/desc-corpus/e2e-v1-0.desc" "golden/catalogue/e2e-v1-0.json"
  , MkCase "e2e over a mutable Item: a batch insert bound to its lock group, the set-wise check's parent probe"
      "golden/catalogue/mutable-items.desc" "golden/catalogue/mutable-items.json"
  ]

covering
runCase : Case -> IO Bool
runCase c = do
  Right desc <- readFile c.description
    | Left _ => do putStrLn ("FAIL " ++ c.label ++ ": cannot read " ++ c.description); pure False
  Right want <- readFile c.expected
    | Left _ => do putStrLn ("FAIL " ++ c.label ++ ": cannot read " ++ c.expected); pure False
  case (catalogueOfText (trim desc), expectedText (trim want)) of
    (Right got, Right w) =>
      let g = printJson (catalogueJson got) in
      if g == w then case planLocks got of
          Done _ => do putStrLn ("ok   " ++ c.label ++ " (and its lock plan)"); pure True
          Refused rs => do putStrLn ("FAIL " ++ c.label ++ ": its lock plan was refused: " ++ joinBy "; " (map formatRefusal (neToList rs))); pure False
          Internal (MkIce m) => do putStrLn ("FAIL " ++ c.label ++ ": its lock plan failed: " ++ m); pure False
      else do putStrLn ("FAIL " ++ c.label ++ "\n  got      " ++ g ++ "\n  expected " ++ w); pure False
    (Left why, _) => do putStrLn ("FAIL " ++ c.label ++ ": " ++ why); pure False
    (_, Left why) => do putStrLn ("FAIL " ++ c.label ++ ": " ++ why); pure False

covering
main : IO ()
main = do
  oks <- traverse runCase cases
  if all id oks then exitSuccess else exitFailure
