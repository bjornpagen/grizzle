module WatchRun

import Data.List
import Data.Nat
import Data.String
import System
import System.File
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Types
import Grizzle.Refusal
import Grizzle.Refusal.Format
import Grizzle.Desc.Ast
import Grizzle.Desc.Decode
import Grizzle.Json
import Grizzle.Check.Catalogue
import Grizzle.Check.Installation
import Grizzle.Logical.Build
import Grizzle.Logical.Expr
import Grizzle.Logical.Rel
import Grizzle.Logical.Write
import Grizzle.Check.Watch

%default total

-- A watch built outside the checker.
failing "MkWatchProgram is private"
  forged : Decl s DeclWatch -> ReadIR -> Footprint s -> WatchProgram s
  forged w r f = MkWatchProgram w r f

replaceFirst : String -> String -> String -> String
replaceFirst old new s = pack (go (unpack s))
  where
    pre : List Char
    pre = unpack old
    go : List Char -> List Char
    go [] = []
    go cs@(c :: rest) = if isPrefixOf pre cs then unpack new ++ drop (length pre) cs else c :: go rest

-- The e2e fixture declaring, in its layer Web, the watches `itemsByTagWatch` and `nowWatch`, each of itemsByTag (the
-- one query it declares; the clock case pairs nowWatch with a read built here) at a freshness of a second.
withWatches : String -> String
withWatches = replaceFirst "\"watches\":[]"
  "\"watches\":[{\"freshnessMillis\":1000,\"name\":\"itemsByTagWatch\",\"query\":\"itemsByTag\"},{\"freshnessMillis\":1000,\"name\":\"nowWatch\",\"query\":\"itemsByTag\"}]"

-- The read the installation built for a query.
readNamed : String -> List LogicalProgram -> Lookup ReadIR
readNamed _ [] = Missing
readNamed q (ReadLogical r :: rest) = if ((readPath r).declName).name == q then Found r else readNamed q rest
readNamed q (WriteLogical _ :: rest) = readNamed q rest

footprintText : Footprint s -> String
footprintText ClosedRowsOnly = "closed rows only"
footprintText (Bases ds) = joinBy ", " (map (\d => (declName d).name) (neToList ds))

-- A watch of the query `q` on the installation the description checks to: its footprint and the watched relations,
-- or its refusals' codes.
watched : String -> String -> String
watched q text = case decodeInputBytes (bytesFromUtf8 text) of
  NotDecoded u => "the description does not decode: " ++ u.message
  Decoded i => case checkInstallation i of
    Refused rs => "the installation refused: " ++ joinBy "; " (map (\r => refusalCode r ++ " " ++ formatRefusal r) (neToList rs))
    Internal (MkIce m) => "internal: " ++ m
    Done c => case readNamed q (logicalPrograms (installationLogical c)) of
      Missing => "no read " ++ q
      Found r => case lookupDecl (installationSchema c) DeclWatch (q ++ "Watch") of
       Missing => "no watch " ++ q ++ "Watch"
       Found wd => case checkWatch (installationSchema c) wd r of
        Done w => footprintText (watchFootprint w) ++ " | watched: "
                  ++ joinBy ", " (map (\d => (declName d).name) (watchedRelations [w]))
        Refused rs => "refused " ++ joinBy " " (map refusalCode (neToList rs))
        Internal (MkIce m) => "internal: " ++ m

-- A read of one row projecting the transaction time as `now`.
nowHeading : Heading
nowHeading = MkHeading (MkQualName (MkSchemaName "Web") "nowRead") [MkAttribute "now" TyTimestamp] Refl

nowRead : ReadIR
nowRead = MkReadIR (MkDeclPath DeclQuery (MkQualName (MkSchemaName "Web") "nowRead")) [] One []
  (OutNode nowHeading []) (MkNestedPlan (mkJoin nowHeading AtomsNil [] (ProjCons ETransactionTime ProjNil) BagHead)
                                         ByResultKey NoChildren) Unpaged

clockWatched : String -> String
clockWatched text = case decodeInputBytes (bytesFromUtf8 text) of
  NotDecoded u => "the description does not decode: " ++ u.message
  Decoded i => case checkInstallation i of
    Done c => case lookupDecl (installationSchema c) DeclWatch "nowWatch" of
     Missing => "no watch nowWatch"
     Found wd => case checkWatch (installationSchema c) wd nowRead of
      Done _ => "admitted"
      Refused rs => "refused " ++ joinBy " " (map refusalCode (neToList rs))
      Internal (MkIce m) => "internal: " ++ m
    Refused _ => "the installation refused"
    Internal (MkIce m) => "internal: " ++ m

covering
main : IO ()
main = do
  Right text <- readFile "../../core/test/desc-corpus/e2e-v1-0.desc"
    | Left e => do putStrLn ("FAIL the e2e fixture is unreadable: " ++ show e); exitFailure
  let cases =
        [ ("a watch of itemsByTag reads Tag and Item: its footprint, and the relations that carry a change relation",
            watched "itemsByTag" (withWatches text), "Tag, Item | watched: Tag, Item")
        , ("a watch of a read projecting the transaction time is refused GZ0223 (built here: no description builds one yet)", clockWatched (withWatches text), "refused GZ0223") ]
  results <- traverse (\(l, got, want) => do
               let ok = got == want
               putStrLn ((if ok then "ok   " else "FAIL ") ++ l ++ (if ok then "" else "\n     want " ++ want ++ "\n     got  " ++ got))
               pure ok) cases
  if all id results then putStrLn (show (length results) ++ " watch checks hold") else exitFailure
