||| Analysis.Catalogue's catalogueOf against hand-checked catalogues. Each case is a description of the corpus, checked
||| whole by checkInstallation (the catalogue, policies, programs, bindings and logical set), and its catalogue: printed in the
||| canonical JSON, it must equal the case's expected catalogue printed canonically, and Analysis.Robust must plan its
||| locks. The expected
||| catalogues are written by hand from the descriptions, never from catalogueOf's output.
module CatalogueOfTest

import Grizzle.PgAxiom
import Data.List
import Data.String
import System
import System.File
import Grizzle.Desc.History
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Types
import Grizzle.Json
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Desc.Ast
import Grizzle.Desc.Decode
import Grizzle.Check.Schema
import Grizzle.Check.Installation
import Grizzle.Analysis.Catalogue
import Grizzle.Analysis.Robust
import Grizzle.Logical.SetWiseCheck
import Grizzle.Logical.Build

%default total

-- The catalogue of a description, or why there is none.
catalogueOfText : (0 pg : Pg19Assumed) -> String -> Either String Catalogue
catalogueOfText pg text = case decodeInputBytes (bytesFromUtf8 text) of
  NotDecoded _ => Left "the description does not decode"
  Decoded i =>
    phase "the installation check" ((checkInstallation pg) Fresh authorsOnly i) (\c =>
    phase "catalogueOf" (andThen (orderedChecks (schemaOf (installationLogical c))) (\ks => catalogueOf (installationLogical c) ks)) Right)
  where
    phase : String -> Outcome a -> (a -> Either String b) -> Either String b
    phase _ (Done x) k = k x
    phase what (Refused rs) _ = Left (what ++ " refused: " ++ joinBy "; " (map (renderDoc . refusalMessage) (neToList rs)))
    phase what (Internal m) _ = Left (what ++ " failed: " ++ (renderDoc (iceDoc m)))

-- The expected catalogue's text, printed canonically.
expectedText : String -> Either String String
expectedText text = case readCanonical (bytesFromUtf8 text) of
  Canonical j => Right (printJson j)
  NotCanonical _ _ => Left "the expected text is not canonical JSON"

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
  , MkCase "a set-wise inclusion into a derived parent: a denial over the relations its definition reads (Item, Tag), never the view's name, so the tag insert and the item delete conflict"
      "golden/catalogue/derived-side.desc" "golden/catalogue/derived-side.json"
  ]

covering
runCase : (0 pg : Pg19Assumed) -> Case -> IO Bool
runCase pg c = do
  Right desc <- readFile c.description
    | Left _ => do putStrLn ("FAIL " ++ c.label ++ ": cannot read " ++ c.description); pure False
  Right want <- readFile c.expected
    | Left _ => do putStrLn ("FAIL " ++ c.label ++ ": cannot read " ++ c.expected); pure False
  case ((catalogueOfText pg) (trim desc), expectedText (trim want)) of
    (Right got, Right w) =>
      let g = printJson (catalogueJson got) in
      if g == w then case planLocks got of
          Done _ => do putStrLn ("ok   " ++ c.label ++ " (and its lock plan)"); pure True
          Refused rs => do putStrLn ("FAIL " ++ c.label ++ ": its lock plan was refused: " ++ joinBy "; " (map (renderDoc . refusalMessage) (neToList rs))); pure False
          Internal m => do putStrLn ("FAIL " ++ c.label ++ ": its lock plan failed: " ++ (renderDoc (iceDoc m))); pure False
      else do putStrLn ("FAIL " ++ c.label ++ "\n  got      " ++ g ++ "\n  expected " ++ w); pure False
    (Left why, _) => do putStrLn ("FAIL " ++ c.label ++ ": " ++ why); pure False
    (_, Left why) => do putStrLn ("FAIL " ++ c.label ++ ": " ++ why); pure False

covering
main : IO ()
main = do
  pg <- assumePg19
  oks <- traverse (runCase pg) cases
  if all id oks then exitSuccess else exitFailure
