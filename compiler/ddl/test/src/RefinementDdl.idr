module RefinementDdl

import Data.List
import Data.String
import Data.List1
import Grizzle.Base.Prelude
import Grizzle.Base.Bytes
import Grizzle.Refusal
import Grizzle.Desc.Decode
import Grizzle.Json
import TupleDdl
import System
import System.File

%default total

replaceFirst : String -> String -> String -> String
replaceFirst old new s = pack (go (unpack s))
  where
    pre : List Char
    pre = unpack old
    go : List Char -> List Char
    go [] = []
    go cs@(c :: rest) = if isPrefixOf pre cs then unpack new ++ drop (length pre) cs else c :: go rest

literal : String -> String
literal n = "{\"kind\":\"literal\",\"value\":{\"integer\":\"" ++ n ++ "\",\"kind\":\"integer\"}}"

-- QTI's DocumentTime: a between over its value.
documentTime : String
documentTime = "{\"kind\":\"check\",\"predicate\":{\"arg\":{\"kind\":\"value\"},\"high\":" ++ literal "253402300799999999"
               ++ ",\"kind\":\"between\",\"low\":" ++ literal "0" ++ "}}"

-- The e2e fixture with a refinement Micros over int8 checked by `check` (after ItemId: its base sorts after a text's),
-- and Item's column `at` of it (first: it sorts before `id`).
withMicros : String -> String -> String
withMicros check text =
  replaceFirst "\"definition\":{\"attributes\":[{\"name\":\"id\""
    "\"definition\":{\"attributes\":[{\"name\":\"at\",\"type\":{\"kind\":\"refinement\",\"name\":\"Micros\"},\"writing\":{\"kind\":\"caller\"}},{\"name\":\"id\""
    (replaceFirst "\"check\":{\"kind\":\"none\"},\"name\":\"ItemId\"}]"
       ("\"check\":{\"kind\":\"none\"},\"name\":\"ItemId\"},{\"base\":{\"kind\":\"int8\"},\"check\":" ++ check ++ ",\"name\":\"Micros\"}]")
       text)

-- The printed install's lines that start with `lead`, or its refusals.
linesFrom : String -> String -> String
linesFrom lead text = case decodeInputBytes (bytesFromUtf8 text) of
  NotDecoded u => "the description does not decode: " ++ u.message
  Decoded i => case tables WholeInstall i of
    Done ls => joinBy "\n" (filter (isPrefixOf lead) ls)
    Refused rs => joinBy "; " (map (\r => refusalCode r) (neToList rs))
    Internal (MkIce m) => "internal: " ++ m

-- The CHECK constraints of Item's table that name `at`.
atChecks : String -> String
atChecks text = joinBy ", " (filter (isPrefixOf "CONSTRAINT \"at__") (map trim (forget (split (== ',') (linesFrom "CREATE TABLE \"Web\".\"Item\"" text)))))

covering
main : IO ()
main = do
  Right text <- readFile "../../core/test/desc-corpus/e2e-v1-0.desc"
    | Left e => do putStrLn ("FAIL the e2e fixture is unreadable: " ++ show e); exitFailure
  let cases =
        [ ("a refinement's predicate is its domain's CHECK over VALUE, tagged predicate",
            linesFrom "CREATE DOMAIN \"Web\".\"Micros\"" (withMicros documentTime text),
            "CREATE DOMAIN \"Web\".\"Micros\" AS int8 NOT NULL CONSTRAINT \"predicate__check\" CHECK (VALUE >= 0::int8 AND VALUE <= 253402300799999999::int8);")
        , ("a column of the refinement restates the predicate as its table's CHECK, VALUE read as the column",
            atChecks (withMicros documentTime text),
            "CONSTRAINT \"at__predicate__check\" CHECK (\"at\" >= 0::int8 AND \"at\" <= 253402300799999999::int8)")
        , ("negative control: a refinement of every value states no CHECK",
            linesFrom "CREATE DOMAIN \"Web\".\"Micros\"" (withMicros "{\"kind\":\"none\"}" text),
            "CREATE DOMAIN \"Web\".\"Micros\" AS int8 NOT NULL;")
        , ("a predicate reading a row attribute is refused GZ0212, never a domain",
            linesFrom "CREATE DOMAIN" (withMicros "{\"kind\":\"check\",\"predicate\":{\"kind\":\"compare\",\"left\":{\"attribute\":\"x\",\"kind\":\"field\"},\"op\":\"ge\",\"right\":{\"kind\":\"value\"}}}" text),
            "GZ0212") ]
  results <- traverse (\(l, got, want) => do
               let ok = got == want
               putStrLn ((if ok then "ok   " else "FAIL ") ++ l ++ (if ok then "" else "\n     want " ++ want ++ "\n     got  " ++ got))
               pure ok) cases
  if all id results then putStrLn (show (length results) ++ " refinement DDL checks hold") else exitFailure
