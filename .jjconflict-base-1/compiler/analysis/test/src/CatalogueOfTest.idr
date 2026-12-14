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
    step "the schema check" (checkSchema i.description) (\cs =>
    step "the policy check" (checkPolicies cs) (\cp =>
    step "the program check" (admitPrograms cs) (\ap =>
    step "the bindings" (checkBindings cp ap) (\cb =>
    step "the logical builder" (buildLogical cs cp ap cb) (\ls =>
    step "catalogueOf" (catalogueOf cs ls) Right)))))
  where
    step : String -> Outcome a -> (a -> Either String b) -> Either String b
    step _ (Done x) k = k x
    step what (Refused rs) _ = Left (what ++ " refused: " ++ joinBy "; " (map formatRefusal (neToList rs)))
    step what (Internal (MkIce m)) _ = Left (what ++ " failed: " ++ m)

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
      "../../core/test/desc-corpus/e2e-v1-0.desc" "catalogue/e2e-v1-0.json"
  , MkCase "e2e over a mutable Item: a batch insert bound to its lock group, the set-wise containment's parent probe"
      "catalogue/mutable-items.desc" "catalogue/mutable-items.json"
  , MkCase "e2e with constant relations: Tag in a constant TagName is a row CHECK (no probe), Palette in TagName holds"
      "catalogue/constant-tags.desc" "catalogue/constant-tags.json"
  ]

||| Descriptions the schema check must refuse, each with the code it refuses with: a containment between constant
||| relations some child row of which the parent lacks can never hold.
refusalCases : List (String, String, String)
refusalCases =
  [ ("Palette holding a tag TagName lacks", "catalogue/constant-violated.desc", "GZ0408") ]

covering
runRefusal : (String, String, String) -> IO Bool
runRefusal (label, path, code) = do
  Right desc <- readFile path
    | Left _ => do putStrLn ("FAIL " ++ label ++ ": cannot read " ++ path); pure False
  case decodeInputBytes (bytesFromUtf8 (trim desc)) of
    NotDecoded _ => do putStrLn ("FAIL " ++ label ++ ": the description does not decode"); pure False
    Decoded i => case checkSchema i.description of
      Refused rs => if any (\r => refusalCode r == code) (neToList rs)
        then do putStrLn ("ok   " ++ label ++ " (" ++ code ++ ")"); pure True
        else do putStrLn ("FAIL " ++ label ++ ": refused without " ++ code ++ ": " ++ joinBy "; " (map formatRefusal (neToList rs))); pure False
      _ => do putStrLn ("FAIL " ++ label ++ ": not refused"); pure False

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
  refused <- traverse runRefusal refusalCases
  if all id (oks ++ refused) then exitSuccess else exitFailure
